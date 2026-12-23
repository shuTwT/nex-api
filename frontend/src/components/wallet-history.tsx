import { useState, useEffect } from "react";
import { Card, Table, Select, Tabs, Alert } from "antd";
import { Link } from "react-router";
import { api, pageData } from "@/lib/api";
import type { components } from "@/api/generated/schema";

type Order = components["schemas"]["model.PaymentResp"];
type Entry = components["schemas"]["model.CreditEvent"];
const states: Record<string, string> = {
  pending: "待支付",
  paid: "已支付",
  cancelled: "已取消",
  failed: "支付失败",
  expired: "已过期",
};
const units: Record<string, string> = { day: "天", week: "周", month: "个月", year: "年" };
const date = (v?: string) => (v ? new Date(v).toLocaleString("zh-CN") : "—");
export function WalletHistory() {
  const [tab, setTab] = useState("orders");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [orders, setOrders] = useState<Order[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    setOrders([]);
    setEntries([]);
    setTotal(0);
    async function load() {
      const query = { page, limit: 10 };
      if (tab === "orders") {
        const data = pageData<Order>(await api.payment_orders_get({ ...query, status }));
        if (!data) throw new Error();
        if (active) {
          setOrders(data.list);
          setTotal(data.total);
        }
      } else {
        const data = pageData<Entry>(await api.payment_ledger_get(query));
        if (!data) throw new Error();
        if (active) {
          setEntries(data.list);
          setTotal(data.total);
        }
      }
    }
    void load()
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, status, tab]);
  const pagination = { current: page, total, pageSize: 10, showSizeChanger: false, onChange: setPage };
  return (
    <Card className="min-w-0">
      <Tabs
        activeKey={tab}
        onChange={(key) => {
          setTab(key);
          setPage(1);
        }}
        items={[
          { key: "orders", label: "支付订单" },
          { key: "ledger", label: "积分流水" },
        ]}
      />
      {error && <Alert type="error" title="加载失败，请刷新重试" />}
      {tab === "orders" ? (
        <>
          <Select
            aria-label="订单状态"
            className="mb-4 w-36"
            value={status}
            options={Object.entries({ "": "全部状态", ...states }).map(([value, label]) => ({
              value,
              label,
            }))}
            onChange={(v) => {
              setPage(1);
              setStatus(v);
            }}
          />
          <Table<Order>
            loading={loading}
            rowKey="id"
            scroll={{ x: 760 }}
            dataSource={orders}
            pagination={pagination}
            expandable={{
              expandedRowRender: (r) => (
                <div className="space-y-1 break-all">
                  <p>交易流水号 {r.transactionId || "—"}</p>
                  <p>
                    支付时间 {date(r.paidAt)} · 截止时间 {date(r.expiredAt)}
                  </p>
                  {r.planSnapshot ? (
                    <p>
                      {r.planSnapshot.title} · {r.planSnapshot.totalCredits} 积分 ·{" "}
                      {r.planSnapshot.qpsLimit || "默认"} QPS · 有效期 {r.planSnapshot.validityDuration}{" "}
                      {units[r.planSnapshot.validityUnit || ""] || r.planSnapshot.validityUnit}
                    </p>
                  ) : (
                    r.type === "recharge" && <p>充值 {r.credits} 积分</p>
                  )}
                </div>
              ),
            }}
            columns={[
              { title: "下单时间", dataIndex: "createdAt", render: date },
              { title: "商户订单号", dataIndex: "outTradeNo" },
              {
                title: "项目",
                render: (_, r) => r.planSnapshot?.title || (r.type === "subscription" ? "订阅" : "充值"),
              },
              { title: "金额", render: (_, r) => r.amount?.toFixed(2) + " " + r.currency },
              { title: "渠道", dataIndex: "method" },
              { title: "状态", render: (_, r) => states[r.status || ""] || r.status },
              {
                title: "操作",
                render: (_, r) =>
                  r.status === "pending" &&
                  r.outTradeNo &&
                  (!r.expiredAt || Date.parse(r.expiredAt) > Date.now()) ? (
                    <Link
                      className="text-primary"
                      to={"/payment?outTradeNo=" + encodeURIComponent(r.outTradeNo)}
                    >
                      继续支付
                    </Link>
                  ) : (
                    "—"
                  ),
              },
            ]}
          />
        </>
      ) : (
        <>
          <p className="mb-3 text-sm text-muted-foreground">
            每笔调用按积分来源拆分，退回按原请求时间展示。历史记录仅包含可追溯的变动。
          </p>
          <Table<Entry>
            loading={loading}
            rowKey="id"
            scroll={{ x: 680 }}
            dataSource={entries}
            pagination={pagination}
            columns={[
              { title: "时间", dataIndex: "at", render: date },
              { title: "类型", dataIndex: "kind" },
              { title: "积分来源", dataIndex: "source" },
              { title: "变动", dataIndex: "credits", render: (n: number) => (n > 0 ? "+" + n : n) },
              { title: "关联编号", dataIndex: "reference" },
            ]}
          />
        </>
      )}
    </Card>
  );
}
