package model

type OverviewResp struct {
	Days     []OverviewDay           `json:"days"`
	APIs     []OverviewRank          `json:"apis"`
	Recent   []DashboardActivityResp `json:"recent"`
	Personal *PersonalOverview       `json:"personal,omitempty"`
	Platform *PlatformOverview       `json:"platform,omitempty"`
}
type OverviewDay struct {
	Date         string `json:"date"`
	Calls        int    `json:"calls"`
	Success      int    `json:"success"`
	Credits      int    `json:"credits"`
	RevenueCents int64  `json:"revenueCents"`
}
type OverviewRank struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Value int    `json:"value"`
}
type PersonalOverview struct {
	Balance      int                    `json:"balance"`
	MonthCredits int                    `json:"monthCredits"`
	Subscription *UsageSubscriptionResp `json:"subscription,omitempty"`
}
type PlatformOverview struct {
	Users             int            `json:"users"`
	NewUsers          int            `json:"newUsers"`
	ActiveUsers       int            `json:"activeUsers"`
	MonthRevenueCents int64          `json:"monthRevenueCents"`
	PendingOrders     int            `json:"pendingOrders"`
	PendingTickets    int            `json:"pendingTickets"`
	TopUsers          []OverviewRank `json:"topUsers"`
}
