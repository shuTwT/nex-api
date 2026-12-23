import { Link } from "react-router";
import { Card, Progress, Tag, Typography, theme } from "antd";
import { ArrowUpRight, Crown } from "lucide-react";
import type { components } from "@/api/generated/schema";

type Summary = components["schemas"]["model.SubscriptionSummary"];
const number = new Intl.NumberFormat("zh-CN");
const date = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" });

export function PlanUsage({ summary }: { summary: Summary }) {
  const { token } = theme.useToken();
  const plans = summary.subscriptions ?? [];
  const next = plans.find((plan) => plan.remainingCredits > 0);
  const total = summary.accountBalance ?? 0;
  const general = summary.generalCredits ?? 0;
  return (
    <Card
      title={
        <h2 className="flex items-center gap-2">
          <Crown size={19} color={token.colorPrimary} />
          有效订阅（{plans.length}）
        </h2>
      }
      extra={
        <Link className="inline-flex items-center gap-1" to="/pricing">
          查看套餐
          <ArrowUpRight size={15} />
        </Link>
      }
    >
      <div className="grid grid-cols-2 gap-4 pb-4 sm:grid-cols-4">
        {[
          ["可用积分", number.format(total)],
          ["订阅积分", number.format(total - general)],
          ["通用积分", number.format(general)],
          ["套餐 QPS", summary.qpsLimit || "默认"],
        ].map(([label, value]) => (
          <div key={label}>
            <Typography.Text type="secondary">{label}</Typography.Text>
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
                  {plan === next && <Tag color="blue">优先扣除</Tag>}
                  {!!plan.qpsLimit && <Tag>{plan.qpsLimit} QPS</Tag>}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {date.format(new Date(plan.startDate!))} 至 {date.format(new Date(plan.endDate!))}
                </div>
              </div>
              <div>
                <div className="flex justify-between gap-2 tabular-nums">
                  <span>剩余 {number.format(remaining)} 积分</span>
                  <Typography.Text type="secondary">共 {number.format(plan.credits ?? 0)}</Typography.Text>
                </div>
                <Progress
                  percent={plan.credits ? (remaining / plan.credits) * 100 : 0}
                  showInfo={false}
                  strokeColor={token.colorPrimary}
                  size="small"
                />
              </div>
            </div>
          );
        })}
      </div>
      <Typography.Text type="secondary" className="block text-xs">
        {plans.length
          ? "优先使用最早到期的订阅积分，最后使用通用积分。订阅到期后未用积分失效，套餐 QPS 取有效订阅中的最高值。"
          : "暂无有效订阅，当前使用通用积分。"}
      </Typography.Text>
    </Card>
  );
}
