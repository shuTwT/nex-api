import { useEffect, useState } from "react";
import { useSearchParams, useNavigate } from "react-router";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { api, responseData, isOk } from "@/lib/api";

interface PaymentInfo {
  outTradeNo: string;
  amount: number;
  transactionId?: string;
  status: string;
  type?: string;
}

export default function PaymentResultPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  // 易支付同步回跳使用下划线参数名 out_trade_no，与站内跳转的 outTradeNo 兼容
  const outTradeNo = searchParams.get("outTradeNo") ?? searchParams.get("out_trade_no");

  const [loading, setLoading] = useState(true);
  const [payment, setPayment] = useState<PaymentInfo | null>(null);

  useEffect(() => {
    if (!outTradeNo) {
      navigate("/pricing", { replace: true });
      return;
    }

    const loadPaymentInfo = async () => {
      try {
        const result = await api.payment_outtradeno_route_get({ outTradeNo });
        const data = responseData<PaymentInfo>(result);
        if (isOk(result) && data) {
          setPayment(data);
        }
      } catch {
      } finally {
        setLoading(false);
      }
    };

    loadPaymentInfo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outTradeNo]);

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
            {isPending ? (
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
                  ? "请返回订单查看最新支付状态"
                  : "请稍后重试"}
            </p>
          </div>

          {payment && (
            <div className="bg-muted rounded-lg p-4 space-y-2 text-left">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">订单号</span>
                <span className="font-mono">{payment.outTradeNo}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">支付金额</span>
                <span className="font-bold">¥{payment.amount}</span>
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
            <Button
              onClick={() =>
                navigate(
                  isPending
                    ? "/payment?outTradeNo=" + outTradeNo
                    : isRecharge
                      ? "/console/wallet"
                      : "/console/membership",
                )
              }
              className="w-full"
              size="lg"
            >
              {isPending ? "查看订单" : isRecharge ? "查看钱包" : "查看我的订阅"}
            </Button>
            <Button variant="outline" onClick={() => navigate("/pricing")} className="w-full">
              返回定价页面
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
