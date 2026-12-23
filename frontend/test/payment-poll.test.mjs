import test from "node:test";
import assert from "node:assert/strict";
import { trackPayment } from "../src/lib/payment-poll.ts";

const tick = () => new Promise((resolve) => setImmediate(resolve));
function fixture(responses) {
  let now = 0,
    hidden = false,
    timer,
    visibility;
  const states = [],
    requests = [];
  const stop = trackPayment(
    "one",
    true,
    async (status) => {
      requests.push(status);
      const value = responses.shift();
      if (value instanceof Error) throw value;
      if (typeof value === "function") return value();
      return { outTradeNo: "one", method: "alipay", ...value };
    },
    (s) => states.push(s),
    {
      now: () => now,
      hidden: () => hidden,
      onVisibility(fn) {
        visibility = fn;
        return () => {
          visibility = undefined;
        };
      },
      schedule(fn, delay) {
        timer = { fn, delay };
        return () => {
          timer = undefined;
        };
      },
    },
  );
  return {
    requests,
    states,
    stop,
    delay: () => timer?.delay,
    hide(v) {
      hidden = v;
      visibility?.();
    },
    async advance() {
      now += timer.delay;
      timer.fn();
      await tick();
    },
  };
}
const pending = { status: "pending" };
test("pending → paid pauses in hidden tabs and stops on settlement", async () => {
  const f = fixture([pending, { status: "paid" }]);
  await tick();
  assert.equal(f.delay(), 3000);
  f.hide(true);
  assert.equal(f.delay(), undefined);
  f.hide(false);
  await tick();
  f.hide(false);
  assert.deepEqual(f.requests, [false, true]);
  assert.equal(f.states.at(-1).payment.status, "paid");
  assert.equal(f.delay(), undefined);
});
test("cancelled and expired orders are rechecked once, including late success", async () => {
  for (const status of ["cancelled", "expired", "failed"]) {
    const f = fixture([{ status }, { status: status === "cancelled" ? "paid" : status }]);
    await tick();
    assert.deepEqual(f.requests, [false, true]);
    assert.equal(f.states.at(-1).payment.status, status === "cancelled" ? "paid" : status);
    assert.equal(f.delay(), undefined);
  }
});
test("network failures back off and eventually offer manual retry", async () => {
  const f = fixture([pending, ...Array(6).fill(new Error("offline"))]);
  await tick();
  for (const ms of [3000, 6000, 12000, 24000, 30000, 30000]) {
    assert.equal(f.delay(), ms);
    await f.advance();
  }
  assert.equal(f.states.at(-1).stopped, true);
  assert.equal(f.delay(), undefined);
});
test("expiry performs a final check then stops even if provider still reports pending", async () => {
  const f = fixture([{ ...pending, expiredAt: new Date(800).toISOString() }, pending]);
  await tick();
  assert.equal(f.delay(), 800);
  await f.advance();
  assert.equal(f.states.at(-1).stopped, true);
  assert.equal(f.delay(), undefined);
});
test("late response from a disposed order cannot update a replacement", async () => {
  let resolve;
  const f = fixture([
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  ]);
  f.stop();
  resolve({ outTradeNo: "one", status: "paid" });
  await tick();
  assert.equal(f.states.length, 0);
});
