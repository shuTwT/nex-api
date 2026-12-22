// Keep the displayed URL, HTTP request and copyable examples in sync.
export function gatewayExamples(baseUrl: string, alias: string, method: string) {
  const url = new URL(`${baseUrl.replace(/\/+$/, "")}/api/v1/${encodeURIComponent(alias)}`, window.location.origin);
  const auth = "Bearer YOUR_TOKEN";
  const curl = `curl -X ${method} "${url}" -H "Authorization: ${auth}"`;
  const http = `${method} ${url.pathname} HTTP/1.1
Host: ${url.host}
Authorization: ${auth}`;
  const javaBody = ["POST", "PUT", "PATCH"].includes(method) ? 'RequestBody.create("", null)' : 'null';
  const examples = [
    { id: "curl", label: "cURL", code: curl },
    { id: "javascript", label: "JavaScript", code: `fetch("${url}", {
  method: "${method}",
  headers: { Authorization: "${auth}" }
}).then(response => response.text()).then(console.log);` },
    { id: "python", label: "Python", code: `import requests

response = requests.request("${method}", "${url}", headers={
    "Authorization": "${auth}"
})
print(response.text)` },
    { id: "java", label: "Java", code: `OkHttpClient client = new OkHttpClient();
Request request = new Request.Builder()
    .url("${url}")
    .method("${method}", ${javaBody})
    .header("Authorization", "${auth}")
    .build();

try (Response response = client.newCall(request).execute()) {
    System.out.println(response.body().string());
}` },
    { id: "php", label: "PHP", code: `<?php
$ch = curl_init('${url}');
curl_setopt($ch, CURLOPT_CUSTOMREQUEST, '${method}');
curl_setopt($ch, CURLOPT_HTTPHEADER, ['Authorization: ${auth}']);
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
echo curl_exec($ch);
curl_close($ch);` },
  ];
  return { apiUrl: url.href, http, curl, examples };
}
