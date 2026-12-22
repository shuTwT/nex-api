package catalog

import (
	"context"
	"strings"

	"github.com/shuTwT/nex-api/ent/api"
)

// GatewayAPI is the minimal API definition required by the request gateway.
// It prevents HTTP handlers from receiving Ent entities.
type GatewayAPI struct {
	ID         string
	Name       string
	Endpoint   string
	Method     string
	Pricing    int
	PreScript  string
	PostScript string
	IsActive   bool
}

func (s *APIService) GatewayAPI(ctx context.Context, identifier string) (GatewayAPI, error) {
	if strings.TrimSpace(identifier) == "" {
		return GatewayAPI{}, ValidationError("id", "required")
	}
	entity, err := s.db.Api.Query().Where(api.Or(api.ID(identifier), api.Alias(identifier))).Only(ctx)
	if err != nil {
		return GatewayAPI{}, ClassifyNotFound(err, "API")
	}
	return GatewayAPI{ID: entity.ID, Name: entity.Name, Endpoint: entity.Endpoint, Method: entity.Method, Pricing: entity.Pricing, PreScript: entity.PreScript, PostScript: entity.PostScript, IsActive: entity.IsActive}, nil
}
