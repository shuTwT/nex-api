// Command importdocs converts legacy upstream descriptions on a migrated SQLite copy.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"log/slog"
	"maps"
	"os"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/shuTwT/nex-api/internal/infra/config"
	"github.com/shuTwT/nex-api/internal/infra/database"
	"github.com/shuTwT/nex-api/internal/service/catalog"
)

func main() {
	path := flag.String("database", "", "existing migrated SQLite copy")
	flag.Parse()
	if err := run(context.Background(), *path); err != nil {
		log.Fatal(err)
	}
}

func run(ctx context.Context, path string) error {
	if info, err := os.Stat(path); err != nil || !info.Mode().IsRegular() || info.Size() == 0 {
		return fmt.Errorf("provide an existing database with --database")
	}
	db, err := database.Open(ctx, config.Database{URL: path}, slog.Default())
	if err != nil {
		return err
	}
	defer db.Close()
	service, err := catalog.NewAPIService(db)
	if err != nil {
		return err
	}
	items, err := catalog.WithDocumentation(db.Api.Query()).All(ctx)
	if err != nil {
		return err
	}
	count, params, fields := 0, 0, 0
	for _, item := range items {
		if item.Details != "" || item.RequestExample != "" || item.ResponseExample != "" || len(item.Edges.Parameters)+len(item.Edges.Responses) > 0 {
			continue
		}
		update, ok := convert(item.Description)
		if !ok {
			continue
		}
		if _, err := service.Update(ctx, item.ID, update); err != nil {
			return fmt.Errorf("import %s: %w", item.Name, err)
		}
		count++
		params += len(update.Parameters)
		fields += len(update.Responses)
	}
	fmt.Printf("Imported %d APIs, %d request parameters, %d response fields\n", count, params, fields)
	return nil
}

var (
	section    = regexp.MustCompile("[｜\\n]")
	upstream   = regexp.MustCompile("^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) /[^ ]+$")
	param      = regexp.MustCompile("([a-zA-Z_][a-zA-Z_0-9.-]*|（根值）)（([^，（）]+)，(必填|可选)）")
	sample     = regexp.MustCompile("，示例 (\".*\")$")
	defaultVal = regexp.MustCompile("(^|，)默认 ([^，； ]+)$")
)

func convert(text string) (catalog.APIUpdateInput, bool) {
	parts := section.Split(text, -1)
	summary := strings.TrimSpace(parts[0])
	update := catalog.APIUpdateInput{Description: &summary}
	var notes []string
	for _, raw := range parts[1:] {
		part := strings.TrimSpace(raw)
		switch {
		case part == "", upstream.MatchString(part), part == "查询参数：无":
		case strings.HasPrefix(part, "查询参数："), strings.HasPrefix(part, "请求体 application/json："):
			location := "query"
			_, source, _ := strings.Cut(part, "：")
			var body map[string]json.RawMessage
			if strings.HasPrefix(part, "请求体") {
				location = "body"
				if before, example, found := strings.Cut(source, "。示例 "); found {
					source = before
					update.RequestExample = &example
					_ = json.Unmarshal([]byte(example), &body)
				}
			}
			matches := param.FindAllStringSubmatchIndex(source, -1)
			if len(matches) == 0 {
				notes = append(notes, part)
				continue
			}
			if intro := strings.TrimSpace(source[:matches[0][0]]); intro != "" {
				notes = append(notes, intro)
			}
			for i, m := range matches {
				end := len(source)
				if i+1 < len(matches) {
					end = matches[i+1][0]
				}
				field := catalog.ParameterDTO{Location: location, Name: source[m[2]:m[3]], Type: source[m[4]:m[5]], Required: source[m[6]:m[7]] == "必填"}
				desc := strings.TrimSuffix(source[m[1]:end], "；")
				if v := sample.FindStringSubmatch(desc); v != nil {
					if val, err := strconv.Unquote(v[1]); err == nil {
						field.Example = val
						desc = strings.TrimSuffix(desc, v[0])
					}
				}
				if v := defaultVal.FindStringSubmatch(desc); v != nil {
					field.DefaultValue = v[2]
					desc = strings.TrimSuffix(desc, v[0])
				}
				if value, ok := body[field.Name]; ok {
					field.Example = scalar(value)
				} else if field.Name == "（根值）" && update.RequestExample != nil {
					field.Example = *update.RequestExample
				}
				field.Description = strings.TrimSpace(desc)
				update.Parameters = append(update.Parameters, field)
			}
		case strings.HasPrefix(part, "响应示例："):
			example := strings.TrimSpace(strings.TrimPrefix(part, "响应示例："))
			if !json.Valid([]byte(example)) {
				return catalog.APIUpdateInput{}, false
			}
			update.ResponseExample = &example
			update.Responses = responseFields("", []byte(example))
		default:
			notes = append(notes, part)
		}
	}
	details := strings.Join(notes, "\n")
	update.Details = &details
	return update, summary != "" && update.ResponseExample != nil && strings.Contains(text, "查询参数：")
}

func scalar(value json.RawMessage) string {
	var s string
	if len(value) > 0 && value[0] == '"' && json.Unmarshal(value, &s) == nil {
		return s
	}
	return string(value)
}

// Infer paths from the example only. Keep the full example for manual review.
func responseFields(prefix string, data json.RawMessage) []catalog.ResponseDTO {
	var obj map[string]json.RawMessage
	if json.Unmarshal(data, &obj) != nil {
		return nil
	}
	var rows []catalog.ResponseDTO
	for _, key := range slices.Sorted(maps.Keys(obj)) {
		v := obj[key]
		field := catalog.ResponseDTO{Name: prefix + key, Example: scalar(v)}
		var nested []catalog.ResponseDTO
		switch v[0] {
		case '{':
			field.Type = "object"
			field.Example = ""
			nested = responseFields(field.Name+".", v)
		case '[':
			field.Type = "array"
			field.Example = ""
			var arr []json.RawMessage
			if json.Unmarshal(v, &arr) == nil && len(arr) > 0 {
				nested = responseFields(field.Name+"[].", arr[0])
			}
		case '"':
			field.Type = "string"
		case 't', 'f':
			field.Type = "boolean"
		case 'n':
			field.Type = "null"
		default:
			field.Type = "number"
			if !strings.ContainsAny(string(v), ".eE") {
				field.Type = "integer"
			}
		}
		rows = append(rows, field)
		rows = append(rows, nested...)
	}
	return rows
}
