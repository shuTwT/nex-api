package tools

import (
	"database/sql"
	"log/slog"
	"testing"
	"time"

	"github.com/shuTwT/nex-api/internal/infra/config"
	"github.com/shuTwT/nex-api/internal/infra/database"
	"github.com/shuTwT/nex-api/internal/service/credits"
	"github.com/shuTwT/nex-api/internal/service/gateway"
	"github.com/shuTwT/nex-api/internal/service/payment"
)

func TestLedgerMixedOffsetsAndSources(t *testing.T) {
	t.Run("allocated", func(t *testing.T) { checkMigratedLedger(t, true) })
	t.Run("legacy", func(t *testing.T) { checkMigratedLedger(t, false) })
}
func checkMigratedLedger(t *testing.T, allocated bool) {
	ctx := t.Context()
	file := t.TempDir() + "/ledger.db"
	cfg := config.Database{URL: "file:" + file}
	db, err := database.Open(ctx, cfg, slog.Default())
	if err != nil {
		t.Fatal(err)
	}

	user := db.User.Create().SetName("Test").SetCredits(0).SetEmail("test@example.org").SetUsername("test").SetPassword("unused").SaveX(ctx)
	cat := db.ApiCategory.Create().SetName("Tools").SetDescription("").SaveX(ctx)
	api := db.Api.Create().SetName("Test").SetAlias("test").SetCategory(cat).SetMethod("GET").SetDescription("").SetEndpoint("/test").SetPricing(5).SaveX(ctx)
	at := time.Date(2025, 1, 1, 6, 30, 0, 0, time.FixedZone("SGT", 8*3600))
	plan := db.Subscription.Create().SetUserId(user.ID).SetPlanName("Plan").SetPrice(1).SetCredits(10).SetRemainingCredits(10).SetStartDate(at).SetEndDate(at.Add(24 * time.Hour)).SaveX(ctx)
	usage := db.ApiUsage.Create().SetUserId(user.ID).SetApiId(api.ID).SetStatus("failed").SetCredits(5).SetCreatedAt(at.UTC().Add(time.Hour)).SaveX(ctx)
	db.CreditAllocation.Create().SetApiUsageId(usage.ID).SetSubscriptionId(plan.ID).SetCredits(3).SaveX(ctx)
	db.CreditAllocation.Create().SetApiUsageId(usage.ID).SetCredits(2).SaveX(ctx)
	other := db.User.Create().SetUsername("other").SetEmail("other@example.org").SetPassword("unused").SetCredits(120).SaveX(ctx)
	db.Payment.Create().SetUserId(other.ID).SetMethod("test").SetOutTradeNo("old-charge").SetAmount(1).SetMetadata(`{"type":"recharge","credits":50}`).SetStatus("paid").SetPaidAt(at).SaveX(ctx)
	db.RedemptionCode.Create().SetCode("quota").SetType("quota").SetCredits(10).SetIsUsed(true).SetUsedBy(other.ID).SetUsedAt(at).SetCreatedBy(user.ID).SaveX(ctx)
	db.AuditLog.Create().SetAction("credits.adjust").SetResource("user").SetUserId(other.ID).SetDetails("-5").SetCreatedAt(at).SaveX(ctx)
	pending := db.ApiUsage.Create().SetUserId(other.ID).SetApiId(api.ID).SetStatus("reserved").SetCredits(5).SetCreatedAt(at).SaveX(ctx)
	if allocated {
		db.CreditAllocation.Create().SetApiUsageId(pending.ID).SetCredits(5).SaveX(ctx)
	}
	partial := db.Subscription.Create().SetUserId(other.ID).SetPlanName("Partial").SetPrice(1).SetCredits(10).SetRemainingCredits(6).SetStartDate(at).SetEndDate(at.Add(time.Hour)).SaveX(ctx)
	if err = db.Close(); err != nil {
		t.Fatal(err)
	}
	raw, err := sql.Open("sqlite", file)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = raw.Exec(`DROP TABLE CreditLedger;DROP TABLE CreditReconciliation; DROP INDEX Payment_recovery_idx; ALTER TABLE Payment DROP COLUMN recoveryNext; ALTER TABLE Payment DROP COLUMN recoveryAttempts; ALTER TABLE Payment DROP COLUMN recoveryResult; DROP TABLE PaymentProfile; DROP INDEX Payment_confirmationId_idx; ALTER TABLE Payment DROP COLUMN confirmationId; ALTER TABLE RedemptionCode DROP COLUMN planSnapshot; UPDATE atlas_schema_revisions SET version='20261223070000'`); err != nil {
		t.Fatal(err)
	}
	raw.Close()
	migration := MigrationConfig{DatabasePath: file, MigrationsDir: migrationsDir(t), Baseline: LegacyBaseline}
	for range 2 {
		if err = ApplyMigrations(ctx, migration); err != nil {
			t.Fatal(err)
		}
	}
	db, err = database.Open(ctx, cfg, slog.Default())
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	service, _ := payment.NewService(db, "")
	rows, n, err := service.Ledger(ctx, user.ID, 1, 10)
	if err != nil || n != 6 || len(rows) != 6 || rows[0].Kind != "到期" || rows[5].At != "2024-12-31T22:30:00Z" {
		t.Fatalf("ledger %v %d %v", rows, n, err)
	}
	if last, count, e := service.Ledger(ctx, user.ID, 3, 3); e != nil || count != 6 || len(last) != 0 {
		t.Fatal(last, count, e)
	}
	sums := map[string]int{}
	for _, r := range rows {
		if (r.Kind == "退回") != r.Estimated {
			t.Fatal(r)
		}
		sums[r.Source] += r.Credits
	}
	if len(sums) != 2 || sums["Plan"] != 0 || sums["通用积分"] != 0 {
		t.Fatal(sums)
	}
	checkBalance := func(want, count int) {
		t.Helper()
		entries, total, err := service.Ledger(ctx, other.ID, 1, 10)
		if err != nil || total != count {
			t.Fatal(entries, total, err)
		}
		net, opening, subOpening := 0, 0, 0
		for _, entry := range entries {
			net += entry.Credits
			if entry.Kind == "迁移差额" && entry.Estimated {
				if entry.SubscriptionID == partial.ID {
					subOpening = entry.Credits
				} else {
					opening = entry.Credits
				}
			}
		}
		if net != want || subOpening != -4 || opening != 70 || db.User.GetX(ctx, other.ID).Credits != want {
			t.Fatal(entries, net, want)
		}
	}
	checkBalance(120, 8)
	if err := gateway.NewEntAccountant(db).Refund(ctx, gateway.CreditReservation{ID: pending.ID}); err != nil {
		t.Fatal(err)
	}
	checkBalance(125, 9)
	if err := credits.Reconcile(ctx, db, time.Now()); err != nil {
		t.Fatal(err)
	}
}
