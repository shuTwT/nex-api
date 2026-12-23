package dbversion

import (
	"context"
	"errors"
	"fmt"

	"ariga.io/atlas/sql/migrate"
	atlassqlite "ariga.io/atlas/sql/sqlite"
)

// Run shares the same Atlas revision store and baseline detection between
// startup (a locked connection) and offline tools (a database copy).
func Run(ctx context.Context, db connection, directory migrate.Dir, baseline string, apply bool) error {
	if err := migrate.Validate(directory); err != nil {
		return fmt.Errorf("validate Atlas directory: %w", err)
	}
	files, err := directory.Files()
	if err != nil {
		return err
	}
	if len(files) == 0 {
		return errors.New("empty Atlas migration directory")
	}
	driver, err := atlassqlite.Open(db)
	if err != nil {
		return err
	}
	revisions := &revisionStore{db: db}
	if err := Ensure(ctx, db); err != nil {
		return err
	}
	if baseline == LegacyBaseline || baseline == "" {
		detected, err := unversionedEntBaseline(ctx, db)
		if err != nil {
			return err
		}
		if detected != "" {
			baseline = detected
		}
	}
	var options []migrate.ExecutorOption
	if baseline != "" {
		options = append(options, migrate.WithBaselineVersion(baseline))
	}
	executor, err := migrate.NewExecutor(driver, directory, revisions, options...)
	if err != nil {
		return err
	}
	if apply {
		if err := executor.ExecuteN(ctx, 0); err != nil && !errors.Is(err, migrate.ErrNoPendingFiles) {
			return fmt.Errorf("apply Atlas migrations: %w", err)
		}
	}
	pending, err := executor.Pending(ctx)
	if err != nil && !errors.Is(err, migrate.ErrNoPendingFiles) {
		return err
	}
	if len(pending) > 0 {
		return fmt.Errorf("Atlas left %d migration(s) pending", len(pending))
	}
	applied, err := revisions.ReadRevisions(ctx)
	if err != nil {
		return err
	}
	want := files[len(files)-1].Version()
	if len(applied) == 0 || applied[len(applied)-1].Version != want {
		return fmt.Errorf("Atlas did not reach expected version %s", want)
	}
	return nil
}

const LegacyBaseline = "20260730160000"

// Older Ent installations had no revision table. Recognize the known schema
// by migration milestones, never by the latest filename in the directory.
func unversionedEntBaseline(ctx context.Context, db connection) (string, error) {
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
			var recovery int
			if err := db.QueryRowContext(ctx, `SELECT count(*) FROM pragma_table_info('Payment') WHERE name IN ('recoveryAttempts','recoveryNext','recoveryResult')`).Scan(&recovery); err != nil {
				return "", err
			}
			if recovery != 0 {
				if !snapshots || recovery != 3 {
					return "", errors.New("incomplete payment recovery schema")
				}
				var history bool
				if err := db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='CreditReconciliation')`).Scan(&history); err != nil {
					return "", err
				}
				if history {
					return "20261224020000", nil
				}
				return "20261224010000", nil
			}
			if snapshots {
				return "20261223100000", nil
			}
			// A data-only migration cannot be detected from the schema.
			return "20261223080000", nil
		}
		return "20261223050000", nil
	default:
		return "", errors.New("incomplete subscription schema, cannot determine Atlas baseline")
	}
}
