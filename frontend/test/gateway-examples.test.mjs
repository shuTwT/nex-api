// Run with node --experimental-strip-types --test frontend/test/gateway-examples.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { gatewayExamples, gatewayRequest, initialDraft } from "../src/lib/gateway-examples.ts";

const base = "https://gateway.example.org/";
const api = {
  alias: "weather",
  method: "GET",
  parameters: [
    { name: "city", location: "query", type: "string", required: true, example: "北京 & 上海" },
    { name: "page", location: "query", type: "integer", defaultValue: "0" },
    { name: "empty", location: "query", type: "string" },
    { name: "X-Lang", location: "header", type: "string", example: "zh" },
    { name: "Authorization", location: "header", type: "string", example: "ignore-this" },
  ],
};

test("query, headers and examples use the same draft and omit the credential", () => {
  const draft = initialDraft(api);
  const req = gatewayRequest(base, api, draft);
  assert.deepEqual(req.errors, []);
  assert.equal(new URL(req.url).searchParams.get("city"), "北京 & 上海");
  assert.equal(new URL(req.url).searchParams.has("empty"), false);
  assert.equal(req.headers["x-lang"], "zh");
  assert.equal(req.headers.authorization, undefined);
  for (const code of Object.values(gatewayExamples(req))) {
    assert.ok(code.includes("YOUR_TOKEN") && !code.includes("ignore-this"));
    assert.ok(code.includes("page=0") && code.includes("x-lang"));
  }
  draft.values["query:city"] = "";
  draft.values["query:page"] = "2.2";
  assert.equal(gatewayRequest(base, api, draft).errors.length, 2);
});

test("JSON examples and required fields support false, zero and root JSON", () => {
  const post = {
    alias: "test",
    method: "POST",
    parameters: [
      { location: "body", name: "count", type: "integer", required: true, example: "0" },
      { location: "body", name: "active", type: "boolean", required: true, example: "false" },
    ],
  };
  const draft = initialDraft(post);
  assert.deepEqual(JSON.parse(draft.body), { count: 0, active: false });
  const req = gatewayRequest(base, post, draft);
  assert.deepEqual(req.errors, []);
  assert.equal(req.headers["content-type"], "application/json");
  for (const code of Object.values(gatewayExamples(req)))
    assert.ok(code.includes("count") && code.includes("false"));
  assert.equal(gatewayRequest(base, post, { ...draft, body: "{}" }).errors.length, 2);
  assert.equal(gatewayRequest(base, post, { ...draft, body: "{" }).errors.length, 1);
  post.parameters = [{ location: "body", name: "（根值）", type: "JSON", required: true, example: "false" }];
  assert.equal(gatewayRequest(base, post, initialDraft(post)).errors.length, 0);
});

test("special characters remain data in examples and the outgoing request", () => {
  const post = {
    alias: "format",
    method: "POST",
    requestExample: JSON.stringify({ name: "O'Neill", note: "第一行\n第二行" }),
  };
  const req = gatewayRequest(base, post, initialDraft(post));
  const examples = gatewayExamples(req);
  assert.ok(examples.HTTP.includes("Content-Length: " + Buffer.byteLength(post.requestExample)));
  assert.ok(examples.cURL.includes("O'\\''Neill"));
  assert.ok(examples.PHP.includes("O\\'Neill"));
  assert.ok(examples.JavaScript.includes(JSON.stringify(post.requestExample)));
  assert.equal(req.body, post.requestExample);
});
