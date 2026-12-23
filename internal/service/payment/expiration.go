package payment

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/shuTwT/nex-api/ent"
	dbPayment "github.com/shuTwT/nex-api/ent/payment"
	pay "github.com/shuTwT/nex-api/internal/infra/pay"
)

// ExpirePendingPayments also retries signed late notifications that previously
// failed verification against the remote order. Process bounded pages so one
// failed order never prevents checking the next page.
func (s *Service) ExpirePendingPayments(ctx context.Context) (int, error) {
	now := s.clock.Now().UTC()
	const batch = 100
	var last string
	var failures []error
	expired := 0
	for {
		items, err := s.client.Payment.Query().Where(dbPayment.IDGT(last), dbPayment.Or(
			dbPayment.ConfirmationIdNotNil(),
			dbPayment.And(dbPayment.StatusEQ(string(pay.PaymentStatePending)), dbPayment.ExpiredAtLTE(now.Add(24*time.Hour))),
		)).Order(dbPayment.ByID()).Limit(batch).All(ctx)
		if err != nil {
			return expired, errors.Join(append(failures, err)...)
		}
		for _, item := range items {
			if ctx.Err() != nil {
				return expired, errors.Join(append(failures, ctx.Err())...)
			}
			last = item.ID
			if item.ConfirmationId != "" {
				if _, err := s.QueryPayment(ctx, item.OutTradeNo); err != nil {
					failures = append(failures, fmt.Errorf("reconcile payment %s: %w", item.OutTradeNo, err))
				}
				continue
			}
			// Compare timestamps with different offsets as instants, not SQLite text.
			if item.ExpiredAt.After(now) {
				continue
			}
			updated, err := s.closeOrder(ctx, item, pay.PaymentStateExpired)
			if err != nil {
				failures = append(failures, fmt.Errorf("expire payment %s: %w", item.OutTradeNo, err))
				continue
			}
			if updated.Status == string(pay.PaymentStateExpired) {
				expired++
			}
		}
		if len(items) < batch {
			return expired, errors.Join(failures...)
		}
	}
}

// Manual cancellations and expiry share the same provider checks. On an
// ambiguous close, query once more in case payment won the race.
func (s *Service) closeOrder(ctx context.Context, item *ent.Payment, target pay.PaymentState) (*ent.Payment, error) {
	method := pay.PaymentMethod(item.Method)
	provider, err := s.orderProvider(ctx, item)
	if err != nil {
		return nil, err
	}
	if remoteMethod(method) {
		checked, err := s.queryOrder(ctx, provider, item, nil)
		if err != nil || checked.Status != string(pay.PaymentStatePending) {
			return checked, err
		}
	}
	if err := provider.Cancel(ctx, item.OutTradeNo); err != nil {
		if remoteMethod(method) && ctx.Err() == nil {
			checked, queryErr := s.queryOrder(ctx, provider, item, nil)
			if queryErr != nil {
				return nil, errors.Join(err, queryErr)
			}
			if checked.Status != string(pay.PaymentStatePending) {
				return checked, nil
			}
		}
		return nil, fmt.Errorf("close provider order: %w", err)
	}
	return s.applyCallback(ctx, method, pay.ProviderCallback{OutTradeNo: item.OutTradeNo, Status: target, CallbackKey: item.Method + ":" + string(target) + ":" + item.OutTradeNo})
}
