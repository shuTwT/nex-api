import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useEffect, useState } from "react";

import { ConsolePageHeader } from "@/components/console-page-header";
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
