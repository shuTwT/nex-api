import { Alert, AlertTitle } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldGroup, Field, FieldLabel, FieldDescription } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useState } from "react";

import { MonacoEditor } from "@/components/monaco-editor";
import { ApiFieldEditor } from "@/components/api-field-editor";
import type { ApiDocumentation } from "@/lib/api-description";
import { api, isOk } from "@/lib/api";

export interface Api extends ApiDocumentation {
  id: string;
  name: string;
  alias: string;
  description: string;
  endpoint: string;
  method: string;
  category: { id: string; name: string };
  pricing: number;
  documentation: string | null;
  preScript: string | null;
  postScript: string | null;
  isActive: boolean;
  callCount: number;
  createdAt: string;
}

interface ApiFormProps {
  apiItem?: Api;
  categories: { id: string; name: string }[];
  onClose: () => void;
  onSuccess: () => void;
  formId?: string;
}

interface ApiFormValues extends ApiDocumentation {
  name: string;
  alias: string;
  description: string;
  endpoint: string;
  method: string;
  categoryId: string;
  pricing?: number;
  documentation?: string;
  isActive: boolean;
  preScript?: string;
  postScript?: string;
}

export function ApiForm({ apiItem, categories, onClose, onSuccess, formId }: ApiFormProps) {
  const [activeTab, setActiveTab] = useState("basic");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preScript, setPreScript] = useState(apiItem?.preScript ?? "");
  const [postScript, setPostScript] = useState(apiItem?.postScript ?? "");
  const [parameters, setParameters] = useState(apiItem?.parameters ?? []);
  const [responses, setResponses] = useState(apiItem?.responses ?? []);
  const [requestExample, setRequestExample] = useState(apiItem?.requestExample ?? "");
  const [responseExample, setResponseExample] = useState(apiItem?.responseExample ?? "");
  const isEdit = !!apiItem?.id;

  const preScriptPlaceholder = `function preScript(headers, query, body) {
  headers['X-Custom-Header'] = 'value';
  query['param'] = 'value';
  body = { ...body, extra: 'data' };
}
  `;
  const postScriptPlaceholder = `function postScript(response, responseHeaders) {
  return response.data;
}
  `;

  async function handleFinish(values: ApiFormValues) {
    if (isLoading) return;
    setIsLoading(true);
    setError(null);

    const body = {
      ...values,
      description: values.description.trim(),
      pricing: Number(values.pricing ?? 0),
      documentation: values.documentation ?? "",
      preScript: values.preScript ?? apiItem?.preScript ?? "",
      postScript: values.postScript ?? apiItem?.postScript ?? "",
    };

    try {
      const result = isEdit
        ? await api.apis_id_route_put({ id: apiItem!.id }, body)
        : await api.apis_route_post(body);

      if (isOk(result)) {
        onSuccess();
        onClose();
      } else {
        setError(result.msg || "操作失败");
      }
    } catch {
      setError("操作失败，请重试");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <form
      id={formId}
      className="flex min-h-0 flex-1 flex-col gap-3"
      onInvalidCapture={(event) => {
        if (activeTab !== "basic") {
          event.preventDefault();
          const input = event.target as HTMLInputElement;
          setActiveTab("basic");
          requestAnimationFrame(() => input.form?.reportValidity());
        }
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (isLoading) return;
        const data = new FormData(event.currentTarget);
        for (const [key, rows] of [
          ["parameters", parameters],
          ["responses", responses],
        ] as const) {
          const names = new Set<string>();
          for (const row of rows) {
            const name = row.name.trim();
            const fieldKey =
              "location" in row
                ? row.location + ":" + (row.location === "header" ? name.toLowerCase() : name)
                : name;
            if (!name || !row.type || names.has(fieldKey)) {
              setActiveTab(key);
              setError(
                !name
                  ? "请输入名称"
                  : !row.type
                    ? "请选择类型"
                    : (key === "parameters" ? "请求参数" : "响应字段") + "重复，请检查「" + name + "」",
              );
              return;
            }
            names.add(fieldKey);
          }
        }
        void handleFinish({
          name: String(data.get("name") ?? ""),
          alias: String(data.get("alias") ?? ""),
          description: String(data.get("description") ?? ""),
          details: String(data.get("details") ?? ""),
          endpoint: String(data.get("endpoint") ?? ""),
          method: String(data.get("method") ?? ""),
          categoryId: String(data.get("categoryId") ?? ""),
          pricing: data.get("pricing") ? Number(data.get("pricing")) : undefined,
          documentation: String(data.get("documentation") ?? ""),
          isActive: data.has("isActive"),
          preScript,
          postScript,
          parameters,
          responses,
          requestExample,
          responseExample,
        });
      }}
    >
      <fieldset disabled={isLoading} className="min-w-0 min-h-0">
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(String(v))}
          className="max-h-[68dvh] min-h-0"
        >
          <div className="shrink-0 overflow-x-auto">
            <TabsList>
              <TabsTrigger value="basic">基本信息</TabsTrigger>
              <TabsTrigger value="parameters">请求参数</TabsTrigger>
              <TabsTrigger value="responses">响应参数</TabsTrigger>
              <TabsTrigger value="pre-script">预处理脚本</TabsTrigger>
              <TabsTrigger value="post-script">后处理脚本</TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="basic" keepMounted className="min-h-0 overflow-y-auto p-1">
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="api-name">接口名称</FieldLabel>
                <Input
                  id="api-name"
                  name="name"
                  required
                  defaultValue={apiItem?.name ?? ""}
                  placeholder={"如：GPT-4 对话 API"}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="api-alias">别名</FieldLabel>
                <Input
                  id="api-alias"
                  name="alias"
                  required
                  defaultValue={apiItem?.alias ?? ""}
                  pattern="[a-zA-Z][a-zA-Z0-9]*"
                  title="只能包含字母和数字，且不能以数字开头"
                  placeholder={"如：gpt4Chat"}
                />
                <FieldDescription>别名用于生成 API 访问路径，如 /api/v1/gpt4Chat</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="api-description">接口简介</FieldLabel>
                <Input
                  id="api-description"
                  name="description"
                  required
                  defaultValue={apiItem?.description ?? ""}
                  pattern=".*\S.*"
                  placeholder={"如：查询指定城市的实时天气"}
                />
                <FieldDescription>显示在 API 市场和详情页顶部，建议用一句话说明用途。</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="api-details">详细说明</FieldLabel>
                <Textarea
                  id="api-details"
                  name="details"
                  defaultValue={apiItem?.details ?? ""}
                  rows={3}
                  className="max-h-56"
                  placeholder={"例如，城市名支持中文或英文。"}
                />
                <FieldDescription>补充使用场景和注意事项。参数与示例在对应标签页中维护。</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="api-endpoint">上游端点</FieldLabel>
                <Input
                  id="api-endpoint"
                  name="endpoint"
                  required
                  defaultValue={apiItem?.endpoint ?? ""}
                  type="url"
                  placeholder={"如：https://api.openai.com/v1/chat/completions"}
                />
                <FieldDescription>上游渠道的实际接口地址</FieldDescription>
              </Field>
              <div className="grid gap-4 md:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="api-method">请求方法</FieldLabel>
                  <NativeSelect
                    id="api-method"
                    name="method"
                    required
                    defaultValue={apiItem?.method ?? "GET"}
                    className="w-full"
                  >
                    {["GET", "POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS"]
                      .map((value) => ({
                        value,
                        label: value,
                      }))
                      .map(({ value, label }) => (
                        <NativeSelectOption key={value} value={value}>
                          {label}
                        </NativeSelectOption>
                      ))}
                  </NativeSelect>
                </Field>
                <Field>
                  <FieldLabel htmlFor="api-categoryId">分类</FieldLabel>
                  <NativeSelect
                    id="api-categoryId"
                    name="categoryId"
                    required
                    defaultValue={apiItem?.category?.id ?? ""}
                    className="w-full"
                  >
                    <NativeSelectOption value="" disabled>
                      选择分类
                    </NativeSelectOption>
                    {categories
                      .map((category) => ({
                        value: category.id,
                        label: category.name,
                      }))
                      .map(({ value, label }) => (
                        <NativeSelectOption key={value} value={value}>
                          {label}
                        </NativeSelectOption>
                      ))}
                  </NativeSelect>
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor="api-pricing">定价（积分/次）</FieldLabel>
                <Input
                  id="api-pricing"
                  name="pricing"
                  defaultValue={Number(apiItem?.pricing ?? 0)}
                  type="number"
                  min={0}
                  step={1}
                  className={"w-full"}
                  placeholder={"如：10"}
                />
                <FieldDescription>
                  仅 HTTP 2xx 按次扣除积分，0 表示免费。其他状态退回预扣积分。
                </FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="api-documentation">文档链接</FieldLabel>
                <Input
                  id="api-documentation"
                  name="documentation"
                  defaultValue={apiItem?.documentation ?? ""}
                  type="url"
                  placeholder={"https://docs.example.com/api"}
                />
              </Field>
              <Field orientation="horizontal">
                <Checkbox id="api-isActive" name="isActive" defaultChecked={apiItem?.isActive !== false} />
                <FieldLabel htmlFor="api-isActive">立即启用此接口</FieldLabel>
              </Field>
            </FieldGroup>
          </TabsContent>
          <TabsContent value="parameters" className="min-h-0 overflow-y-auto p-1">
            <ApiFieldEditor
              request
              fields={parameters}
              onChange={setParameters}
              example={requestExample}
              onExampleChange={setRequestExample}
            />
          </TabsContent>
          <TabsContent value="responses" className="min-h-0 overflow-y-auto p-1">
            <ApiFieldEditor
              fields={responses}
              onChange={setResponses}
              example={responseExample}
              onExampleChange={setResponseExample}
            />
          </TabsContent>
          <TabsContent value="pre-script" className="min-h-0 overflow-y-auto p-1">
            <Field>
              <FieldLabel>预处理脚本</FieldLabel>
              <MonacoEditor
                value={preScript}
                onChange={setPreScript}
                language="javascript"
                height="400px"
                placeholder={preScriptPlaceholder}
                disabled={isLoading}
              />
              <FieldDescription>
                {
                  <>
                    <span>在转发请求到上游前执行的脚本，可用于修改请求头、查询参数和请求体。</span>
                    <br />
                    <span>
                      可用变量：<code>headers</code>（请求头）、
                      <code>query</code>（查询参数）、<code>body</code>
                      （请求体）
                    </span>
                  </>
                }
              </FieldDescription>
            </Field>
          </TabsContent>
          <TabsContent value="post-script" className="min-h-0 overflow-y-auto p-1">
            <Field>
              <FieldLabel>后处理脚本</FieldLabel>
              <MonacoEditor
                value={postScript}
                onChange={setPostScript}
                language="javascript"
                height="400px"
                placeholder={postScriptPlaceholder}
                disabled={isLoading}
              />
              <FieldDescription>
                {
                  <>
                    <span>在收到上游响应后执行的脚本，可用于转换响应格式或过滤敏感数据。</span>
                    <br />
                    <span>
                      可用变量：<code>responseBody</code>（响应体）、
                      <code>responseHeaders</code>（响应头）
                    </span>
                  </>
                }
              </FieldDescription>
            </Field>
          </TabsContent>
        </Tabs>
      </fieldset>
      {error && (
        <Alert variant="destructive">
          <AlertTitle>{error}</AlertTitle>
        </Alert>
      )}
    </form>
  );
}
