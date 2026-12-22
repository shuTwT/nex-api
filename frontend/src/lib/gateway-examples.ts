import type { ApiDocumentation, RequestField } from "./api-description";

export interface GatewayApi extends ApiDocumentation {
  alias: string;
  method: string;
  pricing: number;
  name: string;
}
export interface Draft {
  values: Record<string, string>;
  body: string;
}

export function fieldKey(field: RequestField) {
  return field.location + ":" + field.name;
}

export function canHaveBody(method: string) {
  return method !== "GET" && method !== "HEAD";
}

export function initialDraft(api: GatewayApi): Draft {
  const values: Record<string, string> = {};
  const body: Record<string, unknown> = Object.create(null);
  let root = "";
  for (const field of api.parameters ?? []) {
    const value = field.example || field.defaultValue || "";
    if (field.location !== "body") {
      values[fieldKey(field)] = value;
    } else if (field.name === "（根值）") {
      root = value;
    } else if (value) {
      body[field.name] = value;
      if (field.type !== "string") {
        try {
          body[field.name] = JSON.parse(value);
        } catch {
          /* Keep a literal example. */
        }
      }
    }
  }
  return {
    values,
    body: api.requestExample || root || (Object.keys(body).length ? JSON.stringify(body, null, 2) : ""),
  };
}

export function gatewayRequest(base: string, api: GatewayApi, draft: Draft) {
  const url = new URL(base.replace(/\/+$/, "") + "/api/v1/" + encodeURIComponent(api.alias));
  const endpoint = url.href;
  const errors: string[] = [];
  if (!["GET", "POST", "PUT", "PATCH", "DELETE"].includes(api.method)) {
    errors.push("当前网关不支持 " + api.method + " 方法。");
  }
  const headers: Record<string, string> = Object.create(null);
  const body = canHaveBody(api.method) ? draft.body.trim() : "";
  let parsed: unknown;
  if (body) {
    headers["content-type"] = "application/json";
    try {
      parsed = JSON.parse(body);
    } catch {
      errors.push("请求体不是有效的 JSON，请检查引号、逗号和括号。");
    }
  }
  for (const field of api.parameters ?? []) {
    const { name, location, required } = field;
    if (location === "body") {
      if (!required || !canHaveBody(api.method) || (body && parsed === undefined)) continue;
      if (
        name === "（根值）" ? !body : !parsed || typeof parsed !== "object" || !Object.hasOwn(parsed, name)
      ) {
        errors.push("请求体缺少必填字段 " + name);
      }
      continue;
    }
    if (location === "header" && name.toLowerCase() === "authorization") continue;
    const value = draft.values[fieldKey(field)] ?? "";
    if (!value.trim()) {
      if (required) errors.push("请填写 " + name);
      continue;
    }
    if (field.type === "integer" && !/^[+-]?\d+$/.test(value.trim())) errors.push(name + " 应为整数");
    if (field.type === "number" && !Number.isFinite(Number(value))) errors.push(name + " 应为数字");
    if (location === "query") url.searchParams.append(name, value);
    else if (/[\r\n]/.test(value) || !/^[\w-]+$/.test(name)) errors.push("请求头格式无效，请检查 " + name);
    else headers[name.toLowerCase()] = value;
  }
  return { endpoint, url: url.href, method: api.method, headers, body, errors };
}

// Never pass the user's bearer token to a code generator.
export function gatewayExamples(request: ReturnType<typeof gatewayRequest>) {
  const { method, url, body } = request;
  const headers: Record<string, string> = {
    ...request.headers,
    Authorization: ["Bearer", "YOUR_TOKEN"].join(" "),
  };
  const entries = Object.entries(headers);
  const lines = entries.map(([key, value]) => key + ": " + value);
  const quote = (value: string) => JSON.stringify(value);
  const shell = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
  const php = (value: string) => "'" + value.replaceAll("\\", "\\\\").replaceAll("'", "\\'") + "'";
  const join = " \\\n  ";
  const curl = [
    "curl " + (method === "HEAD" ? "-I" : "-X " + method) + " " + shell(url),
    ...lines.map((line) => "-H " + shell(line)),
    ...(body ? ["--data-raw " + shell(body)] : []),
  ].join(join);
  const target = new URL(url);
  const http = [
    method + " " + target.pathname + target.search + " HTTP/1.1",
    "Host: " + target.host,
    ...lines,
    ...(body ? ["Content-Length: " + new TextEncoder().encode(body).length, "", body] : []),
  ].join("\n");
  const options = JSON.stringify({ method, headers, body: body || undefined }, null, 2);
  const js =
    "fetch(" + quote(url) + ", " + options + ")\n  .then(response => response.text())\n  .then(console.log);";
  const python = [
    "import requests",
    "",
    "response = requests.request(",
    "    " + quote(method) + ", " + quote(url) + ",",
    "    headers=" + JSON.stringify(headers) + ",",
    ...(body ? ["    data=" + quote(body) + ".encode('utf-8'),"] : []),
    ")",
    "print(response.text)",
  ].join("\n");
  const javaBody =
    body || ["POST", "PUT", "PATCH"].includes(method)
      ? "RequestBody.create(" + quote(body) + ", null)"
      : "null";
  const java = [
    "OkHttpClient client = new OkHttpClient();",
    "Request request = new Request.Builder()",
    "    .url(" + quote(url) + ")",
    "    .method(" + quote(method) + ", " + javaBody + ")",
    ...entries.map(([k, v]) => "    .header(" + quote(k) + ", " + quote(v) + ")"),
    "    .build();",
    "",
    "try (Response response = client.newCall(request).execute()) {",
    "    System.out.println(response.body().string());",
    "}",
  ].join("\n");
  const phpCode = [
    "<?php",
    "$ch = curl_init(" + php(url) + ");",
    "curl_setopt($ch, CURLOPT_CUSTOMREQUEST, " + php(method) + ");",
    "curl_setopt($ch, CURLOPT_HTTPHEADER, [" + lines.map(php).join(", ") + "]);",
    ...(body ? ["curl_setopt($ch, CURLOPT_POSTFIELDS, " + php(body) + ");"] : []),
    "curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);",
    "echo curl_exec($ch);",
    "curl_close($ch);",
  ].join("\n");
  return { cURL: curl, JavaScript: js, Python: python, Java: java, PHP: phpCode, HTTP: http };
}
