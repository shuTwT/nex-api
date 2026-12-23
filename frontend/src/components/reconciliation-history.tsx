import { Alert, Button, Drawer, Table, Tag } from "antd";
import { useEffect, useState } from "react";
import type { components } from "@/api/generated/schema";
import { api, pageData } from "@/lib/api";

type Run = components["schemas"]["model.ReconciliationRun"];
export function ReconciliationHistory() {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ list: Run[]; total: number }>();
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!open) return;
    let active = true;
    setData(undefined);
    setFailed(false);
    void api
      .scheduled_jobs_reconciliations_get({ page })
      .then((res) => {
        if (!active) return;
        const rows = pageData<Run>(res);
        if (rows) setData(rows);
        else setFailed(true);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [page, open, refresh]);
  return (
    <>
      <Button
        onClick={() => {
          setPage(1);
          setOpen(true);
        }}
      >
        积分对账历史
      </Button>
      <Drawer
        title="积分对账历史"
        size="large"
        open={open}
        onClose={() => setOpen(false)}
        extra={<Button onClick={() => setRefresh((v) => v + 1)}>刷新</Button>}
      >
        {failed && <Alert type="error" title="加载失败，请刷新重试" />}
        <Table<Run>
          rowKey="id"
          dataSource={data?.list ?? []}
          loading={!data && !failed}
          locale={{ emptyText: "暂无对账记录" }}
          scroll={{ x: 560 }}
          pagination={{
            current: page,
            total: data?.total,
            pageSize: 10,
            onChange: setPage,
            showSizeChanger: false,
          }}
          expandable={{
            rowExpandable: (r) => !!r.details,
            expandedRowRender: (r) => <div className="whitespace-pre-wrap break-all">{r.details}</div>,
          }}
          columns={[
            {
              title: "执行时间",
              render: (_, r) => r.startedAt && new Date(r.startedAt).toLocaleString("zh-CN"),
            },
            {
              title: "结果",
              render: (_, r) =>
                r.status === "success" ? (
                  <Tag color="green">一致</Tag>
                ) : r.status === "difference" ? (
                  <Tag color="orange">存在差异</Tag>
                ) : (
                  <Tag color="red">执行失败</Tag>
                ),
            },
            { title: "差异项", render: (_, r) => (r.status === "failed" ? "—" : r.discrepancies) },
            { title: "耗时", render: (_, r) => (r.durationMs ?? 0) + " ms" },
          ]}
        />
        <p>展开记录可查看每次对账的前 20 项差异或执行失败原因。</p>
      </Drawer>
    </>
  );
}
