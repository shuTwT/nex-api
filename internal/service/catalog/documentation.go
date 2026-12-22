package catalog

import (
	"context"
	"fmt"
	"strings"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/apiparameter"
	"github.com/shuTwT/nex-api/ent/apiresponse"
)

func WithDocumentation(q *ent.APIQuery) *ent.APIQuery {
	return q.WithParameters(func(p *ent.ApiParameterQuery) { p.Order(apiparameter.ByPosition(), apiparameter.ByID()) }).
		WithResponses(func(r *ent.ApiResponseQuery) { r.Order(apiresponse.ByPosition(), apiresponse.ByID()) })
}

// An omitted list preserves the existing rows. An explicit [] clears that list.
// All changes, including the parent API and its audit entry, share a transaction.
func replaceFields(ctx context.Context, tx *ent.Tx, id string, params []ParameterDTO, responses []ResponseDTO) error {
	if params != nil {
		if _, err := tx.ApiParameter.Delete().Where(apiparameter.ApiId(id)).Exec(ctx); err != nil {
			return fmt.Errorf("clear parameters: %w", err)
		}
		seen := map[[2]string]bool{}
		for i, p := range params {
			p.Name, p.Type = strings.TrimSpace(p.Name), strings.TrimSpace(p.Type)
			name := p.Name
			switch p.Location {
			case "header":
				name = strings.ToLower(name)
			case "query", "body":
			case "":
				p.Location = "query"
			default:
				return ValidationError("parameters", "请求参数位置必须为 query、header 或 body")
			}
			key := [2]string{p.Location, name}
			if name == "" || p.Type == "" || seen[key] {
				return ValidationError("parameters", "参数名和类型不能为空，同一位置的参数名不能重复")
			}
			seen[key] = true
			if err := tx.ApiParameter.Create().SetApiId(id).SetPosition(i).SetLocation(p.Location).SetName(p.Name).SetType(p.Type).SetRequired(p.Required).SetDescription(p.Description).SetDefaultValue(p.DefaultValue).SetExample(p.Example).Exec(ctx); err != nil {
				return fmt.Errorf("save parameter: %w", err)
			}
		}
	}
	if responses != nil {
		if _, err := tx.ApiResponse.Delete().Where(apiresponse.ApiId(id)).Exec(ctx); err != nil {
			return fmt.Errorf("clear responses: %w", err)
		}
		seen := map[string]bool{}
		for i, r := range responses {
			r.Name, r.Type = strings.TrimSpace(r.Name), strings.TrimSpace(r.Type)
			if r.Name == "" || r.Type == "" || seen[r.Name] {
				return ValidationError("responses", "响应字段名和类型不能为空，字段名不能重复")
			}
			seen[r.Name] = true
			if err := tx.ApiResponse.Create().SetApiId(id).SetPosition(i).SetName(r.Name).SetType(r.Type).SetDescription(r.Description).SetExample(r.Example).Exec(ctx); err != nil {
				return fmt.Errorf("save response: %w", err)
			}
		}
	}
	return nil
}
