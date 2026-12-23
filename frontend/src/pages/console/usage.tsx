import { useEffect, useState } from "react";
import { Link } from "react-router";
import {
  Alert,
  Button,
  Card,
  Empty,
  Pagination,
  Progress,
  Segmented,
  Tag,
  Typography,
  theme,
} from "antd";
import { ArrowUpRight, Boxes, Crown, KeyRound, RefreshCw } from "lucide-react";
import type { components } from "@/api/generated/schema";
import { api, responseData } from "@/lib/api";
import { ConsolePageLoading } from "@/components/console-page-loading";

type Schemas = components["schemas"];
type Plan = Required<Schemas["model.UsageSubscriptionResp"]>;
type Rank = Required<Schemas["model.UsageRankingResp"]>;
type Rankings = Record<keyof Schemas["model.UsageRankings"], Rank[]>;
type Usage = { subscription?: Plan; apis: Rankings; tokens: Rankings };
const number = new Intl.NumberFormat("zh-CN");
const date = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });
const periods = [
  { label: "近 7 天", value: "last7Days" },
  { label: "近 30 天", value: "last30Days" },
];

function PlanUsage({ plan }: { plan?: Plan }) {
  const { token } = theme.useToken();
  const used = plan ? Math.min(plan.spent, plan.credits) : 0;
  const percent = plan?.credits ? (used / plan.credits) * 100 : 0;
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <Crown size={19} color={token.colorPrimary} />
          订阅套餐消耗
        </h2>
        <Link className="inline-flex items-center gap-1" to="/console/membership">
          {plan ? "管理订阅" : "查看套餐"}
          <ArrowUpRight size={15} />
        </Link>
      </div>
      {!plan ? (
        <div className="mt-5">
          <Typography.Text type="secondary">
            暂无生效中的订阅套餐。下方可查看账户的积分消耗。
          </Typography.Text>
        </div>
      ) : (
        <>
          <div className="mt-6 grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:items-center">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-xl [overflow-wrap:anywhere]">{plan.planName}</strong>
                <Tag color="green">生效中</Tag>
              </div>
              <Typography.Text type="secondary" className="mt-1 block text-xs">
                {date.format(new Date(plan.startDate))} 至 {date.format(new Date(plan.endDate))}
              </Typography.Text>
            </div>
            <div>
              <div className="flex flex-wrap items-baseline justify-between gap-1 tabular-nums">
                <span>
                  <strong className="text-2xl">{number.format(used)}</strong>
                  <Typography.Text type="secondary">
                    {" "}
                    / {number.format(plan.credits)} 积分
                  </Typography.Text>
                </span>
                <span>预计剩余 {number.format(plan.credits - used)} 积分</span>
              </div>
              <Progress
                percent={percent}
                showInfo={false}
                strokeColor={token.colorPrimary}
                size={{ height: 10 }}
              />
              <div className="flex flex-wrap justify-between gap-1">
                <Typography.Text type="secondary">
                  有效期内已消耗 {number.format(plan.spent)} 积分
                </Typography.Text>
                <Typography.Text type="secondary">
                  {plan.credits ? "已用 " + Number(percent.toFixed(1)) + "%" : "套餐未含积分"}
                </Typography.Text>
              </div>
            </div>
          </div>
          <Typography.Text type="secondary" className="mt-5 block text-xs">
            套餐与充值积分共用余额，套餐用量按优先使用套餐积分估算。
          </Typography.Text>
        </>
      )}
    </Card>
  );
}

