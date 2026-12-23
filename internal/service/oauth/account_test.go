package oauth

import (
	"testing"

	_ "github.com/mattn/go-sqlite3"
	"github.com/shuTwT/nex-api/ent/enttest"
	infraoauth "github.com/shuTwT/nex-api/internal/infra/oauth"
)

func TestRegistrationOnlyAffectsNewAccounts(t *testing.T) {
	ctx := t.Context()
	db := enttest.Open(t, "sqlite3", "file:"+t.TempDir()+"/users.db?_fk=1")
	defer db.Close()
	s, _ := NewService(db)
	setting := db.SystemSetting.Create().SetKey("defaultCredits").SetCategory("operation").SetValue("0").SaveX(ctx)
	p := infraoauth.NormalizedProfile{Provider: "example", ProviderAccountID: "one", Email: "first@example.org", EmailVerified: true}
	u, err := s.Provision(ctx, p, infraoauth.AccountTokens{})
	if err != nil || u.Credits != 0 || db.CreditLedger.Query().ExistX(ctx) {
		t.Fatal(u, err)
	}
	registration := db.SystemSetting.Create().SetKey("registrationEnabled").SetCategory("operation").SetValue("false").SaveX(ctx)
	if _, err = s.Provision(ctx, p, infraoauth.AccountTokens{}); err != nil {
		t.Fatal(err)
	}
	p.ProviderAccountID = "second"
	p.Email = "new@example.org"
	if _, err = s.Provision(ctx, p, infraoauth.AccountTokens{}); err == nil || db.User.Query().CountX(ctx) != 1 {
		t.Fatal("unexpected registration")
	}
	setting.Update().SetValue("25").ExecX(ctx)
	registration.Update().SetValue("true").ExecX(ctx)
	for range 2 {
		u, err = s.Provision(ctx, p, infraoauth.AccountTokens{})
		if err != nil || u.Credits != 25 {
			t.Fatal(u, err)
		}
	}
	entry := db.CreditLedger.Query().OnlyX(ctx)
	if entry.UserId != u.ID || entry.Credits != 25 || entry.Kind != "initial" {
		t.Fatal(entry)
	}
}
