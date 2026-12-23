package payment

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/payment"
	pay "github.com/shuTwT/nex-api/internal/infra/pay"
	appRuntime "github.com/shuTwT/nex-api/internal/service/apierror"
)

var errNeedsConfirmation = errors.New("closed payment requires provider confirmation")

func (s *Service) applyCallback(ctx context.Context, method pay.PaymentMethod, callback pay.ProviderCallback) (*ent.Payment, error) {
	order, err := s.persistCallback(ctx, method, callback, false)
	if !errors.Is(err, errNeedsConfirmation) {
		return order, err
	}
	// The first transaction has rolled back. No DB lock is held during network I/O.
	provider, _, err := s.resolveProvider(ctx, method)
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
			if current.TransactionId != "" && current.TransactionId != callback.TransactionID {
				return fmt.Errorf("transaction mismatch: %w", pay.ErrInvalidTransition)
			}
		}
		if state == callback.Status {
			updated = current
			return nil
		}
		if remotePaid && state != pay.PaymentStatePending && !confirmed {
			updated = current
			return errNeedsConfirmation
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
			used, err := tx.Payment.Query().Where(payment.TransactionId(callback.TransactionID), payment.IDNEQ(current.ID), payment.Status(string(pay.PaymentStatePaid)), payment.MethodIn(string(pay.PaymentMethodAlipay), string(pay.PaymentMethodWeChat))).Exist(ctx)
			if err != nil {
				return err
			}
			if used {
				return fmt.Errorf("transaction already applied: %w", pay.ErrInvalidTransition)
			}
		}
		builder := tx.Payment.UpdateOneID(current.ID).Where(payment.CallbackVersionEQ(current.CallbackVersion)).SetStatus(string(callback.Status)).SetCallbackVersion(current.CallbackVersion + 1).SetCallbackProcessedAt(now).SetUpdatedAt(now)
		switch callback.Status {
		case pay.PaymentStatePaid:
			if callback.PaidAt.IsZero() {
				callback.PaidAt = now
			}
			builder.SetTransactionId(callback.TransactionID).SetPaidAt(callback.PaidAt).SetCallbackKey(callback.CallbackKey)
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
	if errors.Is(err, errNeedsConfirmation) {
		return updated, err
	}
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
	var meta struct {
		Gateway string `json:"gateway"`
	}
	if order.Metadata != "" {
		if err := json.Unmarshal([]byte(order.Metadata), &meta); err != nil {
			return nil, err
		}
	}
	_, epay := provider.(*pay.EpayProvider)
	if (meta.Gateway == "epay") != epay || string(provider.Method()) != order.Method {
		return nil, fmt.Errorf("payment gateway changed: %w", pay.ErrProviderUnavailable)
	}
	status, err := provider.Query(ctx, order.OutTradeNo)
	if err != nil {
		return nil, fmt.Errorf("query payment provider: %w", err)
	}
	if notice != nil && (status.Status != pay.PaymentStatePaid || notice.TransactionID != status.TransactionID) {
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
