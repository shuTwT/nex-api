// Convert the JSON decimal representation to an integer and a power of ten.
function decimal(value: number) {
  const [base, exponent = "0"] = value.toString().split("e");
  const [whole, fraction = ""] = base.split(".");
  return { digits: BigInt(whole + fraction), scale: fraction.length - Number(exponent) };
}

export function rechargeCredits(amount: number, price: number): number {
  if (!Number.isFinite(amount) || !Number.isFinite(price) || amount <= 0 || price <= 0) return 0;
  const charge = decimal(amount);
  if (charge.scale > 2 || amount > Number.MAX_SAFE_INTEGER / 100) return 0;
  const unit = decimal(price);
  const scale = Math.max(0, unit.scale, charge.scale);
  const paid = charge.digits * 10n ** BigInt(scale - charge.scale);
  const perCredit = unit.digits * 10n ** BigInt(scale - unit.scale);
  const count = Number(paid / perCredit);
  return Number.isSafeInteger(count) ? count : 0;
}
