import test from "node:test";
import assert from "node:assert/strict";
import { rechargeCredits } from "../src/lib/recharge.ts";

test("recharge previews use exact decimal division and round down only the remainder", () => {
  for (const [amount, price, count] of [
    [10.10, 0.10, 101], [10.29, 0.01, 1029], [10.19, 0.10, 101],
    [10, 0.003, 3333], [1, 1e-7, 10000000], [10.001, 0.01, 0],
    [0.01, 1, 0], [10, 0, 0], [10, -1, 0], [1, 1e-30, 0], [NaN, 1, 0],
  ]) assert.equal(rechargeCredits(amount, price), count);
});
