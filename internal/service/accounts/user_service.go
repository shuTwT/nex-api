package accounts

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/apiusage"
	"github.com/shuTwT/nex-api/ent/auditlog"
	"github.com/shuTwT/nex-api/ent/creditledger"
	"github.com/shuTwT/nex-api/ent/redemptioncode"
	"github.com/shuTwT/nex-api/ent/session"
	"github.com/shuTwT/nex-api/ent/subscription"
	"github.com/shuTwT/nex-api/ent/user"
	"github.com/shuTwT/nex-api/internal/service/apierror"
	"github.com/shuTwT/nex-api/internal/service/auth"
	"github.com/shuTwT/nex-api/internal/service/credits"
	"github.com/shuTwT/nex-api/internal/service/settings"
)

type UserService struct {
	client *ent.Client
	audit  *AuditService
	now    func() time.Time
}

func NewUserService(client *ent.Client, audit ...*AuditService) (*UserService, error) {
	if client == nil {
		return nil, errors.New("accounts: ent client is nil")
	}
	var recorder *AuditService
	if len(audit) > 0 {
		recorder = audit[0]
	}
	return &UserService{client: client, audit: recorder, now: time.Now}, nil
}

func (s *UserService) Create(ctx context.Context, request UserCreateRequest, metadata AuditMetadata) (UserView, error) {
	if err := validateUserCreate(request); err != nil {
		return UserView{}, err
	}
	role := request.Role
	if role == "" {
		role = "user"
	}
	initial := 0
	if request.Credits == nil {
		ops, e := settings.ReadOperations(ctx, s.client)
		if e != nil {
			return UserView{}, e
		}
		initial = ops.Credits
	} else {
		if *request.Credits < 0 {
			return UserView{}, ErrInvalidRequest
		}
		initial = *request.Credits
	}
	hash, err := auth.HashPassword(request.Password)
	if err != nil {
		return UserView{}, fmt.Errorf("hash user password: %w", err)
	}
	existing, err := s.client.User.Query().Where(user.Or(user.EmailEQ(request.Email), user.UsernameEQ(request.Username))).Exist(ctx)
	if err != nil {
		return UserView{}, fmt.Errorf("check user uniqueness: %w", err)
	}
	if existing {
		return UserView{}, fmt.Errorf("user email or username: %w", ErrConflict)
	}
	tx, err := s.client.Tx(ctx)
	if err != nil {
		return UserView{}, err
	}
	defer tx.Rollback()
	created, err := tx.User.Create().SetEmail(request.Email).SetUsername(request.Username).
		SetPassword(hash).SetRole(role).SetCredits(initial).Save(ctx)
	if err != nil {
		if ent.IsConstraintError(err) {
			return UserView{}, fmt.Errorf("create user: %w", ErrConflict)
		}
		return UserView{}, fmt.Errorf("create user: %w", err)
	}
	if err = credits.InitialBalance(ctx, tx, created); err != nil {
		return UserView{}, err
	}
	if s.audit != nil {
		audit, _ := NewAuditService(tx.Client())
		if err = audit.Record(ctx, AuditEntry{UserID: created.ID, Action: "user.create", Resource: "user", Details: created.ID, IPAddress: metadata.IP, UserAgent: metadata.UserAgent, Metadata: metadata.Metadata}); err != nil {
			return UserView{}, err
		}
	}
	if err = tx.Commit(); err != nil {
		return UserView{}, err
	}
	return userView(created), nil
}

func (s *UserService) Get(ctx context.Context, id string) (UserView, error) {
	if strings.TrimSpace(id) == "" {
		return UserView{}, fmt.Errorf("get user: %w", ErrNotFound)
	}
	entity, err := s.client.User.Query().Where(user.IDEQ(id)).
		WithSubscriptions(func(q *ent.SubscriptionQuery) { q.Where(subscription.IsActive(true)) }).
		WithApiUsage(func(q *ent.ApiUsageQuery) { q.Order(ent.Desc(apiusage.FieldCreatedAt)).Limit(10).WithAPI() }).Only(ctx)
	if err != nil {
		if ent.IsNotFound(err) {
			return UserView{}, fmt.Errorf("get user: %w", ErrNotFound)
		}
		return UserView{}, fmt.Errorf("get user: %w", err)
	}
	return userView(entity), nil
}

