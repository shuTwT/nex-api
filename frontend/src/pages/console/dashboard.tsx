import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { Alert, Button, Card, Empty, Progress, Segmented, Tag, Typography, theme } from "antd";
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
  personal?: Required<Omit<Schema["model.PersonalOverview"], "subscription">> & {
    subscription?: Required<Schema["model.UsageSubscriptionResp"]>;
  };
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
  const { token } = theme.useToken();
  return (
    <Card size="small">
      <div className="sm:p-2">
        <div className="flex items-center justify-between gap-1">
          <Typography.Text type="secondary">{title}</Typography.Text>
          <Icon className="hidden sm:block" size={17} color={token.colorPrimary} />
        </div>
        <div className="my-2 text-xl font-semibold tabular-nums tracking-tight [overflow-wrap:anywhere] md:text-2xl">
          {value}
        </div>
        <div
          className="flex flex-wrap gap-x-3 gap-y-1 text-xs"
          style={{ color: token.colorTextSecondary }}
        >
          {children}
        </div>
      </div>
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
  const { token } = theme.useToken();
  return (
    <Card
      className="min-w-0"
      title={users ? "用户消耗排行" : platform ? "热门 API" : "常用 API"}
      extra={<Typography.Text type="secondary">近 7 天</Typography.Text>}
    >
      {!rows.length ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无排行数据" />
      ) : (
        <ol className="grid gap-3">
          {rows.map((row, i) => (
            <li key={row.id} className="flex min-w-0 items-center gap-3">
              <span
                className="font-medium tabular-nums"
                style={{ color: i < 3 ? token.colorPrimary : token.colorTextSecondary }}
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
                  className="block"
                  size="small"
                  showInfo={false}
                  percent={(row.value / rows[0].value) * 100}
                  strokeColor={users ? token.cyan6 : token.colorPrimary}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
function Trend({ days, metric }: { days: Day[]; metric: "calls" | "credits" | "revenueCents" }) {
  const { token } = theme.useToken();
  const revenue = metric === "revenueCents";
  const title = revenue ? "收入趋势" : metric === "calls" ? "调用量趋势" : "积分消耗趋势";
  const values = days.map((d) => d[metric]);
  const total = values.reduce((a, b) => a + b, 0);
  const unit = revenue ? "元" : metric === "calls" ? "次" : "积分";
  return (
    <Card
      title={title}
      className="min-w-0"
      extra={<Typography.Text type="secondary">近 7 天</Typography.Text>}
    >
      <div className="mb-4 flex items-baseline gap-2">
        <strong className="text-xl tabular-nums">
          {revenue ? money.format(total / 100) : num.format(total) + " " + unit}
        </strong>
        <Typography.Text type="secondary">累计</Typography.Text>
      </div>
      <UsageTrendChart
        label={title}
        values={values.map((v) => (revenue ? v / 100 : v))}
        labels={days.map((d) => d.date.slice(5).replace("-", "/"))}
        unit={unit}
        color={revenue ? token.cyan6 : token.colorPrimary}
      />
    </Card>
  );
}
function Recent({ rows, platform }: { rows: Overview["recent"]; platform: boolean }) {
  const { token } = theme.useToken();
  return (
    <Card
      title={platform ? "异常调用记录" : "最近调用记录"}
      extra={<Typography.Text type="secondary">最近 10 条</Typography.Text>}
    >
      {!rows.length ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={platform ? "暂无失败调用" : "暂无调用记录"}
        />
      ) : (
        rows.map((r, i) => (
          <div
            key={r.id}
            className="flex flex-wrap items-center justify-between gap-2 py-3"
            style={{ borderTop: i ? "1px solid " + token.colorBorderSecondary : undefined }}
          >
            <div className="min-w-0">
              <div className="truncate font-medium" title={r.apiName}>
                {r.apiName || "已删除 API"}
              </div>
              <Typography.Text type="secondary" className="text-xs">
                {new Date(r.createdAt).toLocaleString("zh-CN")}
              </Typography.Text>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <Tag
                color={
                  r.status === "success" ? "success" : r.status === "reserved" ? "processing" : "error"
                }
              >
                {r.status === "success"
                  ? "已结算"
                  : r.status === "reserved"
                    ? "预扣中"
                    : "失败 · 未计费"}
              </Tag>
              {!platform && (
                <span className="tabular-nums">
                  {num.format(r.status === "failed" ? 0 : r.credits)} 积分
                </span>
              )}
            </div>
          </div>
        ))
      )}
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
        <Card size="small">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex flex-wrap items-center gap-2">
              <span>
                待支付订单 <Tag>{num.format(p.pendingOrders)}</Tag>
              </span>
              <span className="inline-flex items-center gap-2">
                <Ticket size={18} />
                待处理工单 <Tag color={p.pendingTickets ? "gold" : "default"}>{p.pendingTickets}</Tag>
              </span>
            </div>
            <Link className="inline-flex items-center gap-1" to="/console/tickets">
              工单中心 <ArrowUpRight size={15} />
            </Link>
          </div>
        </Card>
      )}
      {me && <PlanUsage plan={me.subscription} />}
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
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Typography.Title level={2}>概览</Typography.Title>
          <Typography.Text type="secondary">
            {scope === "platform"
              ? "调用量包含成功和失败请求，收入仅统计已支付的非模拟人民币订单。"
              : "查看账户余额、订阅套餐和 API 调用情况。"}
          </Typography.Text>
        </div>
        <div className="flex items-center gap-2">
          {isAdmin && (
            <Segmented
              aria-label="概览范围"
              options={[
                { label: "平台概览", value: "platform" },
                { label: "个人概览", value: "personal" },
              ]}
              value={scope}
              onChange={(v) => setPersonal(v === "personal")}
            />
          )}
          <Button
            aria-label="刷新概览"
            title="刷新概览"
            loading={loading}
            icon={<RefreshCw size={16} />}
            onClick={() => refresh((v) => v + 1)}
          />
        </div>
      </div>
      {loading ? (
        <ConsolePageLoading />
      ) : result?.data ? (
        <Content data={result.data} />
      ) : (
        <Alert
          type="error"
          showIcon
          title="概览加载失败"
          action={<Button onClick={() => refresh((v) => v + 1)}>重试</Button>}
        />
      )}
    </div>
  );
}
