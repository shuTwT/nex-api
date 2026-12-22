package catalog

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/internal/service/apierror"
	"github.com/shuTwT/nex-api/internal/service/authz"
)

func ClassifyNotFound(err error, resource string) error {
	if ent.IsNotFound(err) {
		return apierror.NewError(apierror.KindNotFound, "not_found", resource+" not found", fmt.Errorf("%s: %w", resource, apierror.ErrNotFound))
	}
	return fmt.Errorf("query %s: %w", resource, err)
}

func ValidationError(field, reason string) error {
	return apierror.NewValidationError(apierror.FieldError{Field: field, Reason: reason})
}

func classifyMutationError(err error, conflictMessage string) error {
	switch {
	case ent.IsNotFound(err):
		return ClassifyNotFound(err, "catalog resource")
	case ent.IsConstraintError(err):
		return apierror.NewError(apierror.KindConflict, "catalog_conflict", conflictMessage, fmt.Errorf("%w: %v", apierror.ErrConflict, err))
	default:
		return fmt.Errorf("catalog mutation: %w", err)
	}
}

func dependencyConflict(resource, name, details string) error {
	return apierror.NewError(apierror.KindConflict, "dependent_records", fmt.Sprintf("cannot delete %s %q: dependent records exist (%s)", resource, name, details), apierror.ErrConflict)
}

func abortTx(tx *ent.Tx, err error) error {
	if rollbackErr := tx.Rollback(); rollbackErr != nil {
		return errors.Join(err, fmt.Errorf("rollback catalog mutation: %w", rollbackErr))
	}
	return err
}

func writeAudit(ctx context.Context, tx *ent.Tx, action, resource, details, level, status string) error {
	builder := tx.AuditLog.Create().SetAction(action).SetResource(resource).SetDetails(details).SetLevel(level).SetStatus(status)
	if principal, ok := authz.PrincipalFromContext(ctx); ok && principal.UserID != "" {
		builder.SetUserID(principal.UserID)
	}
	if _, err := builder.Save(ctx); err != nil {
		return err
	}
	return nil
}

func normalizeListOptions(options APIListOptions) APIListOptions {
	options.CategoryID = strings.TrimSpace(options.CategoryID)
	options.Search = strings.TrimSpace(options.Search)
	options.Status = strings.ToLower(strings.TrimSpace(options.Status))
	if options.CategoryID == "all" {
		options.CategoryID = ""
	}
	if options.Status == "all" {
		options.Status = ""
	}
	if options.Page < 1 {
		options.Page = 1
	}
	if options.Limit < 1 {
		options.Limit = 10
	}
	if options.Limit > 100 {
		options.Limit = 100
	}
	return options
}
