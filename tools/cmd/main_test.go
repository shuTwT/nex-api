package main

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"testing"

	"github.com/shuTwT/nex-api/tools"
)

func TestPipelineKeepsOriginalBackupForRollback(t *testing.T) {
	root := t.TempDir()
	source := filepath.Join(root, "source.db")
	backup := filepath.Join(root, "backup")
	rollback := filepath.Join(root, "rollback")
	dir := filepath.Join("..", "..", "migrations")
	schema, err := os.ReadFile(filepath.Join(dir, tools.LegacyBaseline+"_legacy_baseline.sql"))
	if err != nil {
		t.Fatal(err)
	}
	db, err := sql.Open("sqlite", source)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(string(schema)); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`INSERT INTO User (id,email,username,password,updatedAt) VALUES ('u','user@example.org','name','unused',CURRENT_TIMESTAMP);
 INSERT INTO Subscription (id,userId,planName,credits,price,endDate,updatedAt) VALUES ('legacy','u','Original',100,10,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);`); err != nil {
		t.Fatal(err)
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	var output bytes.Buffer
	if err := run(t.Context(), []string{"pipeline", "--database", source, "--uploads", filepath.Join(root, "upload"), "--migrations", dir, "--backup", backup, "--rollback", rollback}, &output, io.Discard); err != nil {
		t.Fatal(err)
	}
	var report struct {
		MigratedDatabase string
		Backup           tools.BackupManifest
	}
	if err := json.Unmarshal(output.Bytes(), &report); err != nil {
		t.Fatal(err)
	}
	if report.MigratedDatabase != backup+"-migrated/database.sqlite" {
		t.Fatalf("migration destination: %s", report.MigratedDatabase)
	}
	for _, file := range []string{source, filepath.Join(backup, "database.sqlite"), filepath.Join(rollback, "database.sqlite"), report.MigratedDatabase} {
		result, err := tools.VerifyDatabase(t.Context(), file)
		if err != nil {
			t.Fatal(err)
		}
		if file == report.MigratedDatabase {
			if result.RowCounts["Subscription"] != 0 || result.SchemaChecksum == report.Backup.SchemaChecksum {
				t.Fatal("migration was not applied to working copy")
			}
		} else if result.RowCounts["Subscription"] != 1 || result.SchemaChecksum != report.Backup.SchemaChecksum || result.DomainChecksums["subscriptions"] != report.Backup.DomainChecksums["subscriptions"] {
			t.Fatalf("original subscription not preserved in %s", file)
		}
	}
}
