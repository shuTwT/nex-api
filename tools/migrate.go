package tools

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"sort"

	"ariga.io/atlas/sql/migrate"
	atlassqlite "ariga.io/atlas/sql/sqlite"
	"github.com/shuTwT/nex-api/internal/infra/database/dbversion"
)

// MigrationConfig identifies an isolated database and its Atlas migration directory.
type MigrationConfig struct {
	DatabasePath  string
	MigrationsDir string
	Baseline      string
}

// MigrationReport describes applied and still-pending Atlas files.
type MigrationReport struct {
	Applied []string `json:"applied"`
	Pending []string `json:"pending"`
	Current string   `json:"current"`
}

// ApplyMigrations applies all pending Atlas migrations to the configured copy.
func ApplyMigrations(ctx context.Context, config MigrationConfig) (err error) {
	db, executor, revisions, err := newMigrationExecutor(ctx, config)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, db.Close()) }()
	if err := executor.ExecuteN(ctx, 0); err != nil && !errors.Is(err, migrate.ErrNoPendingFiles) {
		return fmt.Errorf("apply Atlas migrations: %w", err)
	}
	report, err := migrationStatus(ctx, executor, revisions)
	if err != nil {
		return err
	}
	if len(report.Pending) > 0 {
		return fmt.Errorf("Atlas left %d migration(s) pending", len(report.Pending))
	}
	return nil
}

// VerifyMigrations confirms the copied database is at the latest Atlas revision.
func VerifyMigrations(ctx context.Context, config MigrationConfig) (err error) {
	db, executor, revisions, err := newMigrationExecutor(ctx, config)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, db.Close()) }()
	report, err := migrationStatus(ctx, executor, revisions)
	if err != nil {
		return err
	}
	directory, err := migrate.NewLocalDir(config.MigrationsDir)
	if err != nil {
		return fmt.Errorf("open Atlas migration directory: %w", err)
	}
	files, err := directory.Files()
	if err != nil {
		return fmt.Errorf("read Atlas migration files: %w", err)
	}
	if len(files) == 0 {
		return errors.New("Atlas migration directory is empty")
	}
	if len(report.Pending) != 0 {
		return fmt.Errorf("Atlas migration verification found %d pending file(s)", len(report.Pending))
	}
	if report.Current != files[len(files)-1].Version() {
		return fmt.Errorf("Atlas is at %q, want %q", report.Current, files[len(files)-1].Version())
	}
	return nil
}

func newMigrationExecutor(ctx context.Context, config MigrationConfig) (*sql.DB, *migrate.Executor, *revisionStore, error) {
	if err := requireRegularSource(config.DatabasePath); err != nil {
		return nil, nil, nil, fmt.Errorf("migration database: %w", err)
	}
	info, err := os.Stat(config.MigrationsDir)
	if err != nil {
		return nil, nil, nil, fmt.Errorf("migration directory: %w", err)
	}
	if !info.IsDir() {
		return nil, nil, nil, errors.New("migration path is not a directory")
	}
	db, err := sql.Open("sqlite", config.DatabasePath)
	if err != nil {
		return nil, nil, nil, fmt.Errorf("open migration database: %w", err)
	}
	db.SetMaxOpenConns(1)
	db.SetMaxIdleConns(1)
	if err := db.PingContext(ctx); err != nil {
		db.Close()
		return nil, nil, nil, fmt.Errorf("ping migration database: %w", err)
	}
	if _, err := db.ExecContext(ctx, "PRAGMA foreign_keys = ON"); err != nil {
		db.Close()
		return nil, nil, nil, fmt.Errorf("enable foreign keys: %w", err)
	}
	driver, err := atlassqlite.Open(db)
	if err != nil {
		db.Close()
		return nil, nil, nil, fmt.Errorf("create Atlas SQLite driver: %w", err)
	}
	directory, err := migrate.NewLocalDir(config.MigrationsDir)
	if err != nil {
		db.Close()
		return nil, nil, nil, fmt.Errorf("open Atlas migration directory: %w", err)
	}
	revisions := &revisionStore{db: db}
	if err := dbversion.Ensure(ctx, db); err != nil {
		db.Close()
		return nil, nil, nil, fmt.Errorf("prepare Atlas revision table: %w", err)
	}
	if config.Baseline == LegacyBaseline || config.Baseline == "" {
		baseline, err := unversionedEntBaseline(ctx, db)
		if err != nil {
			db.Close()
			return nil, nil, nil, err
		}
		if baseline != "" {
			config.Baseline = baseline
		}
	}
	options := make([]migrate.ExecutorOption, 0, 1)
	if config.Baseline != "" {
		options = append(options, migrate.WithBaselineVersion(config.Baseline))
	}
	executor, err := migrate.NewExecutor(driver, directory, revisions, options...)
	if err != nil {
		db.Close()
		return nil, nil, nil, fmt.Errorf("create Atlas executor: %w", err)
	}
	return db, executor, revisions, nil
}

