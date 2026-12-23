import { paymentTitle, paymentTerms, type Payment } from "@/lib/payment-display";
export function PaymentItem({ payment }: { payment: Payment }) {
  const terms = paymentTerms(payment);
  return (
    <div className="flex items-start justify-between gap-4 text-sm">
      <span className="shrink-0 text-muted-foreground">
        {payment.type === "subscription" ? "订阅套餐" : "订单项目"}
      </span>
      <div className="min-w-0 text-right wrap-anywhere">
        <p className="font-semibold">{paymentTitle(payment)}</p>
        {terms && <p className="mt-1 text-xs text-muted-foreground">{terms}</p>}
      </div>
    </div>
  );
}
