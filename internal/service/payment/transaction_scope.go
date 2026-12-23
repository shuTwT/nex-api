package payment

import (
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"strings"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/payment"
	pay "github.com/shuTwT/nex-api/internal/infra/pay"
)

// A merchant keeps its namespace across key rotations. Both payment methods
// offered by the same Epay merchant share a single gateway transaction space.
type transactionScope struct{ Gateway, Merchant string }

func orderScope(ctx context.Context, tx *ent.Tx, o *ent.Payment) (transactionScope, error) {
	var route orderRoute
	if o.Metadata != "" {
		if err := json.Unmarshal([]byte(o.Metadata), &route); err != nil {
			return transactionScope{}, err
		}
	}
	scope := transactionScope{Gateway: o.Method}
	if route.Gateway == "epay" {
		scope.Gateway = "epay"
	}
	if route.ProfileID == "" {
		return scope, nil
	}
	profile, err := tx.PaymentProfile.Get(ctx, route.ProfileID)
	if err != nil {
		return scope, err
	}
	var cfg pay.PaymentConfiguration
	if err = json.Unmarshal([]byte(profile.Config), &cfg); err != nil {
		return scope, err
	}
	switch scope.Gateway {
	case "wechat":
		scope.Merchant = cfg.WeChat.MchID
	case "alipay":
		scope.Merchant = fmt.Sprintf("%t:%s", cfg.Alipay.Sandbox, cfg.Alipay.AppID)
	case "epay":
		u, err := url.Parse(strings.TrimSpace(cfg.Epay.APIURL))
		if err != nil || u.Host == "" {
			return scope, pay.ErrProviderUnavailable
		}
		scope.Merchant = strings.ToLower(u.Host) + strings.TrimRight(u.Path, "/") + ":" + cfg.Epay.PID
	}
	return scope, nil
}

// The unique callbackKey covers both notifications and proactive queries.
// Check old rows as well, since legacy keys could be based on the order number.
func transactionKey(ctx context.Context, tx *ent.Tx, current *ent.Payment, id string) (string, error) {
	scope, err := orderScope(ctx, tx, current)
	if err != nil {
		return "", err
	}
	others, err := tx.Payment.Query().Where(payment.TransactionId(id), payment.IDNEQ(current.ID), payment.Status("paid"), payment.MethodIn("alipay", "wechat")).All(ctx)
	if err != nil {
		return "", err
	}
	for _, other := range others {
		prior, err := orderScope(ctx, tx, other)
		if err != nil {
			return "", err
		}
		// For old payments with no merchant snapshot, retain gateway-wide deduplication.
		if prior.Gateway == scope.Gateway && (prior.Merchant == "" || scope.Merchant == "" || prior.Merchant == scope.Merchant) {
			return "", fmt.Errorf("transaction already applied: %w", pay.ErrInvalidTransition)
		}
	}
	key, err := json.Marshal([3]string{scope.Gateway, scope.Merchant, id})
	return string(key), err
}
