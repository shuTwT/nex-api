import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardAction } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Copy } from "lucide-react";
import { Pagination } from "@/components/pagination";
import { useEffect, useState, useCallback } from "react";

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
        <Button onClick={() => setShowForm(true)} className="gap-2 cursor-pointer">
          <Plus className="h-4 w-4" />
          生成兑换码
        </Button>
      </ConsolePageHeader>

      <Card>
        <CardContent className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              placeholder={"搜索兑换码..."}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              type="search"
              className="max-w-full sm:w-64"
            />
            <NativeSelect
              aria-label="类型"
              className="w-[120px]"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
            >
              {[
                { value: "all", label: "全部" },
                { value: "subscription", label: "订阅" },
                { value: "quota", label: "积分" },
              ].map(({ value, label }) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <NativeSelect
              aria-label="状态"
              className="w-[130px]"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              {[
                { value: "all", label: "全部" },
                { value: "false", label: "未使用" },
                { value: "true", label: "已使用" },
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

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>兑换码列表</CardTitle>
          <CardAction>
            {
              <div className="flex items-center flex-wrap gap-2">
                {selectedIds.length > 0 && (
                  <Button onClick={handleBatchDelete} variant="destructive" size="sm">
                    <Trash2 />
                    删除选中 ({selectedIds.length})
                  </Button>
                )}
                <Button onClick={handleExport} variant="outline" size="sm">
                  <Download />
                  导出
                </Button>
              </div>
            }
          </CardAction>
        </CardHeader>
        <CardContent className="min-w-0">
          <Table aria-busy={isLoading} className="min-w-[1050px]">
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    aria-label="全选本页"
                    checked={codes.length > 0 && selectedIds.length === codes.length}
                    indeterminate={selectedIds.length > 0 && selectedIds.length < codes.length}
                    disabled={isLoading || !codes.length}
                    onCheckedChange={(checked) => setSelectedIds(checked ? codes.map((row) => row.id) : [])}
                  />
                </TableHead>
                <TableHead>兑换码</TableHead>
                <TableHead className="w-[84px]">类型</TableHead>
                <TableHead className="w-[150px]">内容</TableHead>
                <TableHead className="w-[185px]">过期时间</TableHead>
                <TableHead className="w-[90px]">状态</TableHead>
                <TableHead className="w-[185px]">创建时间</TableHead>
                <TableHead className="w-[76px]">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={8} className="h-28">
                    <Spinner className="mx-auto" aria-label="加载中" />
                  </TableCell>
                </TableRow>
              ) : !codes.length ? (
                <TableRow>
                  <TableCell colSpan={8} className="h-28 text-center text-muted-foreground">
                    暂无兑换码
                  </TableCell>
                </TableRow>
              ) : (
                codes.map((record) => (
                  <TableRow key={record.id}>
                    <TableCell>
                      <Checkbox
                        aria-label={"选择" + record.code}
                        checked={selectedIds.includes(record.id)}
                        disabled={isLoading}
                        onCheckedChange={(checked) =>
                          setSelectedIds((ids) =>
                            checked ? [...ids, record.id] : ids.filter((id) => id !== record.id),
                          )
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <span className="inline-flex max-w-full items-center gap-1">
                        <span className={record.isUsed ? "line-through text-muted-foreground" : undefined}>
                          <span className="font-mono">{record.code}</span>
                        </span>
                        {!record.isUsed && (
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            title="复制兑换码"
                            aria-label="复制兑换码"
                            onClick={() =>
                              navigator.clipboard.writeText(record.code).then(
                                () => toast.success("兑换码已复制"),
                                () => toast.error("复制失败"),
                              )
                            }
                          >
                            <Copy />
                          </Button>
                        )}
                      </span>
                    </TableCell>
                    <TableCell className="w-[84px]">
                      {record.type === "subscription" ? (
                        <Badge variant={"default"}>订阅</Badge>
                      ) : (
                        <Badge variant={"outline"}>积分</Badge>
                      )}
                    </TableCell>
                    <TableCell className="w-[150px]">
                      {record.type === "subscription"
                        ? record.planName || "-"
                        : record.credits != null
                          ? record.credits.toLocaleString() + " 积分"
                          : "-"}
                    </TableCell>
                    <TableCell className="w-[185px]">
                      {record.expiresAt ? (
                        <span className={isExpired(record) ? "text-destructive" : undefined}>
                          {new Date(record.expiresAt).toLocaleString("zh-CN")}
                        </span>
                      ) : (
                        "永久"
                      )}
                    </TableCell>
                    <TableCell className="w-[90px]">
                      {record.isUsed ? (
                        <Badge>已使用</Badge>
                      ) : isExpired(record) ? (
                        <Badge variant="destructive">已过期</Badge>
                      ) : (
                        <Badge variant="secondary">未使用</Badge>
                      )}
                    </TableCell>
                    <TableCell className="w-[185px]">
                      {new Date(record.createdAt).toLocaleString("zh-CN")}
                    </TableCell>
                    <TableCell className="w-[76px]">
                      {!record.isUsed && (
                        <Button
                          onClick={() => setDeletingCode({ id: record.id, code: record.code })}
                          variant="destructive"
                          size="sm"
                        >
                          删除
                        </Button>
                      )}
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
            onPageChange={(page) => {
              setCurrentPage(page);
              setSelectedIds([]);
            }}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setCurrentPage(1);
              setSelectedIds([]);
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
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle className="pr-6">生成兑换码</DialogTitle>
          </DialogHeader>
          <RedemptionCodeForm onSuccess={handleCreateSuccess} formId="redemption-code-form" />
          <DialogFooter>
            <Button onClick={() => setShowForm(false)} variant="outline">
              取消
            </Button>
            <Button form={"redemption-code-form"} type="submit">
              生成
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
