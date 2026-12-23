package dbversion

import (
	"database/sql"
	"errors"
	"fmt"

	"modernc.org/sqlite"
)

// Backup copies committed pages, including WAL data, while the caller holds a write lock on another connection.
func Backup(connection *sql.Conn, temporaryPath string) error {
	return connection.Raw(func(driverConnection any) error {
		backuper, ok := driverConnection.(interface {
			NewBackup(string) (*sqlite.Backup, error)
		})
		if !ok {
			return errors.New("sqlite driver does not expose online backup")
		}
		backup, err := backuper.NewBackup(temporaryPath)
		if err != nil {
			return fmt.Errorf("start online backup: %w", err)
		}
		more, stepErr := backup.Step(-1)
		if more && stepErr == nil {
			stepErr = errors.New("sqlite online backup did not finish")
		}
		return errors.Join(stepErr, backup.Finish())
	})
}
