import { Alert, AlertTitle, AlertAction } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardAction } from "@/components/ui/card";
import { Empty, EmptyHeader, EmptyDescription } from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";

import {
  Activity,
  Coins,
  Users,
  Wallet,
  RefreshCw,
  Ticket,
  ChartNoAxesCombined,
  ArrowUpRight,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { ConsolePageHeader } from "@/components/console-page-header";
import { api, responseData } from "@/lib/api";
import type { components } from "@/api/generated/schema";
import { UsageTrendChart } from "@/components/usage-trend-chart";
import { PlanUsage } from "@/components/plan-usage";
import { ConsolePageLoading } from "@/components/console-page-loading";

type Schema = components["schemas"];
type Rank = Required<Schema["model.OverviewRank"]>;
type Day = Required<Schema["model.OverviewDay"]>;
type Overview = {
  days: Day[];
  apis: Rank[];
  recent: Required<Schema["model.DashboardActivityResp"]>[];
  personal?: Required<Schema["model.PersonalOverview"]>;
  platform?: Required<Schema["model.PlatformOverview"]> & { topUsers: Rank[] };
};
type Scope = "personal" | "platform";
const num = new Intl.NumberFormat("zh-CN");
const money = new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY" });
function Metric({
  icon: Icon,
  title,
  value,
  children,
}: {
  icon: LucideIcon;
  title: string;
  value: string;
  children: ReactNode;
}) {
  return (
    <Card size="sm">
      <CardContent className="min-w-0">
        <div className="sm:p-2">
          <div className="flex items-center justify-between gap-1">
            <span className="text-muted-foreground">{title}</span>
            <Icon className="hidden sm:block" size={17} color={"var(--primary)"} />
          </div>
          <div className="my-2 text-xl font-semibold tabular-nums tracking-tight [overflow-wrap:anywhere] md:text-2xl">
            {value}
          </div>
          <div
            className="flex flex-wrap gap-x-3 gap-y-1 text-xs"
            style={{ color: "var(--muted-foreground)" }}
          >
            {children}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
function Ranking({
  rows,
  users = false,
  platform = false,
}: {
  rows: Rank[];
  users?: boolean;
  platform?: boolean;
}) {
  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>{users ? "用户消耗排行" : platform ? "热门 API" : "常用 API"}</CardTitle>
        <CardAction>{<span className="text-muted-foreground">近 7 天</span>}</CardAction>
      </CardHeader>
      <CardContent className="min-w-0">
        {!rows.length ? (
          <Empty>
            <EmptyHeader>
              <EmptyDescription>暂无排行数据</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ol className="grid gap-3">
            {rows.map((row, i) => (
              <li key={row.id} className="flex min-w-0 items-center gap-3">
                <span
                  className="font-medium tabular-nums"
                  style={{ color: i < 3 ? "var(--primary)" : "var(--muted-foreground)" }}
                >
                  0{i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex justify-between gap-2">
                    <span className="truncate" title={row.name}>
                      {row.name || "已删除"}
                    </span>
                    <strong className="shrink-0 tabular-nums">
                      {num.format(row.value)} {users ? "积分" : "次"}
                    </strong>
                  </div>
                  <Progress
                    className="w-full"
                    aria-label="消耗占比"
                    value={Math.max(0, Math.min(100, (row.value / rows[0].value) * 100 || 0))}
                  />
                </div>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
function Trend({ days, metric }: { days: Day[]; metric: "calls" | "credits" | "revenueCents" }) {
  const revenue = metric === "revenueCents";
  const title = revenue ? "收入趋势" : metric === "calls" ? "调用量趋势" : "积分消耗趋势";
  const values = days.map((d) => d[metric]);
  const total = values.reduce((a, b) => a + b, 0);
  const unit = revenue ? "元" : metric === "calls" ? "次" : "积分";
  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>{title}</CardTitle>
        <CardAction>{<span className="text-muted-foreground">近 7 天</span>}</CardAction>
      </CardHeader>
      <CardContent className="min-w-0">
        <div className="mb-4 flex items-baseline gap-2">
          <strong className="text-xl tabular-nums">
            {revenue ? money.format(total / 100) : num.format(total) + " " + unit}
          </strong>
          <span className="text-muted-foreground">累计</span>
        </div>
        <UsageTrendChart
          label={title}
          values={values.map((v) => (revenue ? v / 100 : v))}
          labels={days.map((d) => d.date.slice(5).replace("-", "/"))}
          unit={unit}
          color={revenue ? "#0d9488" : "#3b82f6"}
        />
      </CardContent>
    </Card>
  );
}
function Recent({ rows, platform }: { rows: Overview["recent"]; platform: boolean }) {
  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>{platform ? "异常调用记录" : "最近调用记录"}</CardTitle>
        <CardAction>{<span className="text-muted-foreground">最近 10 条</span>}</CardAction>
      </CardHeader>
      <CardContent className="min-w-0">
        {!rows.length ? (
          <Empty>
            <EmptyHeader>
              <EmptyDescription>{platform ? "暂无失败调用" : "暂无调用记录"}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          rows.map((r, i) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-2 py-3"
              style={{ borderTop: i ? "1px solid " + "var(--border)" : undefined }}
            >
              <div className="min-w-0">
                <div className="truncate font-medium" title={r.apiName}>
                  {r.apiName || "已删除 API"}
                </div>
                <span className="text-xs text-muted-foreground">
                  {new Date(r.createdAt).toLocaleString("zh-CN")}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <Badge
                  variant={
                    r.status === "default" ? "default" : r.status === "reserved" ? "outline" : "destructive"
                  }
                >
                  {r.status === "success" ? "已结算" : r.status === "reserved" ? "预扣中" : "失败 · 未计费"}
                </Badge>
                {!platform && (
                  <span className="tabular-nums">
                    {num.format(r.status === "failed" ? 0 : r.credits)} 积分
                  </span>
                )}
              </div>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}
function Content({ data }: { data: Overview }) {
  const { platform: p, personal: me, days } = data;
  const today = days[days.length - 1];
  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-5">
        {p && (
          <>
            <Metric icon={Users} title="用户总数" value={num.format(p.users)}>
              <span>今日新增 {num.format(p.newUsers)}</span>
              <span title="今日有已完成调用的用户">今日活跃 {num.format(p.activeUsers)}</span>
            </Metric>
            <Metric icon={Wallet} title="今日收入" value={money.format(today.revenueCents / 100)}>
              本月 {money.format(p.monthRevenueCents / 100)}
            </Metric>
            <Metric icon={Activity} title="今日全站调用" value={num.format(today.calls)}>
              成功率 {today.calls ? ((today.success / today.calls) * 100).toFixed(2) + "%" : "—"}
            </Metric>
            <Metric icon={Coins} title="今日消耗积分" value={num.format(today.credits)}>
              近 7 天 {num.format(days.reduce((sum, day) => sum + day.credits, 0))} 积分
            </Metric>
          </>
        )}
        {me && (
          <>
            <Metric icon={Wallet} title="账户积分余额" value={num.format(me.balance)}>
              <Link to="/console/wallet">前往钱包 ↗</Link>
            </Metric>
            <Metric icon={Activity} title="今日调用次数" value={num.format(today.calls)}>
              成功 {num.format(today.success)} 次
            </Metric>
            <Metric icon={Coins} title="今日消耗积分" value={num.format(today.credits)}>
              按已结算调用统计
            </Metric>
            <Metric icon={ChartNoAxesCombined} title="本月消耗积分" value={num.format(me.monthCredits)}>
              <Link to="/console/usage">查看用量 ↗</Link>
            </Metric>
          </>
        )}
      </div>
      {p && (
        <Card size="sm">
          <CardContent className="min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex flex-wrap items-center gap-2">
                <span>
                  待支付订单 <Badge variant={"secondary"}>{num.format(p.pendingOrders)}</Badge>
                </span>
                <span className="inline-flex items-center gap-2">
                  <Ticket size={18} />
                  待处理工单{" "}
                  <Badge variant={p.pendingTickets ? "outline" : "outline"}>{p.pendingTickets}</Badge>
                </span>
              </div>
              <Link className="inline-flex items-center gap-1" to="/console/tickets">
                工单中心 <ArrowUpRight size={15} />
              </Link>
            </div>
          </CardContent>
        </Card>
      )}
      {me && <PlanUsage summary={me} />}
      {p ? (
        <>
          <div className="grid gap-5 xl:grid-cols-2">
            <Trend days={days} metric="revenueCents" />
            <Trend days={days} metric="calls" />
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <Ranking rows={data.apis} platform />
            <Ranking rows={p.topUsers} users />
          </div>
        </>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Trend days={days} metric="credits" />
          <Ranking rows={data.apis} />
        </div>
      )}
      <Recent rows={data.recent} platform={!!p} />
    </>
  );
}
export default function ConsoleDashboardPage() {
  const { isAdmin, user } = useAuth();
  const [personal, setPersonal] = useState(false);
  const scope: Scope = isAdmin && !personal ? "platform" : "personal";
  const [reload, refresh] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: Overview }>();
  const key = [user?.id, scope, reload].join(":");
  useEffect(() => {
    let active = true;
    api
      .dashboard_overview({ scope })
      .then((r) => {
        const data = responseData<Overview>(r);
        if (active) setResult({ key, data: data?.[scope] && data.days.length ? data : undefined });
      })
      .catch(() => {
        if (active) setResult({ key });
      });
    return () => {
      active = false;
    };
  }, [key, scope]);
  const loading = result?.key !== key;
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <ConsolePageHeader
        title="概览"
        subtitle={
          scope === "platform"
            ? "调用量包含成功和失败请求，收入仅统计已支付的非模拟人民币订单。"
            : "查看账户余额、订阅套餐和 API 调用情况。"
        }
      >
        {isAdmin && (
          <Tabs value={scope} onValueChange={(v) => setPersonal(v === "personal")}>
            <TabsList aria-label={"概览范围"}>
              {[
                { label: "平台概览", value: "platform" },
                { label: "个人概览", value: "personal" },
              ].map((option) => (
                <TabsTrigger key={option.value} value={option.value}>
                  {option.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        )}
        <Button
          aria-label={"刷新概览"}
          title={"刷新概览"}
          onClick={() => refresh((v) => v + 1)}
          variant="outline"
          size="icon-sm"
          disabled={loading}
        >
          {loading ? <Spinner /> : <RefreshCw />}
        </Button>
      </ConsolePageHeader>
      {loading ? (
        <ConsolePageLoading />
      ) : result?.data ? (
        <Content data={result.data} />
      ) : (
        <Alert variant="destructive">
          <AlertTitle>概览加载失败</AlertTitle>
          <AlertAction>
            {
              <Button onClick={() => refresh((v) => v + 1)} variant="outline">
                重试
              </Button>
            }
          </AlertAction>
        </Alert>
      )}
    </div>
  );
}
