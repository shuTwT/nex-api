package settings

import (
	"testing"

	_ "github.com/mattn/go-sqlite3"
	"github.com/shuTwT/nex-api/ent/enttest"
)

func TestEpaySettingsAcceptOnlyCurrentFields(t *testing.T) {
	ctx := t.Context()
	db := enttest.Open(t, "sqlite3", "file:"+t.TempDir()+"/settings.db?_fk=1")
	defer db.Close()
	svc, err := NewService(db)
	if err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"epayKey", "epayVersion"} {
		if err := svc.Update(ctx, []UpdateItem{{Key: "epayEnabled", Value: "true"}, {Key: key, Value: "obsolete"}}); err == nil || db.SystemSetting.Query().ExistX(ctx) {
			t.Fatalf("expected atomic rejection of %s", key)
		}
	}
	var items []UpdateItem
	for _, setting := range svc.Defaults().Payment.Epay {
		items = append(items, UpdateItem{Key: setting.Key, Value: setting.Value})
	}
	if err := svc.Update(ctx, items); err != nil {
		t.Fatal(err)
	}
	rows, err := svc.List(ctx, "payment")
	if err != nil || len(rows) != 5 {
		t.Fatalf("got %d settings, err=%v", len(rows), err)
	}
}
