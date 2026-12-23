package dbversion

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"os"
	"path/filepath"
	"strings"

	"ariga.io/atlas/sql/migrate"
)

// Upgrade holds SQLite's writer lock from the version check through commit.
// A separate read connection sees the last committed state, including WAL pages.
func Upgrade(ctx context.Context, db *sql.DB, dir migrate.Dir, auto bool, logger *slog.Logger) error {
	c, err := db.Conn(ctx)
	if err != nil {
		return err
	}
	defer c.Close()
	if _, err = c.ExecContext(ctx, "BEGIN IMMEDIATE"); err != nil {
		return fmt.Errorf("lock sqlite for migration: %w", err)
	}
	committed := false
	defer func() {
		if !committed {
			_, _ = c.ExecContext(context.WithoutCancel(ctx), "ROLLBACK")
		}
	}()
	var tracked bool
	if err = c.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='atlas_schema_revisions')`).Scan(&tracked); err != nil {
		return err
	}
	var current string
	if tracked {
		if err = c.QueryRowContext(ctx, `SELECT coalesce(max(version),'') FROM atlas_schema_revisions`).Scan(&current); err != nil {
			return err
		}
		var broken string
		if err = c.QueryRowContext(ctx, `SELECT coalesce(max(version),'') FROM atlas_schema_revisions WHERE applied<>total OR error<>''`).Scan(&broken); err != nil {
			return err
		}
		if broken != "" {
			return fmt.Errorf("incomplete migration %s, inspect the database before retrying", broken)
		}
	}
	if current == EntBaseline {
		return Run(ctx, c, dir, "", false)
	}
	if current > EntBaseline {
		return fmt.Errorf("database version %s is newer than server %s", current, EntBaseline)
	}
	if !auto {
		return fmt.Errorf("database version %q requires %s, enable DB_AUTO_MIGRATE or run offline migration", current, EntBaseline)
	}
	if current != "" {
		files, err := dir.Files()
		if err != nil {
			return err
		}
		if migrate.FilesLastIndex(files, func(f migrate.File) bool { return f.Version() == current }) < 0 {
			return fmt.Errorf("unknown database version %s", current)
		}
	}
	var path string
	if err = c.QueryRowContext(ctx, `SELECT file FROM pragma_database_list WHERE name='main'`).Scan(&path); err != nil {
		return err
	}
	if path == "" {
		return errors.New("cannot back up a non-file database before migration")
	}
	backup, err := snapshot(ctx, path)
	if err != nil {
		return fmt.Errorf("backup before migration: %w", err)
	}
	logger.Info("upgrading sqlite database", "from", current, "to", EntBaseline, "backup", backup)
	if err = Run(ctx, c, dir, "", true); err != nil {
		return fmt.Errorf("migration failed (backup %s): %w", backup, err)
	}
	var invalid bool
	if err = c.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM pragma_foreign_key_check)`).Scan(&invalid); err != nil {
		return err
	}
	if invalid {
		return errors.New("foreign key check failed after migration")
	}
	if _, err = c.ExecContext(ctx, "COMMIT"); err != nil {
		return fmt.Errorf("commit migration: %w", err)
	}
	committed = true
	logger.Info("upgraded sqlite database", "version", EntBaseline)
	return nil
}

func snapshot(ctx context.Context, path string) (result string, err error) {
	dir := filepath.Join(filepath.Dir(path), "backups")
	if err := os.MkdirAll(dir, 0700); err != nil {
		return "", err
	}
	f, err := os.CreateTemp(dir, filepath.Base(path)+"-before-"+EntBaseline+"-*.tmp")
	if err != nil {
		return "", err
	}
	name := f.Name()
	defer func() {
		if err != nil {
			_ = os.Remove(name)
		}
	}()
	defer f.Close()
	uri := url.URL{Scheme: "file", Path: path, RawQuery: "mode=ro"}
	source, err := sql.Open("sqlite", uri.String())
	if err != nil {
		return "", err
	}
	defer source.Close()
	reader, err := source.Conn(ctx)
	if err != nil {
		return "", err
	}
	defer reader.Close()
	if err := Backup(reader, name); err != nil {
		return "", err
	}
	if err := f.Sync(); err != nil {
		return "", err
	}
	if err := f.Close(); err != nil {
		return "", err
	}
	result = strings.TrimSuffix(name, ".tmp") + ".sqlite"
	if err := os.Rename(name, result); err != nil {
		return "", err
	}
	return result, nil
}
