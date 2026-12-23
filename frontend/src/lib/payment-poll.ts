import type { Payment } from "./payment-display";

export type PaymentState = {
  id: string;
  payment?: Payment;
  error?: string;
  delayed?: boolean;
  stopped?: boolean;
};
type PollEnvironment = {
  now: () => number;
  hidden: () => boolean;
  onVisibility: (fn: () => void) => () => void;
  schedule: (fn: () => void, delay: number) => () => void;
};
const browser: PollEnvironment = {
  now: Date.now,
  hidden: () => document.hidden,
  onVisibility(fn) {
    document.addEventListener("visibilitychange", fn);
    return () => document.removeEventListener("visibilitychange", fn);
  },
  schedule(fn, delay) {
    const timer = setTimeout(fn, delay);
    return () => clearTimeout(timer);
  },
};

// Every order owns one chain of requests. Re-entering the tab triggers one catch-up check.
export function trackPayment(
  id: string,
  poll: boolean,
  read: (statusOnly: boolean) => Promise<Payment>,
  publish: (state: PaymentState) => void,
  env = browser,
) {
  let active = true;
  let busy = false;
  let finished = false;
  let payment: Payment | undefined;
  let failures = 0;
  let deadline = env.now() + 15 * 60_000;
  let clear = () => {};

  async function load() {
    if (!active || busy || finished || env.hidden()) return;
    clear();
    busy = true;
    const finalCheck = !!payment && env.now() >= deadline;
    try {
      const current = await read(!!payment);
      if (!active) return;
      if (current?.outTradeNo !== id) throw new Error("订单信息不匹配");
      const closed =
        !payment &&
        poll &&
        ["alipay", "wechat"].includes(current.method ?? "") &&
        ["cancelled", "expired", "failed"].includes(current.status ?? "");
      payment = current;
      failures = 0;
      if (closed) {
        busy = false;
        void load();
        return;
      }
      const expiry = Date.parse(current.expiredAt ?? "");
      if (Number.isFinite(expiry)) deadline = Math.min(deadline, expiry);
      finished = !poll || current.status !== "pending" || finalCheck;
      publish({ id, payment, stopped: finalCheck && current.status === "pending" });
    } catch (error) {
      if (!active) return;
      if (!payment || payment.status !== "pending") {
        finished = true;
        publish({ id, error: error instanceof Error ? error.message : "加载订单失败" });
      } else {
        finished = finalCheck || ++failures >= 6;
        publish({ id, payment, delayed: !finished, stopped: finished });
      }
    }
    busy = false;
    if (!finished && !env.hidden()) {
      const delay = Math.min(3000 * 2 ** failures, 30000, Math.max(0, deadline - env.now()));
      clear = env.schedule(() => void load(), delay);
    }
  }
  const unsubscribe = env.onVisibility(() => {
    clear();
    if (!env.hidden()) void load();
  });
  void load();
  return () => {
    active = false;
    clear();
    unsubscribe();
  };
}
