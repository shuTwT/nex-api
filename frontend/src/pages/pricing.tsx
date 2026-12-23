import { useEffect, useState } from "react";
import { cn } from "cn";
import { ArrowRight, CalendarDays, Coins, Layers, Zap } from "lucide-react";
import { Link } from "react-router";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { InlineAd } from "@/components/ads";
import { AdPosition } from "@/types/ad-position";
import { api, unwrap } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";

interface Plan {
  id: string;
  title: string;
  price: number;
  totalCredits: number;
  validityDuration: number;
  validityUnit: string;
}
const units: Record<string, string> = { day: "天", week: "周", month: "个月", year: "年" };

export default function PricingPage() {
  const { isAuthenticated } = useAuth();
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true;
    setFailed(false);
    api
      .membership_plans_route_get()
      .then((result) => {
        if (current) setPlans(unwrap<Plan[]>(result));
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [retry]);

  return (
    <>
      <header className="page-hero px-4 py-12 text-center md:py-16">
        <h1 className="text-4xl font-bold tracking-tight md:text-5xl">按成功调用计费</h1>
        <p className="mx-auto mt-4 max-w-xl text-balance leading-relaxed text-muted-foreground md:text-lg">
          免费接口不扣积分。计费接口按标价扣除积分，无需开通会员。
        </p>
        <Link to="/api-market" className={cn(buttonVariants({ size: "lg" }), "mt-6 h-11 px-6")}>
          查看接口单价
          <ArrowRight data-icon="inline-end" />
        </Link>
      </header>
      <div className="mx-auto flex max-w-5xl flex-col gap-12 px-4 py-10 md:px-6 md:py-12">
        <section className="flex flex-col gap-5">
          <h2 className="text-2xl font-bold tracking-tight md:text-3xl">订阅计划</h2>
          {failed ? (
            <div role="alert">
              暂时无法加载计划。
              <Button variant="link" onClick={() => setRetry((n) => n + 1)}>
                重试
              </Button>
            </div>
          ) : !plans ? (
            <div className="grid gap-6 sm:grid-cols-2" aria-busy="true">
              <Skeleton className="h-64" />
              <Skeleton className="h-64" />
            </div>
          ) : plans.length === 0 ? (
            <p className="text-muted-foreground">暂无可用计划。</p>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2">
              {plans.map((plan) => {
                const free = plan.price === 0;
                const Icon = free ? Zap : Layers;
                return (
                  <Card key={plan.id} className="shadow-md [--card-spacing:--spacing(6)]">
                    <CardHeader>
                      <CardTitle className="flex items-center gap-3 text-xl font-semibold">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                          <Icon className="size-5" />
                        </span>
                        {plan.title}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="mt-auto flex flex-col gap-5">
                      <p className="flex items-baseline gap-1 font-bold tabular-nums">
                        <span className="text-xl">¥</span>
                        <span className="text-4xl tracking-tight">{plan.price.toLocaleString()}</span>
                      </p>
                      <div className="flex flex-wrap gap-x-6 gap-y-2 text-muted-foreground">
                        <span className="flex items-center gap-2">
                          <Coins className="size-4 text-primary" />
                          开通后到账 {(plan.totalCredits ?? 0).toLocaleString()} 积分
                        </span>
                        <span className="flex items-center gap-2">
                          <CalendarDays className="size-4 text-primary" />
                          有效期 {plan.validityDuration} {units[plan.validityUnit] ?? plan.validityUnit}
                        </span>
                      </div>
                      <Link
                        to={isAuthenticated ? "/console/membership" : "/auth/signin"}
                        className={cn(buttonVariants({ variant: free ? "outline" : "default" }), "h-10")}
                      >
                        {isAuthenticated ? "管理订阅" : "登录后选择计划"}
                      </Link>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
        <section className="flex flex-col gap-5">
          <h2 className="text-2xl font-bold tracking-tight md:text-3xl">积分如何结算？</h2>
          <dl className="divide-y border-y text-sm leading-6 text-muted-foreground md:text-base md:leading-7">
            {[
              ["计费示例", "单价为 3 积分的接口，成功调用 10 次共扣 30 积分。免费接口只统计调用次数。"],
              ["失败退回", "网关在转发请求前预扣积分，仅 HTTP 2xx 响应计费。其他响应、超时或网关处理失败时，预扣积分会自动退回。"],
              ["账户余额", "充值、兑换码和订阅发放的积分存入同一账户。余额不足时，网关返回 HTTP 402。"],
            ].map(([title, description]) => (
              <div key={title} className="grid gap-1 py-4 sm:grid-cols-[8rem_1fr]">
                <dt className="font-semibold text-foreground">{title}</dt>
                <dd>{description}</dd>
              </div>
            ))}
          </dl>
          {isAuthenticated && (
            <div className="flex gap-3">
              <Link to="/console/wallet" className={buttonVariants()}>充值或兑换</Link>
              <Link to="/console/usage" className={cn(buttonVariants({ variant: "outline" }))}>查看用量</Link>
            </div>
          )}
        </section>
        <InlineAd size="sm" position={AdPosition.CONTENT_BOTTOM} />
      </div>
    </>
  );
}
