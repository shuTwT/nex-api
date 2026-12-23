import { useEffect, useState } from "react";
import { Avatar, Card, Col, Row, Space, Statistic, Tag, Typography } from "antd";
import { api, responseData, isOk } from "@/lib/api";
import { CreditCard, Activity } from "lucide-react";
import { ConsolePageLoading } from "@/components/console-page-loading";

interface UserProfile {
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
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  async function loadProfile() {
    setIsLoading(true);
    const result = await api.personal_profile_route_get();
    const data = responseData<UserProfile>(result);
    if (isOk(result) && data) setProfile(data);
    setIsLoading(false);
  }
  useEffect(() => {
    loadProfile();
  }, []);
  if (isLoading) return <ConsolePageLoading />;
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
      <div>
        <Typography.Title level={2}>个人中心</Typography.Title>
        <Typography.Text type="secondary">查看和管理您的个人信息</Typography.Text>
      </div>
      <Row gutter={[24, 24]}>
        <Col span={24}>
          <Card>
            <Space size="large" wrap>
              <Avatar size={96} src={profile?.image}>
                {displayName?.charAt(0).toUpperCase() || "U"}
              </Avatar>
              <div>
                <Typography.Title level={3}>{displayName}</Typography.Title>
                <Space wrap>
                  <Tag>{profile?.email}</Tag>
                  <Tag color={profile?.role === "admin" ? "purple" : "default"}>
                    {profile?.role === "admin" ? "管理员" : "普通用户"}
                  </Tag>
                  <Tag>ID: {profile?.id}</Tag>
                  <Tag>
                    注册时间:
                    {profile?.createdAt
                      ? new Date(profile.createdAt).toLocaleDateString("zh-CN")
                      : "-"}
                  </Tag>
                </Space>
              </div>
            </Space>
          </Card>
        </Col>
      </Row>
      <Card title="统计信息" className="h-full">
        <Row gutter={[16, 16]}>
          {statsCards.map((stat) => (
            <Col span={12} key={stat.title}>
              <Card size="small">
                <Statistic title={stat.title} value={stat.value} prefix={stat.icon} />
              </Card>
            </Col>
          ))}
        </Row>
      </Card>
    </div>
  );
}
