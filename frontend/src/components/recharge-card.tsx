import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { PaymentMethodPicker } from "@/components/payment-method-picker";
import { useEffect, useState } from "react";

import { rechargeCredits } from "@/lib/recharge";
import { Coins } from "lucide-react";
import { api, responseData, isOk } from "@/lib/api";
import { toast } from "sonner";
import { useNavigate } from "react-router";

interface PaymentSettings {
  creditPrice: number;
  minRecharge: number;
}
export function RechargeCard() {
  const [methods, setMethods] = useState<string[]>([]);
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [amount, setAmount] = useState<number | null>(null);
  const [paymentMethod, setPaymentMethod] = useState("");
  const [settings, setSettings] = useState<PaymentSettings | null>(null);
  useEffect(() => {
    async function loadSettings() {
      try {
        const [settingsResult, methodsResult] = await Promise.all([
          api.payment_settings_route_get(),
          api.payment_methods_route_get(),
        ]);
        const data = responseData<PaymentSettings>(settingsResult);
        const available = responseData<string[]>(methodsResult);
        if (!data || !Array.isArray(available)) throw new Error();
        setSettings(data);
        setMethods(available);
        setPaymentMethod(available.includes("alipay") ? "alipay" : (available[0] ?? ""));
      } catch {
        toast.error("获取支付设置失败");
      } finally {
        setLoading(false);
      }
    }
    void loadSettings();
  }, []);
  const credits = settings && amount !== null ? rechargeCredits(amount, settings.creditPrice) : 0;
  const isValidAmount = settings !== null && amount !== null && amount >= settings.minRecharge && credits > 0;
  async function handleRecharge() {
    if (!isValidAmount || !paymentMethod || amount === null)
      return toast.error("请输入有效金额并选择支付方式");
    setProcessing(true);
    try {
      const result = await api.recharge_route_post({ amount, credits, method: paymentMethod });
      const data = responseData<{ outTradeNo: string }>(result);
      if (isOk(result) && data) {
        toast.success("支付订单已创建");
        navigate(`/payment?outTradeNo=${data.outTradeNo}`);
      } else toast.error(result.msg || "创建支付订单失败");
    } catch {
      toast.error("充值失败，请重试");
    } finally {
      setProcessing(false);
    }
  }
  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>
          {
            <span className="flex items-center gap-2">
              <Coins size={20} />
              积分充值
            </span>
          }
        </CardTitle>
      </CardHeader>
      <CardContent className="min-w-0">
        {loading ? (
          <div className="flex justify-center py-8">
            <Spinner />
          </div>
        ) : !settings ? (
          <span className="text-destructive">暂时无法加载充值设置，请刷新重试</span>
        ) : (
          <div className="flex flex-col gap-5">
            <span className="text-muted-foreground">
              每积分 ¥{settings.creditPrice}，最低充值 ¥{settings.minRecharge}
            </span>
            <div className="flex flex-col">
              <span>快捷充值</span>
              <div className="flex items-center flex-wrap gap-2 mt-2">
                {[10, 50, 100, 500].map((quickAmount) => (
                  <Button
                    onClick={() => setAmount(quickAmount)}
                    key={quickAmount}
                    variant={amount === quickAmount ? "default" : "outline"}
                    disabled={processing || quickAmount < settings.minRecharge}
                  >
                    ¥{quickAmount}
                  </Button>
                ))}
              </div>
            </div>
            <div className="flex flex-col">
              <span>充值金额</span>
              <Input
                type="number"
                min={settings.minRecharge}
                step={0.01}
                className={"mt-2"}
                disabled={processing}
                placeholder={`最低 ${settings.minRecharge} 元`}
                value={amount ?? ""}
                onChange={(e) => setAmount(e.target.value === "" ? null : e.target.valueAsNumber)}
              />
              {amount !== null && !isValidAmount && (
                <span className="text-destructive">
                  充值金额最多两位小数，需达到 ¥{settings.minRecharge} 且至少可兑换 1 积分
                </span>
              )}
            </div>
            {isValidAmount && (
              <div className="flex flex-col gap-2">
                <span className="text-sm text-muted-foreground">可获得积分</span>
                <div className="flex items-center gap-2 text-2xl font-semibold tabular-nums">
                  {credits.toLocaleString()}
                  <span className="text-sm">积分</span>
                </div>
              </div>
            )}
            <div className="flex flex-col gap-2">
              <span>支付方式</span>
              <PaymentMethodPicker
                available={methods}
                value={paymentMethod}
                onChange={setPaymentMethod}
                disabled={processing}
              />
            </div>
            <Button
              onClick={handleRecharge}
              size="lg"
              className="w-full"
              disabled={!isValidAmount || !paymentMethod || processing}
            >
              {processing ? <Spinner /> : null}立即充值{isValidAmount ? " ¥" + amount.toFixed(2) : ""}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
