import { Alert, AlertTitle } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldGroup, Field, FieldLabel, FieldDescription } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useState } from "react";

import { api, isOk } from "@/lib/api";

interface SubscriptionPlan {
  id?: string;
  title: string;
  price: number;
  totalCredits: number;
  qpsLimit?: number;
  sortOrder: number;
  validityDuration: number;
  validityUnit: string;
  creditResetCycle: string;
  isActive: boolean;
}
interface SubscriptionPlanFormProps {
  plan?: SubscriptionPlan;
  onSuccess: () => void;
  formId: string;
}
interface SubscriptionPlanValues {
  title: string;
  price: number;
  totalCredits: number;
  qpsLimit?: number;
  sortOrder?: number;
  validityDuration: number;
  validityUnit: string;
  creditResetCycle: string;
  isActive: boolean;
}

export function SubscriptionPlanForm({ plan, onSuccess, formId }: SubscriptionPlanFormProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isEdit = !!plan;

  async function handleFinish(values: SubscriptionPlanValues) {
    setIsLoading(true);
    setError(null);
    const body = {
      ...values,
      creditResetCycle: plan?.creditResetCycle ?? "month",
      sortOrder: values.sortOrder ?? 0,
    };
    try {
      const result = isEdit
        ? await api.subscription_plans_id_route_put({ id: plan!.id! }, body)
        : await api.subscription_plans_route_post(body);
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
        void handleFinish({
          title: String(data.get("title") ?? ""),
          price: Number(data.get("price")),
          totalCredits: Number(data.get("totalCredits")),
          qpsLimit: Number(data.get("qpsLimit")),
          sortOrder: data.get("sortOrder") ? Number(data.get("sortOrder")) : undefined,
          validityDuration: Number(data.get("validityDuration")),
          validityUnit: String(data.get("validityUnit") ?? ""),
          isActive: data.has("isActive"),
          creditResetCycle: plan?.creditResetCycle ?? "month",
        });
      }}
    >
      <fieldset disabled={isLoading} className="min-w-0 min-h-0">
        <FieldGroup>
          <div className="grid gap-4 md:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="subscription-plan-title">套餐标题</FieldLabel>
              <Input
                id="subscription-plan-title"
                name="title"
                required
                defaultValue={plan?.title ?? ""}
                placeholder={"例如：基础版、专业版"}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="subscription-plan-price">价格</FieldLabel>
              <Input
                id="subscription-plan-price"
                name="price"
                required
                defaultValue={plan?.price ?? 0}
                type="number"
                min={0}
                step={0.01}
                className={"w-full"}
                placeholder={"例如：99.99"}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="subscription-plan-totalCredits">开通时发放的积分</FieldLabel>
              <Input
                id="subscription-plan-totalCredits"
                name="totalCredits"
                required
                defaultValue={plan?.totalCredits ?? 0}
                type="number"
                min={0}
                className={"w-full"}
                placeholder={"例如：1000"}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="subscription-plan-qpsLimit">QPS 上限</FieldLabel>
              <Input
                id="subscription-plan-qpsLimit"
                name="qpsLimit"
                required
                defaultValue={plan?.qpsLimit ?? 0}
                type="number"
                min={0}
                className={"w-full"}
              />
              <FieldDescription>0 表示使用默认值。仅记录套餐权益，暂未启用限流。</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="subscription-plan-sortOrder">排序</FieldLabel>
              <Input
                id="subscription-plan-sortOrder"
                name="sortOrder"
                defaultValue={plan?.sortOrder ?? 0}
                type="number"
                min={0}
                className={"w-full"}
                placeholder={"数字越小越靠前"}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="subscription-plan-validityDuration">有效期时长</FieldLabel>
              <Input
                id="subscription-plan-validityDuration"
                name="validityDuration"
                required
                defaultValue={plan?.validityDuration ?? 30}
                type="number"
                min={1}
                className={"w-full"}
                placeholder={"例如：30"}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="subscription-plan-validityUnit">有效期单位</FieldLabel>
              <NativeSelect
                id="subscription-plan-validityUnit"
                name="validityUnit"
                required
                defaultValue={plan?.validityUnit ?? "day"}
                className="w-full"
              >
                {[
                  { value: "day", label: "天" },
                  { value: "week", label: "周" },
                  { value: "month", label: "月" },
                  { value: "year", label: "年" },
                ].map(({ value, label }) => (
                  <NativeSelectOption key={value} value={value}>
                    {label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <Field orientation="horizontal">
            <Checkbox
              id="subscription-plan-isActive"
              name="isActive"
              defaultChecked={plan?.isActive ?? true}
            />
            <FieldLabel htmlFor="subscription-plan-isActive">启用</FieldLabel>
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
