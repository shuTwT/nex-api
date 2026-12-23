package tools

import (
	"database/sql"
	"log/slog"
	"path/filepath"
	"testing"

	"github.com/shuTwT/nex-api/internal/infra/config"
	"github.com/shuTwT/nex-api/internal/infra/database"
	"github.com/shuTwT/nex-api/internal/infra/database/dbversion"
	"github.com/shuTwT/nex-api/internal/service/membership"
)

func TestEntDatabaseMigrations(t *testing.T) {
	for _, kind := range []string{"new", "unversioned", "before ledger", "before balances", "nullable balances"} {
		t.Run(kind, func(t *testing.T) {
			ctx := t.Context()
			file := filepath.Join(t.TempDir(), "ent.db")
			cfg := config.Database{URL: "file:" + file}
			client, err := database.Open(ctx, cfg, slog.Default())
			if err != nil {
				t.Fatal(err)
			}
			u := client.User.Create().SetUsername("tester").SetEmail("tester@example.org").SetPassword("unused").SetCredits(150).SaveX(ctx)
			if err := client.Close(); err != nil {
				t.Fatal(err)
			}
			raw, err := sql.Open("sqlite", file)
			if err != nil {
				t.Fatal(err)
			}
			defer raw.Close()
			var version string
			if err := raw.QueryRow("SELECT version FROM atlas_schema_revisions").Scan(&version); err != nil || version != dbversion.EntBaseline {
				t.Fatalf("initial baseline %q: %v", version, err)
			}
			if kind != "new" {
				if _, err := raw.Exec("DROP TABLE atlas_schema_revisions"); err != nil {
					t.Fatal(err)
				}
			}
			wantRevisions := 1
			if kind != "new" && kind != "unversioned" {
				if _, err := raw.Exec(`DROP TABLE CreditReconciliation; DROP INDEX Payment_recovery_idx; ALTER TABLE Payment DROP COLUMN recoveryNext; ALTER TABLE Payment DROP COLUMN recoveryAttempts; ALTER TABLE Payment DROP COLUMN recoveryResult; DROP TABLE PaymentProfile; DROP INDEX Payment_confirmationId_idx; ALTER TABLE Payment DROP COLUMN confirmationId; ALTER TABLE RedemptionCode DROP COLUMN planSnapshot`); err != nil {
					t.Fatal(err)
				}
				wantRevisions += 4
			}
			if kind != "new" && kind != "unversioned" {
				if _, err := raw.Exec("DROP TABLE CreditLedger"); err != nil {
					t.Fatal(err)
				}
				wantRevisions++
			}
			if kind == "before balances" || kind == "nullable balances" {
				if _, err := raw.Exec(`ALTER TABLE User DROP COLUMN disabled`); err != nil {
					t.Fatal(err)
				}
				wantRevisions++
			}
			switch kind {
			case "before balances":
				wantRevisions += 2
				if _, err := raw.Exec(`DROP TABLE CreditAllocation;
     ALTER TABLE SubscriptionPlan DROP COLUMN qpsLimit;
     ALTER TABLE Subscription DROP COLUMN qpsLimit;
     ALTER TABLE Subscription DROP COLUMN remainingCredits;`); err != nil {
					t.Fatal(err)
				}
			case "nullable balances":
				wantRevisions++
				if _, err := raw.Exec(`ALTER TABLE Subscription DROP COLUMN remainingCredits;
     ALTER TABLE Subscription ADD COLUMN remainingCredits INTEGER NULL;`); err != nil {
					t.Fatal(err)
				}
			}
			migration := MigrationConfig{DatabasePath: file, MigrationsDir: migrationsDir(t), Baseline: LegacyBaseline}
			for range 2 {
				if err := ApplyMigrations(ctx, migration); err != nil {
					t.Fatal(err)
				}
				if err := VerifyMigrations(ctx, migration); err != nil {
					t.Fatal(err)
				}
			}
			var n int
			if err := raw.QueryRow("SELECT COUNT(*) FROM atlas_schema_revisions").Scan(&n); err != nil || n != wantRevisions {
				t.Fatalf("expected %d revisions, got %d: %v", wantRevisions, n, err)
			}
			client, err = database.Open(ctx, cfg, slog.Default())
			if err != nil {
				t.Fatal(err)
			}
			defer client.Close()
			if got := client.User.GetX(ctx, u.ID).Credits; got != 150 {
				t.Fatalf("balance changed: %d", got)
			}
		})
	}
}

