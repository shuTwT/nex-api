import { Link } from "react-router";
import { Card, Progress, Tag, Typography, theme } from "antd";
import { ArrowUpRight, Crown } from "lucide-react";
import type { components } from "@/api/generated/schema";
type Plan = Required<components["schemas"]["model.UsageSubscriptionResp"]>;
const number = new Intl.NumberFormat("zh-CN");
const date = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });
export function PlanUsage({ plan }: { plan?: Plan }) {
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
