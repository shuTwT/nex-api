import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { locations, type RequestField, type ResponseField } from "@/lib/api-description";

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
type Props = { example: string; onExampleChange: (value: string) => void } & (
  | { request: true; fields: RequestField[]; onChange: (rows: RequestField[]) => void }
  | { request?: false; fields: ResponseField[]; onChange: (rows: ResponseField[]) => void }
);
export function ApiFieldEditor(props: Props) {
  const { request, fields, example, onExampleChange } = props;
  const label = request ? "请求参数" : "响应字段";
  const prefix = request ? "request" : "response";
  function update(index: number, patch: Partial<RequestField>) {
    if (props.request)
      props.onChange(props.fields.map((field, i) => (i === index ? { ...field, ...patch } : field)));
    else props.onChange(props.fields.map((field, i) => (i === index ? { ...field, ...patch } : field)));
  }
  function reorder(index: number, next?: number) {
    function move<T>(values: T[]) {
      const rows = [...values];
      const [row] = rows.splice(index, 1);
      if (next !== undefined) rows.splice(next, 0, row);
      return rows;
    }
    if (props.request) props.onChange(move(props.fields));
    else props.onChange(move(props.fields));
  }
  function add() {
    const field = { name: "", type: "string" };
    if (props.request) props.onChange([...props.fields, { ...field, location: "query", required: false }]);
    else props.onChange([...props.fields, field]);
  }
  return (
    <FieldGroup className="pb-4">
      <p className="text-sm text-muted-foreground">
        {request
          ? "填写调用方需要提交的参数。网关鉴权信息会单独展示。"
          : "嵌套字段用英文句点分隔，数组元素可写作 data.items[].name。"}
      </p>
      {fields.map((field, index) => {
        const id = prefix + index;
        const parameter = props.request ? props.fields[index] : null;
        return (
          <div key={id} className="flex flex-col gap-3 rounded-lg border p-3">
            <div className="flex flex-wrap items-end gap-2">
              {parameter && (
                <Field className="w-28">
                  <FieldLabel htmlFor={id + "-location"}>位置</FieldLabel>
                  <NativeSelect
                    id={id + "-location"}
                    value={parameter.location}
                    onChange={(e) => update(index, { location: e.target.value as RequestField["location"] })}
                  >
                    {Object.entries(locations).map(([key, name]) => (
                      <NativeSelectOption key={key} value={key}>
                        {name}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </Field>
              )}
              <Field className="min-w-32 flex-1">
                <FieldLabel htmlFor={id + "-name"}>{request ? "参数名" : "字段名"}</FieldLabel>
                <Input
                  id={id + "-name"}
                  value={field.name}
                  onChange={(e) => update(index, { name: e.target.value })}
                  placeholder={request ? "city" : "data.city"}
                />
              </Field>
              <Field className="w-32">
                <FieldLabel htmlFor={id + "-type"}>类型</FieldLabel>
                <NativeSelect
                  id={id + "-type"}
                  value={field.type}
                  onChange={(e) => update(index, { type: e.target.value })}
                >
                  {types.map((type) => (
                    <NativeSelectOption key={type} value={type}>
                      {type}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
              {parameter && (
                <Field orientation="horizontal" className="h-8 w-auto">
                  <Checkbox
                    id={id + "-required"}
                    checked={parameter.required}
                    onCheckedChange={(required) => update(index, { required })}
                  />
                  <FieldLabel htmlFor={id + "-required"}>必填</FieldLabel>
                </Field>
              )}
              <div className="flex gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="上移"
                  disabled={!index}
                  onClick={() => reorder(index, index - 1)}
                >
                  <ArrowUp />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="下移"
                  disabled={index === fields.length - 1}
                  onClick={() => reorder(index, index + 1)}
                >
                  <ArrowDown />
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="icon"
                  aria-label={"删除" + label}
                  onClick={() => reorder(index)}
                >
                  <Trash2 />
                </Button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 md:flex">
              {parameter && (
                <Input
                  aria-label="默认值"
                  className="md:w-28"
                  placeholder="默认值"
                  value={parameter.defaultValue ?? ""}
                  onChange={(e) => update(index, { defaultValue: e.target.value })}
                />
              )}
              <Textarea
                aria-label="示例值"
                className="max-h-28 min-h-8 md:w-44"
                rows={1}
                placeholder="示例值"
                value={field.example ?? ""}
                onChange={(e) => update(index, { example: e.target.value })}
              />
              <Textarea
                aria-label="字段说明"
                className="col-span-2 max-h-28 min-h-8 md:flex-1"
                rows={1}
                placeholder="字段说明、取值范围等"
                value={field.description ?? ""}
                onChange={(e) => update(index, { description: e.target.value })}
              />
            </div>
          </div>
        );
      })}
      <Button type="button" variant="outline" onClick={add}>
        <Plus />
        添加{label}
      </Button>
      <Field>
        <FieldLabel htmlFor={prefix + "-example"}>{request ? "请求体示例" : "成功响应示例"}</FieldLabel>
        <Textarea
          id={prefix + "-example"}
          rows={4}
          className="max-h-72 font-mono"
          value={example}
          onChange={(e) => onExampleChange(e.target.value)}
          placeholder={request ? '{"city":"北京"}' : '{"data":{"city":"北京"}}'}
        />
      </Field>
    </FieldGroup>
  );
}
