import { expect, test } from "@playwright/test";

const order = { outTradeNo: "TEST-1", method: "alipay", type: "recharge", amount: 10, credits: 100 };
const list = (rows: object[]) => ({ list: rows, total: rows.length, page: 1, limit: 10, totalPages: 1 });

test.beforeEach(async ({ page }) => {
  const replies: Record<string, unknown> = {
    "/api/system/initialized": { initialized: true },
    "/api/auth/me": { id: "test", role: "admin", username: "tester" },
    "/api/payment/methods": ["alipay"],
    "/api/payment/settings": { creditPrice: 0.1, minRecharge: 1 },
    "/api/payment/orders": list([]),
    "/api/membership/subscriptions": { accountBalance: 100 },
    "/api/recharge": order,
    "/api/payment/TEST-1": { ...order, status: "cancelled" },
    "/api/payment/TEST-1/status": { ...order, status: "paid" },
    "/api/personal/redeem/lookup": { type: "quota", credits: 20 },
    "/api/personal/redeem": {},
    "/api/scheduled-jobs": [],
    "/api/scheduled-jobs/tasks": [],
    "/api/scheduled-jobs/reconciliations": list([
      { id: "old", status: "difference", discrepancies: 1, details: "wallet test 应为 20，实际 10" },
      { id: "new", status: "success", discrepancies: 0 },
    ]),
  };
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    const data = replies[url.pathname] ?? {};
    return route.fulfill({ json: { code: 0, msg: "", data } });
  });
});

test("wallet recharge follows a late settlement to the result page", async ({ page }) => {
  await page.goto("/console/wallet");
  await page.getByRole("button", { name: "¥10", exact: true }).click();
  await page.getByRole("button", { name: "支付宝" }).click();
  const sent = page.waitForRequest("**/api/recharge");
  await page.getByRole("button", { name: /立即充值/ }).click();
  expect((await sent).postDataJSON()).toEqual({ amount: 10, credits: 100, method: "alipay" });
  await expect(page.getByText("充值积分已到账")).toBeVisible({ timeout: 10000 });
  await expect(page).toHaveURL(/payment\/result\?outTradeNo=TEST-1/);
});

test("redeem refreshes the ledger and export follows the filter", async ({ page }) => {
  let redeemed = false;
  await page.route("**/api/personal/redeem", (route) => {
    redeemed = true;
    return route.fulfill({ json: { code: 0, data: {} } });
  });
  await page.route("**/api/payment/ledger?*", (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("format") === "csv")
      return route.fulfill({
        headers: { "Content-Disposition": "attachment; filename=ledger.csv" },
        body: "TEST-1",
      });
    return route.fulfill({
      json: {
        code: 0,
        data: list(redeemed ? [{ id: "a", kind: "兑换", reference: "TEST-1", credits: 20 }] : []),
      },
    });
  });
  await page.goto("/console/wallet");
  await page.getByRole("tab", { name: "积分流水" }).click();
  await page.getByPlaceholder("请输入兑换码").fill("TEST");
  await page.getByRole("button", { name: "兑换", exact: true }).click();
  await page.getByRole("button", { name: "确认兑换" }).click();
  await expect(page.getByText("TEST-1", { exact: true })).toBeVisible();
  const ref = page.getByPlaceholder("完整关联编号");
  await ref.fill("TEST-1");
  await ref.press("Enter");
  const download = page.waitForEvent("download");
  await page.getByText("导出 CSV").click();
  expect(new URL((await download).url()).searchParams.get("reference")).toBe("TEST-1");
});

test("admin can expand a historic discrepancy after a successful run", async ({ page }) => {
  await page.goto("/console/scheduled-jobs");
  await page.getByRole("button", { name: "积分对账历史" }).click();
  await expect(page.getByText("一致", { exact: true })).toBeVisible();
  await page.getByRole("row").filter({ hasText: "存在差异" }).getByRole("button").click();
  await expect(page.getByText("wallet test 应为 20，实际 10")).toBeVisible();
});

test("expired pending orders stop polling and manual refresh can confirm payment", async ({ page }) => {
  const expired = { ...order, status: "pending", expiredAt: "2020-01-01T00:00:00Z" };
  let paid = false;
  await page.route("**/api/payment/TEST-1", (route) => route.fulfill({ json: { code: 0, data: expired } }));
  await page.route("**/api/payment/TEST-1/status", (route) =>
    route.fulfill({ json: { code: 0, data: paid ? { ...order, status: "paid" } : expired } }),
  );
  await page.goto("/payment/result?out_trade_no=TEST-1");
  const refresh = page.getByRole("button", { name: "刷新支付状态" });
  await expect(refresh).toBeVisible();
  paid = true;
  await refresh.click();
  await expect(page.getByText("充值积分已到账")).toBeVisible();
});
