import { useEffect } from "react";
import { useSearchParams, useNavigate } from "react-router";
import { Card, CardContent, CardHeader, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, XCircle, Clock, ExternalLink, Loader2 } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { usePayment } from "@/hooks/use-payment";
import { PaymentItem } from "@/components/payment-item";
import { paymentAmount, paymentMethod } from "@/lib/payment-display";

export default function PaymentPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const outTradeNo = searchParams.get("outTradeNo");

  const { payment, loading, error, delayed, stopped, retry } = usePayment(outTradeNo);
  useEffect(() => {
    if (payment?.status !== "paid" || !outTradeNo) return;
    const timer = setTimeout(
      () => navigate("/payment/result?outTradeNo=" + encodeURIComponent(outTradeNo), { replace: true }),
      1000,
    );
    return () => clearTimeout(timer);
  }, [payment?.status, outTradeNo, navigate]);

  const getStatusBadge = () => {
    if (!payment) return null;

    switch (payment.status) {
      case "pending":
        return <Badge variant="secondary">待支付</Badge>;
      case "paid":
        return (
          <Badge variant="default" className="bg-success/10 text-success">
            已支付
          </Badge>
        );
      case "failed":
        return <Badge variant="destructive">支付失败</Badge>;
      case "cancelled":
        return <Badge variant="outline">已取消</Badge>;
      case "expired":
        return <Badge variant="outline">已过期</Badge>;
      default:
        return null;
    }
  };

  const getStatusIcon = () => {
    if (!payment) return null;

    switch (payment.status) {
      case "pending":
        return <Clock className="h-16 w-16 text-warning" />;
      case "paid":
        return <CheckCircle2 className="h-16 w-16 text-success" />;
      case "failed":
      case "cancelled":
      case "expired":
        return <XCircle className="h-16 w-16 text-destructive" />;
      default:
        return null;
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

  if (error || !payment) {
    return (
      <div className="container px-4 py-16 md:px-6 mx-auto">
        <Card className="max-w-md mx-auto">
          <CardContent className="text-center">
            <XCircle className="h-16 w-16 text-destructive mx-auto mb-4" />
            <h2 className="text-xl font-bold mb-2">出错了</h2>
            <p className="text-muted-foreground mb-4">{error}</p>
            {outTradeNo && <Button onClick={retry}>重新加载</Button>}{" "}
            <Button variant="outline" onClick={() => navigate("/console/wallet")}>
              返回钱包
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="container px-4 py-16 md:px-6 mx-auto">
      <Card className="max-w-lg mx-auto">
        <CardHeader className="text-center">
          <div className="flex justify-center mb-4">{getStatusIcon()}</div>
          <div className="flex items-center justify-center gap-2 mb-2">
            <h2 className="text-2xl font-bold">支付订单</h2>
            {getStatusBadge()}
          </div>
          <p className="text-muted-foreground break-all">订单号：{payment?.outTradeNo}</p>
        </CardHeader>

        <CardContent className="space-y-6">
          <div className="bg-muted rounded-lg p-4 space-y-3">
            <PaymentItem payment={payment} />
            <div className="flex justify-between">
              <span className="text-muted-foreground">支付金额</span>
              <span className="font-bold text-lg">{paymentAmount(payment)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">支付方式</span>
              <span className="font-semibold">{paymentMethod(payment.method)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">创建时间</span>
              <span className="text-sm text-muted-foreground">
                {payment.createdAt ? new Date(payment.createdAt).toLocaleString("zh-CN") : "—"}
              </span>
            </div>
          </div>

          {payment?.status === "pending" && stopped && (
            <div className="flex flex-col gap-3 text-center">
              <p>自动查询已暂停。如果已付款，请刷新确认，避免重复支付。</p>
              <Button onClick={retry}>刷新支付状态</Button>
            </div>
          )}
          {payment?.status === "pending" && !stopped && (
            <>
              {payment.qrcodeUrl && (
                <div className="text-center space-y-4">
                  <p className="text-sm text-muted-foreground">
                    请使用{paymentMethod(payment.method)}扫描下方二维码完成支付
                  </p>
                  <div className="bg-white p-4 rounded-lg inline-block border">
                    <QRCodeSVG value={payment.qrcodeUrl} size={192} />
                  </div>
                  {payment.expiredAt && (
                    <p className="text-xs text-muted-foreground">
                      二维码有效期至 {new Date(payment.expiredAt).toLocaleString("zh-CN")}
                    </p>
                  )}
                </div>
              )}

              {/* 易支付代收时微信渠道返回跳转链接而非二维码 */}
              {payment.method === "wechat" && !payment.qrcodeUrl && payment.payUrl && (
                <div className="text-center space-y-4">
                  <p className="text-sm text-muted-foreground">点击下方按钮跳转到微信支付完成付款</p>
                  <Button onClick={() => window.open(payment.payUrl, "_blank")} className="w-full" size="lg">
                    <ExternalLink className="mr-2 h-4 w-4" />
                    前往微信支付
                  </Button>
                </div>
              )}

              {payment.method === "alipay" && payment.payUrl && (
                <div className="text-center space-y-4">
                  <p className="text-sm text-muted-foreground">点击下方按钮跳转到支付宝完成支付</p>
                  <Button onClick={() => window.open(payment.payUrl, "_blank")} className="w-full" size="lg">
                    <ExternalLink className="mr-2 h-4 w-4" />
                    前往支付宝支付
                  </Button>
                </div>
              )}

              {payment.method === "mock" && payment.payUrl && (
                <div className="text-center space-y-4">
                  <p className="text-sm text-muted-foreground">模拟支付模式</p>
                  <Button onClick={() => navigate(payment.payUrl ?? "/pricing")} className="w-full" size="lg">
                    前往模拟支付
                  </Button>
                </div>
              )}

              <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{delayed ? "状态更新延迟，正在重试…" : "正在等待支付…"}</span>
              </div>
            </>
          )}

          {payment?.status === "paid" && (
            <div className="text-center space-y-4">
              <p className="text-success">支付成功！正在跳转...</p>
            </div>
          )}

          {(payment?.status === "failed" ||
            payment?.status === "cancelled" ||
            payment?.status === "expired") && (
            <div className="text-center space-y-4">
              <p className="text-destructive">
                {payment?.status === "failed" && "支付失败，请重试"}
                {payment?.status === "cancelled" && "订单已取消"}
                {payment?.status === "expired" && "订单已过期"}
              </p>
              <Button onClick={() => navigate(payment.type === "recharge" ? "/console/wallet" : "/pricing")}>
                {payment.type === "recharge" ? "重新充值" : "重新选择计划"}
              </Button>
            </div>
          )}
        </CardContent>

        <CardFooter className="flex justify-center gap-4">
          <Button variant="outline" onClick={() => navigate("/pricing")}>
            返回定价页面
          </Button>
          {payment?.status === "pending" && (
            <Button
              variant="ghost"
              onClick={() => navigate(payment.type === "recharge" ? "/console/wallet" : "/console/usage")}
            >
              {payment.type === "recharge" ? "查看钱包" : "查看我的订阅"}
            </Button>
          )}
        </CardFooter>
      </Card>
    </div>
  );
}
