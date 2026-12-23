import { Alert, AlertTitle } from "@/components/ui/alert";
import { FieldGroup, Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useState } from "react";

import { api, isOk } from "@/lib/api";

interface User {
  id: string;
  email: string;
  username: string;
  role: string;
  credits: number;
}
interface UserFormProps {
  user?: User;
  onClose: () => void;
  onSuccess: () => void;
  formId?: string;
}
interface UserFormValues {
  email: string;
  username: string;
  password?: string;
  role: string;
  credits?: number;
}

export function UserForm({ user, onClose, onSuccess, formId }: UserFormProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isEdit = !!user;

  async function handleFinish(values: UserFormValues) {
    setIsLoading(true);
    setError(null);
    const body: Record<string, string | number> = {
      email: values.email,
      username: values.username,
      role: values.role,
    };
    if (!user) {
      if (values.credits !== undefined) body.credits = values.credits;
    } else if (values.credits !== undefined && values.credits !== user.credits) {
      body.credits = values.credits;
      body.expectedCredits = user.credits;
    }
    if (!isEdit) body.password = values.password ?? "";

    try {
      const result = isEdit
        ? await api.users_id_route_put({ id: user!.id }, body)
        : await api.users_route_post(body);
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
          email: String(data.get("email") ?? ""),
          username: String(data.get("username") ?? ""),
          password: String(data.get("password") ?? ""),
          role: String(data.get("role") ?? ""),
          credits: data.get("credits") ? Number(data.get("credits")) : undefined,
        });
      }}
    >
      <fieldset disabled={isLoading} className="min-w-0 min-h-0">
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="user-email">邮箱</FieldLabel>
            <Input
              id="user-email"
              name="email"
              required
              defaultValue={user?.email ?? ""}
              type="email"
              placeholder={"user@example.com"}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="user-username">用户名</FieldLabel>
            <Input
              id="user-username"
              name="username"
              required
              defaultValue={user?.username ?? ""}
              placeholder={"username"}
            />
          </Field>
          {!isEdit && (
            <Field>
              <FieldLabel htmlFor="user-password">密码</FieldLabel>
              <Input
                id="user-password"
                name="password"
                required
                minLength={8}
                autoComplete="new-password"
                placeholder={"至少8个字符"}
                type="password"
              />
            </Field>
          )}
          <Field>
            <FieldLabel htmlFor="user-role">角色</FieldLabel>
            <NativeSelect
              id="user-role"
              name="role"
              required
              defaultValue={user?.role ?? "user"}
              className="w-full"
            >
              {[
                { value: "user", label: "普通用户" },
                { value: "admin", label: "管理员" },
              ].map(({ value, label }) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <Field>
            <FieldLabel htmlFor="user-credits">通用积分</FieldLabel>
            <Input
              id="user-credits"
              name="credits"
              required={isEdit}
              defaultValue={user?.credits}
              type="number"
              min={0}
              className={"w-full"}
              placeholder="留空使用系统默认积分"
            />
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