func (s *UserService) Update(ctx context.Context, id string, request UserUpdateRequest, metadata AuditMetadata) (UserView, error) {
	if id == "" {
		return UserView{}, fmt.Errorf("update user: %w", ErrNotFound)
	}
	if request.Email != nil && strings.TrimSpace(*request.Email) == "" || request.Username != nil && strings.TrimSpace(*request.Username) == "" {
		return UserView{}, fmt.Errorf("update user: %w", ErrInvalidRequest)
	}
	tx, err := s.client.Tx(ctx)
	if err != nil {
		return UserView{}, err
	}
	defer tx.Rollback()
	query := tx.User.UpdateOneID(id)
	if request.Disabled != nil {
		if *request.Disabled && id == metadata.ActorID {
			return UserView{}, ErrInvalidRequest
		}
		query.SetDisabled(*request.Disabled)
	}
	if request.Email != nil {
		query.SetEmail(strings.TrimSpace(strings.ToLower(*request.Email)))
	}
	if request.Username != nil {
		query.SetUsername(strings.TrimSpace(*request.Username))
	}
	if request.Role != nil {
		if *request.Role != "user" && *request.Role != "admin" {
			return UserView{}, fmt.Errorf("update user role: %w", ErrInvalidRequest)
		}
		query.SetRole(*request.Role)
	}
	if (request.Credits == nil) != (request.ExpectedCredits == nil) {
		return UserView{}, apierror.NewValidationError(apierror.FieldError{Field: "expectedCredits", Reason: "credits and expectedCredits must be provided together"})
	}
	if request.Credits != nil {
		if *request.Credits < 0 {
			return UserView{}, ErrInvalidRequest
		}
		query.Where(user.CreditsEQ(*request.ExpectedCredits)).SetCredits(*request.Credits)
	}
	updated, err := query.Save(ctx)
	if err != nil {
		if ent.IsNotFound(err) {
			if request.Credits != nil {
				exists, lookupErr := tx.User.Query().Where(user.ID(id)).Exist(ctx)
				if lookupErr != nil {
					return UserView{}, lookupErr
				}
				if exists {
					return UserView{}, apierror.NewError(apierror.KindConflict, "credits_changed", "通用积分已变动，请刷新用户列表后重新调整", ErrConflict)
				}
			}
			return UserView{}, fmt.Errorf("update user: %w", ErrNotFound)
		}
		if ent.IsConstraintError(err) {
			return UserView{}, fmt.Errorf("update user: %w", ErrConflict)
		}
		return UserView{}, fmt.Errorf("update user: %w", err)
	}
	if request.Disabled != nil && *request.Disabled {
		if _, err = tx.Session.Delete().Where(session.UserId(id)).Exec(ctx); err != nil {
			return UserView{}, err
		}
	}
	audit, _ := NewAuditService(tx.Client())
	if request.Credits != nil && *request.Credits != *request.ExpectedCredits {
		delta := *request.Credits - *request.ExpectedCredits
		log, err := audit.createEntry(ctx, AuditEntry{UserID: id, Action: "credits.adjust", Resource: "user", Details: fmt.Sprint(delta), Metadata: metadata.ActorID})
		if err != nil {
			return UserView{}, err
		}
		if err = credits.General(ctx, tx, id, credits.Adjustment, log.ID, delta, log.CreatedAt); err != nil {
			return UserView{}, err
		}
	}
	if err := audit.Record(ctx, AuditEntry{UserID: metadata.ActorID, Action: "user.update", Resource: "user", Details: id, IPAddress: metadata.IP, UserAgent: metadata.UserAgent, Metadata: metadata.Metadata}); err != nil {
		return UserView{}, err
	}
	if err = tx.Commit(); err != nil {
		return UserView{}, err
	}
	return s.Get(ctx, updated.ID)
}

