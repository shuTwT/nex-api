package payment

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/url"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/payment"
	"github.com/shuTwT/nex-api/ent/paymentprofile"
	pay "github.com/shuTwT/nex-api/internal/infra/pay"
)

// Store only the selected provider's credentials. Neither the settings API nor
// the order metadata exposes historical keys. Identical profiles share a row.
func (s *Service) saveProfile(ctx context.Context, method pay.PaymentMethod, c pay.PaymentConfiguration) (string, error) {
	var selected pay.PaymentConfiguration
	switch {
	case epayActive(c):
		selected.Epay = c.Epay
	case method == pay.PaymentMethodAlipay:
		selected.Alipay = c.Alipay
		selected.AlipayEnabled = true
	case method == pay.PaymentMethodWeChat:
		selected.WeChat = c.WeChat
		selected.WeChatEnabled = true
	default:
		return "", pay.ErrProviderUnavailable
	}
	data, err := json.Marshal(selected)
	if err != nil {
		return "", err
	}
	id := fmt.Sprintf("%s-%x", method, sha256.Sum256(data))
	exists, err := s.client.PaymentProfile.Query().Where(paymentprofile.ID(id)).Exist(ctx)
	if err != nil {
		return "", err
	}
	if !exists {
		err = s.client.PaymentProfile.Create().SetID(id).SetMethod(string(method)).SetConfig(string(data)).Exec(ctx)
		if err != nil && !ent.IsConstraintError(err) {
			return "", err
		}
	}
	return id, nil
}

func (s *Service) newOrderProvider(ctx context.Context, method pay.PaymentMethod) (pay.Provider, string, string, error) {
	if !remoteMethod(method) || s.providers != nil {
		p, notify, err := s.resolveProvider(ctx, method)
		return p, notify, "", err
	}
	c, err := s.loadConfiguration(ctx)
	if err != nil {
		return nil, "", "", err
	}
	p, notify, err := s.configuredProvider(method, c)
	if err != nil {
		return nil, "", "", err
	}
	id, err := s.saveProfile(ctx, method, c)
	return p, notify, id, err
}

type orderRoute struct {
	Gateway   string `json:"gateway"`
	ProfileID string `json:"profileId"`
}

func (s *Service) orderProvider(ctx context.Context, order *ent.Payment) (pay.Provider, error) {
	method := pay.PaymentMethod(order.Method)
	if s.providers != nil || !remoteMethod(method) {
		p, _, err := s.resolveProvider(ctx, method)
		return p, err
	}
	var route orderRoute
	if order.Metadata != "" {
		if err := json.Unmarshal([]byte(order.Metadata), &route); err != nil {
			return nil, err
		}
	}
	var c pay.PaymentConfiguration
	if route.ProfileID != "" {
		profile, err := s.client.PaymentProfile.Get(ctx, route.ProfileID)
		if err != nil {
			return nil, err
		}
		if profile.Method != order.Method {
			return nil, pay.ErrProviderUnavailable
		}
		if err := json.Unmarshal([]byte(profile.Config), &c); err != nil {
			return nil, err
		}
	} else {
		// Pre-version orders retain their gateway even after the enable flags change.
		var err error
		c, err = s.loadConfiguration(ctx)
		if err != nil {
			return nil, err
		}
		c.Epay.Enabled = route.Gateway == "epay"
		c.WeChatEnabled = true
		c.AlipayEnabled = true
	}
	if epayActive(c) != (route.Gateway == "epay") {
		return nil, pay.ErrProviderUnavailable
	}
	p, _, err := s.configuredProvider(method, c)
	return p, err
}

func (s *Service) verifyOrderCallback(ctx context.Context, method pay.PaymentMethod, request pay.ProviderCallbackRequest) (pay.ProviderCallback, error) {
	if s.providers != nil || !remoteMethod(method) {
		p, _, err := s.resolveProvider(ctx, method)
		if err != nil {
			return pay.ProviderCallback{}, err
		}
		return p.VerifyCallback(ctx, request)
	}
	// A form order number is only a routing hint. Always verify against the
	// pinned profile and check the authenticated order number before settlement.
	ref := url.Values(request.Form).Get("out_trade_no")
	if ref == "" && method == pay.PaymentMethodWeChat {
		return s.verifyWechatNotification(ctx, request)
	}
	if ref == "" {
		return pay.ProviderCallback{}, pay.ErrInvalidSignature
	}
	order, err := s.client.Payment.Query().Where(payment.OutTradeNo(ref), payment.Method(string(method))).Only(ctx)
	if err != nil {
		return pay.ProviderCallback{}, err
	}
	p, err := s.orderProvider(ctx, order)
	if err != nil {
		return pay.ProviderCallback{}, err
	}
	cb, err := p.VerifyCallback(ctx, request)
	if err != nil {
		return pay.ProviderCallback{}, err
	}
	if cb.OutTradeNo != ref {
		return pay.ProviderCallback{}, pay.ErrInvalidSignature
	}
	return cb, nil
}

