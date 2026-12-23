import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardAction, CardContent } from "@/components/ui/card";
import { Empty, EmptyHeader, EmptyDescription } from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Pagination } from "@/components/pagination";
import { useEffect, useState } from "react";
import { PlanUsage } from "@/components/plan-usage";

import { Boxes, KeyRound, RefreshCw } from "lucide-react";
import type { components } from "@/api/generated/schema";
import { ConsolePageHeader } from "@/components/console-page-header";
import { api, responseData } from "@/lib/api";
import { ConsolePageLoading } from "@/components/console-page-loading";

type Schemas = components["schemas"];

type Rank = Required<Schemas["model.UsageRankingResp"]>;
type Rankings = Record<keyof Schemas["model.UsageRankings"], Rank[]>;
type Usage = Schemas["model.UsageResp"] & { apis: Rankings; tokens: Rankings };
const number = new Intl.NumberFormat("zh-CN");
const periods = [
  { label: "近 7 天", value: "last7Days" },
  { label: "近 30 天", value: "last30Days" },
];

function RankingCard({ kind, rankings }: { kind: "api" | "token"; rankings: Rankings }) {
  const [period, setPeriod] = useState<keyof Rankings>("last7Days");
  const [page, setPage] = useState(1);

  const isApi = kind === "api";
  const Icon = isApi ? Boxes : KeyRound;
  const color = isApi ? "var(--primary)" : "var(--chart-2)";
  const rows = rankings[period];
  const total = rows.reduce((sum, row) => sum + row.credits, 0);
  const limit = 8;
  const offset = (page - 1) * limit;
  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>
          {
            <h2 className="flex items-center gap-2">
              <Icon color={color} size={18} />
              {isApi ? "各 API 消耗" : "密钥消耗"}
            </h2>
          }
        </CardTitle>
        <CardAction>
          {
            <Tabs
              value={period}
              onValueChange={(v) => {
                setPeriod(v as keyof Rankings);
                setPage(1);
              }}
            >
              <TabsList aria-label={isApi ? "API 统计范围" : "密钥统计范围"}>
                {periods.map((option) => (
                  <TabsTrigger key={option.value} value={option.value}>
                    {option.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          }
        </CardAction>
      </CardHeader>
      <CardContent className="min-w-0">
        <div className="mb-4 flex items-baseline gap-2">
          <strong className="text-2xl tabular-nums">{number.format(total)}</strong>
          <span className="text-muted-foreground">积分</span>
        </div>
        {!rows.length ? (
          <Empty>
            <EmptyHeader>
              <EmptyDescription>所选时间内暂无积分消耗</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <>
            <div
              className="flex justify-between border-b pb-2 text-xs"
              style={{ borderColor: "var(--border)", color: "var(--muted-foreground)" }}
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
                        background: "var(--muted)",
                        color: offset + index < 3 ? color : "var(--muted-foreground)",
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
                          <span className="inline-block min-w-14 text-right text-xs text-muted-foreground">
                            {ratio > 0 && ratio < 0.1 ? "<0.1" : Number(ratio.toFixed(1))}%
                          </span>
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <Progress
                          className="w-full"
                          aria-label="消耗占比"
                          value={Math.max(0, Math.min(100, ratio || 0))}
                        />
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {number.format(row.calls)} 次
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
            {rows.length > limit && (
              <Pagination currentPage={page} total={rows.length} pageSize={limit} onPageChange={setPage} />
            )}
            {!isApi && rows.some((row) => !row.id) && (
              <span className="mt-5 block text-xs text-muted-foreground">
                “未记录密钥”汇总了无法关联到具体密钥的历史消耗。
              </span>
            )}
          </>
        )}
      </CardContent>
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
      <ConsolePageHeader title="用量统计" subtitle="按积分消耗从高到低排列，仅统计成功结算的付费调用。">
        <Button
          aria-label={"刷新用量"}
          onClick={() => refresh((v) => v + 1)}
          variant="outline"
          disabled={loading}
        >
          {loading ? <Spinner /> : <RefreshCw />}刷新
        </Button>
      </ConsolePageHeader>
      {usage ? (
        <>
          <PlanUsage summary={usage} />
          <p className="text-sm text-muted-foreground">
            账户上限 {usage.effectiveQps || "不限"} QPS · 最近一秒放行 {usage.currentQps ?? "—"} 次 · 今日限流{" "}
            {usage.limitedToday ?? "—"} 次（UTC，刷新时统计）
          </p>
          <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-2">
            <RankingCard kind="api" rankings={usage.apis} />
            <RankingCard kind="token" rankings={usage.tokens} />
          </div>
        </>
      ) : (
        <Alert variant="destructive">
          <AlertTitle>无法加载用量统计，请刷新重试</AlertTitle>
        </Alert>
      )}
    </div>
  );
}