function RankingCard({ kind, rankings }: { kind: "api" | "token"; rankings: Rankings }) {
  const [period, setPeriod] = useState<keyof Rankings>("last7Days");
  const [page, setPage] = useState(1);
  const { token } = theme.useToken();
  const isApi = kind === "api";
  const Icon = isApi ? Boxes : KeyRound;
  const color = isApi ? token.colorPrimary : token.cyan6;
  const rows = rankings[period];
  const total = rows.reduce((sum, row) => sum + row.credits, 0);
  const limit = 8;
  const offset = (page - 1) * limit;
  return (
    <Card className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <Icon color={color} size={18} />
          {isApi ? "各 API 消耗" : "密钥消耗"}
        </h2>
        <Segmented
          aria-label={isApi ? "API 统计范围" : "密钥统计范围"}
          options={periods}
          value={period}
          onChange={(v) => {
            setPeriod(v as keyof Rankings);
            setPage(1);
          }}
        />
      </div>
      <div className="mt-5 mb-4 flex items-baseline gap-2">
        <strong className="text-2xl tabular-nums">{number.format(total)}</strong>
        <Typography.Text type="secondary">积分</Typography.Text>
      </div>
      {!rows.length ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="所选时间内暂无积分消耗" />
      ) : (
        <>
          <div
            className="flex justify-between border-b pb-2 text-xs"
            style={{ borderColor: token.colorBorderSecondary, color: token.colorTextSecondary }}
          >
            <span>{isApi ? "API 名称" : "密钥名称"}</span>
            <span>消耗积分 / 占比</span>
          </div>
          <ol className="m-0 list-none p-0">
            {rows.slice(offset, offset + limit).map((row, index) => {
              const ratio = total ? (row.credits / total) * 100 : 0;
              return (
                <li key={row.id} className="flex gap-3 pt-4">
                  <span
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold tabular-nums"
                    style={{
                      background: token.colorFillTertiary,
                      color: offset + index < 3 ? color : token.colorTextSecondary,
                    }}
                  >
                    {offset + index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <strong className="min-w-0 break-all font-medium">
                        {row.name}
                        {!isApi && row.id && row.name === "已删除密钥" ? " · " + row.id.slice(-6) : ""}
                      </strong>
                      <span className="ml-auto tabular-nums">
                        <b>{number.format(row.credits)}</b>{" "}
                        <Typography.Text
                          type="secondary"
                          className="inline-block min-w-14 text-right text-xs"
                        >
                          {ratio > 0 && ratio < 0.1 ? "<0.1" : Number(ratio.toFixed(1))}%
                        </Typography.Text>
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <Progress percent={ratio} strokeColor={color} size="small" showInfo={false} />
                      <Typography.Text type="secondary" className="shrink-0 text-xs">
                        {number.format(row.calls)} 次
                      </Typography.Text>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
          <Pagination
            className="mt-5"
            align="end"
            size="small"
            hideOnSinglePage
            showSizeChanger={false}
            total={rows.length}
            current={page}
            pageSize={limit}
            onChange={setPage}
          />
          {!isApi && rows.some((row) => !row.id) && (
            <Typography.Text type="secondary" className="mt-5 block text-xs">
              “未记录密钥”汇总了无法关联到具体密钥的历史消耗。
            </Typography.Text>
          )}
        </>
      )}
    </Card>
  );
}

export default function UsagePage() {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [loading, setLoading] = useState(true);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    async function load() {
      try {
        const data = responseData<Usage>(await api.usage_route_get());
        if (active) setUsage(data?.apis && data.tokens ? data : null);
      } catch {
        if (active) setUsage(null);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [revision]);
  if (loading && !usage) return <ConsolePageLoading />;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Typography.Title level={2}>用量统计</Typography.Title>
          <Typography.Text type="secondary">
            按积分消耗从高到低排列，仅统计成功结算的付费调用。
          </Typography.Text>
        </div>
        <Button
          aria-label="刷新用量"
          icon={<RefreshCw size={16} />}
          loading={loading}
          onClick={() => refresh((v) => v + 1)}
        >
          刷新
        </Button>
      </div>
      {usage ? (
        <>
          <PlanUsage plan={usage.subscription} />
          <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-2">
            <RankingCard kind="api" rankings={usage.apis} />
            <RankingCard kind="token" rankings={usage.tokens} />
          </div>
        </>
      ) : (
        <Alert type="error" showIcon title="无法加载用量统计，请刷新重试" />
      )}
    </div>
  );
}
