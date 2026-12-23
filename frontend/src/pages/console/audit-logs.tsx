import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { Pagination } from "@/components/pagination";
import { useCallback, useEffect, useState } from "react";

import { AlertCircle, Clock, Download, FileText, Info, RefreshCw, Search, User } from "lucide-react";
import { ConsolePageHeader } from "@/components/console-page-header";
import { api, responseData, isOk, pageData } from "@/lib/api";
import { config } from "@/lib/config";
import { DeleteAuditLogDialog } from "@/components/delete-audit-log-dialog";

interface AuditLog {
  id: string;
  userId: string | null;
  user: { id: string; name: string | null; email: string | null } | null;
  action: string;
  resource: string;
  details: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  level: string;
  status: string;
  metadata: string | null;
  createdAt: string;
}
interface AuditLogStats {
  totalLogs: number;
  infoLogs: number;
  warningLogs: number;
  errorLogs: number;
  successLogs: number;
  failedLogs: number;
}
interface PaginationInfo {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

function toRFC3339(value: string) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [stats, setStats] = useState<AuditLogStats | null>(null);
  const [pagination, setPagination] = useState<PaginationInfo | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [levelFilter, setLevelFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [startDateInput, setStartDateInput] = useState("");
  const [endDateInput, setEndDateInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [appliedLevel, setAppliedLevel] = useState("all");
  const [appliedStatus, setAppliedStatus] = useState("all");
  const [appliedStartDate, setAppliedStartDate] = useState("");
  const [appliedEndDate, setAppliedEndDate] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [isLoading, setIsLoading] = useState(true);
  const [deletingAuditLog, setDeletingAuditLog] = useState<AuditLog | null>(null);

  const loadLogs = useCallback(async () => {
    setIsLoading(true);
    const result = await api.audit_logs_route_get({
      search: appliedSearch,
      level: appliedLevel,
      status: appliedStatus,
      startDate: toRFC3339(appliedStartDate),
      endDate: toRFC3339(appliedEndDate),
      page: currentPage,
      limit: pageSize,
    });
    if (isOk(result)) {
      const page = pageData<AuditLog>(result);
      if (page) {
        setLogs(page.list);
        setPagination(page);
      }
    }
    setIsLoading(false);
  }, [appliedEndDate, appliedLevel, appliedSearch, appliedStartDate, appliedStatus, currentPage, pageSize]);
  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);
  const loadStats = useCallback(async () => {
    const data = responseData<AuditLogStats>(await api.audit_logs_stats_route_get());
    if (data) setStats(data);
  }, []);
  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  function handleQuery() {
    setAppliedSearch(searchInput);
    setAppliedLevel(levelFilter);
    setAppliedStatus(statusFilter);
    setAppliedStartDate(startDateInput);
    setAppliedEndDate(endDateInput);
    setCurrentPage(1);
  }
  function handleReset() {
    setSearchInput("");
    setLevelFilter("all");
    setStatusFilter("all");
    setStartDateInput("");
    setEndDateInput("");
    setAppliedSearch("");
    setAppliedLevel("all");
    setAppliedStatus("all");
    setAppliedStartDate("");
    setAppliedEndDate("");
    setCurrentPage(1);
  }
  function refresh() {
    void loadLogs();
    void loadStats();
  }
  async function handleExport() {
    // 导出返回的是 text/csv 而非 JSON 信封，需直连下载而不是走 envelope 解析
    const params = new URLSearchParams();
    if (levelFilter) params.set("level", levelFilter);
    if (statusFilter) params.set("status", statusFilter);
    if (startDateInput) params.set("startDate", toRFC3339(startDateInput));
    if (endDateInput) params.set("endDate", toRFC3339(endDateInput));
    let response: Response;
    try {
      response = await fetch(`${config.apiUrl}/api/audit-logs/export?${params.toString()}`, {
        credentials: "include",
      });
    } catch {
      alert("导出失败");
      return;
    }
    if (!response.ok) {
      alert("导出失败");
      return;
    }
    const data = await response.blob();
    const url = URL.createObjectURL(data);
    const link = document.createElement("a");
    link.href = url;
    link.download = `audit-logs-${new Date().toISOString()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const statsCards = [
    {
      title: "总日志",
      value: stats?.totalLogs || 0,
      icon: <FileText size={20} />,
      color: "#1677ff",
    },
    {
      title: "信息",
      value: stats?.infoLogs || 0,
      icon: <Info size={20} />,
      color: "#1677ff",
    },
    {
      title: "警告",
      value: stats?.warningLogs || 0,
      icon: <AlertCircle size={20} />,
      color: "#fa8c16",
    },
    {
      title: "错误",
      value: stats?.errorLogs || 0,
      icon: <AlertCircle size={20} />,
      color: "#ff4d4f",
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <ConsolePageHeader title="审计日志" subtitle="查看系统操作记录和安全日志">
        <Button onClick={() => void loadLogs()} variant="outline">
          <RefreshCw />
          刷新
        </Button>
        <Button onClick={() => void handleExport()} variant="outline">
          <Download />
          导出
        </Button>
      </ConsolePageHeader>
      <div className="grid gap-4 md:grid-cols-4">
        {statsCards.map((stat) => (
          <Card key={stat.title}>
            <CardContent className="min-w-0">
              <div className="flex flex-col gap-2">
                <span className="text-sm text-muted-foreground">{stat.title}</span>
                <div className="flex items-center gap-2 text-2xl font-semibold tabular-nums">
                  {<span style={{ color: stat.color }}>{stat.icon}</span>}
                  {stat.value.toLocaleString()}
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardContent className="min-w-0">
          <div className="flex items-center flex-wrap gap-2">
            <Input
              placeholder={"搜索操作、资源或详情..."}
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              type="search"
              className="max-w-full sm:w-64"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) handleQuery();
              }}
            />
            <NativeSelect
              aria-label="级别"
              className="w-[120px]"
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
            >
              {[
                { value: "all", label: "全部级别" },
                { value: "info", label: "信息" },
                { value: "warning", label: "警告" },
                { value: "error", label: "错误" },
              ].map(({ value, label }) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <NativeSelect
              aria-label="状态"
              className="w-[110px]"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              {[
                { value: "all", label: "全部" },
                { value: "success", label: "成功" },
                { value: "error", label: "失败" },
              ].map(({ value, label }) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <Input
              type={"datetime-local"}
              value={startDateInput}
              onChange={(event) => setStartDateInput(event.target.value)}
              aria-label={"开始时间"}
              className="w-full sm:w-[220px]"
            />
            <Input
              type={"datetime-local"}
              value={endDateInput}
              onChange={(event) => setEndDateInput(event.target.value)}
              aria-label={"结束时间"}
              className="w-full sm:w-[220px]"
            />
            <Button onClick={handleQuery}>查询</Button>
            <Button onClick={handleReset} variant="outline">
              重置
            </Button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>日志列表</CardTitle>
        </CardHeader>
        <CardContent className="min-w-0">
          <Table aria-busy={isLoading} className="min-w-[1350px]">
            <TableHeader>
              <TableRow>
                <TableHead className="w-[180px]">时间</TableHead>
                <TableHead className="w-[170px]">用户</TableHead>
                <TableHead className="w-[150px]">操作</TableHead>
                <TableHead className="w-[140px]">资源</TableHead>
                <TableHead className="w-[220px]">详情</TableHead>
                <TableHead className="w-[130px]">IP 地址</TableHead>
                <TableHead className="w-[90px]">级别</TableHead>
                <TableHead className="w-[90px]">状态</TableHead>
                <TableHead className="w-[84px]">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={9} className="h-28">
                    <Spinner className="mx-auto" aria-label="加载中" />
                  </TableCell>
                </TableRow>
              ) : !logs.length ? (
                <TableRow>
                  <TableCell colSpan={9} className="h-28 text-center text-muted-foreground">
                    <div className="flex flex-col items-center gap-3">
                      <FileText size={40} color="#bfbfbf" />
                      <span className="text-muted-foreground">没有找到审计日志</span>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                logs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="w-[180px]">
                      <div className="flex items-center gap-1">
                        <Clock size={16} color="#8c8c8c" />
                        {new Date(log.createdAt).toLocaleString("zh-CN")}
                      </div>
                    </TableCell>
                    <TableCell className="w-[170px]">
                      <div className="flex items-center gap-1">
                        <User size={16} color="#8c8c8c" />
                        {log.user?.email || log.user?.name || "系统"}
                      </div>
                    </TableCell>
                    <TableCell className="w-[150px]">{log.action}</TableCell>
                    <TableCell className="w-[140px]">{log.resource}</TableCell>
                    <TableCell className="w-[220px]" title={log.details ?? undefined}>
                      <Tooltip>
                        <TooltipTrigger
                          render={<span className="inline-block max-w-full truncate align-middle" />}
                        >
                          {log.details || "-"}
                        </TooltipTrigger>
                        <TooltipContent className="break-all">{log.details || "-"}</TooltipContent>
                      </Tooltip>
                    </TableCell>
                    <TableCell className="w-[130px]">
                      <code className="rounded bg-muted px-1 font-mono text-xs">{log.ipAddress || "-"}</code>
                    </TableCell>
                    <TableCell className="w-[90px]">
                      <Badge
                        variant={
                          log.level === "info"
                            ? "default"
                            : log.level === "warning"
                              ? "outline"
                              : "destructive"
                        }
                      >
                        {log.level === "info" ? "信息" : log.level === "warning" ? "警告" : "错误"}
                      </Badge>
                    </TableCell>
                    <TableCell className="w-[90px]">
                      <Badge variant={log.status === "default" ? "default" : "destructive"}>
                        {log.status === "success" ? "成功" : "失败"}
                      </Badge>
                    </TableCell>
                    <TableCell className="w-[84px]">
                      <Button onClick={() => setDeletingAuditLog(log)} variant="destructive" size="sm">
                        删除
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
          <Pagination
            currentPage={pagination?.page ?? currentPage}
            pageSize={pagination?.limit ?? pageSize}
            total={pagination?.total ?? 0}
            onPageChange={setCurrentPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setCurrentPage(1);
            }}
          />
        </CardContent>
      </Card>
      {deletingAuditLog && (
        <DeleteAuditLogDialog
          open
          onOpenChange={(open) => !open && setDeletingAuditLog(null)}
          auditLogId={deletingAuditLog.id}
          auditLogAction={deletingAuditLog.action}
          onSuccess={refresh}
        />
      )}
    </div>
  );
}
