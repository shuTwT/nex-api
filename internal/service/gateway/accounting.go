package gateway

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/apiusage"
	"github.com/shuTwT/nex-api/internal/service/credits"
)

var (
	ErrInsufficientCredits = credits.ErrInsufficient
	ErrReservationState    = errors.New("gateway: invalid reservation state")
)

const (
	reservationStatus = "reserved"
	successStatus     = "success"
	failedStatus      = "failed"
)

type CreditRequest struct {
	UserID  string
	APIID   string
	TokenID string
	Credits int
}

type CreditReservation struct {
	ID      string
	UserID  string
	APIID   string
	Credits int
}

type Accountant interface {
	Reserve(context.Context, CreditRequest) (CreditReservation, error)
	Finalize(context.Context, CreditReservation) error
	Refund(context.Context, CreditReservation) error
}

type EntAccountant struct{ db *ent.Client }

func NewEntAccountant(db *ent.Client) *EntAccountant { return &EntAccountant{db: db} }

func (a *EntAccountant) Reserve(ctx context.Context, request CreditRequest) (CreditReservation, error) {
	if request.Credits < 0 {
		return CreditReservation{}, fmt.Errorf("negative pricing: %w", ErrInsufficientCredits)
	}
	tx, err := a.db.Tx(ctx)
	if err != nil {
		return CreditReservation{}, fmt.Errorf("begin credit reservation: %w", err)
	}
	creator := tx.ApiUsage.Create().SetUserId(request.UserID).SetApiId(request.APIID).SetCredits(request.Credits).SetStatus(reservationStatus)
	if request.TokenID != "" {
		creator.SetTokenId(request.TokenID)
	}
	usage, err := creator.Save(ctx)
	if err != nil {
		return CreditReservation{}, rollback(tx, fmt.Errorf("create reservation: %w", err))
	}
	if err := credits.Reserve(ctx, tx, usage, time.Now()); err != nil {
		return CreditReservation{}, rollback(tx, err)
	}
	if err := tx.Commit(); err != nil {
		return CreditReservation{}, fmt.Errorf("commit credit reservation: %w", err)
	}
	return CreditReservation{ID: usage.ID, UserID: request.UserID, APIID: request.APIID, Credits: request.Credits}, nil
}

func (a *EntAccountant) Finalize(ctx context.Context, reservation CreditReservation) error {
	tx, err := a.db.Tx(ctx)
	if err != nil {
		return fmt.Errorf("begin credit finalization: %w", err)
	}
	updated, err := tx.ApiUsage.Update().Where(apiusage.IDEQ(reservation.ID), apiusage.StatusEQ(reservationStatus)).SetStatus(successStatus).Save(ctx)
	if err != nil {
		return rollback(tx, fmt.Errorf("finalize usage: %w", err))
	}
	if updated != 1 {
		return rollback(tx, ErrReservationState)
	}
	if err := credits.Settle(ctx, tx, reservation.ID); err != nil {
		return rollback(tx, err)
	}
	if _, err := tx.Api.UpdateOneID(reservation.APIID).AddCallCount(1).Save(ctx); err != nil {
		return rollback(tx, fmt.Errorf("increment API call count: %w", err))
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit credit finalization: %w", err)
	}
	return nil
}

func (a *EntAccountant) Refund(ctx context.Context, reservation CreditReservation) error {
	tx, err := a.db.Tx(ctx)
	if err != nil {
		return fmt.Errorf("begin credit refund: %w", err)
	}
	updated, err := tx.ApiUsage.Update().Where(apiusage.IDEQ(reservation.ID), apiusage.StatusEQ(reservationStatus)).SetStatus(failedStatus).Save(ctx)
	if err != nil {
		return rollback(tx, fmt.Errorf("mark usage failed: %w", err))
	}
	if updated != 1 {
		return rollback(tx, ErrReservationState)
	}
	if err := credits.Refund(ctx, tx, reservation.ID); err != nil {
		return rollback(tx, fmt.Errorf("refund credits: %w", err))
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit credit refund: %w", err)
	}
	return nil
}

// Reservations outlive a crashed process or a failed refund. Allow plenty of
// time for both the 30s gateway deadline and the independent refund attempt.
const reservationLifetime = 5 * time.Minute

func (a *EntAccountant) RecoverExpired(ctx context.Context, now time.Time) (int, error) {
	const batchSize = 100
	cutoff := now.Add(-reservationLifetime)
	recovered := 0
	var lastID string
	var failures []error
	for {
		items, err := a.db.ApiUsage.Query().Where(apiusage.StatusEQ(reservationStatus), apiusage.IDGT(lastID)).Order(apiusage.ByID()).Limit(batchSize).All(ctx)
		if err != nil {
			return recovered, errors.Join(append(failures, fmt.Errorf("list pending credit reservations: %w", err))...)
		}
		for _, item := range items {
			// Compare instants in Go because SQLite timestamps can carry different offsets.
			if item.CreatedAt.After(cutoff) {
				continue
			}
			err := a.Refund(ctx, CreditReservation{ID: item.ID, UserID: item.UserId, APIID: item.ApiId, Credits: item.Credits})
			if errors.Is(err, ErrReservationState) {
				continue // Another worker already settled it.
			}
			if err != nil {
				if ctx.Err() != nil {
					return recovered, errors.Join(append(failures, ctx.Err())...)
				}
				failures = append(failures, fmt.Errorf("recover reservation %s: %w", item.ID, err))
				continue
			}
			recovered++
		}
		if len(items) < batchSize {
			return recovered, errors.Join(failures...)
		}
		lastID = items[len(items)-1].ID
	}
}

func rollback(tx *ent.Tx, err error) error {
	return errors.Join(err, tx.Rollback())
}
