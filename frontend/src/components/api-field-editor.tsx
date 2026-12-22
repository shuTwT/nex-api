import { Button, Checkbox, Form, Input, Select, Typography } from "antd";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { locations, type RequestField } from "@/lib/api-description";

const types = [
  "string",
  "integer",
  "number",
  "boolean",
  "object",
  "array",
  "string[]",
  "integer[]",
  "JSON",
  "null",
  "file",
];
const locationOptions = Object.entries(locations).map(([value, label]) => ({ value, label }));

export function ApiFieldEditor({ request = false }: { request?: boolean }) {
  const label = request ? "请求参数" : "响应字段";
  return (
    <div className="flex flex-col gap-4 pb-4">
      <Typography.Text type="secondary">
        {request
          ? "填写调用方需要提交的参数。网关鉴权信息会单独展示。"
          : "嵌套字段用英文句点分隔，数组元素可写作 data.items[].name。"}
      </Typography.Text>
      <Form.List
        name={request ? "parameters" : "responses"}
        rules={[
          {
            async validator(_, fields: RequestField[]) {
              const names = new Set<string>();
              for (const field of fields ?? []) {
                const name = field.name?.trim();
                if (!name) continue;
                const key = request
                  ? field.location + ":" + (field.location === "header" ? name.toLowerCase() : name)
                  : name;
                if (names.has(key)) throw new Error(label + "重复，请检查「" + name + "」");
                names.add(key);
              }
            },
          },
        ]}
      >
        {(fields, { add, remove, move }, { errors }) => (
          <>
            {fields.map(({ key, name }, index) => (
              <div key={key} className="flex flex-col gap-2 rounded-lg border p-3 [&_.ant-form-item]:mb-0">
                <div className="flex flex-wrap items-end gap-2">
                  {request && (
                    <Form.Item name={[name, "location"]} label="位置" className="w-28">
                      <Select options={locationOptions} />
                    </Form.Item>
                  )}
                  <Form.Item
                    name={[name, "name"]}
                    label={request ? "参数名" : "字段名"}
                    className="min-w-36 flex-1"
                    rules={[{ required: true, whitespace: true, message: "请输入名称" }]}
                  >
                    <Input placeholder={request ? "city" : "data.city"} />
                  </Form.Item>
                  <Form.Item
                    name={[name, "type"]}
                    label="类型"
                    className="w-32"
                    rules={[{ required: true, message: "请选择类型" }]}
                  >
                    <Select options={types.map((value) => ({ value, label: value }))} />
                  </Form.Item>
                  {request && (
                    <Form.Item name={[name, "required"]} valuePropName="checked">
                      <Checkbox>必填</Checkbox>
                    </Form.Item>
                  )}
                  <div className="flex">
                    <Button
                      type="text"
                      aria-label="上移"
                      disabled={index === 0}
                      icon={<ArrowUp size={15} />}
                      onClick={() => move(index, index - 1)}
                    />
                    <Button
                      type="text"
                      aria-label="下移"
                      disabled={index === fields.length - 1}
                      icon={<ArrowDown size={15} />}
                      onClick={() => move(index, index + 1)}
                    />
                    <Button
                      type="text"
                      danger
                      aria-label={"删除" + label}
                      icon={<Trash2 size={15} />}
                      onClick={() => remove(name)}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 md:flex">
                  {request && (
                    <Form.Item name={[name, "defaultValue"]} className="md:w-28">
                      <Input aria-label="默认值" placeholder="默认值" />
                    </Form.Item>
                  )}
                  <Form.Item name={[name, "example"]} className="md:w-44">
                    <Input.TextArea
                      autoSize={{ minRows: 1, maxRows: 4 }}
                      aria-label="示例值"
                      placeholder="示例值"
                    />
                  </Form.Item>
                  <Form.Item name={[name, "description"]} className="col-span-2 md:flex-1">
                    <Input.TextArea
                      autoSize={{ minRows: 1, maxRows: 4 }}
                      aria-label="字段说明"
                      placeholder="字段说明、取值范围等"
                    />
                  </Form.Item>
                </div>
              </div>
            ))}
            <Form.ErrorList errors={errors} />
            <Button
              type="dashed"
              block
              icon={<Plus size={16} />}
              onClick={() =>
                add(request ? { location: "query", type: "string", required: false } : { type: "string" })
              }
            >
              添加{label}
            </Button>
          </>
        )}
      </Form.List>
      <Form.Item
        name={request ? "requestExample" : "responseExample"}
        label={request ? "请求体示例" : "成功响应示例"}
      >
        <Input.TextArea
          autoSize={{ minRows: 4, maxRows: 12 }}
          className="font-mono"
          placeholder={request ? '{"city":"北京"}' : '{"data":{"city":"北京"}}'}
        />
      </Form.Item>
    </div>
  );
}
