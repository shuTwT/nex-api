package main

import "testing"

func TestConvert(t *testing.T) {
	doc, ok := convert("示例 ｜ POST /api/example ｜ 查询参数：size（integer，可选）大小，默认 0，示例 \"1\" ｜ 请求体 application/json：name（string，必填）a|b。示例 {\"name\":\"a\"} ｜ 响应示例：{\"data\":[{\"id\":10000000000000001}]} ｜ 其他说明")
	if !ok || *doc.Description != "示例" || *doc.Details != "其他说明" || len(doc.Parameters) != 2 || doc.Parameters[0].DefaultValue != "0" || doc.Parameters[0].Example != "1" || doc.Parameters[1].Description != "a|b" || doc.Parameters[1].Example != "a" || !doc.Parameters[1].Required || doc.Parameters[1].Location != "body" {
		t.Fatalf("unexpected document %+v", doc)
	}
	if len(doc.Responses) != 2 || doc.Responses[1].Name != "data[].id" || doc.Responses[1].Example != "10000000000000001" {
		t.Fatalf("responses %+v", doc.Responses)
	}
	if _, ok := convert("手写说明\n不是导入格式"); ok {
		t.Fatal("plain text should stay untouched")
	}
}
