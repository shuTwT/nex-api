package catalog

import (
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"testing"
)

func TestHTTPDocumentLifecycle(t *testing.T) {
	mux := newCatalogMux(t)
	call := func(method, path, body string) json.RawMessage {
		t.Helper()
		req := adminRequest(method, path, body)
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		var result struct {
			Code int
			Data json.RawMessage
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil || result.Code != 0 || rec.Code/100 != 2 {
			t.Fatalf("%s %s: %d %s", method, path, rec.Code, rec.Body.String())
		}
		return result.Data
	}
	var category categoryData
	if err := json.Unmarshal(call("POST", "/api/categories", `{"name":"tools"}`), &category); err != nil {
		t.Fatal(err)
	}
	var item apiData
	payload := fmt.Sprintf(`{"categoryId":%q,"name":"forecast","alias":"wxTest","method":"GET","endpoint":"https://example.org/weather","parameters":[{"name":"city","type":"string","location":"query","required":true,"example":"北京"}],"responses":[{"name":"data.temp","type":"number"}]}`, category.ID)
	if err := json.Unmarshal(call("POST", "/api/apis", payload), &item); err != nil {
		t.Fatal(err)
	}
	path := "/api/apis/" + item.ID
	call("PUT", path, `{"pricing":5}`)
	var saved apiData
	if err := json.Unmarshal(call("GET", path, ""), &saved); err != nil || saved.Pricing != 5 || len(saved.Parameters) != 1 || !saved.Parameters[0].Required || saved.Parameters[0].Example != "北京" || len(saved.Responses) != 1 {
		t.Fatalf("saved %+v %v", saved, err)
	}
	var page struct {
		List  []apiData
		Total int
	}
	if err := json.Unmarshal(call("GET", "/api/apis?search=wxtest&method=GET&billing=paid", ""), &page); err != nil || page.Total != 1 || len(page.List) != 1 || page.List[0].ID != item.ID {
		t.Fatalf("list %+v %v", page, err)
	}
	call("PUT", path, `{"parameters":[],"responses":[]}`)
	var cleared apiData
	if err := json.Unmarshal(call("GET", path, ""), &cleared); err != nil || len(cleared.Parameters)+len(cleared.Responses) != 0 {
		t.Fatalf("clear %+v %v", cleared, err)
	}
}
