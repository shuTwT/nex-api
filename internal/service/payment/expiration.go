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

// ExpirePendingPayments closes due provider orders and transitions their local
// state from pending to expired. A provider/query failure leaves the order in
// pending so the next scheduled run can retry safely.
func (s *Service) ExpirePendingPayments(ctx context.Context) (int, error) {
	now := s.clock.Now().UTC()
	items, err := s.client.Payment.Query().Where(
		dbPayment.StatusEQ(string(pay.PaymentStatePending)),
		// SQLite compares textual timestamps with different offsets lexically.
		dbPayment.ExpiredAtLTE(now.Add(24*time.Hour)),
	).All(ctx)
	if err != nil {
		return 0, fmt.Errorf("list expired pending payments: %w", err)
	}

	expired := 0
	var runErrors []error
	for _, item := range items {
		if item.ExpiredAt.After(now) {
			continue
		}
		updated, processErr := s.closeOrder(ctx, item, pay.PaymentStateExpired)
		if processErr != nil {
			runErrors = append(runErrors, fmt.Errorf("expire payment %s: %w", item.OutTradeNo, processErr))
			continue
		}
		if updated.Status == string(pay.PaymentStateExpired) {
			expired++
		}
	}
	return expired, errors.Join(runErrors...)
}

// Manual cancellations and expiry share the same provider checks. On an
// ambiguous close, query once more in case payment won the race.
func (s *Service) closeOrder(ctx context.Context, item *ent.Payment, target pay.PaymentState) (*ent.Payment, error) {
	method := pay.PaymentMethod(item.Method)
	provider, _, err := s.resolveProvider(ctx, method)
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
