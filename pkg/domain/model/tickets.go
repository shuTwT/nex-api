package model

import "time"

type TicketCreateReq struct {
	Subject   string `json:"subject"`
	Category  string `json:"category"`
	Reference string `json:"reference"`
	Body      string `json:"body"`
}
type TicketEventReq struct {
	Action string `json:"action"`
	Body   string `json:"body"`
}
type TicketEvent struct {
	ID        int       `json:"id"`
	Staff     bool      `json:"staff"`
	Action    string    `json:"action"`
	Body      string    `json:"body"`
	CreatedAt time.Time `json:"createdAt"`
}
type TicketResp struct {
	ID        int           `json:"id"`
	Subject   string        `json:"subject"`
	Category  string        `json:"category"`
	Reference string        `json:"reference"`
	Status    string        `json:"status"`
	Owner     string        `json:"owner"`
	CreatedAt time.Time     `json:"createdAt"`
	UpdatedAt time.Time     `json:"updatedAt"`
	Messages  []TicketEvent `json:"messages,omitempty"`
}
type TicketPage struct {
	List   []TicketResp   `json:"list"`
	Total  int            `json:"total"`
	Counts map[string]int `json:"counts"`
}
