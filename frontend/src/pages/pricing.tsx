import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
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
    <div className="mx-auto flex max-w-5xl flex-col gap-10 px-5 py-14">
      <header className="flex flex-col items-center gap-4 text-center">
        <h1 className="text-4xl font-bold tracking-tight">按成功调用扣积分</h1>
        <p className="text-muted-foreground">
          免费接口不扣积分。计费接口按标注的单价扣除账户积分，无需开通会员。
        </p>
        <Button asChild>
          <Link to="/api-market">查看接口单价</Link>
        </Button>
      </header>
      <section className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold">订阅计划</h2>
        {failed ? (
          <div>
            暂时无法加载计划。
            <Button variant="link" onClick={() => setRetry((n) => n + 1)}>
              重试
            </Button>
          </div>
        ) : !plans ? (
          <Skeleton className="h-48" />
        ) : plans.length === 0 ? (
          <p>暂无可用计划。</p>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2">
            {plans.map((plan) => (
              <Card key={plan.id}>
                <CardHeader>
                  <CardTitle>{plan.title}</CardTitle>
                  <CardDescription>
                    有效期 {plan.validityDuration} {units[plan.validityUnit] ?? plan.validityUnit}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-2">
                  <p className="text-3xl font-semibold">¥{plan.price.toLocaleString()}</p>
                  <p>开通后到账 {(plan.totalCredits ?? 0).toLocaleString()} 积分</p>
                </CardContent>
                <CardFooter>
                  <Button asChild variant="outline">
                    <Link to={isAuthenticated ? "/console/membership" : "/auth/signin"}>
                      {isAuthenticated ? "管理订阅" : "登录后选择计划"}
                    </Link>
                  </Button>
                </CardFooter>
              </Card>
            ))}
          </div>
        )}
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold">积分如何结算？</h2>
        <p>
          网关在转发请求前预扣积分。HTTP 2xx
          响应按本次调用的单价结算，其他状态、超时或网关处理失败会退回预扣积分。
        </p>
        <p>例如，单价为 3 积分的接口成功调用 10 次，消耗 30 积分。免费接口的成功调用只计入调用次数。</p>
        <p>充值、兑换码和订阅发放的积分进入同一账户。余额不足时，网关返回 HTTP 402。</p>
        {isAuthenticated && (
          <div className="flex gap-3">
            <Button asChild>
              <Link to="/console/wallet">充值或兑换</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/console/usage">查看用量</Link>
            </Button>
          </div>
        )}
      </section>
      <InlineAd size="sm" position={AdPosition.CONTENT_BOTTOM} />
    </div>
  );
}
