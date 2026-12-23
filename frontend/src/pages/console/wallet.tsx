import { Alert, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useEffect, useState } from "react";

import { AlertTriangle, Coins, Gift, Ticket } from "lucide-react";
import { toast } from "sonner";
import { ConsolePageHeader } from "@/components/console-page-header";
import { api, responseData, isOk } from "@/lib/api";
import { WalletHistory } from "@/components/wallet-history";
import { RechargeCard } from "@/components/recharge-card";

export default function WalletPage() {
  const [ledgerRevision, setLedgerRevision] = useState(0);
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
      const result = await api.membership_subscriptions_get();
      const data = responseData<{ accountBalance: number }>(result);
      setBalance(data?.accountBalance ?? null);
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
      setLedgerRevision((value) => value + 1);
      await loadBalance();
    } catch {
      toast.error("兑换失败，请重试");
    } finally {
      setIsRedeeming(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <ConsolePageHeader title="钱包" subtitle="查看积分余额、充值或使用兑换码" />
      <div className="grid gap-6 lg:grid-cols-[3fr_5fr]">
        <div className="min-w-0">
          <div className="flex flex-col gap-6">
            <Card>
              <CardContent className="min-w-0">
                <div className="flex flex-col gap-2">
                  <span className="text-sm text-muted-foreground">当前余额</span>
                  <div className="flex items-center gap-2 text-2xl font-semibold tabular-nums">
                    {<Coins size={20} />}
                    {(balance ?? "—").toLocaleString()}
                    <span className="text-sm">积分</span>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>兑换码兑换</CardTitle>
              </CardHeader>
              <CardContent className="min-w-0">
                <div className="flex items-center gap-2 w-full">
                  <Input
                    placeholder={"请输入兑换码"}
                    value={redeemInput}
                    onChange={(event) => setRedeemInput(event.target.value)}
                    disabled={isRedeeming}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.nativeEvent.isComposing) handleRedeem();
                    }}
                  />
                  <Button onClick={handleRedeem} disabled={!redeemInput.trim() || isRedeeming}>
                    {isRedeeming ? <Spinner /> : <Ticket />}兑换
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
        <div className="min-w-0">
          <RechargeCard />
        </div>
      </div>
      <WalletHistory ledgerRevision={ledgerRevision} />
      <Dialog
        open={!!redemption}
        onOpenChange={(open) => {
          if (!open) setRedemption(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle className="pr-6">
              {
                <span className="flex items-center gap-2">
                  <AlertTriangle size={20} />
                  确认兑换
                </span>
              }
            </DialogTitle>
          </DialogHeader>
          <p>您即将使用兑换码，请确认以下信息：</p>
          {redemption?.type === "subscription" ? (
            <dl className="grid grid-cols-[auto_1fr] gap-3">
              <dt className="text-muted-foreground">类型</dt>
              <dd>{<Badge variant={"default"}>{<Gift size={12} />}订阅兑换码</Badge>}</dd>
              <dt className="text-muted-foreground">订阅计划</dt>
              <dd>{redemption?.planName || "-"}</dd>
            </dl>
          ) : (
            <dl className="grid grid-cols-[auto_1fr] gap-3">
              <dt className="text-muted-foreground">类型</dt>
              <dd>{<Badge variant={"outline"}>{<Coins size={12} />}积分兑换码</Badge>}</dd>
              <dt className="text-muted-foreground">获得积分</dt>
              <dd>{`${(redemption?.credits || 0).toLocaleString()} 积分`}</dd>
            </dl>
          )}
          <Alert className={"mt-4"}>
            <AlertTitle>兑换后不可撤销，确认要继续吗？</AlertTitle>
          </Alert>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" disabled={isRedeeming} />}>取消</DialogClose>
            <Button onClick={handleConfirmRedeem} disabled={isRedeeming}>
              {isRedeeming && <Spinner />}确认兑换
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
