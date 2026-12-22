package catalog

import (
	"context"
	"errors"
	"strings"
	"testing"

	_ "github.com/mattn/go-sqlite3"
	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/enttest"
	"github.com/shuTwT/nex-api/internal/service/apierror"
)

func TestCatalogValidation_rejectsInvalidIdentifiersAndMethods(t *testing.T) {
	for _, test := range []struct {
		name string
		call func() error
	}{
		{"alias", func() error { return validateAlias("1bad") }}, {"method", func() error { return validateMethod("TRACE") }},
	} {
		t.Run(test.name, func(t *testing.T) {
			err := test.call()
			if err == nil || !strings.Contains(err.Error(), "validation") {
				t.Fatalf("error = %v", err)
			}
		})
	}
}

func TestCatalogServices_CRUDStatsToggleAndAudit(t *testing.T) {
	client := newCatalogClient(t)
	apis, _ := NewAPIService(client)
	categories, _ := NewCategoryService(client)
	ctx := context.Background()
	category, err := categories.Create(ctx, CategoryInput{Name: "Tools", Description: "utility"})
	if err != nil {
		t.Fatal(err)
	}
	item, err := apis.Create(ctx, APIInput{Name: "Weather", Alias: "weather", Description: "forecast", Endpoint: "/weather", Method: "get", CategoryID: category.ID, IsActive: true})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := apis.Create(ctx, APIInput{Name: "Duplicate", Alias: "weather", Endpoint: "/other", Method: "GET", CategoryID: category.ID, IsActive: true}); err == nil || !errors.Is(err, apierror.ErrConflict) {
		t.Fatalf("duplicate API error = %v", err)
	}
	if _, err := categories.Create(ctx, CategoryInput{Name: "Tools"}); err == nil || !errors.Is(err, apierror.ErrConflict) {
		t.Fatalf("duplicate category error = %v", err)
	}
	result, err := apis.List(ctx, APIListOptions{Page: 1, Limit: 10})
	if err != nil || result.Total != 1 || len(result.Items) != 1 {
		t.Fatalf("list = %+v, %v", result, err)
	}
	updated, err := apis.Update(ctx, item.ID, APIUpdateInput{Description: stringPtr("updated")})
	if err != nil || updated.Description != "updated" {
		t.Fatalf("updated = %+v, %v", updated, err)
	}
	updated, err = apis.Toggle(ctx, item.ID)
	if err != nil || updated.IsActive {
		t.Fatalf("toggle = %+v, %v", updated, err)
	}
	stats, err := apis.Stats(ctx)
	if err != nil || stats.TotalAPIs != 1 || stats.InactiveAPIs != 1 || stats.CategoriesCount != 1 {
		t.Fatalf("stats = %+v, %v", stats, err)
	}
	audits, err := client.AuditLog.Query().Count(ctx)
	if err != nil || audits < 4 {
		t.Fatalf("audits = %d, %v", audits, err)
	}
}

func TestCatalogDeletes_returnConflictForLegacyDependents(t *testing.T) {
	client := newCatalogClient(t)
	apis, _ := NewAPIService(client)
	categories, _ := NewCategoryService(client)
	ctx := context.Background()
	category, err := categories.Create(ctx, CategoryInput{Name: "Tools"})
	if err != nil {
		t.Fatal(err)
	}
	item, err := apis.Create(ctx, APIInput{Name: "Weather", Alias: "weather", Endpoint: "/weather", Method: "GET", CategoryID: category.ID, IsActive: true})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := client.ApiParameter.Create().SetID("param-1").SetApiId(item.ID).SetName("city").SetType("string").SetRequired(true).SetDescription("").Save(ctx); err != nil {
		t.Fatal(err)
	}
	if _, err := client.User.Create().SetID("user-1").SetEmail("user@example.com").SetUsername("user").SetPassword("redacted").SetRole("user").SetCredits(0).Save(ctx); err != nil {
		t.Fatal(err)
	}
	client.ApiUsage.Create().SetApiId(item.ID).SetUserId("user-1").SetCredits(0).SetStatus("success").SaveX(ctx)
	for name, err := range map[string]error{"api": apis.Delete(ctx, item.ID), "category": categories.Delete(ctx, category.ID)} {
		if err == nil || !errors.Is(err, apierror.ErrConflict) {
			t.Errorf("%s delete error = %v", name, err)
		}
	}
}

func newCatalogClient(t *testing.T) *ent.Client {
	t.Helper()
	client := enttest.Open(t, "sqlite3", "file:"+t.TempDir()+"/catalog.db?_fk=1")
	t.Cleanup(func() { _ = client.Close() })
	return client
}
func stringPtr(value string) *string { return &value }

func TestDocumentationRoundTripAndFiltering(t *testing.T) {
	ctx := t.Context()
	db := newCatalogClient(t)
	service, _ := NewAPIService(db)
	category := db.ApiCategory.Create().SetName("Tools").SetDescription("").SaveX(ctx)
	created, err := service.Create(ctx, APIInput{Name: "Forecast", Alias: "cityWeather", Method: "POST", Endpoint: "/forecast", CategoryID: category.ID, Pricing: 7, Details: stringPtr("notes"),
		Parameters: []ParameterDTO{{Location: "query", Name: "city", Type: "string", Required: true, Example: "北京"}, {Location: "body", Name: "city", Type: "string", DefaultValue: "London"}},
		Responses:  []ResponseDTO{{Name: "data.weather", Type: "string", Example: "sunny"}}, ResponseExample: stringPtr("{}")})
	if err != nil {
		t.Fatal(err)
	}
	doc := APIDTOFromEntity(created, true)
	if len(doc.Parameters) != 2 || doc.Parameters[0].Example != "北京" || doc.Parameters[1].DefaultValue != "London" || len(doc.Responses) != 1 || doc.ResponseExample != "{}" {
		t.Fatalf("document %+v", doc)
	}
	for _, tc := range []struct {
		method, billing string
		want            int
	}{{"post", "paid", 1}, {"GET", "paid", 0}, {"POST", "free", 0}} {
		list, e := service.List(ctx, APIListOptions{Search: "CITYWEATHER", Method: tc.method, Billing: tc.billing})
		if e != nil || list.Total != tc.want {
			t.Fatalf("filter %+v: %+v %v", tc, list, e)
		}
	}
	_, err = service.Update(ctx, created.ID, APIUpdateInput{Name: stringPtr("bad"), Parameters: []ParameterDTO{{Location: "header", Name: "X-ID", Type: "string"}, {Location: "header", Name: "x-id", Type: "string"}}})
	if err == nil {
		t.Fatal("duplicate headers accepted")
	}
	item, err := service.Update(ctx, created.ID, APIUpdateInput{Responses: []ResponseDTO{}})
	if err != nil || item.Name != "Forecast" || len(item.Edges.Parameters) != 2 || len(item.Edges.Responses) != 0 || item.Details != "notes" {
		t.Fatalf("partial update: %+v %v", item, err)
	}
	if err := service.Delete(ctx, item.ID); err != nil {
		t.Fatal(err)
	}
	if db.ApiParameter.Query().CountX(ctx) != 0 {
		t.Fatal("orphan document rows")
	}
}
