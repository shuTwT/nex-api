import { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Input,
  Modal,
  Row,
  Space,
  Statistic,
  Tag,
  Typography,
} from "antd";
import { AlertTriangle, Coins, Gift, Ticket } from "lucide-react";
import { toast } from "sonner";
import { api, responseData, isOk } from "@/lib/api";
import { RechargeCard } from "@/components/recharge-card";

export default function WalletPage() {
  const [balance, setBalance] = useState<number | null>(null);
  const [redeemInput, setRedeemInput] = useState("");
  const [isRedeeming, setIsRedeeming] = useState(false);
  const [redemption, setRedemption] = useState<{
    code: string;
    type: string;
    planName: string | null;
    credits: number | null;
  } | null>(null);
  async function loadBalance() {
    try {
      const result = await api.personal_profile_route_get();
      const data = responseData<{ credits: number }>(result);
      setBalance(data?.credits ?? null);
      if (!data) toast.error(result.msg || "获取余额失败");
    } catch {
      setBalance(null);
      toast.error("获取余额失败");
    }
  }
  useEffect(() => {
    void loadBalance();
  }, []);
  async function handleRedeem() {
    const code = redeemInput.trim();
    if (!code || isRedeeming) return;
    setIsRedeeming(true);
    try {
      const result = await api.personal_redeem_lookup_route_post({ code });
      const data = responseData<Omit<NonNullable<typeof redemption>, "code">>(result);
      if (data) setRedemption({ ...data, code });
      else toast.error(result.msg || "查询失败");
    } catch {
      toast.error("查询失败，请重试");
    } finally {
      setIsRedeeming(false);
    }
  }
  async function handleConfirmRedeem() {
    if (!redemption || isRedeeming) return;
    setIsRedeeming(true);
    try {
      const result = await api.personal_redeem_route_post({ code: redemption.code });
      if (!isOk(result)) return toast.error(result.msg || "兑换失败");
      toast.success("兑换成功");
      setRedeemInput("");
      setRedemption(null);
      await loadBalance();
    } catch {
      toast.error("兑换失败，请重试");
    } finally {
      setIsRedeeming(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Typography.Title level={2}>钱包</Typography.Title>
        <Typography.Text type="secondary">查看积分余额、充值或使用兑换码</Typography.Text>
      </div>
      <Row gutter={[24, 24]}>
        <Col xs={24} lg={9}>
          <div className="flex flex-col gap-6">
            <Card>
              <Statistic
                title="当前余额"
                value={balance ?? "—"}
                suffix="积分"
                prefix={<Coins size={20} />}
              />
            </Card>
            <Card title="兑换码兑换">
              <Space.Compact className="w-full">
                <Input
                  placeholder="请输入兑换码"
                  value={redeemInput}
                  onChange={(event) => setRedeemInput(event.target.value)}
                  onPressEnter={handleRedeem}
                  disabled={isRedeeming}
                />
                <Button
                  type="primary"
                  icon={<Ticket size={16} />}
                  loading={isRedeeming}
                  disabled={!redeemInput.trim()}
                  onClick={handleRedeem}
                >
                  兑换
                </Button>
              </Space.Compact>
            </Card>
          </div>
        </Col>
        <Col xs={24} lg={15}>
          <RechargeCard />
        </Col>
      </Row>
      <Modal
        open={!!redemption}
        title={
          <span className="flex items-center gap-2">
            <AlertTriangle size={20} />
            确认兑换
          </span>
        }
        okText="确认兑换"
        cancelText="取消"
        confirmLoading={isRedeeming}
        onOk={handleConfirmRedeem}
        onCancel={() => setRedemption(null)}
      >
        <Typography.Paragraph>您即将使用兑换码，请确认以下信息：</Typography.Paragraph>
        {redemption?.type === "subscription" ? (
          <Descriptions
            items={[
              {
                key: "type",
                label: "类型",
                children: (
                  <Tag color="blue" icon={<Gift size={12} />}>
                    订阅兑换码
                  </Tag>
                ),
              },
              {
                key: "plan",
                label: "订阅计划",
                children: redemption?.planName || "-",
              },
            ]}
          />
        ) : (
          <Descriptions
            items={[
              {
                key: "type",
                label: "类型",
                children: (
                  <Tag color="purple" icon={<Coins size={12} />}>
                    积分兑换码
                  </Tag>
                ),
              },
              {
                key: "credits",
                label: "获得积分",
                children: `${(redemption?.credits || 0).toLocaleString()} 积分`,
              },
            ]}
          />
        )}
        <Alert className="mt-4" type="warning" showIcon message="兑换后不可撤销，确认要继续吗？" />
      </Modal>
    </div>
  );
}
