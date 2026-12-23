import { useEffect, useId, useState } from "react";
import { cn } from "cn";
import {
  ArrowUpRight,
  Coins,
  Layers,
  Gauge,
  RotateCcw,
  ArrowDownUp,
  Calculator,
  RefreshCw,
} from "lucide-react";
import { Link, useNavigate } from "react-router";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import type { components } from "@/api/generated/schema";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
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
  qpsLimit?: number;
  validityDuration: number;
  validityUnit: string;
}
const units: Record<string, string> = { day: "天", week: "周", month: "个月", year: "年" };

const paymentOptions = [
  { value: "alipay", label: "支付宝" },
  { value: "wechat", label: "微信支付" },
  { value: "mock", label: "模拟支付（测试用）" },
];

function Checkout({ plan, onClose }: { plan: Plan; onClose: () => void }) {
  const navigate = useNavigate();
  const free = plan.price === 0;
  const [methods, setMethods] = useState<typeof paymentOptions>();
  const [method, setMethod] = useState(free ? "free" : "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (free) return;
    let current = true;
    api
      .payment_methods_route_get()
      .then((result) => {
        const available = unwrap<string[]>(result);
        if (!current) return;
        const options = paymentOptions.filter(({ value }) => available.includes(value));
        setMethods(options);
        setMethod(options[0]?.value ?? "");
        if (!options.length) setError("暂无可用支付方式，请稍后再试。");
      })
      .catch(() => {
        if (current) setError("支付方式加载失败，请重新打开订单重试。");
      });
    return () => {
      current = false;
    };
  }, [free]);

  async function confirm() {
    if (pending || !method) return;
    setPending(true);
    setError("");
    try {
      const result = await api.payment_orders_route_post({ planId: plan.id, method });
      const order = unwrap<{ outTradeNo: string }>(result);
      if (!order?.outTradeNo) throw new Error("未获取到订单号，请稍后重试。");
      navigate(
        (free ? "/payment/result" : "/payment") + "?outTradeNo=" + encodeURIComponent(order.outTradeNo),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "创建订单失败，请重试。");
      setPending(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent showCloseButton={!pending}>
        <DialogHeader>
          <DialogTitle>{free ? "确认领取免费套餐" : "确认订阅"}</DialogTitle>
          <DialogDescription>
            {free
              ? "确认后立即生效，无需付款。"
              : "每次购买独立生效，积分可叠加。优先扣除最早到期的积分，到期未用积分失效。"}
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center justify-between gap-4 rounded-lg bg-muted p-4">
          <div className="min-w-0">
            <p className="font-medium wrap-anywhere">{plan.title}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {(plan.totalCredits ?? 0).toLocaleString()} 积分 · 有效期 {plan.validityDuration}{" "}
              {units[plan.validityUnit]}
            </p>
          </div>
          <strong className="text-xl tabular-nums">¥{plan.price.toLocaleString()}</strong>
        </div>
        {!free && !methods && !error && <Skeleton className="h-9" />}
        {!!methods?.length && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="payment-method">支付方式</Label>
            <Select
              items={methods}
              value={method}
              disabled={pending}
              onValueChange={(value) => {
                if (value) setMethod(value);
              }}
            >
              <SelectTrigger id="payment-method" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {methods.map(({ value, label }) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={pending}>
            取消
          </Button>
          <Button onClick={confirm} disabled={pending || !method}>
            {pending ? "正在创建订单…" : free ? "确认领取" : "确认支付"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Each card owns its SVG paint servers so multiple paid plans can share the artwork.
function PlanArt({ free }: { free: boolean }) {
  const id = useId();
  const face = id + "-face";
  const edge = id + "-edge";
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 180 140"
      className="pointer-events-none absolute top-2 right-1 w-[38%] max-w-44 select-none"
    >
      <defs>
        <linearGradient id={face} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor={free ? "#f2faff" : "#79dfff"} />
          <stop offset=".52" stopColor={free ? "#d2e5fc" : "#447aff"} />
          <stop offset="1" stopColor={free ? "#a0beec" : "#2540cf"} />
        </linearGradient>
        <linearGradient id={edge}>
          <stop stopColor={free ? "#c0d9f7" : "#54acff"} />
          <stop offset=".5" stopColor={free ? "#8eafe0" : "#3059e6"} />
          <stop offset="1" stopColor={free ? "#aecafa" : "#182eab"} />
        </linearGradient>
      </defs>
      <g fill="none" stroke="currentColor" className="text-primary" strokeWidth=".8" opacity=".22">
        <path
          d="m0 67 104 57 76-42 M5 90l88-49 84 46 M10 102l63-35 97 53 M26 45l126 70"
          strokeDasharray="3 4"
        />
        <path d="m20 88 70-38 70 38-70 39Z" />
        <circle cx="20" cy="88" r="2" fill="currentColor" />
        <circle cx="160" cy="88" r="2" fill="currentColor" />
      </g>
      <path d="M38 85 90 57l52 28-52 30Z" fill="currentColor" className="text-primary opacity-25 blur-md" />
      {(free ? [0] : [2, 1, 0]).map((layer) => (
        <g key={layer} transform={"translate(0 " + (free ? 29 : layer * 17 + 3) + ")"}>
          <path d="M38 45v8q0 4 5 7l40 22q7 4 14 0l40-22q5-3 5-7v-8Z" fill={"url(#" + edge + ")"} />
          <path
            d="M43 39 83 17q7-4 14 0l40 22q10 6 0 12L97 73q-7 4-14 0L43 51q-10-6 0-12Z"
            fill={"url(#" + face + ")"}
            stroke="white"
            strokeOpacity=".8"
            strokeWidth="1.25"
          />
          {!layer && (
            <path
              d="m96 26-30 21 19 1-4 15 33-24-20 1Z"
              fill={free ? "#6896d7" : "white"}
              strokeLinejoin="round"
            />
          )}
        </g>
      ))}
      <path
        d="M146 17v14m-7-7h14M35 33v8m-4-4h8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        className="text-primary opacity-60"
      />
    </svg>
  );
}

const billingRules = [
  {
    icon: Calculator,
    title: "按成功调用计费",
    text: "仅 HTTP 2xx 响应计费。单价为 3 积分的接口，成功调用 10 次扣 30 积分。",
  },
  {
    icon: RotateCcw,
    title: "失败自动退回",
    text: "请求发出前预扣积分，调用失败或超时时，积分自动退回原账户或订阅。",
  },
  {
    icon: ArrowDownUp,
    title: "先用即将到期的积分",
    text: "先扣最早到期的订阅积分，最后扣通用积分。订阅到期后，未用积分失效。余额不足时返回 HTTP 402。",
  },
];

export default function PricingPage() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const [selected, setSelected] = useState<Plan | null>(null);
  const [activePlans, setActivePlans] = useState<Set<string> | null>(null);
  const [statusFailed, setStatusFailed] = useState(false);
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
  useEffect(() => {
    setSelected(null);
    setActivePlans(null);
    setStatusFailed(false);
    if (!user) return;
    let current = true;
    api
      .membership_subscriptions_get()
      .then((result) => {
        const summary = unwrap<components["schemas"]["model.SubscriptionSummary"]>(result);
        if (current) setActivePlans(new Set(summary.subscriptions?.map((item) => item.planId ?? "")));
      })
      .catch(() => {
        if (current) setStatusFailed(true);
      });
    return () => {
      current = false;
    };
  }, [user?.id, retry]);

  return (
    <div className="bg-linear-to-b from-muted to-background to-75%">
      <div className="mx-auto flex max-w-5xl flex-col gap-12 px-4 pt-10 pb-12 md:px-8 md:pt-14">
        <section aria-labelledby="pricing-title" className="flex flex-col gap-7 md:gap-10">
          <header className="text-center">
            <h1
              id="pricing-title"
              className="text-3xl font-bold tracking-tight md:text-[40px] md:leading-tight"
            >
              套餐与定价
            </h1>
            <p className="mt-3 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-sm leading-6 text-muted-foreground md:text-base">
              <span>免费接口不扣积分，计费接口仅在调用成功时扣分。</span>
              <Link
                className="inline-flex items-center gap-0.5 font-medium text-primary hover:underline"
                to="/api-market"
              >
                查看接口单价
                <ArrowUpRight className="size-4" />
              </Link>
            </p>
          </header>
          {statusFailed && (
            <div role="alert">
              无法获取已订阅的套餐。
              <Button variant="link" onClick={() => setRetry((n) => n + 1)}>
                重试
              </Button>
            </div>
          )}
          {failed ? (
            <div role="alert">
              暂时无法加载计划。
              <Button variant="link" onClick={() => setRetry((n) => n + 1)}>
                重试
              </Button>
            </div>
          ) : !plans ? (
            <div className="grid gap-6 sm:grid-cols-2" aria-busy="true">
              <Skeleton className="h-80" />
              <Skeleton className="h-80" />
            </div>
          ) : plans.length === 0 ? (
            <p className="text-muted-foreground">暂无可用计划。</p>
          ) : (
            <div
              className={cn(
                "grid gap-6",
                plans.length === 1 ? "mx-auto w-full max-w-md" : "sm:grid-cols-2",
                plans.length >= 3 && "lg:grid-cols-3",
              )}
            >
              {plans.map((plan) => {
                const free = plan.price === 0;
                const subscribed = activePlans?.has(plan.id);
                return (
                  <Card
                    key={plan.id}
                    className={cn(
                      "relative isolate min-w-0 rounded-2xl shadow-sm [--card-spacing:--spacing(6)] md:[--card-spacing:--spacing(7)]",
                      !free && "ring-primary/40 shadow-lg shadow-primary/10",
                    )}
                  >
                    <div
                      aria-hidden="true"
                      className={cn(
                        "absolute inset-0 -z-10 bg-radial-[ellipse_90%_54%_at_90%_0%] to-transparent",
                        free ? "from-secondary" : "from-primary/15",
                      )}
                    />
                    <PlanArt free={free} />
                    <CardHeader className="gap-5">
                      <CardTitle>
                        <span className="flex max-w-[65%] flex-wrap items-center gap-2 text-xl font-semibold wrap-anywhere">
                          {plan.title}
                          {subscribed && <Badge variant="secondary">已订阅</Badge>}
                        </span>
                      </CardTitle>
                      <div className="flex max-w-[68%] flex-wrap items-baseline gap-x-2 gap-y-1">
                        <span className="flex min-w-0 items-baseline gap-1 font-semibold tabular-nums">
                          <span className="text-2xl">¥</span>
                          <span className="text-[42px] leading-none tracking-tight wrap-anywhere md:text-5xl">
                            {plan.price.toLocaleString("zh-CN")}
                          </span>
                        </span>
                        <span className="whitespace-nowrap text-muted-foreground">
                          / {plan.validityDuration} {units[plan.validityUnit] ?? plan.validityUnit}
                        </span>
                      </div>
                    </CardHeader>
                    <CardContent className="mt-auto">
                      <dl className="flex flex-col gap-4 border-t pt-5">
                        <div className="flex items-center justify-between gap-3">
                          <dt className="flex items-center gap-2 text-muted-foreground">
                            <Coins className="size-4" />
                            订阅积分
                          </dt>
                          <dd className="text-right font-semibold tabular-nums">
                            {(plan.totalCredits ?? 0).toLocaleString("zh-CN")} 积分
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <dt className="flex items-center gap-2 text-muted-foreground">
                            <Gauge className="size-4" />
                            账户共享 QPS
                          </dt>
                          <dd className="font-medium tabular-nums">{plan.qpsLimit || "系统默认"}</dd>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <dt className="flex items-center gap-2 text-muted-foreground">
                            {free ? <RefreshCw className="size-4" /> : <Layers className="size-4" />}{" "}
                            {free ? "领取规则" : "购买规则"}
                          </dt>
                          <dd className="text-right font-medium">
                            {free ? "有效期内限领一次" : "可重复购买，积分叠加"}
                          </dd>
                        </div>
                      </dl>
                    </CardContent>
                    <CardFooter className="border-0 bg-transparent pt-0">
                      {isLoading ? (
                        <Skeleton className="h-11 w-full" />
                      ) : isAuthenticated ? (
                        <Button
                          className="h-11 w-full"
                          variant={free ? "outline" : "default"}
                          disabled={!activePlans || (free && subscribed)}
                          onClick={() => setSelected(plan)}
                        >
                          {free ? (subscribed ? "已领取" : "免费领取") : subscribed ? "再次购买" : "立即订阅"}
                        </Button>
                      ) : (
                        <Link
                          to="/auth/signin?callbackUrl=%2Fpricing"
                          className={cn(
                            buttonVariants({ variant: free ? "outline" : "default" }),
                            "h-11 w-full",
                          )}
                        >
                          {free ? "登录后免费领取" : "登录后订阅"}
                        </Link>
                      )}
                    </CardFooter>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
        <section className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-semibold tracking-tight">积分使用说明</h2>
            <span className="text-sm text-muted-foreground">无需订阅也可使用通用积分</span>
          </div>
          <dl className="grid gap-6 border-t pt-6 md:grid-cols-3 md:gap-9">
            {billingRules.map(({ icon: Icon, title, text }) => (
              <div key={title}>
                <dt className="flex items-center gap-2 font-medium">
                  <Icon className="size-[18px] text-primary" />
                  {title}
                </dt>
                <dd className="mt-2 text-sm leading-6 text-muted-foreground">{text}</dd>
              </div>
            ))}
          </dl>
          {isAuthenticated && (
            <div className="flex gap-3">
              <Link to="/console/wallet" className={buttonVariants()}>
                充值或兑换
              </Link>
              <Link to="/console/usage" className={cn(buttonVariants({ variant: "outline" }))}>
                查看用量
              </Link>
            </div>
          )}
        </section>
        {isAuthenticated && selected && <Checkout plan={selected} onClose={() => setSelected(null)} />}
        <InlineAd size="sm" position={AdPosition.CONTENT_BOTTOM} />
      </div>
    </div>
  );
}
