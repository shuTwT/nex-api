package accounts

import (
	"testing"
	"time"

	_ "github.com/mattn/go-sqlite3"
	"github.com/shuTwT/nex-api/ent/enttest"
)

func TestTokenStatusBoundaries(t *testing.T) {
	ctx := t.Context()
	db := enttest.Open(t, "sqlite3", "file:"+t.TempDir()+"/tokens.db?_fk=1")
	defer db.Close()
	u := db.User.Create().SetUsername("owner").SetEmail("owner@example.org").SetPassword("unused").SaveX(ctx)
	svc, _ := NewTokenService(db)
	now := time.Date(2026, 12, 23, 10, 0, 0, 0, time.UTC)
	svc.now = func() time.Time { return now }
	past := now.Add(-time.Minute).In(time.FixedZone("east", 8*3600))
	future := now.Add(time.Minute).In(time.FixedZone("west", -8*3600))
	for _, row := range []struct {
		name    string
		at      *time.Time
		enabled bool
	}{{"permanent", nil, true}, {"permanent2", nil, true}, {"expired", &past, true}, {"boundary", &now, true}, {"future", &future, true}, {"inactive", &past, false}} {
		db.ApiToken.Create().SetName(row.name).SetUserId(u.ID).SetPermissions("read").SetToken(row.name).SetNillableExpiresAt(row.at).SetIsActive(row.enabled).SaveX(ctx)
	}
	counts, err := svc.Stats(ctx, u.ID)
	if err != nil || counts != (TokenStats{TotalTokens: 6, ActiveTokens: 3, ExpiredTokens: 2, InactiveTokens: 1}) {
		t.Fatal(counts, err)
	}
	for status, want := range map[string]int{"active": 3, "inactive": 1, "expired": 2, "all": 6} {
		seen := map[string]bool{}
		for page := 1; page <= want; page++ {
			items, info, err := svc.List(ctx, u.ID, TokenFilter{Status: status}, PageRequest{Page: page, Size: 1})
			if err != nil || info.Total != want || len(items) != 1 || seen[items[0].ID] {
				t.Fatal(status, info, items, err)
			}
			seen[items[0].ID] = true
		}
	}
	items, info, err := svc.List(ctx, u.ID, TokenFilter{Status: "expired", Search: "boundary"}, PageRequest{})
	if err != nil || info.Total != 1 || items[0].Name != "boundary" {
		t.Fatal(items, info, err)
	}
	req := TokenUpdateRequest{Name: "renamed"}
	v, err := svc.Update(ctx, u.ID, items[0].ID, req, AuditMetadata{})
	if err != nil || v.ExpiresAt == nil || !v.ExpiresAt.Equal(now) {
		t.Fatal(v, err)
	}
	req.ClearExpiresAt = true
	v, err = svc.Update(ctx, u.ID, v.ID, req, AuditMetadata{})
	if err != nil || v.ExpiresAt != nil {
		t.Fatal(v, err)
	}
	counts, err = svc.Stats(ctx, u.ID)
	if err != nil || counts.ActiveTokens != 4 || counts.ExpiredTokens != 1 {
		t.Fatal(counts, err)
	}
}
