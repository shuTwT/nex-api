import { useEffect, useState } from "react";
import { typedApi } from "@/lib/api";
import { trackPayment, type PaymentState } from "@/lib/payment-poll";

export function usePayment(outTradeNo: string | null, poll = true) {
  const [state, setState] = useState<PaymentState>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!outTradeNo) return;
    const controller = new AbortController();
    const stop = trackPayment(
      outTradeNo,
      poll,
      async (statusOnly) => {
        const options = {
          params: { path: { outTradeNo } },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
        };
        const { data, error } = statusOnly
          ? await typedApi.GET("/api/payment/{outTradeNo}/status", options)
          : await typedApi.GET("/api/payment/{outTradeNo}", options);
        if (data?.code !== 0 || !data.data) throw new Error(error?.msg || data?.msg || "加载订单失败");
        return data.data;
      },
      setState,
    );
    return () => {
      stop();
      controller.abort();
    };
  }, [outTradeNo, attempt, poll]);
  const current = state?.id === outTradeNo ? state : undefined;
  return {
    payment: current?.payment,
    loading: !!outTradeNo && !current,
    error: outTradeNo ? current?.error : "缺少订单号",
    delayed: current?.delayed,
    stopped: current?.stopped,
    retry: () => {
      setState(undefined);
      setAttempt((v) => v + 1);
    },
  };
}
