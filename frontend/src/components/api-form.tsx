import { useState } from "react";
import { Alert, Checkbox, Form, Input, InputNumber, Select, Tabs } from "antd";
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
    <Form<ApiFormValues>
      id={formId}
      layout="vertical"
      onFinish={handleFinish}
      onFinishFailed={({ errorFields }) => {
        const key = String(errorFields[0]?.name[0]);
        setActiveTab(key === "parameters" || key === "responses" ? key : "basic");
      }}
      scrollToFirstError
      disabled={isLoading}
      className="flex min-h-0 flex-1 flex-col space-y-4"
      initialValues={{
        name: apiItem?.name ?? "",
        alias: apiItem?.alias ?? "",
        description: apiItem?.description ?? "",
        details: apiItem?.details ?? "",
        parameters: apiItem?.parameters ?? [],
        responses: apiItem?.responses ?? [],
        requestExample: apiItem?.requestExample ?? "",
        responseExample: apiItem?.responseExample ?? "",
        endpoint: apiItem?.endpoint ?? "",
        method: apiItem?.method ?? "GET",
        categoryId: apiItem?.category?.id ?? "",
        pricing: Number(apiItem?.pricing ?? 0),
        documentation: apiItem?.documentation ?? "",
        isActive: apiItem?.isActive !== false,
        preScript: apiItem?.preScript ?? "",
        postScript: apiItem?.postScript ?? "",
      }}
    >
      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        className="min-h-0 [&_.ant-tabs-body-holder]:overflow-y-auto [&_.ant-tabs-body-holder]:pr-2"
        items={[
          {
            key: "basic",
            label: "基本信息",
            children: (
              <div className="mt-4 space-y-4">
                <Form.Item
                  name="name"
                  label="接口名称"
                  rules={[{ required: true, message: "请输入接口名称" }]}
                >
                  <Input placeholder="如：GPT-4 对话 API" />
                </Form.Item>
                <Form.Item
                  name="alias"
                  label="别名"
                  extra="别名用于生成 API 访问路径，如 /api/v1/gpt4Chat"
                  rules={[
                    { required: true, message: "请输入别名" },
                    {
                      pattern: /^[a-zA-Z][a-zA-Z0-9]*$/,
                      message: "只能包含字母和数字，且不能以数字开头",
                    },
                  ]}
                >
                  <Input placeholder="如：gpt4Chat" />
                </Form.Item>
                <Form.Item
                  name="description"
                  label="接口简介"
                  extra="显示在 API 市场和详情页顶部，建议用一句话说明用途。"
                  rules={[{ required: true, whitespace: true, message: "请输入接口简介" }]}
                >
                  <Input placeholder="如：查询指定城市的实时天气" />
                </Form.Item>
                <Form.Item
                  name="details"
                  label="详细说明"
                  extra="补充使用场景和注意事项。参数与示例在对应标签页中维护。"
                >
                  <Input.TextArea
                    autoSize={{ minRows: 3, maxRows: 9 }}
                    placeholder="例如，城市名支持中文或英文。"
                  />
                </Form.Item>
                <Form.Item
                  name="endpoint"
                  label="上游端点"
                  extra="上游渠道的实际接口地址"
                  rules={[
                    { required: true, message: "请输入上游端点" },
                    { type: "url", message: "请输入有效的 URL" },
                  ]}
                >
                  <Input placeholder="如：https://api.openai.com/v1/chat/completions" />
                </Form.Item>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <Form.Item
                    name="method"
                    label="请求方法"
                    rules={[{ required: true, message: "请选择请求方法" }]}
                  >
                    <Select
                      options={["GET", "POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS"].map((value) => ({
                        value,
                        label: value,
                      }))}
                    />
                  </Form.Item>
                  <Form.Item
                    name="categoryId"
                    label="分类"
                    rules={[{ required: true, message: "请选择分类" }]}
                  >
                    <Select
                      placeholder="选择分类"
                      options={categories.map((category) => ({
                        value: category.id,
                        label: category.name,
                      }))}
                    />
                  </Form.Item>
                </div>
                <Form.Item
                  name="pricing"
                  label="定价（积分/次）"
                  extra="仅 HTTP 2xx 按次扣除积分，0 表示免费。其他状态退回预扣积分。"
                >
                  <InputNumber precision={0} min={0} step={1} className="w-full" placeholder="如：10" />
                </Form.Item>
                <Form.Item
                  name="documentation"
                  label="文档链接"
                  rules={[{ type: "url", message: "请输入有效的 URL" }]}
                >
                  <Input placeholder="https://docs.example.com/api" />
                </Form.Item>
                <Form.Item name="isActive" valuePropName="checked">
                  <Checkbox>立即启用此接口</Checkbox>
                </Form.Item>
              </div>
            ),
          },
          { key: "parameters", label: "请求参数", forceRender: true, children: <ApiFieldEditor request /> },
          { key: "responses", label: "响应参数", forceRender: true, children: <ApiFieldEditor /> },
          {
            key: "pre-script",
            label: "预处理脚本",
            children: (
              <div className="mt-4 space-y-4">
                <Form.Item
                  name="preScript"
                  label="预处理脚本"
                  extra={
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
                >
                  <MonacoEditor
                    language="javascript"
                    height="400px"
                    placeholder={preScriptPlaceholder}
                    disabled={isLoading}
                  />
                </Form.Item>
              </div>
            ),
          },
          {
            key: "post-script",
            label: "后处理脚本",
            children: (
              <div className="mt-4 space-y-4">
                <Form.Item
                  name="postScript"
                  label="后处理脚本"
                  extra={
                    <>
                      <span>在收到上游响应后执行的脚本，可用于转换响应格式或过滤敏感数据。</span>
                      <br />
                      <span>
                        可用变量：<code>responseBody</code>（响应体）、
                        <code>responseHeaders</code>（响应头）
                      </span>
                    </>
                  }
                >
                  <MonacoEditor
                    language="javascript"
                    height="400px"
                    placeholder={postScriptPlaceholder}
                    disabled={isLoading}
                  />
                </Form.Item>
              </div>
            ),
          },
        ]}
      />
      {error && <Alert type="error" message={error} showIcon />}
    </Form>
  );
}
