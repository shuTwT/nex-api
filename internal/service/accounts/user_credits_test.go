package accounts

import (
	"errors"
	"testing"
	"time"

	"github.com/shuTwT/nex-api/ent/auditlog"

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
	entry := db.CreditLedger.Query().OnlyX(ctx)
	if entry.Kind != "adjustment" || entry.Credits != -50 || entry.UserId != u.ID {
		t.Fatal(entry)
	}
	if err != nil || updated.Credits != 0 {
		t.Fatalf("intentional adjustment: %d, %v", updated.Credits, err)
	}
}

func TestAccountLifecycleAndProfile(t *testing.T) {
	ctx := t.Context()
	db := enttest.Open(t, "sqlite3", "file:"+t.TempDir()+"/users.db?_fk=1")
	defer db.Close()
	admin := db.User.Create().SetRole("admin").SetUsername("admin").SetEmail("admin@example.org").SetPassword("unused").SaveX(ctx)
	meta := AuditMetadata{ActorID: admin.ID}
	svc, _ := NewUserService(db)
	db.SystemSetting.Create().SetKey("defaultCredits").SetCategory("operation").SetValue("15").SaveX(ctx)
	u, err := svc.Create(ctx, UserCreateRequest{Email: "alice@example.org", Username: "alice", Password: "example-pass"}, meta)
	if err != nil || u.Credits != 15 || db.CreditLedger.Query().OnlyX(ctx).Credits != 15 {
		t.Fatal(u, err)
	}
	profiles, _ := NewProfileService(db)
	image := "https://example.org/avatar.png"
	profile, err := profiles.Update(ctx, u.ID, ProfileUpdateRequest{Image: &image}, meta)
	if err != nil || profile.Image != image || profile.TotalRequests != 0 {
		t.Fatal(profile, err)
	}
	tokens, _ := NewTokenService(db)
	expires := time.Now().Add(time.Hour)
	token, err := tokens.Create(ctx, u.ID, TokenCreateRequest{Name: "first", ExpiresAt: &expires}, meta)
	if err != nil {
		t.Fatal(err)
	}
	updated, err := tokens.Update(ctx, u.ID, token.ID, TokenUpdateRequest{Name: "first", ClearExpiresAt: true}, meta)
	if err != nil || updated.ExpiresAt != nil {
		t.Fatal(updated, err)
	}
	if err = svc.Delete(ctx, u.ID, AuditMetadata{ActorID: "missing"}); err == nil || db.User.GetX(ctx, u.ID) == nil {
		t.Fatal("expected audit rollback")
	}
	if db.CreditLedger.Query().OnlyX(ctx).UserId != u.ID {
		t.Fatal("initial credits missing after rollback")
	}
	if err = svc.Delete(ctx, u.ID, meta); err != nil {
		t.Fatal(err)
	}
	if db.CreditLedger.Query().ExistX(ctx) {
		t.Fatal("unused account retained initial balance")
	}
	if db.AuditLog.Query().Where(auditlog.Action("user.delete"), auditlog.UserId(admin.ID), auditlog.Details(u.ID)).CountX(ctx) != 1 {
		t.Fatal("wrong deletion audit")
	}
	buyer := db.User.Create().SetUsername("buyer").SetEmail("buyer@example.org").SetPassword("unused").SaveX(ctx)
	db.Payment.Create().SetUserId(buyer.ID).SetOutTradeNo("order").SetMethod("mock").SetCurrency("CNY").SetAmount(1).SetStatus("pending").SaveX(ctx)
	if err = svc.Delete(ctx, buyer.ID, meta); !errors.Is(err, ErrConflict) {
		t.Fatal(err)
	}
	db.Session.Create().SetUserId(buyer.ID).SetSessionToken("example").SetExpires(expires).SaveX(ctx)
	disabled := true
	got, err := svc.Update(ctx, buyer.ID, UserUpdateRequest{Disabled: &disabled}, meta)
	if err != nil || !got.Disabled || db.Session.Query().CountX(ctx) != 0 || db.Payment.Query().CountX(ctx) != 1 {
		t.Fatal(got, err)
	}
}