func (s *UserService) Delete(ctx context.Context, id string, metadata AuditMetadata) error {
	if id == metadata.ActorID || metadata.ActorID == "" {
		return ErrInvalidRequest
	}
	tx, err := s.client.Tx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	conflict := apierror.NewError(apierror.KindConflict, "user_has_history", "该用户已有业务记录，请停用账户并保留历史", ErrConflict)
	used, err := tx.RedemptionCode.Query().Where(redemptioncode.UsedBy(id)).Exist(ctx)
	if err != nil {
		return err
	}
	if used {
		return conflict
	}
	history, err := tx.User.Query().Where(user.ID(id), user.Or(user.HasTickets(), user.HasPayments(), user.HasSubscriptions(), user.HasApiUsage(), user.HasAuditLogsWith(auditlog.Action("credits.adjust")))).Exist(ctx)
	if err != nil {
		return err
	}
	if history {
		return conflict
	}
	// An unused account may have only its signup or migration balance.
	if _, err = tx.CreditLedger.Delete().Where(creditledger.UserId(id), creditledger.KindIn(credits.Initial, credits.Opening)).Exec(ctx); err != nil {
		return err
	}
	if err := tx.User.DeleteOneID(id).Exec(ctx); err != nil {
		if ent.IsConstraintError(err) {
			return conflict
		}
		if ent.IsNotFound(err) {
			return fmt.Errorf("delete user: %w", ErrNotFound)
		}
		return fmt.Errorf("delete user: %w", err)
	}
	audit, _ := NewAuditService(tx.Client())
	if err = audit.Record(ctx, AuditEntry{UserID: metadata.ActorID, Action: "user.delete", Resource: "user", Details: id, IPAddress: metadata.IP, UserAgent: metadata.UserAgent, Metadata: metadata.Metadata}); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *UserService) List(ctx context.Context, filter UserListFilter, page PageRequest) ([]UserView, PageInfo, error) {
	page = page.normalized()
	query := s.client.User.Query()
	if filter.Role != "" && filter.Role != "all" {
		query.Where(user.RoleEQ(filter.Role))
	}
	if search := strings.TrimSpace(filter.Search); search != "" {
		query.Where(user.Or(user.UsernameContains(search), user.EmailContains(search)))
	}
	total, err := query.Count(ctx)
	if err != nil {
		return nil, PageInfo{}, fmt.Errorf("count users: %w", err)
	}
	entities, err := query.WithSubscriptions(func(q *ent.SubscriptionQuery) { q.Where(subscription.IsActive(true)) }).Order(ent.Desc(user.FieldCreatedAt)).Offset((page.Page - 1) * page.Size).Limit(page.Size).All(ctx)
	if err != nil {
		return nil, PageInfo{}, fmt.Errorf("list users: %w", err)
	}
	views := make([]UserView, len(entities))
	for i, entity := range entities {
		views[i] = userView(entity)
	}
	return views, pageInfo(page, total), nil
}

func (s *UserService) Stats(ctx context.Context) (UserStats, error) {
	now := s.now().UTC()
	month := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)
	activeSince := now.Add(-30 * 24 * time.Hour)
	total, err := s.client.User.Query().Count(ctx)
	if err != nil {
		return UserStats{}, fmt.Errorf("count users: %w", err)
	}
	active, err := s.client.User.Query().Where(user.HasApiUsageWith(apiusage.CreatedAtGTE(activeSince))).Count(ctx)
	if err != nil {
		return UserStats{}, fmt.Errorf("count active users: %w", err)
	}
	admins, err := s.client.User.Query().Where(user.RoleEQ("admin")).Count(ctx)
	if err != nil {
		return UserStats{}, fmt.Errorf("count admin users: %w", err)
	}
	newUsers, err := s.client.User.Query().Where(user.CreatedAtGTE(month)).Count(ctx)
	if err != nil {
		return UserStats{}, fmt.Errorf("count new users: %w", err)
	}
	return UserStats{TotalUsers: total, ActiveUsers: active, AdminUsers: admins, NewUsersThisMonth: newUsers}, nil
}

func validateUserCreate(request UserCreateRequest) error {
	if !strings.Contains(request.Email, "@") || strings.TrimSpace(request.Username) == "" || len(request.Username) < 3 || len(request.Username) > 20 || len(request.Password) < 8 || len(request.Password) > 100 {
		return fmt.Errorf("create user: %w", ErrInvalidRequest)
	}
	if request.Role != "" && request.Role != "user" && request.Role != "admin" {
		return fmt.Errorf("create user role: %w", ErrInvalidRequest)
	}
	return nil
}

func userView(entity *ent.User) UserView {
	view := UserView{Disabled: entity.Disabled, ID: entity.ID, Name: entity.Name, Email: entity.Email, Username: entity.Username, Role: entity.Role, Credits: entity.Credits, CreatedAt: entity.CreatedAt, UpdatedAt: entity.UpdatedAt}
	b := credits.Evaluate(entity.Edges.Subscriptions, time.Now())
	view.AccountBalance = entity.Credits + b.Remaining
	for _, item := range b.Subscriptions {
		view.Subscriptions = append(view.Subscriptions, SubscriptionView{ID: item.ID, PlanName: item.PlanName, Credits: item.Credits, RemainingCredits: item.RemainingCredits, Price: item.Price, StartDate: item.StartDate, EndDate: item.EndDate, IsActive: item.IsActive})
	}
	if entity.Edges.ApiUsage != nil {
		view.APIUsage = make([]UsageView, len(entity.Edges.ApiUsage))
		for i, item := range entity.Edges.ApiUsage {
			view.APIUsage[i] = UsageView{ID: item.ID, Credits: item.Credits, Status: item.Status, CreatedAt: item.CreatedAt}
			if item.Edges.API != nil {
				view.APIUsage[i].API = &APIView{Name: item.Edges.API.Name, Endpoint: item.Edges.API.Endpoint}
			}
		}
	}
	return view
}
