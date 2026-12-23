// Package dbversion keeps Ent bootstrap and the offline Atlas runner on the same baseline.
package dbversion

import (
	"context"
	"database/sql"
	"time"

	"ariga.io/atlas/sql/migrate"
)

// EntBaseline corresponds to the schema created by ent/migrate.
const EntBaseline = "20261224010000"

type connection interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
	QueryContext(context.Context, string, ...any) (*sql.Rows, error)
	QueryRowContext(context.Context, string, ...any) *sql.Row
}

func Ensure(ctx context.Context, db connection) error {
	_, err := db.ExecContext(ctx, `
		CREATE TABLE IF NOT EXISTS "atlas_schema_revisions" (
			version TEXT NOT NULL PRIMARY KEY,
			description TEXT NOT NULL DEFAULT '',
			type INTEGER NOT NULL DEFAULT 2,
			applied INTEGER NOT NULL DEFAULT 0,
			total INTEGER NOT NULL DEFAULT 0,
			executed_at DATETIME NOT NULL,
			execution_time INTEGER NOT NULL DEFAULT 0,
			error TEXT NOT NULL DEFAULT '',
			error_stmt TEXT NOT NULL DEFAULT '',
			hash TEXT NOT NULL DEFAULT '',
			partial_hashes TEXT NOT NULL DEFAULT '',
			operator_version TEXT NOT NULL DEFAULT ''
		)`)
	return err
}

// StampNew is only used for empty databases after Ent created the full schema.
func StampNew(ctx context.Context, db *sql.DB) error {
	if err := Ensure(ctx, db); err != nil {
		return err
	}
	_, err := db.ExecContext(ctx, `INSERT INTO atlas_schema_revisions (version, description, type, executed_at) VALUES (?, 'ent bootstrap', ?, ?)`, EntBaseline, int64(migrate.RevisionTypeBaseline), time.Now().UTC().Format(time.RFC3339Nano))
	return err
}
