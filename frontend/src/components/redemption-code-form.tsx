import { Alert, AlertTitle } from "@/components/ui/alert";
import { FieldGroup, Field, FieldLabel, FieldDescription } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useEffect, useState } from "react";

import { api, responseData, isOk } from "@/lib/api";

interface RedemptionCodeFormProps {
  onSuccess: () => void;
  formId: string;
}
interface RedemptionCodeValues {
  type: "subscription" | "quota";
  count: number;
  planId?: string;
  credits?: number;
  expiresAt?: string;
}

export function RedemptionCodeForm({ onSuccess, formId }: RedemptionCodeFormProps) {
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [plans, setPlans] = useState<{ id: string; title: string }[]>([]);
  const [plansLoading, setPlansLoading] = useState(true);
  const [type, setType] = useState<RedemptionCodeValues["type"]>("subscription");

  useEffect(() => {
    async function loadPlans() {
      setPlansLoading(true);
      const result = await api.redemption_codes_plans_route_get();
      const data = responseData<{ id: string; title: string }[]>(result);
      if (data) setPlans(data);
      setPlansLoading(false);
    }
    void loadPlans();
  }, []);

  async function handleFinish(values: RedemptionCodeValues) {
    setError(null);
    setIsLoading(true);
    const body: Record<string, string | number> = {
      type: values.type,
      count: values.count,
    };
    if (values.type === "subscription") body.planId = values.planId ?? "";
    if (values.type === "quota") body.credits = values.credits ?? 0;
    if (values.expiresAt) body.expiresAt = new Date(values.expiresAt).toISOString();
    try {
      const result = await api.redemption_codes_route_post(body);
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
        if (type === "subscription" && !data.get("planId")) {
          setError("请选择订阅计划");
          return;
        }
        void handleFinish({
          type,
          count: Number(data.get("count")),
          planId: String(data.get("planId") ?? ""),
          credits: Number(data.get("credits")),
          expiresAt: String(data.get("expiresAt") ?? ""),
        });
      }}
    >
      <fieldset disabled={isLoading} className="min-w-0 min-h-0">
        <FieldGroup>
          <div className="grid gap-4 md:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="redemption-code-type">兑换码类型</FieldLabel>
              <NativeSelect
                id="redemption-code-type"
                name="type"
                required
                value={type}
                onChange={(e) => setType(e.target.value === "quota" ? "quota" : "subscription")}
                className="w-full"
              >
                {[
                  { value: "subscription", label: "订阅" },
                  { value: "quota", label: "积分" },
                ].map(({ value, label }) => (
                  <NativeSelectOption key={value} value={value}>
                    {label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Field>
              <FieldLabel htmlFor="redemption-code-count">生成数量</FieldLabel>
              <Input
                id="redemption-code-count"
                name="count"
                required
                defaultValue={1}
                type="number"
                min={1}
                max={1000}
                className={"w-full"}
                placeholder={"1-1000"}
              />
            </Field>
            {type === "subscription" && (
              <Field className="md:col-span-2">
                <FieldLabel htmlFor="redemption-code-planId">订阅计划</FieldLabel>
                <NativeSelect
                  id="redemption-code-planId"
                  name="planId"
                  required
                  defaultValue=""
                  disabled={plansLoading}
                  className="w-full"
                >
                  <NativeSelectOption value="" disabled>
                    {plansLoading ? "加载中..." : "选择订阅计划"}
                  </NativeSelectOption>
                  {plans
                    .map((plan) => ({
                      value: plan.id,
                      label: plan.title,
                    }))
                    .map(({ value, label }) => (
                      <NativeSelectOption key={value} value={value}>
                        {label}
                      </NativeSelectOption>
                    ))}
                </NativeSelect>
                <FieldDescription>
                  {plans.length === 0 && !plansLoading ? "暂无可用的订阅计划，请先创建订阅计划" : undefined}
                </FieldDescription>
              </Field>
            )}
            {type === "quota" && (
              <Field className="md:col-span-2">
                <FieldLabel htmlFor="redemption-code-credits">积分数量</FieldLabel>
                <Input
                  id="redemption-code-credits"
                  name="credits"
                  required
                  type="number"
                  min={1}
                  className={"w-full"}
                  placeholder={"请输入积分数量"}
                />
              </Field>
            )}
            <Field className="md:col-span-2">
              <FieldLabel htmlFor="redemption-code-expiresAt">过期时间</FieldLabel>
              <Input
                id="redemption-code-expiresAt"
                name="expiresAt"
                type={"datetime-local"}
                min={new Date().toISOString().slice(0, 16)}
              />
              <FieldDescription>留空则为永久有效</FieldDescription>
            </Field>
          </div>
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
