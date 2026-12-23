import { PaymentMethodPicker } from "@/components/payment-method-picker";
import { useEffect, useState } from "react";
import { Button, InputNumber, Card, Space, Spin, Statistic, Typography } from "antd";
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
        if (!data || !available) throw new Error();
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
  const credits =
    amount && settings && settings.creditPrice > 0 ? Math.floor(amount / settings.creditPrice) : 0;
  const isValidAmount =
    settings !== null && amount !== null && amount >= settings.minRecharge && credits > 0;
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
    <Card
      title={
        <span className="flex items-center gap-2">
          <Coins size={20} />
          积分充值
        </span>
      }
    >
      {loading ? (
        <div className="flex justify-center py-8">
          <Spin size="large" />
        </div>
      ) : !settings ? (
        <Typography.Text type="danger">暂时无法加载充值设置，请刷新重试</Typography.Text>
      ) : (
        <div className="flex flex-col gap-5">
          <Typography.Text type="secondary">
            每积分 ¥{settings.creditPrice}，最低充值 ¥{settings.minRecharge}
          </Typography.Text>
          <div className="flex flex-col">
            <Typography.Text>快捷充值</Typography.Text>
            <Space wrap className="mt-2">
              {[10, 50, 100, 500].map((quickAmount) => (
                <Button
                  key={quickAmount}
                  disabled={processing || quickAmount < settings.minRecharge}
                  type={amount === quickAmount ? "primary" : "default"}
                  onClick={() => setAmount(quickAmount)}
                >
                  ¥{quickAmount}
                </Button>
              ))}
            </Space>
          </div>
          <div className="flex flex-col">
            <Typography.Text>充值金额</Typography.Text>
            <InputNumber
              className="mt-2"
              style={{ width: "100%" }}
              min={settings.minRecharge}
              step={0.01}
              precision={2}
              disabled={processing}
              prefix="¥"
              placeholder={`最低 ${settings.minRecharge} 元`}
              value={amount}
              onChange={setAmount}
            />
            {amount !== null && !isValidAmount && (
              <Typography.Text type="danger">
                充值金额需达到 ¥{settings.minRecharge} 且至少可兑换 1 积分
              </Typography.Text>
            )}
          </div>
          {isValidAmount && <Statistic title="可获得积分" value={credits} suffix="积分" />}
          <div className="flex flex-col gap-2">
            <Typography.Text>支付方式</Typography.Text>
            <PaymentMethodPicker
              available={methods}
              value={paymentMethod}
              onChange={setPaymentMethod}
              disabled={processing}
            />
          </div>
          <Button
            block
            type="primary"
            size="large"
            loading={processing}
            disabled={!isValidAmount || !paymentMethod}
            onClick={handleRecharge}
          >
            立即充值{isValidAmount ? " ¥" + amount.toFixed(2) : ""}
          </Button>
        </div>
      )}
    </Card>
  );
}
