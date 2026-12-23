package payment

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"testing"
	"time"
)

func TestFilteredLedgerExport(t *testing.T) {
	ctx := t.Context()
	db := newPaymentTestClient(t)
	now := time.Now().UTC()
	s, _ := NewService(db, "", fixedClock{now})
	tx, err := db.Tx(ctx)
	if err != nil {
		t.Fatal(err)
	}
	tx.User.Create().SetID("u-2").SetUsername("other").SetEmail("other@example.org").SetPassword("unused").SaveX(ctx)
	for i := range 504 {
		row := tx.CreditLedger.Create().SetID(fmt.Sprintf("r%04d", i)).SetReference("order").SetSource("通用积分").SetKind("recharge").SetUserId("u-1").SetAtMicros(now.UnixMicro()).SetCredits(2)
		switch i {
		case 501:
			row.SetUserId("u-2")
		case 502:
			row.SetAtMicros(now.Add(time.Minute).UnixMicro())
		case 503:
			row.SetCredits(-2)
		}
		row.ExecX(ctx)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	f := LedgerFilter{Direction: "income", Source: "general", Kind: "recharge", Reference: "order", From: now, Until: now.Add(time.Hour)}
	rows, total, err := s.FilteredLedger(ctx, "u-1", 51, 10, f)
	if err != nil || total != 501 || len(rows) != 1 {
		t.Fatal(total, len(rows), err)
	}
	var out bytes.Buffer
	if err := s.ExportLedger(ctx, "u-1", f, &out); err != nil {
		t.Fatal(err)
	}
	records, err := csv.NewReader(&out).ReadAll()
	if err != nil || len(records) != 502 {
		t.Fatal(len(records), err)
	}
	f.Until = now
	if _, _, err := s.FilteredLedger(ctx, "u-1", 1, 10, f); err == nil {
		t.Fatal("invalid range accepted")
	}
}
