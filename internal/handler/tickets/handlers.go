package tickets

import (
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/shuTwT/nex-api/internal/middleware"
	"github.com/shuTwT/nex-api/internal/pkg/utils/httpkit"
	"github.com/shuTwT/nex-api/internal/service/authz"
	"github.com/shuTwT/nex-api/internal/service/tickets"
	"github.com/shuTwT/nex-api/pkg/domain/model"
)

type handler struct{ s *tickets.Service }

func RegisterRoutes(r chi.Router, s *tickets.Service) {
	h := handler{s}
	group := r.With(middleware.RequireUser)
	group.Get("/api/tickets", h.list)
	group.Post("/api/tickets", h.create)
	group.Get("/api/tickets/{id}", h.get)
	group.Post("/api/tickets/{id}/events", h.event)
}
func respond(w http.ResponseWriter, r *http.Request, status int, data any, err error) {
	if err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	httpkit.WriteData(w, status, data)
}

// @Summary List tickets
// @ID tickets_list
// @Tags tickets
// @Produce json
// @Security SessionCookie
// @Param page query int false "Page number"
// @Param search query string false "Subject, requester, reference or ticket number"
// @Param status query string false "Ticket status"
// @Param category query string false "Ticket category"
// @Success 200 {object} main.SwaggerEnvelope{data=model.TicketPage}
// @Router /api/tickets [get]
func (h handler) list(w http.ResponseWriter, r *http.Request) {
	p, err := authz.RequestPrincipal(r.Context())
	if err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	q := r.URL.Query()
	page := 1
	if q.Get("page") != "" {
		page, _ = strconv.Atoi(q.Get("page"))
	}
	data, err := h.s.List(r.Context(), p, tickets.Filter{Page: page, Search: q.Get("search"), Status: q.Get("status"), Category: q.Get("category")})
	respond(w, r, 200, data, err)
}

// @Summary Create ticket
// @ID tickets_create
// @Tags tickets
// @Accept json
// @Produce json
// @Security SessionCookie
// @Param body body model.TicketCreateReq true "Issue details"
// @Success 201 {object} main.SwaggerEnvelope{data=model.TicketResp}
// @Router /api/tickets [post]
func (h handler) create(w http.ResponseWriter, r *http.Request) {
	p, err := authz.RequestPrincipal(r.Context())
	if err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	in, err := httpkit.DecodeJSONValue[model.TicketCreateReq](r)
	if err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	data, err := h.s.Create(r.Context(), p, in)
	respond(w, r, 201, data, err)
}

// @Summary Get ticket with conversation
// @ID tickets_get
// @Tags tickets
// @Produce json
// @Security SessionCookie
// @Param id path int true "Ticket number"
// @Success 200 {object} main.SwaggerEnvelope{data=model.TicketResp}
// @Router /api/tickets/{id} [get]
func (h handler) get(w http.ResponseWriter, r *http.Request) {
	p, err := authz.RequestPrincipal(r.Context())
	if err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	id, _ := strconv.Atoi(chi.URLParam(r, "id"))
	data, err := h.s.Get(r.Context(), p, id)
	respond(w, r, 200, data, err)
}

// @Summary Reply, close or reopen a ticket
// @ID tickets_event
// @Tags tickets
// @Accept json
// @Produce json
// @Security SessionCookie
// @Param id path int true "Ticket number"
// @Param body body model.TicketEventReq true "Action and message"
// @Success 200 {object} main.SwaggerEnvelope{data=model.TicketResp}
// @Router /api/tickets/{id}/events [post]
func (h handler) event(w http.ResponseWriter, r *http.Request) {
	p, err := authz.RequestPrincipal(r.Context())
	if err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	in, err := httpkit.DecodeJSONValue[model.TicketEventReq](r)
	if err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	id, _ := strconv.Atoi(chi.URLParam(r, "id"))
	data, err := h.s.Event(r.Context(), p, id, in)
	respond(w, r, 200, data, err)
}
