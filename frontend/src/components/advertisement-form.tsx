import { Alert, AlertTitle } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldGroup, Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useState } from "react";

import { api, isOk } from "@/lib/api";
import { ImageUpload } from "@/components/image-upload";
import { AdPositionOptions } from "@/types/ad-position";

interface Advertisement {
  id?: string;
  image: string;
  imageWidth: number;
  imageHeight: number;
  link: string;
  title: string;
  position: string;
  isActive: boolean;
}
interface AdvertisementFormProps {
  advertisement?: Advertisement;
  onSuccess: () => void;
  formId: string;
}
interface AdvertisementFormValues {
  title: string;
  image: string;
  imageWidth?: number;
  imageHeight?: number;
  link: string;
  position: string;
  isActive: boolean;
}

export function AdvertisementForm({ advertisement, onSuccess, formId }: AdvertisementFormProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [image, setImage] = useState(advertisement?.image ?? "");
  const isEdit = !!advertisement;

  async function handleFinish(values: AdvertisementFormValues) {
    setIsLoading(true);
    setError(null);
    const body = {
      ...values,
      imageWidth: values.imageWidth ?? 0,
      imageHeight: values.imageHeight ?? 0,
    };
    try {
      const result = isEdit
        ? await api.advertisements_id_route_put({ id: advertisement!.id! }, body)
        : await api.advertisements_route_post(body);
      if (isOk(result)) onSuccess();
      else setError(result.msg || "操作失败");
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
        if (!image) {
          setError("请上传广告图片");
          return;
        }
        void handleFinish({
          title: String(data.get("title") ?? ""),
          image,
          imageWidth: data.get("imageWidth") ? Number(data.get("imageWidth")) : undefined,
          imageHeight: data.get("imageHeight") ? Number(data.get("imageHeight")) : undefined,
          link: String(data.get("link") ?? ""),
          position: String(data.get("position") ?? ""),
          isActive: data.has("isActive"),
        });
      }}
    >
      <fieldset disabled={isLoading} className="min-w-0 min-h-0">
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="advertisement-title">广告标题</FieldLabel>
            <Input
              id="advertisement-title"
              name="title"
              required
              defaultValue={advertisement?.title ?? ""}
              placeholder={"输入广告标题"}
            />
          </Field>
          <Field>
            <FieldLabel>广告图片</FieldLabel>
            <ImageUpload value={image} onChange={setImage} disabled={isLoading} />
          </Field>
          <div className="grid gap-4 md:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="advertisement-imageWidth">图片宽度 (px)</FieldLabel>
              <Input
                id="advertisement-imageWidth"
                name="imageWidth"
                defaultValue={advertisement?.imageWidth ?? 0}
                type="number"
                min={0}
                className={"w-full"}
                placeholder={"例如：1200"}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="advertisement-imageHeight">图片高度 (px)</FieldLabel>
              <Input
                id="advertisement-imageHeight"
                name="imageHeight"
                defaultValue={advertisement?.imageHeight ?? 0}
                type="number"
                min={0}
                className={"w-full"}
                placeholder={"例如：300"}
              />
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor="advertisement-link">跳转链接</FieldLabel>
            <Input
              id="advertisement-link"
              name="link"
              required
              defaultValue={advertisement?.link ?? ""}
              type="url"
              placeholder={"https://example.com"}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="advertisement-position">广告位</FieldLabel>
            <NativeSelect
              id="advertisement-position"
              name="position"
              required
              defaultValue={advertisement?.position ?? ""}
              className="w-full"
            >
              <NativeSelectOption value="" disabled>
                选择广告位
              </NativeSelectOption>
              {AdPositionOptions.map((option) => ({
                value: option.value,
                label: option.label,
              })).map(({ value, label }) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <Field orientation="horizontal">
            <Checkbox
              id="advertisement-isActive"
              name="isActive"
              defaultChecked={advertisement?.isActive ?? true}
            />
            <FieldLabel htmlFor="advertisement-isActive">启用</FieldLabel>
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
