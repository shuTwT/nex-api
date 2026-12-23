package accounts

import (
	"errors"
	"testing"

	_ "github.com/mattn/go-sqlite3"
	"github.com/shuTwT/nex-api/ent/enttest"
)

func TestUserEditPreservesConcurrentCreditChanges(t *testing.T) {
	ctx := t.Context()
	db := enttest.Open(t, "sqlite3", "file:"+t.TempDir()+"/users.db?_fk=1")
	t.Cleanup(func() { db.Close() })
	s, err := NewUserService(db)
	if err != nil {
		t.Fatal(err)
	}
	zero := 0
	u, err := s.Create(ctx, UserCreateRequest{Email: "u@example.org", Username: "original", Password: "test-user-pass", Credits: &zero}, AuditMetadata{})
	if err != nil || u.Credits != 0 {
		t.Fatalf("created credits=%d err=%v", u.Credits, err)
	}
	db.User.UpdateOneID(u.ID).AddCredits(50).ExecX(ctx)
	name := "edited"
	got, err := s.Update(ctx, u.ID, UserUpdateRequest{Username: &name}, AuditMetadata{})
	if err != nil || got.Credits != 50 || got.Username != name {
		t.Fatalf("profile edit=%+v, %v", got, err)
	}
	staleName := "stale"
	target := 75
	if _, err := s.Update(ctx, u.ID, UserUpdateRequest{Credits: &target}, AuditMetadata{}); !errors.Is(err, ErrInvalidRequest) {
		t.Fatalf("unchecked overwrite: %v", err)
	}
	if _, err := s.Update(ctx, u.ID, UserUpdateRequest{Username: &staleName, Credits: &target, ExpectedCredits: &zero}, AuditMetadata{}); !errors.Is(err, ErrConflict) {
		t.Fatalf("stale update: %v", err)
	}
	if row := db.User.GetX(ctx, u.ID); row.Credits != 50 || row.Username != name {
		t.Fatal("stale request partially applied")
	}
	updated, err := s.Update(ctx, u.ID, UserUpdateRequest{Credits: &zero, ExpectedCredits: &got.Credits}, AuditMetadata{})
	if err != nil || updated.Credits != 0 {
		t.Fatalf("intentional adjustment: %d, %v", updated.Credits, err)
	}
}