func TestEpaySettingsMigration(t *testing.T) {
	for _, version := range []string{"v1", "", "v2"} {
		t.Run("version="+version, func(t *testing.T) {
			ctx := t.Context()
			file := filepath.Join(t.TempDir(), "payment.db")
			cfg := config.Database{URL: "file:" + file}
			db, err := database.Open(ctx, cfg, slog.Default())
			if err != nil {
				t.Fatal(err)
			}
			values := map[string]string{"epayEnabled": "true", "epayKey": "old", "epayMerchantPrivateKey": "merchant", "epayPlatformPublicKey": "platform", "epayApiUrl": "https://pay.example.org", "epayPid": "1001", "wechatEnabled": "true"}
			if version != "" {
				values["epayVersion"] = version
			}
			for key, value := range values {
				db.SystemSetting.Create().SetCategory("payment").SetKey(key).SetValue(value).SaveX(ctx)
			}
			if err := db.Close(); err != nil {
				t.Fatal(err)
			}
			raw, err := sql.Open("sqlite", file)
			if err != nil {
				t.Fatal(err)
			}
			defer raw.Close()
			if _, err = raw.Exec(`DROP TABLE CreditReconciliation; DROP INDEX Payment_recovery_idx; ALTER TABLE Payment DROP COLUMN recoveryNext; ALTER TABLE Payment DROP COLUMN recoveryAttempts; ALTER TABLE Payment DROP COLUMN recoveryResult; DROP TABLE PaymentProfile; DROP INDEX Payment_confirmationId_idx; ALTER TABLE Payment DROP COLUMN confirmationId; ALTER TABLE RedemptionCode DROP COLUMN planSnapshot; UPDATE atlas_schema_revisions SET version='20261223080000'`); err != nil {
				t.Fatal(err)
			}
			for range 2 {
				if err := ApplyMigrations(ctx, MigrationConfig{DatabasePath: file, MigrationsDir: migrationsDir(t), Baseline: LegacyBaseline}); err != nil {
					t.Fatal(err)
				}
			}
			db, err = database.Open(ctx, cfg, slog.Default())
			if err != nil {
				t.Fatal(err)
			}
			defer db.Close()
			delete(values, "epayVersion")
			delete(values, "epayKey")
			if version != "v2" {
				values["epayEnabled"] = "false"
			}
			rows := db.SystemSetting.Query().AllX(ctx)
			if len(rows) != len(values) {
				t.Fatalf("unexpected settings count %d", len(rows))
			}
			for _, row := range rows {
				if row.Value != values[row.Key] {
					t.Errorf("unexpected setting %s", row.Key)
				}
			}
		})
	}
}

func TestLegacyCodeKeepsTermsAfterUpgrade(t *testing.T) {
	ctx := t.Context()
	file := filepath.Join(t.TempDir(), "redemption.db")
	cfg := config.Database{URL: "file:" + file}
	db, err := database.Open(ctx, cfg, slog.Default())
	if err != nil {
		t.Fatal(err)
	}
	u := db.User.Create().SetUsername("user").SetEmail("a@example.org").SetPassword("unused").SaveX(ctx)
	plan := db.SubscriptionPlan.Create().SetTitle("current").SetTotalCredits(12).SetQpsLimit(4).SetValidityDuration(5).SetValidityUnit("day").SetPrice(1).SaveX(ctx)
	db.RedemptionCode.Create().SetCode("LEGACY").SetCreatedBy(u.ID).SetType("subscription").SetPlanName("issued").SetPlanId(plan.ID).SaveX(ctx)
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	raw, err := sql.Open("sqlite", file)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = raw.Exec(`DROP TABLE CreditReconciliation; DROP INDEX Payment_recovery_idx; ALTER TABLE Payment DROP COLUMN recoveryNext; ALTER TABLE Payment DROP COLUMN recoveryAttempts; ALTER TABLE Payment DROP COLUMN recoveryResult; DROP TABLE PaymentProfile; DROP INDEX Payment_confirmationId_idx; ALTER TABLE Payment DROP COLUMN confirmationId; ALTER TABLE RedemptionCode DROP COLUMN planSnapshot; UPDATE atlas_schema_revisions SET version='20261223090000'`); err != nil {
		t.Fatal(err)
	}
	raw.Close()
	if err := ApplyMigrations(ctx, MigrationConfig{DatabasePath: file, MigrationsDir: migrationsDir(t), Baseline: LegacyBaseline}); err != nil {
		t.Fatal(err)
	}
	db, err = database.Open(ctx, cfg, slog.Default())
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SubscriptionPlan.DeleteOneID(plan.ID).ExecX(ctx)
	svc, _ := membership.NewRedemptionService(db)
	if _, err := svc.Redeem(ctx, u.ID, "LEGACY"); err != nil {
		t.Fatal(err)
	}
	s := db.Subscription.Query().OnlyX(ctx)
	if s.PlanName != "issued" || s.Credits != 12 || s.QpsLimit != 4 || !s.EndDate.Equal(s.StartDate.AddDate(0, 0, 5)) {
		t.Fatal(s)
	}
}
