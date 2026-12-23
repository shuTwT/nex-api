package accounts_test

import (
	"bytes"
	"encoding/csv"
	"fmt"
	_ "github.com/mattn/go-sqlite3"
	"github.com/shuTwT/nex-api/ent/enttest"
	"github.com/shuTwT/nex-api/internal/service/accounts"
	"github.com/shuTwT/nex-api/internal/service/membership"
	"testing"
	"time"
)

func TestExportSameTimestampAcrossBatches(t *testing.T) {
	ctx := t.Context()
	db := enttest.Open(t, "sqlite3", "file:"+t.TempDir()+"/exports.db?_fk=1")
	defer db.Close()
	tx, err := db.Tx(ctx)
	if err != nil {
		t.Fatal(err)
	}
	at := time.Now().UTC()
	for i := range 501 {
		id := fmt.Sprintf("row-%04d", i)
		tx.AuditLog.Create().SetID(id).SetAction(id).SetResource("test").SetCreatedAt(at).ExecX(ctx)
		tx.RedemptionCode.Create().SetID(id).SetCode(id).SetType("quota").SetCreatedBy("test").SetCreatedAt(at).ExecX(ctx)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	audits, _ := accounts.NewAuditService(db)
	codes, _ := membership.NewRedemptionService(db)
	for _, col := range []int{0, 2} {
		var buf bytes.Buffer
		if col == 0 {
			err = codes.ExportCSV(ctx, nil, membership.RedemptionListFilter{}, &buf)
		} else {
			err = audits.ExportCSV(ctx, accounts.AuditFilter{}, &buf)
		}
		if err != nil {
			t.Fatal(err)
		}
		rows, err := csv.NewReader(&buf).ReadAll()
		if err != nil || len(rows) != 502 {
			t.Fatal(col, len(rows), err)
		}
		for i, row := range rows[1:] {
			if row[col] != fmt.Sprintf("row-%04d", 500-i) {
				t.Fatal(i, row)
			}
		}
	}
}
