import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useEffect, useState } from "react";

import { ConsolePageHeader } from "@/components/console-page-header";
import { api, responseData, isOk } from "@/lib/api";
import { CreditCard, Activity } from "lucide-react";
import { ConsolePageLoading } from "@/components/console-page-loading";

import { Form, Input, Button, Table, Tabs } from "antd";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import type { components } from "@/api/generated/schema";

type Subscription = components["schemas"]["model.SubscriptionDTO"];
interface UserProfile {
  providers?: string[];
  history?: Subscription[];
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  username: string;
  role: string;
  createdAt: string;
  totalCreditsSpent: number;
  totalRequests: number;
}

export default function PersonalPage() {
  const { refreshUser } = useAuth();
  const [saving, setSaving] = useState(false);
  const [passwordForm] = Form.useForm();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  async function loadProfile() {
    setIsLoading(true);
    try {
      const result = await api.personal_profile_route_get();
      const data = responseData<UserProfile>(result);
      if (isOk(result) && data) setProfile(data);
    } catch {
      toast.error("加载个人资料失败");
    } finally {
      setIsLoading(false);
    }
  }
  useEffect(() => {
    loadProfile();
  }, []);
  if (isLoading) return <ConsolePageLoading />;
  if (!profile) return <Button onClick={loadProfile}>重新加载个人资料</Button>;
  async function save(values: { name: string; username: string; image: string; email: string }) {
    setSaving(true);
    try {
      const result = await api.personal_profile_route_put(values);
      if (!isOk(result)) return toast.error(result.msg || "保存失败");
      setProfile(responseData<UserProfile>(result));
      toast.success("资料已更新");
      await refreshUser();
    } catch {
      toast.error("更新资料失败");
    } finally {
      setSaving(false);
    }
  }
  async function changePassword(values: { currentPassword: string; newPassword: string }) {
    setSaving(true);
    try {
      const result = await api.personal_profile_password_route_put(values);
      if (!isOk(result)) return toast.error(result.msg || "修改密码失败");
      passwordForm.resetFields();
      toast.success("密码已修改");
    } catch {
      toast.error("修改密码失败");
    } finally {
      setSaving(false);
    }
  }
  const displayName = profile?.name || profile?.username;
  const statsCards = [
    {
      title: "累计消耗（积分）",
      value: profile?.totalCreditsSpent || 0,
      icon: <Activity size={20} />,
    },
    {
      title: "成功调用次数",
      value: profile?.totalRequests || 0,
      icon: <CreditCard size={20} />,
    },
  ];
  return (
    <div className="flex flex-col gap-6">
      <ConsolePageHeader title="个人中心" subtitle="查看和管理您的个人信息" />
      <div className="grid gap-6 ">
        <div className="min-w-0">
          <Card>
            <CardContent className="min-w-0">
              <div className="flex items-center flex-wrap gap-6">
                <Avatar className="size-24">
                  <AvatarImage src={profile?.image ?? undefined} alt={displayName} />
                  <AvatarFallback>{displayName?.charAt(0).toUpperCase() || "U"}</AvatarFallback>
                </Avatar>
                <div>
                  <h2 className="text-lg font-semibold">{displayName}</h2>
                  <div className="flex items-center flex-wrap gap-2">
                    <Badge variant={"secondary"}>{profile?.email}</Badge>
                    <Badge variant={profile?.role === "admin" ? "outline" : "outline"}>
                      {profile?.role === "admin" ? "管理员" : "普通用户"}
                    </Badge>
                    <Badge variant={"secondary"}>ID: {profile?.id}</Badge>
                    <Badge variant={"secondary"}>
                      注册时间:
                      {profile?.createdAt ? new Date(profile.createdAt).toLocaleDateString("zh-CN") : "-"}
                    </Badge>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
      <Card>
        <CardContent>
          <Tabs
            items={[
              {
                key: "profile",
                label: "编辑资料",
                children: (
                  <Form
                    layout="vertical"
                    className="max-w-lg"
                    initialValues={{
                      username: profile.username,
                      email: profile.email,
                      name: profile.name || "",
                      image: profile.image || "",
                    }}
                    onFinish={save}
                  >
                    <Form.Item label="昵称" name="name">
                      <Input allowClear />
                    </Form.Item>
                    <Form.Item
                      label="用户名"
                      name="username"
                      rules={[{ required: true, min: 3, max: 20, message: "用户名需为 3 到 20 个字符" }]}
                    >
                      <Input />
                    </Form.Item>
                    <Form.Item
                      label="邮箱"
                      name="email"
                      rules={[{ required: true, type: "email", message: "请输入有效邮箱" }]}
                    >
                      <Input />
                    </Form.Item>
                    <Form.Item label="头像地址" name="image">
                      <Input allowClear placeholder="https://…" />
                    </Form.Item>
                    <p className="mb-4">
                      已关联登录方式　{profile.providers?.join("、") || "暂无第三方关联"}
                    </p>
                    <Button type="primary" htmlType="submit" loading={saving}>
                      保存资料
                    </Button>
                  </Form>
                ),
              },
              {
                key: "password",
                label: "修改密码",
                children: (
                  <Form form={passwordForm} layout="vertical" className="max-w-lg" onFinish={changePassword}>
                    <Form.Item
                      label="当前密码"
                      name="currentPassword"
                      rules={[{ required: true, message: "请输入当前密码" }]}
                    >
                      <Input.Password autoComplete="current-password" />
                    </Form.Item>
                    <Form.Item
                      label="新密码"
                      name="newPassword"
                      rules={[{ required: true, min: 8, max: 100, message: "请输入 8 到 100 个字符" }]}
                    >
                      <Input.Password autoComplete="new-password" />
                    </Form.Item>
                    <Button type="primary" htmlType="submit" loading={saving}>
                      修改密码
                    </Button>
                  </Form>
                ),
              },
              {
                key: "history",
                label: "订阅历史",
                children: (
                  <Table<Subscription>
                    dataSource={profile.history || []}
                    rowKey="id"
                    scroll={{ x: 600 }}
                    columns={[
                      { title: "套餐", dataIndex: "planName" },
                      { title: "剩余 / 总积分", render: (_, r) => r.remainingCredits + " / " + r.credits },
                      {
                        title: "开通时间",
                        dataIndex: "startDate",
                        render: (v: string) => new Date(v).toLocaleString("zh-CN"),
                      },
                      {
                        title: "到期时间",
                        dataIndex: "endDate",
                        render: (v: string) => new Date(v).toLocaleString("zh-CN"),
                      },
                      {
                        title: "状态",
                        render: (_, r) =>
                          r.isActive
                            ? "生效中"
                            : Date.parse(r.endDate || "") <= Date.now()
                              ? "已过期"
                              : "未生效",
                      },
                    ]}
                  />
                ),
              },
            ]}
          />
        </CardContent>
      </Card>
      <Card className="h-full">
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>统计信息</CardTitle>
        </CardHeader>
        <CardContent className="min-w-0">
          <div className="grid gap-6 sm:grid-cols-2">
            {statsCards.map((stat) => (
              <div key={stat.title} className="min-w-0">
                <Card size="sm">
                  <CardContent className="min-w-0">
                    <div className="flex flex-col gap-2">
                      <span className="text-sm text-muted-foreground">{stat.title}</span>
                      <div className="flex items-center gap-2 text-2xl font-semibold tabular-nums">
                        {stat.icon}
                        {stat.value.toLocaleString()}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
