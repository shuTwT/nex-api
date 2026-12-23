package tickets

import (
	"context"
	"strconv"
	"strings"
	"unicode/utf8"

	"entgo.io/ent/dialect/sql"
	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/ticket"
	"github.com/shuTwT/nex-api/ent/ticketmessage"
	"github.com/shuTwT/nex-api/ent/user"
	"github.com/shuTwT/nex-api/internal/service/apierror"
	"github.com/shuTwT/nex-api/internal/service/authz"
	"github.com/shuTwT/nex-api/pkg/domain/model"
)

type Service struct{ db *ent.Client }

func NewService(db *ent.Client) *Service { return &Service{db: db} }

const (
	pending  = "pending"
	answered = "answered"
	closed   = "closed"
)

func validCategory(value string) bool {
	switch value {
	case "api", "billing", "subscription", "account", "other":
		return true
	}
	return false
}
func validBody(text string) bool { return text != "" && utf8.RuneCountInString(text) <= 4000 }
func visible(db *ent.Client, p authz.Principal) *ent.TicketQuery {
	q := db.Ticket.Query()
	if p.Role != "admin" {
		q.Where(ticket.UserId(p.UserID))
	}
	return q
}
func owner(q *ent.UserQuery) { q.Select(user.FieldID, user.FieldUsername) }
func view(t *ent.Ticket) model.TicketResp {
	v := model.TicketResp{ID: t.ID, Subject: t.Subject, Category: t.Category, Reference: t.Reference, Status: t.Status, Owner: t.Edges.Owner.Username, CreatedAt: t.CreatedAt, UpdatedAt: t.UpdatedAt}
	for _, m := range t.Edges.Messages {
		v.Messages = append(v.Messages, model.TicketEvent{ID: m.ID, Action: m.Action, Body: m.Body, Staff: m.Staff, CreatedAt: m.CreatedAt})
	}
	return v
}

type Filter struct {
	Search, Category, Status string
	Page                     int
}

func (s *Service) List(ctx context.Context, p authz.Principal, f Filter) (model.TicketPage, error) {
	result := model.TicketPage{List: []model.TicketResp{}, Counts: map[string]int{pending: 0, answered: 0, closed: 0}}
	if _, ok := result.Counts[f.Status]; (!ok && f.Status != "") || (f.Category != "" && !validCategory(f.Category)) || f.Page < 1 || f.Page > 1000000 {
		return result, apierror.ErrValidation
	}
	q := visible(s.db, p)
	if f.Category != "" {
		q.Where(ticket.Category(f.Category))
	}
	if term := strings.TrimSpace(f.Search); term != "" {
		id, _ := strconv.Atoi(strings.TrimPrefix(term, "#"))
		q.Where(ticket.Or(ticket.ID(id), ticket.SubjectContainsFold(term), ticket.ReferenceContainsFold(term), ticket.HasOwnerWith(user.UsernameContainsFold(term))))
	}
	var counts []struct {
		Status string
		Count  int
	}
	if err := q.Clone().GroupBy(ticket.FieldStatus).Aggregate(ent.Count()).Scan(ctx, &counts); err != nil {
		return result, err
	}
	for _, row := range counts {
		result.Counts[row.Status] = row.Count
		result.Total += row.Count
	}
	if f.Status != "" {
		q.Where(ticket.Status(f.Status))
		result.Total = result.Counts[f.Status]
	}
	rows, err := q.WithOwner(owner).Order(ticket.ByUpdatedAt(sql.OrderDesc()), ticket.ByID(sql.OrderDesc())).Offset((f.Page - 1) * 10).Limit(10).All(ctx)
	if err != nil {
		return result, err
	}
	for _, t := range rows {
		result.List = append(result.List, view(t))
	}
	return result, nil
}
func detail(ctx context.Context, db *ent.Client, p authz.Principal, id int) (model.TicketResp, error) {
	t, err := visible(db, p).Where(ticket.ID(id)).WithOwner(owner).WithMessages(func(q *ent.TicketMessageQuery) { q.Order(ticketmessage.ByID()) }).Only(ctx)
	if ent.IsNotFound(err) {
		return model.TicketResp{}, apierror.ErrNotFound
	}
	if err != nil {
		return model.TicketResp{}, err
	}
	return view(t), nil
}
func (s *Service) Get(ctx context.Context, p authz.Principal, id int) (model.TicketResp, error) {
	return detail(ctx, s.db, p, id)
}

// A state change and its timeline entry must commit together.
func (s *Service) write(ctx context.Context, p authz.Principal, action, body string, change func(*ent.Client) (*ent.Ticket, error)) (model.TicketResp, error) {
	var empty model.TicketResp
	tx, err := s.db.Tx(ctx)
	if err != nil {
		return empty, err
	}
	defer tx.Rollback()
	db := tx.Client()
	t, err := change(db)
	if ent.IsNotFound(err) {
		return empty, apierror.ErrNotFound
	}
	if err != nil {
		return empty, err
	}
	staff := p.Role == "admin" && t.UserId != p.UserID
	err = db.TicketMessage.Create().SetTicketId(t.ID).SetAuthorId(p.UserID).SetStaff(staff).SetAction(action).SetBody(body).Exec(ctx)
	if err != nil {
		return empty, err
	}
	result, err := detail(ctx, db, p, t.ID)
	if err != nil {
		return empty, err
	}
	return result, tx.Commit()
}
func (s *Service) Create(ctx context.Context, p authz.Principal, in model.TicketCreateReq) (model.TicketResp, error) {
	subject, ref, body := strings.TrimSpace(in.Subject), strings.TrimSpace(in.Reference), strings.TrimSpace(in.Body)
	if subject == "" || utf8.RuneCountInString(subject) > 100 || utf8.RuneCountInString(ref) > 80 || !validCategory(in.Category) || !validBody(body) {
		return model.TicketResp{}, apierror.ErrValidation
	}
	return s.write(ctx, p, "create", body, func(db *ent.Client) (*ent.Ticket, error) {
		return db.Ticket.Create().SetUserId(p.UserID).SetStatus(pending).SetSubject(subject).SetReference(ref).SetCategory(in.Category).Save(ctx)
	})
}
func (s *Service) Event(ctx context.Context, p authz.Principal, id int, in model.TicketEventReq) (model.TicketResp, error) {
	body := strings.TrimSpace(in.Body)
	if (in.Action == "reply" && !validBody(body)) || (in.Action != "reply" && body != "") {
		return model.TicketResp{}, apierror.ErrValidation
	}
	return s.write(ctx, p, in.Action, body, func(db *ent.Client) (*ent.Ticket, error) {
		t, err := visible(db, p).Where(ticket.ID(id)).Only(ctx)
		if err != nil {
			return nil, err
		}
		next := pending
		switch in.Action {
		case "close":
			next = closed
		case "reopen":
		case "reply":
			if p.Role == "admin" && p.UserID != t.UserId {
				next = answered
			}
		default:
			return nil, apierror.ErrValidation
		}
		if (t.Status == closed) != (in.Action == "reopen") {
			return nil, apierror.NewError(apierror.KindConflict, "ticket_state", "工单状态已变化，请刷新后重试", apierror.ErrConflict)
		}
		return db.Ticket.UpdateOne(t).Where(ticket.Status(t.Status)).SetStatus(next).Save(ctx)
	})
}
