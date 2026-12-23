package model

import (
	"time"

	pay "github.com/shuTwT/nex-api/internal/infra/pay"
)

type PaymentPlan struct {
	Title            string `json:"title"`
	TotalCredits     int    `json:"totalCredits"`
	QPSLimit         int    `json:"qpsLimit"`
	ValidityDuration int    `json:"validityDuration"`
	ValidityUnit     string `json:"validityUnit"`
}
type CreditEvent struct {
	Estimated      bool   `json:"estimated,omitempty"`
	SubscriptionID string `json:"subscriptionId,omitempty"`
	ID             string `json:"id"`
	Kind           string `json:"kind"`
	Source         string `json:"source"`
	Reference      string `json:"reference"`
	Credits        int    `json:"credits"`
	At             string `json:"at"`
}
type PaymentResp struct {
	PlanName      string            `json:"planName,omitempty"`
	Credits       int               `json:"credits"`
	PlanSnapshot  *PaymentPlan      `json:"planSnapshot,omitempty"`
	Type          string            `json:"type,omitempty"`
	ID            string            `json:"id"`
	UserID        string            `json:"userId"`
	OutTradeNo    string            `json:"outTradeNo"`
	TransactionID string            `json:"transactionId,omitempty"`
	Method        pay.PaymentMethod `json:"method"`
	Amount        float64           `json:"amount"`
	Currency      string            `json:"currency"`
	Status        pay.PaymentState  `json:"status"`
	QRCodeURL     string            `json:"qrcodeUrl,omitempty"`
	PayURL        string            `json:"payUrl,omitempty"`
	PaidAt        *time.Time        `json:"paidAt,omitempty"`
	ExpiredAt     *time.Time        `json:"expiredAt,omitempty"`
	CancelledAt   *time.Time        `json:"cancelledAt,omitempty"`
	CreatedAt     time.Time         `json:"createdAt"`
}
type PaymentCreateResp struct {
	Success    bool   `json:"success"`
	PaymentID  string `json:"paymentId,omitempty"`
	OutTradeNo string `json:"outTradeNo,omitempty"`
	QRCodeURL  string `json:"qrcodeUrl,omitempty"`
	PayURL     string `json:"payUrl,omitempty"`
}
type PaymentSettingsResp struct {
	CreditPrice   float64 `json:"creditPrice"`
	MinRecharge   float64 `json:"minRecharge"`
	AlipayEnabled bool    `json:"alipayEnabled"`
	WeChatEnabled bool    `json:"wechatEnabled"`
	MockEnabled   bool    `json:"mockEnabled"`
}
type AdvertisementPositionDTO struct {
	Position string         `json:"position"`
	Count    map[string]int `json:"_count"`
}
type AdvertisementStatsResp struct {
	TotalAds      int                        `json:"totalAds"`
	ActiveAds     int                        `json:"activeAds"`
	InactiveAds   int                        `json:"inactiveAds"`
	PositionStats []AdvertisementPositionDTO `json:"positionStats"`
}
type RedemptionBatchResp struct {
	Count   int    `json:"count"`
	BatchID string `json:"batchId"`
}
type RedemptionLookupResp struct {
	Type     string  `json:"type"`
	PlanName *string `json:"planName"`
	Credits  *int    `json:"credits"`
}
type RedemptionResp struct {
	Message string `json:"message"`
	Type    string `json:"type"`
	Credits int    `json:"credits,omitempty"`
}
type DashboardActivityResp struct {
	ID        string `json:"id"`
	APIName   string `json:"apiName"`
	APIAlias  string `json:"apiAlias"`
	Credits   int    `json:"credits"`
	Status    string `json:"status"`
	CreatedAt string `json:"createdAt"`
}
type DashboardTopAPIResp struct {
	Name       string `json:"name"`
	Calls      int64  `json:"calls"`
	Percentage int    `json:"percentage"`
}

// UsageResp separates successful call counts from settled credit totals.
type SubscriptionSummary struct {
	Subscriptions  []UsageSubscriptionResp `json:"subscriptions"`
	QPSLimit       int                     `json:"qpsLimit"`
	GeneralCredits int                     `json:"generalCredits"`
	AccountBalance int                     `json:"accountBalance"`
}

type UsageResp struct {
	CurrentQPS   *int64 `json:"currentQps"`
	LimitedToday *int64 `json:"limitedToday"`
	EffectiveQPS int    `json:"effectiveQps"`
	SubscriptionSummary
	TotalUsage         int           `json:"totalUsage"`
	TotalCreditsSpent  int           `json:"totalCreditsSpent"`
	TodayCredits       int           `json:"todayCredits"`
	Last7DaysCredits   int           `json:"last7DaysCredits"`
	Last30DaysCredits  int           `json:"last30DaysCredits"`
	TodayHourlyCredits []int         `json:"todayHourlyCredits"`
	DailyCredits       []int         `json:"dailyCredits"`
	Dates              []string      `json:"dates"`
	APIs               UsageRankings `json:"apis"`
	Tokens             UsageRankings `json:"tokens"`
}

type UsageSubscriptionResp struct {
	PlanID           string `json:"planId"`
	QPSLimit         int    `json:"qpsLimit"`
	RemainingCredits int    `json:"remainingCredits" validate:"required"`
	ID               string `json:"id"`

	PlanName  string    `json:"planName"`
	Credits   int       `json:"credits"`
	StartDate time.Time `json:"startDate"`
	EndDate   time.Time `json:"endDate"`
	Spent     int       `json:"spent"`
}

type UsageRankings struct {
	Last7Days  []UsageRankingResp `json:"last7Days"`
	Last30Days []UsageRankingResp `json:"last30Days"`
}

type UsageRankingResp struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Credits int    `json:"credits"`
	Calls   int    `json:"calls"`
}

type ReconciliationRun struct {
	ID            string    `json:"id"`
	StartedAt     time.Time `json:"startedAt"`
	DurationMs    int64     `json:"durationMs"`
	Status        string    `json:"status"`
	Discrepancies int       `json:"discrepancies"`
	Details       string    `json:"details"`
}
