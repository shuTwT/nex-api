package model

type MarketplaceAPIResp struct {
	CatalogDocumentation
	ID             string `json:"id"`
	Name           string `json:"name"`
	Description    string `json:"description"`
	Alias          string `json:"alias"`
	Endpoint       string `json:"endpoint"`
	Method         string `json:"method"`
	Pricing        int    `json:"pricing"`
	Category       string `json:"category"`
	IsFree         bool   `json:"isFree"`
	IsActive       bool   `json:"isActive,omitempty"`
	TodayCallCount int64  `json:"todayCallCount"`
	UserCount      int    `json:"userCount"`
	TotalCallCount int64  `json:"totalCallCount"`
	CreatedAt      string `json:"createdAt,omitempty"`
	UpdatedAt      string `json:"updatedAt,omitempty"`
}

type MarketplaceFilter struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Count int    `json:"count"`
}

type MarketplaceAPIStats struct {
	TotalAPIs      int                 `json:"totalApis"`
	FreeAPIs       int                 `json:"freeApis"`
	PaidAPIs       int                 `json:"paidApis"`
	TotalCallCount int64               `json:"totalCallCount"`
	Categories     []MarketplaceFilter `json:"categories"`
}