// Direct WeChat notifications encrypt the order number. Try the current
// merchant first, then only retained direct WeChat profiles. Recheck the
// decrypted order with its own configuration before accepting the callback.
func (s *Service) verifyWechatNotification(ctx context.Context, req pay.ProviderCallbackRequest) (pay.ProviderCallback, error) {
	c, err := s.loadConfiguration(ctx)
	if err != nil {
		return pay.ProviderCallback{}, err
	}
	cb, err := pay.NewWeChatProvider(c.WeChat, nil).VerifyCallback(ctx, req)
	if err != nil {
		profiles, e := s.client.PaymentProfile.Query().Where(paymentprofile.Method("wechat")).All(ctx)
		if e != nil {
			return pay.ProviderCallback{}, e
		}
		for _, profile := range profiles {
			var old pay.PaymentConfiguration
			if json.Unmarshal([]byte(profile.Config), &old) != nil || !old.WeChatEnabled {
				continue
			}
			cb, err = pay.NewWeChatProvider(old.WeChat, nil).VerifyCallback(ctx, req)
			if err == nil {
				break
			}
		}
		if err != nil {
			return pay.ProviderCallback{}, err
		}
	}
	order, err := s.client.Payment.Query().Where(payment.OutTradeNo(cb.OutTradeNo), payment.Method("wechat")).Only(ctx)
	if err != nil {
		return pay.ProviderCallback{}, err
	}
	provider, err := s.orderProvider(ctx, order)
	if err != nil {
		return pay.ProviderCallback{}, err
	}
	if _, ok := provider.(*pay.WeChatProvider); !ok {
		return pay.ProviderCallback{}, pay.ErrInvalidSignature
	}
	return provider.VerifyCallback(ctx, req)
}

// FreezeLegacyProfiles runs before the first configuration change after an
// upgrade. Older orders can only be pinned to their last known credentials.
func FreezeLegacyProfiles(ctx context.Context, tx *ent.Tx) error {
	db := tx.Client()
	orders, err := db.Payment.Query().Where(payment.MethodIn("wechat", "alipay"), payment.StatusNEQ("paid"), payment.Not(payment.MetadataContains(`"profileId"`))).Select(payment.FieldID, payment.FieldMethod, payment.FieldMetadata).All(ctx)
	if err != nil || len(orders) == 0 {
		return err
	}
	s := &Service{client: db}
	c, err := s.loadConfiguration(ctx)
	if err != nil {
		return err
	}
	ids := map[string]string{}
	for _, order := range orders {
		var meta map[string]json.RawMessage
		if json.Unmarshal([]byte(order.Metadata), &meta) != nil || meta == nil {
			continue
		}
		method := pay.PaymentMethod(order.Method)
		c.Epay.Enabled = string(meta["gateway"]) == `"epay"`
		if c.Epay.Enabled && !pay.EpayConfigured(c.Epay) {
			continue
		}
		if !c.Epay.Enabled && ((method == pay.PaymentMethodAlipay && !pay.AlipayConfigured(c.Alipay)) || (method == pay.PaymentMethodWeChat && !pay.WechatConfigured(c.WeChat))) {
			continue
		}
		key := order.Method + ":" + string(meta["gateway"])
		if ids[key] == "" {
			ids[key], err = s.saveProfile(ctx, method, c)
			if err != nil {
				return err
			}
		}
		meta["profileId"], _ = json.Marshal(ids[key])
		data, err := json.Marshal(meta)
		if err != nil {
			return err
		}
		if err := db.Payment.UpdateOneID(order.ID).SetMetadata(string(data)).Exec(ctx); err != nil {
			return err
		}
	}
	return nil
}
