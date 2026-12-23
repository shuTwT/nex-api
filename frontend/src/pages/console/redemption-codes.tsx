import { useEffect, useState, useCallback } from "react";
import { Button, Card, Input, Modal, Select, Space, Table, Tag, Typography } from "antd";
import { Plus, Trash2, Download, Search } from "lucide-react";
import { ConsolePageHeader } from "@/components/console-page-header";
import { api, responseData, isOk, pageData } from "@/lib/api";
import { RedemptionCodeForm } from "@/components/redemption-code-form";
import { DeleteRedemptionCodeDialog } from "@/components/delete-redemption-code-dialog";
import { toast } from "sonner";

interface RedemptionCode {
  id: string;
  code: string;
  type: string;
  planId: string | null;
  planName: string | null;
  credits: number | null;
  expiresAt: Date | null;
  isUsed: boolean;
  usedBy: string | null;
  usedAt: Date | null;
  createdBy: string;
  batchId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

function isExpired({ expiresAt }: RedemptionCode) {
  return expiresAt !== null && new Date(expiresAt).getTime() < Date.now();
}

export default function RedemptionCodesPage() {
  const [codes, setCodes] = useState<RedemptionCode[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [searchInput, setSearchInput] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [appliedType, setAppliedType] = useState<string>("all");
  const [appliedStatus, setAppliedStatus] = useState<string>("all");
  const [showForm, setShowForm] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deletingCode, setDeletingCode] = useState<{
    id: string;
    code: string;
  } | null>(null);
  const loadCodes = useCallback(async () => {
    setIsLoading(true);
    const query: Record<string, string | number | boolean> = {
      page: currentPage,
      limit: pageSize,
      search: appliedSearch,
    };
    if (appliedType !== "all") query.type = appliedType;
    if (appliedStatus !== "all") query.isUsed = appliedStatus;
    const result = await api.redemption_codes_route_get(query);
    if (isOk(result)) {
      const page = pageData<RedemptionCode>(result);
      if (page) {
        setTotal(page.total);
        if (!page.list.length && currentPage > 1) {
          setCurrentPage(Math.max(1, Math.min(currentPage - 1, page.totalPages)));
          return;
        }
        setCodes(page.list);
      }
    }
    setIsLoading(false);
  }, [currentPage, pageSize, appliedSearch, appliedType, appliedStatus]);

  useEffect(() => {
    loadCodes();
  }, [loadCodes]);

  function handleCreateSuccess() {
    toast.success("兑换码生成成功");
    setShowForm(false);
    setSelectedIds([]);
    loadCodes();
  }

  function handleDeleteSuccess() {
    setSelectedIds([]);
    loadCodes();
  }

  function handleQuery() {
    setAppliedSearch(searchInput);
    setAppliedType(typeFilter);
    setAppliedStatus(statusFilter);
    setCurrentPage(1);
    setSelectedIds([]);
  }

  function handleReset() {
    setSearchInput("");
    setTypeFilter("all");
    setStatusFilter("all");
    setAppliedSearch("");
    setAppliedType("all");
    setAppliedStatus("all");
    setCurrentPage(1);
    setSelectedIds([]);
  }

  async function handleBatchDelete() {
    if (selectedIds.length === 0) {
      toast.error("请先选择兑换码");
      return;
    }
    const result = await api.redemption_codes_batch_route_post({ ids: selectedIds });
    if (isOk(result)) {
      toast.success("删除成功");
      handleDeleteSuccess();
    } else {
      toast.error(result.msg || "删除失败");
    }
  }

  async function handleExport() {
    const query = selectedIds.length ? { ids: selectedIds.join(",") } : undefined;
    const result = await api.redemption_codes_export_route_get(query);
    if (isOk(result)) {
      const data = responseData<string>(result);
      if (data !== null) {
        const blob = new Blob([data], {
          type: "text/csv;charset=utf-8;",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `兑换码_${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        toast.success("导出成功");
      } else {
        toast.error("导出失败");
      }
    } else {
      toast.error(result.msg || "导出失败");
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <ConsolePageHeader title="兑换码管理" subtitle="生成和管理兑换码">
        <Button
          className="gap-2 cursor-pointer"
          onClick={() => setShowForm(true)}
        >
          <Plus className="h-4 w-4" />
          生成兑换码
        </Button>
      </ConsolePageHeader>

      <Card>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            prefix={<Search size={16} />}
            style={{ width: 280, maxWidth: "100%" }}
            placeholder="搜索兑换码..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <Select value={typeFilter} onChange={setTypeFilter} className="w-[120px]" options={[{ value: "all", label: "全部" }, { value: "subscription", label: "订阅" }, { value: "quota", label: "积分" }]} />
          <Select value={statusFilter} onChange={setStatusFilter} className="w-[130px]" options={[{ value: "all", label: "全部" }, { value: "false", label: "未使用" }, { value: "true", label: "已使用" }]} />
          <div className="flex gap-2">
            <Button onClick={handleQuery}>查询</Button>
            <Button onClick={handleReset}>重置</Button>
          </div>
        </div>
      </Card>

      <Card
        title="兑换码列表"
        extra={
          <Space wrap>
            {selectedIds.length > 0 && (
              <Button danger size="small" icon={<Trash2 size={16} />} onClick={handleBatchDelete}>
                删除选中 ({selectedIds.length})
              </Button>
            )}
            <Button size="small" icon={<Download size={16} />} onClick={handleExport}>
              导出
            </Button>
          </Space>
        }
      >
        <Table<RedemptionCode>
          rowKey="id"
          size="medium"
          loading={isLoading}
          dataSource={codes}
          scroll={{ x: 1050 }}
          locale={{ emptyText: "暂无兑换码" }}
          rowSelection={{
            selectedRowKeys: selectedIds,
            onChange: (keys) => setSelectedIds(keys.map(String)),
          }}
          pagination={{
            current: currentPage,
            pageSize,
            total,
            showSizeChanger: true,
            showTotal: (count) => "共 " + count + " 条",
            onChange: (page, size) => {
              setCurrentPage(size === pageSize ? page : 1);
              setPageSize(size);
              setSelectedIds([]);
            },
          }}
          columns={[
            {
              title: "兑换码",
              dataIndex: "code",
              render: (_, { code, isUsed }) => (
                <Typography.Text
                  delete={isUsed}
                  type={isUsed ? "secondary" : undefined}
                  copyable={!isUsed && {
                    text: code,
                    tooltips: ["复制兑换码", "已复制"],
                    onCopy: () => toast.success("兑换码已复制"),
                  }}
                >
                  <span className="font-mono">{code}</span>
                </Typography.Text>
              ),
            },
            {
              title: "类型",
              dataIndex: "type",
              width: 84,
              render: (type) => type === "subscription"
                ? <Tag color="blue">订阅</Tag>
                : <Tag color="purple">积分</Tag>,
            },
            {
              title: "内容",
              key: "content",
              width: 150,
              ellipsis: true,
              render: (_, record) => record.type === "subscription"
                ? record.planName || "-"
                : record.credits != null ? record.credits.toLocaleString() + " 积分" : "-",
            },
            {
              title: "过期时间",
              dataIndex: "expiresAt",
              width: 185,
              render: (_, record) => record.expiresAt ? (
                <Typography.Text type={isExpired(record) ? "danger" : undefined}>
                  {new Date(record.expiresAt).toLocaleString("zh-CN")}
                </Typography.Text>
              ) : "永久",
            },
            {
              title: "状态",
              key: "status",
              width: 90,
              render: (_, record) => {
                if (record.isUsed) return <Tag color="green">已使用</Tag>;
                if (isExpired(record)) return <Tag color="red">已过期</Tag>;
                return <Tag>未使用</Tag>;
              },
            },
            {
              title: "创建时间",
              dataIndex: "createdAt",
              width: 185,
              render: (date) => new Date(date).toLocaleString("zh-CN"),
            },
            {
              title: "操作",
              key: "actions",
              width: 76,
              render: (_, { id, code, isUsed }) => !isUsed && (
                <Button type="link" size="small" danger onClick={() => setDeletingCode({ id, code })}>
                  删除
                </Button>
              ),
            },
          ]}
        />
      </Card>

      <Modal open={showForm} title="生成兑换码" onCancel={() => setShowForm(false)} destroyOnHidden footer={[<Button key="cancel" onClick={() => setShowForm(false)}>取消</Button>, <Button key="submit" type="primary" htmlType="submit" form="redemption-code-form">生成</Button>]}>
          <RedemptionCodeForm
            onSuccess={handleCreateSuccess}
            formId="redemption-code-form"
          />
      </Modal>

      {deletingCode && (
        <DeleteRedemptionCodeDialog
          open={!!deletingCode}
          onOpenChange={(open) => {
            if (!open) setDeletingCode(null);
          }}
          codeId={deletingCode.id}
          codeValue={deletingCode.code}
          onSuccess={handleDeleteSuccess}
        />
      )}
    </div>
  );
}
