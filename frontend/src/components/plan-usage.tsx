import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardAction, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Link } from "react-router";

import { ArrowUpRight, Crown } from "lucide-react";
import type { components } from "@/api/generated/schema";

type Summary = components["schemas"]["model.SubscriptionSummary"];
const number = new Intl.NumberFormat("zh-CN");
const date = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" });

export function PlanUsage({ summary }: { summary: Summary }) {
  const plans = summary.subscriptions ?? [];
  const next = plans.find((plan) => plan.remainingCredits > 0);
  const total = summary.accountBalance ?? 0;
  const general = summary.generalCredits ?? 0;
  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>
          {
            <h2 className="flex items-center gap-2">
              <Crown size={19} color={"var(--primary)"} />
              有效订阅（{plans.length}）
            </h2>
          }
        </CardTitle>
        <CardAction>
          {
            <Link className="inline-flex items-center gap-1" to="/pricing">
              查看套餐
              <ArrowUpRight size={15} />
            </Link>
          }
        </CardAction>
      </CardHeader>
      <CardContent className="min-w-0">
        <div className="grid grid-cols-2 gap-4 pb-4 sm:grid-cols-4">
          {[
            ["可用积分", number.format(total)],
            ["订阅积分", number.format(total - general)],
            ["通用积分", number.format(general)],
            ["套餐 QPS", summary.qpsLimit || "默认"],
          ].map(([label, value]) => (
            <div key={label}>
              <span className="text-muted-foreground">{label}</span>
              <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
            </div>
          ))}
        </div>
        <div className="max-h-96 divide-y overflow-y-auto">
          {plans.map((plan) => {
            const remaining = plan.remainingCredits;
            return (
              <div key={plan.id} className="grid gap-3 py-4 md:grid-cols-2 md:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="wrap-anywhere">{plan.planName}</strong>
                    {plan === next && <Badge variant={"default"}>优先扣除</Badge>}
                    {!!plan.qpsLimit && <Badge variant={"secondary"}>{plan.qpsLimit} QPS</Badge>}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {date.format(new Date(plan.startDate!))} 至 {date.format(new Date(plan.endDate!))}
                  </div>
                </div>
                <div>
                  <div className="flex justify-between gap-2 tabular-nums">
                    <span>剩余 {number.format(remaining)} 积分</span>
                    <span className="text-muted-foreground">共 {number.format(plan.credits ?? 0)}</span>
                  </div>
                  <Progress
                    className="w-full"
                    aria-label="剩余积分比例"
                    value={Math.max(
                      0,
                      Math.min(100, (plan.credits ? (remaining / plan.credits) * 100 : 0) || 0),
                    )}
                  />
                </div>
              </div>
            );
          })}
        </div>
        <span className="block text-xs text-muted-foreground">
          {plans.length
            ? "优先使用最早到期的订阅积分，最后使用通用积分。订阅到期后未用积分失效，套餐 QPS 取有效订阅中的最高值。"
            : "暂无有效订阅，当前使用通用积分。"}
        </span>
      </CardContent>
    </Card>
  );
}
