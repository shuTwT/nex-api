package tools

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"ariga.io/atlas/sql/migrate"

	"github.com/shuTwT/nex-api/internal/infra/database/dbversion"
)

// MigrationConfig identifies an isolated database and its Atlas migration directory.
type MigrationConfig struct {
	DatabasePath  string
	MigrationsDir string
	Baseline      string
}

const LegacyBaseline = dbversion.LegacyBaseline

func ApplyMigrations(ctx context.Context, config MigrationConfig) error {
	return runMigrations(ctx, config, true)
}

func VerifyMigrations(ctx context.Context, config MigrationConfig) error {
	return runMigrations(ctx, config, false)
}

func runMigrations(ctx context.Context, config MigrationConfig, apply bool) (err error) {
	if err := requireRegularSource(config.DatabasePath); err != nil {
		return fmt.Errorf("migration database: %w", err)
	}
	directory, err := migrate.NewLocalDir(config.MigrationsDir)
	if err != nil {
		return err
	}
	db, err := sql.Open("sqlite", config.DatabasePath)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, db.Close()) }()
	db.SetMaxOpenConns(1)
	if _, err = db.ExecContext(ctx, "PRAGMA foreign_keys = ON"); err != nil {
		return err
	}
	return dbversion.Run(ctx, db, directory, config.Baseline, apply)
}