func migrationStatus(ctx context.Context, executor *migrate.Executor, revisions *revisionStore) (MigrationReport, error) {
	pending, err := pendingFiles(ctx, executor)
	if err != nil {
		return MigrationReport{}, fmt.Errorf("read Atlas status: %w", err)
	}
	applied, err := revisions.ReadRevisions(ctx)
	if err != nil {
		return MigrationReport{}, fmt.Errorf("read Atlas revisions: %w", err)
	}
	pendingNames := make([]string, len(pending))
	for index := range pending {
		pendingNames[index] = pending[index].Name()
	}
	appliedNames := make([]string, len(applied))
	for index := range applied {
		appliedNames[index] = applied[index].Version
	}
	sort.Strings(appliedNames)
	current := ""
	if len(appliedNames) > 0 {
		current = appliedNames[len(appliedNames)-1]
	}
	return MigrationReport{Applied: appliedNames, Pending: pendingNames, Current: current}, nil
}

func pendingFiles(ctx context.Context, executor *migrate.Executor) ([]migrate.File, error) {
	pending, err := executor.Pending(ctx)
	if errors.Is(err, migrate.ErrNoPendingFiles) {
		return []migrate.File{}, nil
	}
	if err != nil {
		return nil, err
	}
	return pending, nil
}

const LegacyBaseline = "20260730160000"

// Older Ent installations had no revision table. Recognize the known schema
// by migration milestones, never by the latest filename in the directory.
func unversionedEntBaseline(ctx context.Context, db *sql.DB) (string, error) {
	var found bool
	err := db.QueryRowContext(ctx, `SELECT
  NOT EXISTS (SELECT 1 FROM atlas_schema_revisions)
  AND NOT EXISTS (SELECT 1 FROM sqlite_master WHERE type='table' AND name IN ('McpService','McpUsage'))
  AND (SELECT count(*) FROM pragma_table_info('Payment') WHERE name IN ('callbackKey','callbackVersion','callbackProcessedAt')) = 3
  AND EXISTS (SELECT 1 FROM pragma_table_info('ScheduledJob') WHERE name='taskKey')
  AND (SELECT count(*) FROM pragma_table_info('Api') WHERE name IN ('details','requestExample','responseExample')) = 3
  AND EXISTS (SELECT 1 FROM pragma_table_info('ApiParameter') WHERE name='location')
  AND EXISTS (SELECT 1 FROM pragma_table_info('ApiResponse') WHERE name='position')
  AND EXISTS (SELECT 1 FROM pragma_table_info('Ticket') WHERE name='userId')
  AND EXISTS (SELECT 1 FROM pragma_table_info('TicketMessage') WHERE name='ticketId')
  AND EXISTS (SELECT 1 FROM pragma_table_info('ApiUsage') WHERE name='tokenId')`).Scan(&found)
	if err != nil {
		return "", fmt.Errorf("check unversioned Ent schema: %w", err)
	}
	if !found {
		return "", nil
	}

	// A pre-balance Ent database still needs both subscription migrations.
	// Reject partial layouts rather than recording a baseline that skips data conversion.
	var planQPS, subQPS, allocations, balance, required bool
	err = db.QueryRowContext(ctx, `SELECT
  EXISTS (SELECT 1 FROM pragma_table_info('SubscriptionPlan') WHERE name='qpsLimit'),
  EXISTS (SELECT 1 FROM pragma_table_info('Subscription') WHERE name='qpsLimit'),
  EXISTS (SELECT 1 FROM pragma_table_info('CreditAllocation') WHERE name='apiUsageId'),
  EXISTS (SELECT 1 FROM pragma_table_info('Subscription') WHERE name='remainingCredits'),
  EXISTS (SELECT 1 FROM pragma_table_info('Subscription') WHERE name='remainingCredits' AND "notnull"=1)`).Scan(&planQPS, &subQPS, &allocations, &balance, &required)
	if err != nil {
		return "", err
	}
	switch {
	case !planQPS && !subQPS && !allocations && !balance:
		return "20261223040000", nil
	case planQPS && subQPS && allocations && balance:
		if required {
			var disabled bool
			if err := db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM pragma_table_info('User') WHERE name='disabled')`).Scan(&disabled); err != nil {
				return "", err
			}
			if !disabled {
				return "20261223060000", nil
			}
			var ledger bool
			if err := db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE type='table' AND name='CreditLedger')`).Scan(&ledger); err != nil {
				return "", err
			}
			if !ledger {
				return "20261223070000", nil
			}
			var snapshots, profiles, confirmation bool
			if err := db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM pragma_table_info('RedemptionCode') WHERE name='planSnapshot'),EXISTS(SELECT 1 FROM pragma_table_info('PaymentProfile') WHERE name='config'),EXISTS(SELECT 1 FROM pragma_table_info('Payment') WHERE name='confirmationId')`).Scan(&snapshots, &profiles, &confirmation); err != nil {
				return "", err
			}
			if snapshots != profiles || snapshots != confirmation {
				return "", errors.New("incomplete order snapshot schema")
			}
			if snapshots {
				return dbversion.EntBaseline, nil
			}
			// A data-only migration cannot be detected from the schema.
			return "20261223080000", nil
		}
		return "20261223050000", nil
	default:
		return "", errors.New("incomplete subscription schema, cannot determine Atlas baseline")
	}
}
