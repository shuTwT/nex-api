import { useEffect, useState, useCallback } from "react";
import { Button, Card, Input, Modal, Select, Space, Table, Tag } from "antd";
import { Plus, Search } from "lucide-react";
import { ConsolePageHeader } from "@/components/console-page-header";
import { api, isOk, pageData } from "@/lib/api";
import { SubscriptionPlanForm } from "@/components/subscription-plan-form";
import { DeleteSubscriptionPlanDialog } from "@/components/delete-subscription-plan-dialog";
import { toast } from "sonner";

interface SubscriptionPlan {
  id: string;
  title: string;
  price: number;
  totalCredits: number;
  qpsLimit?: number;
  sortOrder: number;
  validityDuration: number;
  validityUnit: string;
  creditResetCycle: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export default function SubscriptionPlansPage() {
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [appliedStatus, setAppliedStatus] = useState<string>("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [showForm, setShowForm] = useState(false);
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlan | null>(null);
  const [deletingPlan, setDeletingPlan] = useState<SubscriptionPlan | null>(
    null,
  );

  const loadPlans = useCallback(async () => {
    setIsLoading(true);
    const query: Record<string, string | number | boolean> = {
      page: currentPage,
      limit: pageSize,
      search: appliedSearch,
    };
    if (appliedStatus !== "all") {
      query.isActive = appliedStatus;
    }
    const result = await api.subscription_plans_route_get(query);
    if (isOk(result)) {
      const page = pageData<SubscriptionPlan>(result);
      if (page) {
        if (!page.list.length && currentPage > 1) {
          setCurrentPage(Math.max(1, Math.min(currentPage - 1, page.totalPages)));
          return;
        }
        setPlans(page.list);
        setTotal(page.total);
      }
    }
    setIsLoading(false);
  }, [currentPage, pageSize, appliedSearch, appliedStatus]);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  function handleAddPlan() {
    setEditingPlan(null);
    setShowForm(true);
  }

  function handleEditPlan(plan: SubscriptionPlan) {
    setEditingPlan(plan);
    setShowForm(true);
  }

  function handleDeletePlan(plan: SubscriptionPlan) {
    setDeletingPlan(plan);
  }

  function handleFormSuccess() {
    toast.success(editingPlan ? "订阅计划更新成功" : "订阅计划创建成功");
    setShowForm(false);
    setEditingPlan(null);
    loadPlans();
  }

  function handleDeleteSuccess() {
    loadPlans();
  }

  function handleQuery() {
    setAppliedSearch(searchInput);
    setAppliedStatus(statusFilter);
    setCurrentPage(1);
  }

  function handleReset() {
    setSearchInput("");
    setStatusFilter("all");
    setAppliedSearch("");
    setAppliedStatus("all");
    setCurrentPage(1);
  }

  const validityUnitLabels: Record<string, string> = {
    day: "天",
    week: "周",
    month: "月",
    year: "年",
  };

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <ConsolePageHeader title="订阅计划管理" subtitle="管理订阅套餐和价格">
        <Button className="gap-2 cursor-pointer" onClick={handleAddPlan}>
          <Plus className="h-4 w-4" />
          添加套餐
        </Button>
      </ConsolePageHeader>

      <div>
        <Card>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              prefix={<Search size={16} />}
              style={{ width: 280, maxWidth: "100%" }}
              placeholder="搜索计划名称..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
            <Select
              value={statusFilter}
              onChange={setStatusFilter}
              className="w-[120px]"
              options={[
                { value: "all", label: "全部" },
                { value: "true", label: "启用" },
                { value: "false", label: "禁用" },
              ]}
            />
            <div className="flex gap-2">
              <Button onClick={handleQuery}>查询</Button>
              <Button onClick={handleReset}>重置</Button>
            </div>
          </div>
        </Card>
      </div>
      <Card title="订阅计划列表" size="small">
        <Table<SubscriptionPlan>
          rowKey="id"
          size="medium"
          loading={isLoading}
          dataSource={plans}
          scroll={{ x: 820 }}
          locale={{ emptyText: "暂无订阅计划" }}
          pagination={{
            current: currentPage,
            pageSize,
            total,
            showSizeChanger: true,
            showTotal: (count) => "共 " + count + " 条",
            onChange: (page, size) => {
              setCurrentPage(size === pageSize ? page : 1);
              setPageSize(size);
            },
          }}
          columns={[
            { title: "计划名称", dataIndex: "title", ellipsis: true },
            {
              title: "价格（元）",
              dataIndex: "price",
              align: "right",
              width: 120,
              render: (price) => price.toLocaleString("zh-CN", { minimumFractionDigits: 2 }),
            },
            {
              title: "QPS 上限", dataIndex: "qpsLimit", width: 110, render: (limit) => limit || "默认",
            },
            {
              title: "总积分",
              dataIndex: "totalCredits",
              align: "right",
              width: 120,
              render: (credits) => (credits ?? 0).toLocaleString("zh-CN"),
            },
            {
              title: "有效期",
              key: "validity",
              width: 110,
              render: (_, plan) => (
                <span>{plan.validityDuration} {validityUnitLabels[plan.validityUnit] ?? plan.validityUnit}</span>
              ),
            },
            { title: "排序", dataIndex: "sortOrder", width: 72, render: (order) => order ?? 0 },
            {
              title: "状态",
              dataIndex: "isActive",
              width: 84,
              render: (active) => <Tag color={active ? "green" : "default"}>{active ? "启用" : "禁用"}</Tag>,
            },
            {
              title: "操作",
              key: "actions",
              width: 120,
              render: (_, plan) => (
                <Space size={0}>
                  <Button type="link" size="small" onClick={() => handleEditPlan(plan)}>编辑</Button>
                  <Button type="link" size="small" danger onClick={() => handleDeletePlan(plan)}>删除</Button>
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <Modal
        open={showForm}
        title={editingPlan ? "编辑订阅计划" : "添加订阅计划"}
        onCancel={() => setShowForm(false)}
        destroyOnHidden
        footer={[
          <Button key="cancel" onClick={() => setShowForm(false)}>
            取消
          </Button>,
          <Button
            key="submit"
            type="primary"
            htmlType="submit"
            form="subscription-plan-form"
          >
            {editingPlan ? "保存" : "创建"}
          </Button>,
        ]}
      >
        <div className="flex-1 overflow-y-auto">
          <SubscriptionPlanForm
            plan={editingPlan || undefined}
            onSuccess={handleFormSuccess}
            formId="subscription-plan-form"
          />
        </div>
      </Modal>

      {deletingPlan && (
        <DeleteSubscriptionPlanDialog
          open={!!deletingPlan}
          onOpenChange={(open) => !open && setDeletingPlan(null)}
          planId={deletingPlan.id}
          planTitle={deletingPlan.title}
          onSuccess={handleDeleteSuccess}
        />
      )}
    </div>
  );
}
