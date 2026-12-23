import { useState } from "react";
import { useSearchParams, useNavigate } from "react-router";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { usePayment } from "@/hooks/use-payment";
import { PaymentItem } from "@/components/payment-item";
import { paymentAmount } from "@/lib/payment-display";
import { isOk } from "@/lib/api";
import { rawPost } from "@/lib/raw";

export default function PaymentMockPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const outTradeNo = searchParams.get("outTradeNo");

  const { payment, loading, error, retry } = usePayment(outTradeNo, false);
  const [processing, setProcessing] = useState(false);
  const handleMockPayment = async (success: boolean) => {
    setProcessing(true);
    try {
      const result = await rawPost("/api/payment/callback/mock", {
        outTradeNo,
        success,
      });

      if (isOk(result)) {
        navigate(
          `/payment/result?outTradeNo=${encodeURIComponent(outTradeNo || "")}&status=${success ? "success" : "failed"}`,
        );
      } else {
        alert("处理失败，请重试");
        setProcessing(false);
      }
    } catch {
      alert("处理失败，请重试");
      setProcessing(false);
    }
  };

  if (loading) {
    return (
      <div className="container px-4 py-16 md:px-6 mx-auto">
        <div className="flex items-center justify-center min-h-[400px]">
          <Loader2 className="h-8 w-8 animate-spin text-cyan-500" />
        </div>
      </div>
    );
  }

  if (!payment || payment.method !== "mock" || payment.status !== "pending")
    return (
      <div className="mx-auto max-w-md space-y-4 py-16 text-center">
        <p>{error || "该订单无需模拟支付"}</p>
        {error && outTradeNo && <Button onClick={retry}>重新加载</Button>}
        <Button
          variant="outline"
          onClick={() =>
            navigate(
              payment
                ? "/payment/result?outTradeNo=" + encodeURIComponent(outTradeNo || "")
                : "/console/wallet",
            )
          }
        >
          {payment ? "查看订单结果" : "返回钱包"}
        </Button>
      </div>
    );
  return (
    <div className="container px-4 py-16 md:px-6 mx-auto">
      <Card className="max-w-md mx-auto">
        <CardHeader className="text-center">
          <h2 className="text-2xl font-bold">模拟支付</h2>
          <p className="text-muted-foreground">测试环境 - 模拟支付流程</p>
        </CardHeader>

        <CardContent className="space-y-6">
          <div className="bg-warning/10 border border-warning/25 rounded-lg p-4">
            <p className="text-sm text-warning">
              这是模拟支付环境，用于测试支付流程。实际生产环境中不会出现此页面。
            </p>
          </div>

          {payment && (
            <div className="bg-muted rounded-lg p-4 space-y-3">
              <PaymentItem payment={payment} />
              <div className="flex justify-between">
                <span className="text-muted-foreground">订单号</span>
                <span className="font-mono text-sm">{payment.outTradeNo}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">支付金额</span>
                <span className="font-bold text-lg">{paymentAmount(payment)}</span>
              </div>
            </div>
          )}

          <div className="space-y-3">
            <Button
              onClick={() => handleMockPayment(true)}
              disabled={processing}
              className="w-full bg-green-700 text-white hover:bg-green-800"
              size="lg"
            >
              {processing ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  处理中...
                </>
              ) : (
                <>
                  <CheckCircle2 className="mr-2 h-4 w-4" />
                  模拟支付成功
                </>
              )}
            </Button>

            <Button
              onClick={() => handleMockPayment(false)}
              disabled={processing}
              variant="destructive"
              className="w-full"
              size="lg"
            >
              {processing ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  处理中...
                </>
              ) : (
                <>
                  <XCircle className="mr-2 h-4 w-4" />
                  模拟支付失败
                </>
              )}
            </Button>
          </div>

          <div className="text-center">
            <Button
              variant="ghost"
              onClick={() => navigate(`/payment?outTradeNo=${encodeURIComponent(outTradeNo || "")}`)}
            >
              返回支付页面
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
