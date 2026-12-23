import { useEffect, useState } from "react";
import { api, unwrap } from "@/lib/api";
import type { Payment } from "@/lib/payment-display";

// Ignore late responses after the order changes. Schedule one request at a time.
export function usePayment(outTradeNo: string | null, poll = true) {
  const [state, setState] = useState<{ id: string; payment?: Payment; error?: string; delayed?: boolean }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!outTradeNo) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const id = outTradeNo;
    async function load(statusOnly: boolean) {
      try {
        const result = statusOnly
          ? await api.payment_outtradeno_status_route_get({ outTradeNo: id })
          : await api.payment_outtradeno_route_get({ outTradeNo: id });
        if (!active) return;
        const payment = unwrap<Payment>(result);
        if (payment?.outTradeNo !== id) throw new Error("订单信息不匹配");
        // Recheck a locally closed order once on entry. Only pending orders poll.
        if (!statusOnly && poll && (payment.method === "alipay" || payment.method === "wechat") &&
            ["cancelled", "expired", "failed"].includes(payment.status ?? "")) {
          const result = await api.payment_outtradeno_status_route_get({ outTradeNo: id });
          if (!active) return;
          const confirmed = unwrap<Payment>(result);
          if (confirmed?.outTradeNo !== id) throw new Error("订单信息不匹配");
          setState({ id, payment: confirmed });
          return;
        }
        setState({ id, payment });
        if (!poll || payment.status !== "pending") return;
      } catch (error) {
        if (!active) return;
        if (!statusOnly) {
          setState({ id, error: error instanceof Error ? error.message : "加载订单失败" });
          return;
        }
        setState((previous) => previous && { ...previous, delayed: true });
      }
      timer = setTimeout(() => void load(true), 3000);
    }
    void load(false);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [outTradeNo, attempt, poll]);
  const current = state?.id === outTradeNo ? state : undefined;
  return {
    payment: current?.payment,
    loading: !!outTradeNo && !current,
    error: outTradeNo ? current?.error : "缺少订单号",
    delayed: current?.delayed,
    retry: () => {
      setState(undefined);
      setAttempt((v) => v + 1);
    },
  };
}
