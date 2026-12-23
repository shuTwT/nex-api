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
	// Keep speculative queries bounded and behind confirmed notifications and expirations.
	closed, err := s.client.Payment.Query().Where(dbPayment.MethodIn("alipay", "wechat"), dbPayment.StatusIn("failed", "cancelled", "expired"), dbPayment.ConfirmationIdIsNil(),
		dbPayment.UpdatedAtGTE(now.Add(-72*time.Hour)), dbPayment.RecoveryAttemptsLT(len(recoveryDelays)), dbPayment.RecoveryNextGTE(0), dbPayment.RecoveryNextLTE(now.Unix())).
		Order(dbPayment.ByRecoveryNext(), dbPayment.ByUpdatedAt(), dbPayment.ByID()).Limit(batch).All(ctx)
	if err != nil {
		return 0, err
	}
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
			break
		}
	}
	for _, item := range closed {
		if ctx.Err() != nil {
			return expired, errors.Join(append(failures, ctx.Err())...)
		}
		if err := s.recheckClosed(ctx, item, now); err != nil {
			failures = append(failures, fmt.Errorf("recheck %s: %w", item.OutTradeNo, err))
		}
	}
	return expired, errors.Join(failures...)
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

// Closed orders can miss a success notification entirely. Keep the original
// closure timestamp so retries never extend the lookback window.
var recoveryDelays = [...]time.Duration{time.Hour, 5 * time.Hour, 18 * time.Hour, 0}

func (s *Service) recheckClosed(ctx context.Context, item *ent.Payment, now time.Time) error {
	attempt := item.RecoveryAttempts
	if attempt < 0 || attempt >= len(recoveryDelays) || item.UpdatedAt.Before(now.Add(-72*time.Hour)) {
		return nil
	}
	provider, err := s.orderProvider(ctx, item)
	result := "query_error"
	if err == nil {
		var status pay.ProviderStatus
		status, err = provider.Query(ctx, item.OutTradeNo)
		if err == nil {
			if status.Status == pay.PaymentStatePaid {
				_, err = s.applyQueryResult(ctx, provider, item, nil, status)
				if err == nil {
					return nil
				}
				result = "settlement_error"
			} else if status.Status == pay.PaymentStateCancelled || status.Status == pay.PaymentStateFailed || status.Status == pay.PaymentStatePending {
				result = string(status.Status)
			} else {
				err = pay.ErrInvalidTransition
			}
		}
	}
	next := now.Add(recoveryDelays[attempt]).Unix()
	if attempt+1 == len(recoveryDelays) || next > item.UpdatedAt.Add(72*time.Hour).Unix() {
		next = -1
		if err != nil || result == "pending" {
			result = "review:" + result
		}
	}
	// Do not overwrite a concurrent settlement, notification or another worker's retry.
	update := s.client.Payment.Update().Where(dbPayment.ID(item.ID), dbPayment.Status(item.Status), dbPayment.ConfirmationIdIsNil(), dbPayment.RecoveryAttempts(attempt)).
		SetRecoveryAttempts(attempt + 1).SetRecoveryNext(next).SetRecoveryResult(result).SetUpdatedAt(item.UpdatedAt)

	n, saveErr := update.Save(ctx)
	if n > 0 && next < 0 && result == "review:pending" {
		err = errors.New("provider still pending after final check, manual review required")
	}
	return errors.Join(err, saveErr)
}
