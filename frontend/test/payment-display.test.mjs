import test from "node:test";
import assert from "node:assert/strict";
import { paymentTitle, paymentTerms, paymentAmount, paymentMethod } from "../src/lib/payment-display.ts";

test("orders use the original subscription name and terms", () => {
  const order = {
    type: "subscription",
    amount: 0,
    planName: "legacy",
    planSnapshot: {
      title: "体验计划",
      totalCredits: 80,
      qpsLimit: 0,
      validityDuration: 7,
      validityUnit: "day",
    },
  };
  assert.equal(paymentTitle(order), "体验计划");
  assert.equal(paymentTerms(order), "80 积分 · 系统默认 QPS · 有效期 7 天");
  assert.equal(paymentAmount(order), "¥0.00");
  assert.equal(paymentTitle({ type: "subscription", planName: "原始计划" }), "原始计划");
  assert.equal(paymentTitle({ type: "subscription" }), "订阅计划");
  assert.equal(paymentTerms({ type: "subscription" }), "");
});
test("recharge and unknown methods keep their own labels", () => {
  const order = { type: "recharge", credits: 101, amount: 10.1 };
  assert.equal(paymentTitle(order), "积分充值");
  assert.equal(paymentTerms(order), "101 积分");
  assert.equal(paymentAmount(order), "¥10.10");
  assert.equal(paymentMethod("free"), "0 元支付");
  assert.equal(paymentMethod("new-channel"), "new-channel");
  assert.equal(paymentMethod(), "未知渠道");
});
