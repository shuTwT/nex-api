import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent, CardAction } from "@/components/ui/card";
import { Field, FieldLabel, FieldGroup, FieldDescription } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useEffect, useState } from "react";

import { Save, Settings as SettingsIcon, Upload, Plus, Trash2 } from "lucide-react";
import { ConsolePageHeader } from "@/components/console-page-header";
import { api, responseData, isOk } from "@/lib/api";
import { ConsolePageLoading } from "@/components/console-page-loading";
import { toast } from "sonner";

interface SystemSetting {
  id: string;
  key: string;
  value: string;
  category: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}
interface DefaultSetting {
  key: string;
  value: string;
  category: string;
  description: string;
}
interface PaymentSettings {
  basic: DefaultSetting[];
  alipay: DefaultSetting[];
  wechat: DefaultSetting[];
  epay?: DefaultSetting[];
}
interface OperationSettings {
  basic: DefaultSetting[];
  announcement: DefaultSetting[];
}
interface DefaultSettings {
  general: DefaultSetting[];
  operation: OperationSettings;
  payment: PaymentSettings;
  oauth?: { basic: DefaultSetting[] };
}
interface OAuthProvider {
  id: string;
  name: string;
  clientId: string;
  clientSecret: string;
  authorizationUrl: string;
  tokenUrl: string;
  userInfoUrl: string;
  scopes: string;
  userIdField: string;
  emailField: string;
  usernameField: string;
  roleField: string;
}
interface OIDCProvider {
  name: string;
  issuer: string;
  clientId: string;
  clientSecret: string;
  scopes: string;
}
const PEM_FILE_FIELDS = [
  "wechatPayPrivateKey",
  "wechatPayPublicKey",
  "wechatPayPaymentPublicKey",
  "epayMerchantPrivateKey",
  "epayPlatformPublicKey",
];
const SELECT_SETTING_OPTIONS: Record<string, { value: string; label: string }[]> = {
  epayVersion: [
    { value: "v1", label: "V1（MD5 签名，submit.php 跳转）" },
    { value: "v2", label: "V2（RSA 签名，/api/pay 接口）" },
  ],
};
// 仅在对应易支付协议版本下展示的字段；未配置时后端按 V1 处理
const EPAY_FIELD_VERSIONS: Record<string, string> = {
  epayKey: "v1",
  epayMerchantPrivateKey: "v2",
  epayPlatformPublicKey: "v2",
};
// 易支付卡片在前端固定字段顺序，不依赖接口返回的数组顺序
const EPAY_FIELD_ORDER = [
  "epayEnabled",
  "epayApiUrl",
  "epayPid",
  "epayVersion",
  "epayKey",
  "epayMerchantPrivateKey",
  "epayPlatformPublicKey",
];
function sortEpaySettings(entries: DefaultSetting[] | undefined) {
  if (!entries) return entries;
  const order = new Map(EPAY_FIELD_ORDER.map((key, index) => [key, index]));
  return [...entries].sort(
    (a, b) => (order.get(a.key) ?? EPAY_FIELD_ORDER.length) - (order.get(b.key) ?? EPAY_FIELD_ORDER.length),
  );
}
function createOAuthProviderID() {
  const browserCrypto = globalThis.crypto;
  return typeof browserCrypto?.randomUUID === "function"
    ? `oauth-${browserCrypto.randomUUID()}`
    : `oauth-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [defaultSettings, setDefaultSettings] = useState<DefaultSettings | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [oauthProviders, setOauthProviders] = useState<OAuthProvider[]>([]);
  const [oidcProvider, setOIDCProvider] = useState<OIDCProvider | null>(null);
  async function loadSettings() {
    const result = await api.system_settings_route_get();
    const data = responseData<SystemSetting[]>(result);
    if (data) {
      const settingsMap = Object.fromEntries(data.map((setting) => [setting.key, setting.value]));
      try {
        if (settingsMap.oauthProviders) {
          const providers = JSON.parse(settingsMap.oauthProviders) as OAuthProvider[];
          const legacyGitHub = providers.find((provider) => provider.id.trim().toLowerCase() === "github");
          if (legacyGitHub) {
            settingsMap.githubOAuthClientId ||= legacyGitHub.clientId;
            settingsMap.githubOAuthClientSecret ||= legacyGitHub.clientSecret;
          }
          setOauthProviders(providers.filter((provider) => provider.id.trim().toLowerCase() !== "github"));
        }
        if (settingsMap.oidcProvider) setOIDCProvider(JSON.parse(settingsMap.oidcProvider) as OIDCProvider);
      } catch {
        /* keep empty provider list on parse failure */
      }
      setSettings(settingsMap);
    }
    setIsLoading(false);
  }
  async function loadDefaultSettings() {
    const result = await api.system_settings_defaults_route_get();
    const data = responseData<DefaultSettings>(result);
    if (data) setDefaultSettings(data);
  }
  useEffect(() => {
    loadSettings();
    loadDefaultSettings();
  }, []);
  function handleSettingChange(key: string, value: string) {
    setSettings((previous) => ({ ...previous, [key]: value }));
  }
  async function handleSave() {
    setIsSaving(true);
    const settingsToUpdate = [
      ...Object.entries(settings)
        .filter(([key]) => key !== "oauthProviders" && key !== "oidcProvider")
        .map(([key, value]) => ({ key, value })),
      { key: "oauthProviders", value: JSON.stringify(oauthProviders) },
      { key: "oidcProvider", value: oidcProvider ? JSON.stringify(oidcProvider) : "" },
    ];
    const result = await api.system_settings_route_put({ settings: settingsToUpdate });
    if (isOk(result)) toast.success("设置保存成功");
    else toast.error(result.msg || "设置保存失败");
    setIsSaving(false);
  }
  function addOAuthProvider() {
    setOauthProviders((previous) => [
      ...previous,
      {
        id: createOAuthProviderID(),
        name: "",
        clientId: "",
        clientSecret: "",
        authorizationUrl: "",
        tokenUrl: "",
        userInfoUrl: "",
        scopes: "",
        userIdField: "",
        emailField: "",
        usernameField: "",
        roleField: "",
      },
    ]);
  }
  function removeOAuthProvider(id: string) {
    setOauthProviders((previous) => previous.filter((provider) => provider.id !== id));
  }
  function updateOAuthProvider(id: string, field: keyof OAuthProvider, value: string) {
    setOauthProviders((previous) =>
      previous.map((provider) => (provider.id === id ? { ...provider, [field]: value } : provider)),
    );
  }
  function handleFileUpload(key: string) {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".pem";
    input.onchange = (event: Event) => {
      const file = (event.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (loadEvent) => {
        handleSettingChange(key, String(loadEvent.target?.result || "").trim());
        toast.success(`已成功读取 ${file.name}`);
      };
      reader.onerror = () => toast.error("文件读取失败");
      reader.readAsText(file);
    };
    input.click();
  }
  function renderSetting(setting: DefaultSetting) {
    const value = settings[setting.key] ?? setting.value;
    const epayVersion = settings.epayVersion ?? "v1";
    if (EPAY_FIELD_VERSIONS[setting.key] && EPAY_FIELD_VERSIONS[setting.key] !== epayVersion) return null;
    if (value === "true" || value === "false")
      return (
        <Field key={setting.key}>
          <FieldLabel>{setting.description || setting.key}</FieldLabel>
          <Switch
            checked={value === "true"}
            onCheckedChange={(checked) => handleSettingChange(setting.key, checked ? "true" : "false")}
          />
        </Field>
      );
    if (SELECT_SETTING_OPTIONS[setting.key])
      return (
        <Field key={setting.key}>
          <FieldLabel>{setting.description || setting.key}</FieldLabel>
          <NativeSelect
            className="w-full"
            value={value || ""}
            onChange={(e) => {
              const selected = e.target.value;
              handleSettingChange(setting.key, selected);
            }}
          >
            <NativeSelectOption value="" disabled>
              默认 V1
            </NativeSelectOption>
            {SELECT_SETTING_OPTIONS[setting.key].map(({ value, label }) => (
              <NativeSelectOption key={value} value={value}>
                {label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      );
    if (setting.key === "announcementContent")
      return (
        <Field key={setting.key}>
          <FieldLabel>{setting.description || setting.key}</FieldLabel>
          <Textarea
            value={value}
            onChange={(event) => handleSettingChange(setting.key, event.target.value)}
            placeholder={setting.value}
            rows={8}
          />
        </Field>
      );
    if (PEM_FILE_FIELDS.includes(setting.key))
      return (
        <Field key={setting.key}>
          <FieldLabel>{setting.description || setting.key}</FieldLabel>
          <Button onClick={() => handleFileUpload(setting.key)} variant="outline">
            <Upload />
            上传 .pem 文件
          </Button>
          <Textarea
            className={"mt-2"}
            value={value}
            onChange={(event) => handleSettingChange(setting.key, event.target.value)}
            placeholder={setting.value}
            rows={6}
          />
        </Field>
      );
    return (
      <Field key={setting.key}>
        <FieldLabel>{setting.description || setting.key}</FieldLabel>
        <Input
          value={value}
          onChange={(event) => handleSettingChange(setting.key, event.target.value)}
          placeholder={setting.value}
        />
      </Field>
    );
  }
  function settingsCard(title: string, entries: DefaultSetting[] | undefined) {
    return (
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>{title}</CardTitle>
        </CardHeader>
        <CardContent className="min-w-0">
          <FieldGroup className="mt-4">{entries?.map(renderSetting)}</FieldGroup>
        </CardContent>
      </Card>
    );
  }
  function githubOAuthContent() {
    return (
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>GitHub OAuth App</CardTitle>
        </CardHeader>
        <CardContent className="min-w-0">
          <p className="text-muted-foreground">
            在 GitHub OAuth App 中将授权回调 URL 配置为“当前站点域名 + /api/auth/callback/github”。
          </p>
          <FieldGroup className="mt-4">
            <Field>
              <FieldLabel>Client ID</FieldLabel>
              <Input
                value={settings.githubOAuthClientId ?? ""}
                onChange={(event) => handleSettingChange("githubOAuthClientId", event.target.value)}
                autoComplete={"off"}
              />
            </Field>
            <Field>
              <FieldLabel>Client Secret</FieldLabel>
              <Input
                value={settings.githubOAuthClientSecret ?? ""}
                onChange={(event) => handleSettingChange("githubOAuthClientSecret", event.target.value)}
                autoComplete={"new-password"}
                type="password"
              />
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>
    );
  }
  function oidcContent() {
    const provider = oidcProvider ?? {
      name: "",
      issuer: "",
      clientId: "",
      clientSecret: "",
      scopes: "openid profile email",
    };
    const update = (field: keyof OIDCProvider, value: string) =>
      setOIDCProvider((previous) => ({ ...(previous ?? provider), [field]: value }));
    return (
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>自定义 OIDC 提供商</CardTitle>
        </CardHeader>
        <CardContent className="min-w-0">
          <p className="text-muted-foreground">
            填写发行方（Issuer）后，系统会自动读取其 OpenID Connect discovery 文档。授权回调 URL
            为“当前站点域名 + /api/auth/callback/custom-oidc”。
          </p>
          <FieldGroup className="mt-4">
            <div className="grid gap-4 md:grid-cols-2">
              <Field>
                <FieldLabel>显示名称</FieldLabel>
                <Input
                  value={provider.name}
                  onChange={(event) => update("name", event.target.value)}
                  placeholder={"例如：公司统一登录"}
                />
              </Field>
              <Field>
                <FieldLabel>Issuer URL</FieldLabel>
                <Input
                  value={provider.issuer}
                  onChange={(event) => update("issuer", event.target.value)}
                  placeholder={"https://login.example.com"}
                />
              </Field>
              <Field>
                <FieldLabel>Client ID</FieldLabel>
                <Input
                  value={provider.clientId}
                  onChange={(event) => update("clientId", event.target.value)}
                  autoComplete={"off"}
                />
              </Field>
              <Field>
                <FieldLabel>Client Secret</FieldLabel>
                <Input
                  value={provider.clientSecret}
                  onChange={(event) => update("clientSecret", event.target.value)}
                  autoComplete={"new-password"}
                  type="password"
                />
              </Field>
              <Field className={"md:col-span-2"}>
                <FieldLabel>Scopes</FieldLabel>
                <Input
                  value={provider.scopes}
                  onChange={(event) => update("scopes", event.target.value)}
                  placeholder={"openid profile email"}
                />
                <FieldDescription>
                  系统始终会请求 openid；留空时默认使用 openid profile email。
                </FieldDescription>
              </Field>
            </div>
          </FieldGroup>
        </CardContent>
      </Card>
    );
  }
  function oauthContent() {
    return (
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>自定义 OAuth 提供商</CardTitle>
          <CardAction>
            {
              <Button onClick={addOAuthProvider}>
                <Plus />
                添加提供商
              </Button>
            }
          </CardAction>
        </CardHeader>
        <CardContent className="min-w-0">
          {oauthProviders.length === 0 ? (
            <span className="text-muted-foreground">暂无自定义 OAuth 提供商，点击上方按钮添加</span>
          ) : (
            <Accordion multiple>
              {oauthProviders.map((provider) => (
                <AccordionItem value={provider.id} key={provider.id}>
                  <div className="flex items-center gap-2">
                    <AccordionTrigger className="flex-1">{provider.name || "未命名提供商"}</AccordionTrigger>
                    <Button
                      onClick={(event) => {
                        event.stopPropagation();
                        removeOAuthProvider(provider.id);
                      }}
                      variant="destructive"
                      size="sm"
                    >
                      <Trash2 />
                      删除
                    </Button>
                  </div>
                  <AccordionContent>
                    <FieldGroup className="mt-4">
                      <div className="grid gap-4 md:grid-cols-2">
                        {(
                          [
                            ["name", "提供商名称", "例如: Google, Auth0", ""],
                            ["clientId", "Client ID", "Client ID", ""],
                            ["clientSecret", "Client Secret", "Client Secret", "password"],
                            [
                              "authorizationUrl",
                              "AUTHORIZATION_URL",
                              "https://example.com/oauth/authorize",
                              "",
                            ],
                            ["tokenUrl", "TOKEN_URL", "https://example.com/oauth/token", ""],
                            ["userInfoUrl", "USER_INFO_URL", "https://example.com/api/user", ""],
                            ["scopes", "Scopes", "read,write,profile", ""],
                            ["userIdField", "用户 ID 字段", "id", ""],
                            ["emailField", "邮箱字段", "email", ""],
                            ["usernameField", "用户名字段", "username", ""],
                            ["roleField", "角色字段（不生效）", "role", ""],
                          ] as const
                        ).map(([field, label, placeholder, type]) => (
                          <Field key={field}>
                            <FieldLabel>{label}</FieldLabel>
                            <Input
                              type={type || undefined}
                              value={provider[field]}
                              onChange={(event) =>
                                updateOAuthProvider(provider.id, field, event.target.value)
                              }
                              placeholder={placeholder}
                            />
                          </Field>
                        ))}
                      </div>
                    </FieldGroup>
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          )}
        </CardContent>
      </Card>
    );
  }
  if (isLoading || !defaultSettings) return <ConsolePageLoading />;
  const tabItems = [
    {
      key: "general",
      icon: <SettingsIcon size={16} className="inline-block align-middle" />,
      label: "通用设置",
      children: settingsCard("通用设置", defaultSettings.general),
    },
    {
      key: "operation",
      icon: <SettingsIcon size={16} className="inline-block align-middle" />,
      label: "运营设置",
      children: (
        <div className="flex flex-col gap-6">
          {settingsCard("基本设置", defaultSettings.operation.basic)}
          {settingsCard("公告设置", defaultSettings.operation.announcement)}
        </div>
      ),
    },
    {
      key: "payment",
      icon: <SettingsIcon size={16} className="inline-block align-middle" />,
      label: "支付设置",
      children: (
        <div className="flex flex-col gap-6">
          {settingsCard("基本设置", defaultSettings.payment.basic)}
          {settingsCard("支付宝设置", defaultSettings.payment.alipay)}
          {settingsCard("微信设置", defaultSettings.payment.wechat)}
          {settingsCard("易支付设置", sortEpaySettings(defaultSettings.payment.epay))}
        </div>
      ),
    },
    {
      key: "oauth",
      icon: <SettingsIcon size={16} className="inline-block align-middle" />,
      label: "OAuth 设置",
      children: (
        <div className="flex flex-col gap-6">
          {githubOAuthContent()}
          {oidcContent()}
          {oauthContent()}
        </div>
      ),
    },
  ];
  return (
    <div className="flex flex-col gap-6">
      <ConsolePageHeader title="系统设置" subtitle="管理系统配置">
        <Button onClick={handleSave} disabled={isSaving}>
          {isSaving ? <Spinner /> : <Save />}保存设置
        </Button>
      </ConsolePageHeader>
      <Tabs defaultValue="general">
        <div className="overflow-x-auto overflow-y-hidden">
          <TabsList>
            {tabItems.map((tab) => (
              <TabsTrigger key={tab.key} value={tab.key}>
                {tab.icon}
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {tabItems.map((tab) => (
          <TabsContent key={tab.key} value={tab.key}>
            {tab.children}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
