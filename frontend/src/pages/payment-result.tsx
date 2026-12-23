import { useSearchParams, useNavigate } from "react-router";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CheckCircle2, XCircle, Loader2, Clock } from "lucide-react";
import { usePayment } from "@/hooks/use-payment";
import { PaymentItem } from "@/components/payment-item";
import { paymentAmount } from "@/lib/payment-display";

export default function PaymentResultPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  // 易支付同步回跳使用下划线参数名 out_trade_no，与站内跳转的 outTradeNo 兼容
  const outTradeNo = searchParams.get("outTradeNo") ?? searchParams.get("out_trade_no");

  const { payment, loading, error, delayed, stopped, retry } = usePayment(outTradeNo);
  if (loading) {
    return (
      <div className="container px-4 py-16 md:px-6 mx-auto">
        <div className="flex items-center justify-center min-h-[400px]">
          <Loader2 className="h-8 w-8 animate-spin text-cyan-500" />
        </div>
      </div>
    );
  }

  const isSuccess = payment?.status === "paid";
  const isRecharge = payment?.type === "recharge";
  const isPending = payment?.status === "pending";
  const title = !payment
    ? "无法获取订单"
    : isPending
      ? "等待支付确认"
      : isSuccess
        ? "支付成功！"
        : "支付未完成";

  return (
    <div className="container px-4 py-16 md:px-6 mx-auto">
      <Card className="max-w-md mx-auto">
        <CardContent className="text-center space-y-6">
          <div className="flex justify-center">
            {stopped ? (
              <Clock className="size-20 text-muted-foreground" />
            ) : isPending ? (
              <Loader2 className="h-20 w-20 animate-spin text-cyan-500" />
            ) : isSuccess ? (
              <CheckCircle2 className="h-20 w-20 text-success" />
            ) : (
              <XCircle className="h-20 w-20 text-destructive" />
            )}
          </div>

          <div className="space-y-2">
            <h2 className="text-2xl font-bold">{title}</h2>
            <p className="text-muted-foreground">
              {isSuccess
                ? isRecharge
                  ? "充值积分已到账"
                  : "您的订阅已激活"
                : isPending
                  ? stopped
                    ? "自动查询已暂停，请刷新确认，避免重复付款"
                    : delayed
                      ? "状态更新延迟，正在重试…"
                      : "正在自动查询支付结果，请勿重复付款"
                  : error || "请稍后重试"}
            </p>
          </div>

          {payment && (
            <div className="bg-muted rounded-lg p-4 space-y-2 text-left">
              <PaymentItem payment={payment} />
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">订单号</span>
                <span className="font-mono break-all">{payment.outTradeNo}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">支付金额</span>
                <span className="font-bold">{paymentAmount(payment)}</span>
              </div>
              {payment.transactionId && (
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">交易号</span>
                  <span className="font-mono text-xs">{payment.transactionId}</span>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col gap-3">
            {stopped && <Button onClick={retry}>刷新支付状态</Button>}
            {!payment ? (
              outTradeNo && <Button onClick={retry}>重新加载</Button>
            ) : (
              <Button
                onClick={() =>
                  navigate(
                    isPending
                      ? "/payment?outTradeNo=" + encodeURIComponent(outTradeNo || "")
                      : isRecharge
                        ? "/console/wallet"
                        : "/console/usage",
                  )
                }
                className="w-full"
                size="lg"
              >
                {isPending ? "查看订单" : isRecharge ? "查看钱包" : "查看我的订阅"}
              </Button>
            )}
            <Button variant="outline" onClick={() => navigate("/pricing")} className="w-full">
              返回定价页面
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
