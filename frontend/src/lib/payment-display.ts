import type { components } from "@/api/generated/schema";
export type Payment = components["schemas"]["model.PaymentResp"];
const methods: Record<string, string> = {
  wechat: "微信支付",
  alipay: "支付宝",
  mock: "模拟支付",
  free: "0 元支付",
};
const units: Record<string, string> = { day: "天", week: "周", month: "个月", year: "年" };
export function paymentMethod(method?: string) {
  return method ? (Object.hasOwn(methods, method) ? methods[method] : method) : "未知渠道";
}
export function paymentTitle(order: Payment) {
  if (order.type === "recharge") return "积分充值";
  return (
    order.planSnapshot?.title?.trim() ||
    order.planName?.trim() ||
    (order.type === "subscription" ? "订阅计划" : "其他订单")
  );
}
export function paymentTerms(order: Payment) {
  if (order.type === "recharge") return order.credits ? order.credits.toLocaleString("zh-CN") + " 积分" : "";
  const plan = order.planSnapshot;
  if (!plan) return "";
  const terms = [];
  if (plan.totalCredits != null) terms.push(plan.totalCredits.toLocaleString("zh-CN") + " 积分");
  if (plan.qpsLimit != null) terms.push(plan.qpsLimit ? plan.qpsLimit + " QPS" : "系统默认 QPS");
  if (plan.validityDuration && plan.validityUnit)
    terms.push("有效期 " + plan.validityDuration + " " + (units[plan.validityUnit] ?? plan.validityUnit));
  return terms.join(" · ");
}
export function paymentAmount(order: Payment) {
  if (order.amount == null) return "—";
  const currency = order.currency || "CNY";
  return (currency === "CNY" ? "¥" : currency + " ") + order.amount.toFixed(2);
}
