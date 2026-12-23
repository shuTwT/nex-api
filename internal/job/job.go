// Package job registers the built-in scheduled tasks on the schedule
// manager. Tasks themselves call into the service layer.
package job

import (
	"context"
	"errors"
	"log/slog"

	"github.com/shuTwT/nex-api/internal/infra/schedule"
	servicepayment "github.com/shuTwT/nex-api/internal/service/payment"
)

// Dependencies carries the services the built-in jobs invoke.
type Dependencies struct {
	StatsSync       func(context.Context) error
	CreditReconcile func(context.Context) error
	Payments        *servicepayment.Service
	Logger          *slog.Logger
}

// RegisterAll registers the built-in maintenance tasks.
func RegisterAll(manager *schedule.ScheduleManager, deps Dependencies) error {
	if manager == nil {
		return errors.New("job: schedule manager is required")
	}
	logger := deps.Logger
	if logger == nil {
		logger = slog.Default()
	}
	if err := manager.RegisterTask(schedule.TaskKeyCreditReconcile, "核对用户余额、订阅、充值、调用扣费和退款，仅报告差异", deps.CreditReconcile); err != nil {
		return err
	}
	if err := manager.RegisterTask(schedule.TaskKeyStatsSync, "按成功结算记录补齐累计调用次数", deps.StatsSync); err != nil {
		return err
	}
	if err := manager.RegisterTask(schedule.TaskKeyExpirePayments, "核实迟到付款并关闭超时订单", func(ctx context.Context) error {
		if deps.Payments == nil {
			return errors.New("job: payment service is required for payment expiration")
		}
		count, expireErr := deps.Payments.ExpirePendingPayments(ctx)
		if count > 0 {
			logger.Info("expired pending payment orders", slog.Int("count", count))
		}
		return expireErr
	}); err != nil {
		return err
	}
	return nil
}
