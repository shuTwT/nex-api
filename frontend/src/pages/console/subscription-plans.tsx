import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Pagination } from "@/components/pagination";
import { useEffect, useState, useCallback } from "react";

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
  const [deletingPlan, setDeletingPlan] = useState<SubscriptionPlan | null>(null);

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
        <Button onClick={handleAddPlan} className="gap-2 cursor-pointer">
          <Plus className="h-4 w-4" />
          添加套餐
        </Button>
      </ConsolePageHeader>

      <div>
        <Card>
          <CardContent className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                placeholder={"搜索计划名称..."}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                type="search"
                className="max-w-full sm:w-64"
              />
              <NativeSelect
                aria-label="状态"
                className="w-[120px]"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                {[
                  { value: "all", label: "全部" },
                  { value: "true", label: "启用" },
                  { value: "false", label: "禁用" },
                ].map(({ value, label }) => (
                  <NativeSelectOption key={value} value={value}>
                    {label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <div className="flex gap-2">
                <Button onClick={handleQuery}>查询</Button>
                <Button onClick={handleReset} variant="outline">
                  重置
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
      <Card size="sm">
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>订阅计划列表</CardTitle>
        </CardHeader>
        <CardContent className="min-w-0">
          <Table aria-busy={isLoading} className="min-w-[820px]">
            <TableHeader>
              <TableRow>
                <TableHead className="max-w-0 truncate">计划名称</TableHead>
                <TableHead className="text-right w-[120px]">价格（元）</TableHead>
                <TableHead className="w-[110px]">QPS 上限</TableHead>
                <TableHead className="text-right w-[120px]">总积分</TableHead>
                <TableHead className="w-[110px]">有效期</TableHead>
                <TableHead className="w-[72px]">排序</TableHead>
                <TableHead className="w-[84px]">状态</TableHead>
                <TableHead className="w-[120px]">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={8} className="h-28">
                    <Spinner className="mx-auto" aria-label="加载中" />
                  </TableCell>
                </TableRow>
              ) : !plans.length ? (
                <TableRow>
                  <TableCell colSpan={8} className="h-28 text-center text-muted-foreground">
                    暂无订阅计划
                  </TableCell>
                </TableRow>
              ) : (
                plans.map((plan) => (
                  <TableRow key={plan.id}>
                    <TableCell className="max-w-0 truncate" title={plan.title ?? undefined}>
                      {plan.title}
                    </TableCell>
                    <TableCell className="text-right w-[120px]">
                      {plan.price.toLocaleString("zh-CN", { minimumFractionDigits: 2 })}
                    </TableCell>
                    <TableCell className="w-[110px]">{plan.qpsLimit || "默认"}</TableCell>
                    <TableCell className="text-right w-[120px]">
                      {(plan.totalCredits ?? 0).toLocaleString("zh-CN")}
                    </TableCell>
                    <TableCell className="w-[110px]">
                      <span>
                        {plan.validityDuration} {validityUnitLabels[plan.validityUnit] ?? plan.validityUnit}
                      </span>
                    </TableCell>
                    <TableCell className="w-[72px]">{plan.sortOrder ?? 0}</TableCell>
                    <TableCell className="w-[84px]">
                      <Badge variant={plan.isActive ? "default" : "outline"}>
                        {plan.isActive ? "启用" : "禁用"}
                      </Badge>
                    </TableCell>
                    <TableCell className="w-[120px]">
                      <div className="flex items-center">
                        <Button onClick={() => handleEditPlan(plan)} variant="link" size="sm">
                          编辑
                        </Button>
                        <Button onClick={() => handleDeletePlan(plan)} variant="destructive" size="sm">
                          删除
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
          <Pagination
            currentPage={currentPage}
            pageSize={pageSize}
            total={total}
            onPageChange={setCurrentPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setCurrentPage(1);
            }}
          />
        </CardContent>
      </Card>

      <Dialog
        open={showForm}
        onOpenChange={(open) => {
          if (!open) setShowForm(false);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[640px]">
          <DialogHeader>
            <DialogTitle className="pr-6">{editingPlan ? "编辑订阅计划" : "添加订阅计划"}</DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto">
            <SubscriptionPlanForm
              plan={editingPlan || undefined}
              onSuccess={handleFormSuccess}
              formId="subscription-plan-form"
            />
          </div>
          <DialogFooter>
            <Button onClick={() => setShowForm(false)} variant="outline">
              取消
            </Button>
            <Button form={"subscription-plan-form"} type="submit">
              {editingPlan ? "保存" : "创建"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
