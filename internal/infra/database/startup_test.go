package database

import (
	"database/sql"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/shuTwT/nex-api/internal/infra/config"
	"github.com/shuTwT/nex-api/internal/infra/database/dbversion"
)

func oldDatabase(t *testing.T) (config.Database, *sql.DB) {
	t.Helper()
	cfg := config.Database{URL: filepath.Join(t.TempDir(), "dev.db"), AutoMigrate: true}
	client, err := Open(t.Context(), cfg, slog.Default())
	if err != nil {
		t.Fatal(err)
	}
	client.User.Create().SetEmail("test@example.org").SetUsername("tester").SetPassword("unused").SetCredits(150).SaveX(t.Context())
	if err := client.Close(); err != nil {
		t.Fatal(err)
	}
	raw, err := sql.Open("sqlite", cfg.URL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { raw.Close() })
	if _, err = raw.Exec(`PRAGMA journal_mode=WAL;
 DROP TABLE CreditReconciliation; DROP INDEX Payment_recovery_idx; ALTER TABLE Payment DROP COLUMN recoveryNext; ALTER TABLE Payment DROP COLUMN recoveryAttempts; ALTER TABLE Payment DROP COLUMN recoveryResult; DROP TABLE PaymentProfile; DROP INDEX Payment_confirmationId_idx;
 ALTER TABLE Payment DROP COLUMN confirmationId;
 ALTER TABLE RedemptionCode DROP COLUMN planSnapshot;
 DROP TABLE CreditLedger; ALTER TABLE User DROP COLUMN disabled;
 UPDATE atlas_schema_revisions SET version='20261223060000';`); err != nil {
		t.Fatal(err)
	}
	return cfg, raw
}

func checkOld(t *testing.T, db *sql.DB, version string) {
	t.Helper()
	var ok bool
	err := db.QueryRow(`SELECT (SELECT max(version) FROM atlas_schema_revisions)=?
 AND NOT EXISTS(SELECT 1 FROM pragma_table_info('User') WHERE name='disabled')
 AND (SELECT credits FROM User)=150`, version).Scan(&ok)
	if err != nil || !ok {
		t.Fatalf("old database was not preserved: %v", err)
	}
}

func TestStartupUpgrade(t *testing.T) {
	for _, unversioned := range []bool{false, true} {
		cfg, raw := oldDatabase(t)
		if unversioned {
			if _, err := raw.Exec("DROP TABLE atlas_schema_revisions"); err != nil {
				t.Fatal(err)
			}
		}
		for range 2 {
			client, err := Open(t.Context(), cfg, slog.Default())
			if err != nil {
				t.Fatal(err)
			}
			user := client.User.Query().OnlyX(t.Context())
			if user.Disabled || user.Credits != 150 || client.CreditLedger.Query().OnlyX(t.Context()).Credits != 150 {
				t.Fatal("account or opening ledger mismatch")
			}
			client.Close()
		}
		var version string
		if err := raw.QueryRow("SELECT max(version) FROM atlas_schema_revisions").Scan(&version); err != nil || version != dbversion.EntBaseline {
			t.Fatal(version, err)
		}
		backups, err := filepath.Glob(filepath.Join(filepath.Dir(cfg.URL), "backups", "*.sqlite"))
		if err != nil || len(backups) != 1 {
			t.Fatal(backups, err)
		}
		if !unversioned {
			before, err := sql.Open("sqlite", backups[0])
			if err != nil {
				t.Fatal(err)
			}
			checkOld(t, before, "20261223060000")
			before.Close()
		}
	}
}

func TestStartupRefusesUnsafeUpgrade(t *testing.T) {
	for _, tc := range []struct{ name, stmt, want string }{
		{"disabled", "", "DB_AUTO_MIGRATE"},
		{"future", "UPDATE atlas_schema_revisions SET version='20990101000000'", "newer"},
		{"unknown", "UPDATE atlas_schema_revisions SET version='20261223066000'", "unknown"},
		{"partial", "UPDATE atlas_schema_revisions SET total=2,applied=1", "incomplete"},
		{"backup", "", "backup before migration"},
		{"rollback", "CREATE TABLE PaymentProfile(id TEXT)", "migration failed"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			cfg, raw := oldDatabase(t)
			cfg.AutoMigrate = tc.name != "disabled"
			if tc.stmt != "" {
				if _, err := raw.Exec(tc.stmt); err != nil {
					t.Fatal(err)
				}
			}
			dir := filepath.Join(filepath.Dir(cfg.URL), "backups")
			if tc.name == "backup" {
				if err := os.WriteFile(dir, nil, 0600); err != nil {
					t.Fatal(err)
				}
			}
			var before string
			if err := raw.QueryRow("SELECT max(version) FROM atlas_schema_revisions").Scan(&before); err != nil {
				t.Fatal(err)
			}
			client, err := Open(t.Context(), cfg, slog.Default())
			if err == nil {
				client.Close()
				t.Fatal("startup should fail")
			}
			if !strings.Contains(err.Error(), tc.want) {
				t.Fatal(err)
			}
			checkOld(t, raw, before)
			backups, _ := filepath.Glob(filepath.Join(dir, "*.sqlite"))
			if (tc.name == "rollback") != (len(backups) == 1) {
				t.Fatal(backups)
			}
		})
	}
}

func TestStartupHonorsSQLiteWriterLock(t *testing.T) {
	cfg, raw := oldDatabase(t)
	if _, err := raw.Exec("BEGIN IMMEDIATE"); err != nil {
		t.Fatal(err)
	}
	if client, err := Open(t.Context(), cfg, slog.Default()); err == nil {
		client.Close()
		t.Fatal("concurrent migration acquired writer lock")
	}
	if _, err := raw.Exec("ROLLBACK"); err != nil {
		t.Fatal(err)
	}
	checkOld(t, raw, "20261223060000")
	client, err := Open(t.Context(), cfg, slog.Default())
	if err != nil {
		t.Fatal(err)
	}
	client.Close()
}
