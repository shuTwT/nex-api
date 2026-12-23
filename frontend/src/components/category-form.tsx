import { Alert, AlertTitle } from "@/components/ui/alert";
import { FieldGroup, Field, FieldLabel, FieldDescription } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useState } from "react";

import { IconPicker } from "@/components/icon-picker";
import { api, isOk } from "@/lib/api";

interface CategoryFormProps {
  category?: {
    id: string;
    name: string;
    description: string;
    icon: string | null;
  };
  onClose: () => void;
  onSuccess: () => void;
  formId?: string;
}
interface CategoryFormValues {
  name: string;
  description?: string;
  icon?: string;
}

export function CategoryForm({ category, onClose, onSuccess, formId }: CategoryFormProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [icon, setIcon] = useState(category?.icon ?? "");
  const isEdit = !!category;
  async function handleFinish(values: CategoryFormValues) {
    setIsLoading(true);
    setError(null);
    const body = {
      name: values.name,
      description: values.description ?? "",
      icon: values.icon ?? "",
    };
    try {
      const result = isEdit
        ? await api.categories_id_route_put({ id: category!.id }, body)
        : await api.categories_route_post(body);
      if (isOk(result)) {
        onSuccess();
        onClose();
      } else setError(result.msg || "操作失败");
    } catch {
      setError("操作失败，请重试");
    } finally {
      setIsLoading(false);
    }
  }
  return (
    <form
      id={formId}
      onSubmit={(event) => {
        event.preventDefault();
        if (isLoading) return;
        const data = new FormData(event.currentTarget);
        void handleFinish({
          name: String(data.get("name") ?? ""),
          description: String(data.get("description") ?? ""),
          icon,
        });
      }}
    >
      <fieldset disabled={isLoading} className="min-w-0 min-h-0">
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="category-name">分类名称</FieldLabel>
            <Input
              id="category-name"
              name="name"
              required
              defaultValue={category?.name ?? ""}
              placeholder={"如：人工智能"}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="category-description">分类描述</FieldLabel>
            <Input
              id="category-description"
              name="description"
              defaultValue={category?.description ?? ""}
              placeholder={"如：AI 相关 API 接口"}
            />
          </Field>
          <Field>
            <FieldLabel>图标</FieldLabel>
            <IconPicker value={icon} onChange={setIcon} disabled={isLoading} />
            <FieldDescription>从常用 Lucide 图标中挑选，用于前台分类展示</FieldDescription>
          </Field>
          {error && (
            <Alert variant="destructive">
              <AlertTitle>{error}</AlertTitle>
            </Alert>
          )}
        </FieldGroup>
      </fieldset>
    </form>
  );
}
