package payment

import (
	"context"
	"fmt"
	"strings"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/payment"
	pay "github.com/shuTwT/nex-api/internal/infra/pay"
	appRuntime "github.com/shuTwT/nex-api/internal/service/apierror"
)

func (s *Service) applyCallback(ctx context.Context, method pay.PaymentMethod, callback pay.ProviderCallback) (*ent.Payment, error) {
	order, err := s.persistCallback(ctx, method, callback, false)
	if err != nil || callback.Status != pay.PaymentStatePaid || order.ConfirmationId == "" {
		return order, err
	}
	// The confirmation request is durable before starting network I/O.
	provider, err := s.orderProvider(ctx, order)
	if err != nil {
		return nil, err
	}
	return s.queryOrder(ctx, provider, order, &callback)
}

func (s *Service) persistCallback(ctx context.Context, method pay.PaymentMethod, callback pay.ProviderCallback, confirmed bool) (*ent.Payment, error) {
	if callback.OutTradeNo == "" {
		return nil, appRuntime.NewValidationError(appRuntime.FieldError{Field: "outTradeNo", Reason: "required"})
	}
	var updated *ent.Payment
	now := s.clock.Now().UTC()
	err := runTransaction(ctx, s.client, func(tx *ent.Tx) error {
		current, err := tx.Payment.Query().Where(payment.OutTradeNo(callback.OutTradeNo)).Only(ctx)
		if ent.IsNotFound(err) {
			return fmt.Errorf("payment %q: %w", callback.OutTradeNo, appRuntime.ErrNotFound)
		}
		if err != nil {
			return fmt.Errorf("load callback payment: %w", err)
		}
		if current.Method != string(method) {
			return fmt.Errorf("callback provider mismatch: %w", pay.ErrInvalidSignature)
		}
		if callback.HasAmount {
			if err := pay.ComparePaymentAmount(current.Amount, current.Currency, callback.Amount, callback.Currency); err != nil {
				return err
			}
		}
		state := pay.PaymentState(current.Status)
		remotePaid := callback.Status == pay.PaymentStatePaid && remoteMethod(method)
		if remotePaid {
			if !callback.HasAmount || strings.TrimSpace(callback.TransactionID) == "" {
				return fmt.Errorf("missing payment details: %w", pay.ErrInvalidTransition)
			}
			if (current.TransactionId != "" && current.TransactionId != callback.TransactionID) || (current.ConfirmationId != "" && current.ConfirmationId != callback.TransactionID) {
				return fmt.Errorf("transaction mismatch: %w", pay.ErrInvalidTransition)
			}
		}
		if state == callback.Status || (remoteMethod(method) && callback.Status == pay.PaymentStatePending) {
			updated = current
			return nil
		}
		if remotePaid && state != pay.PaymentStatePending && !confirmed {
			updated = current
			if current.ConfirmationId == "" {
				updated, err = tx.Payment.UpdateOneID(current.ID).Where(payment.CallbackVersionEQ(current.CallbackVersion)).SetConfirmationId(callback.TransactionID).Save(ctx)
			}
			return err
		}
		if remotePaid && confirmed {
			_, err = pay.ConfirmPayment(state, now)
		} else {
			_, err = pay.TransitionPayment(state, callback.Status, now)
		}
		if err != nil {
			return err
		}
		if remotePaid {
			callback.CallbackKey, err = transactionKey(ctx, tx, current, callback.TransactionID)
			if err != nil {
				return err
			}
		} else if remoteMethod(method) {
			callback.CallbackKey = "closed:" + current.ID
		}
		builder := tx.Payment.UpdateOneID(current.ID).Where(payment.CallbackVersionEQ(current.CallbackVersion)).SetStatus(string(callback.Status)).SetCallbackVersion(current.CallbackVersion + 1).SetCallbackProcessedAt(now).SetUpdatedAt(now)
		switch callback.Status {
		case pay.PaymentStatePaid:
			if callback.PaidAt.IsZero() {
				callback.PaidAt = now
			}
			if remotePaid {
				builder.SetRecoveryResult("paid").SetRecoveryNext(0)
			}
			builder.ClearConfirmationId().SetTransactionId(callback.TransactionID).SetPaidAt(callback.PaidAt).SetCallbackKey(callback.CallbackKey)
		case pay.PaymentStateCancelled:
			builder.SetCancelledAt(now).SetCallbackKey(callback.CallbackKey)
		default:
			builder.SetCallbackKey(callback.CallbackKey)
		}
		updated, err = builder.Save(ctx)
		if err != nil {
			return fmt.Errorf("update callback payment: %w", err)
		}
		if callback.Status == pay.PaymentStatePaid {
			if err := s.grantBusinessValue(ctx, tx, updated, now); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return updated, nil
}

func remoteMethod(method pay.PaymentMethod) bool {
	return method == pay.PaymentMethodAlipay || method == pay.PaymentMethodWeChat
}

// A late notification must agree with a separate query before settlement.
// Status lookups without a notification use the same transactional write path.
func (s *Service) queryOrder(ctx context.Context, provider pay.Provider, order *ent.Payment, notice *pay.ProviderCallback) (*ent.Payment, error) {
	status, err := provider.Query(ctx, order.OutTradeNo)
	if err != nil {
		return nil, fmt.Errorf("query payment provider: %w", err)
	}
	return s.applyQueryResult(ctx, provider, order, notice, status)
}

func (s *Service) applyQueryResult(ctx context.Context, provider pay.Provider, order *ent.Payment, notice *pay.ProviderCallback, status pay.ProviderStatus) (*ent.Payment, error) {
	if order.ConfirmationId != "" && (status.Status != pay.PaymentStatePaid || order.ConfirmationId != status.TransactionID) {
		return nil, fmt.Errorf("provider did not confirm payment: %w", pay.ErrInvalidTransition)
	}
	if status.Status == pay.PaymentStatePending || (status.Status != pay.PaymentStatePaid && order.Status != string(pay.PaymentStatePending)) {
		return order, nil
	}
	cb := pay.ProviderCallback{
		OutTradeNo: order.OutTradeNo, TransactionID: status.TransactionID, Status: status.Status,
		Amount: status.Amount, HasAmount: status.Status == pay.PaymentStatePaid, Currency: status.Currency,
		PaidAt: status.PaidAt, CallbackKey: order.Method + ":query:" + order.OutTradeNo,
	}
	if notice != nil {
		cb.CallbackKey = notice.CallbackKey
		if cb.PaidAt.IsZero() {
			cb.PaidAt = notice.PaidAt
		}
	}
	return s.persistCallback(ctx, provider.Method(), cb, true)
}
