import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Pagination } from "@/components/pagination";
import { useEffect, useState, useCallback, useTransition } from "react";

import { Key, Plus, Search, AlertCircle, CheckCircle } from "lucide-react";
import { ConsolePageHeader } from "@/components/console-page-header";
import { api, responseData, isOk, pageData } from "@/lib/api";
import { TokenFormDialog } from "@/components/token-form-dialog";
import { DeleteTokenDialog } from "@/components/delete-token-dialog";

interface Token {
  id: string;
  name: string;
  tokenMasked: string;
  permissions: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
}

interface TokenStats {
  totalTokens: number;
  activeTokens: number;
  inactiveTokens: number;
  expiredTokens: number;
}

const permissionLabels: Record<string, string> = {
  read: "只读",
  "read,write": "读写",
  "read,write,delete": "读写删除",
};

export default function TokensPage() {
  const [tokens, setTokens] = useState<Token[]>([]);
  const [stats, setStats] = useState<TokenStats | null>(null);
  const [total, setTotal] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [appliedStatus, setAppliedStatus] = useState<string>("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [isLoading, setIsLoading] = useState(true);
  const [showTokenForm, setShowTokenForm] = useState(false);
  const [editingToken, setEditingToken] = useState<Token | null>(null);
  const [deletingToken, setDeletingToken] = useState<Token | null>(null);
  const [isPending, startTransition] = useTransition();

  const loadTokens = useCallback(async () => {
    setIsLoading(true);
    const query: Record<string, string | number | boolean> = {
      search: appliedSearch,
      status: appliedStatus,
      page: currentPage,
      limit: pageSize,
    };
    const result = await api.tokens_route_get(query);

    if (isOk(result)) {
      const page = pageData<Token>(result);
      if (page) {
        if (!page.list.length && currentPage > 1) {
          setCurrentPage(Math.max(1, Math.min(currentPage - 1, page.totalPages)));
          return;
        }
        setTokens(page.list);
        setTotal(page.total);
      }
    }
    setIsLoading(false);
  }, [currentPage, pageSize, appliedSearch, appliedStatus]);

  useEffect(() => {
    loadTokens();
  }, [loadTokens]);

  async function loadStats() {
    const result = await api.tokens_stats_route_get();
    const data = responseData<TokenStats>(result);
    if (data) setStats(data);
  }

  useEffect(() => {
    loadStats();
  }, []);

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

  function handleAddToken() {
    setEditingToken(null);
    setShowTokenForm(true);
  }

  function handleEditToken(token: Token) {
    setEditingToken(token);
    setShowTokenForm(true);
  }

  function handleDeleteToken(token: Token) {
    setDeletingToken(token);
  }

  function handleFormSuccess() {
    startTransition(() => {
      loadTokens();
      loadStats();
    });
  }

  async function handleToggleStatus(id: string) {
    startTransition(async () => {
      const result = await api.tokens_id_toggle_route_put({ id });
      if (isOk(result)) {
        loadTokens();
        loadStats();
      } else {
        alert(result.msg || "切换状态失败");
      }
    });
  }

  const isTokenExpired = (expiresAt: string | null) => {
    if (!expiresAt) return false;
    return Date.parse(expiresAt) <= Date.now();
  };

  const statsCards = [
    {
      title: "活跃令牌",
      value: stats?.activeTokens || 0,
      icon: CheckCircle,
      color: "green",
    },
    {
      title: "已停用",
      value: stats?.inactiveTokens || 0,
      icon: AlertCircle,
      color: "orange",
    },
    {
      title: "已过期",
      value: stats?.expiredTokens || 0,
      icon: AlertCircle,
      color: "red",
    },
    {
      title: "总令牌数",
      value: stats?.totalTokens || 0,
      icon: Key,
      color: "blue",
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <ConsolePageHeader title="令牌管理" subtitle="管理您的 API 访问令牌">
        <Button onClick={handleAddToken} className="gap-2 cursor-pointer">
          <Plus className="h-4 w-4" />
          创建令牌
        </Button>
      </ConsolePageHeader>

      <div className="grid gap-4 md:grid-cols-4">
        {statsCards.map((stat) => {
          const Icon = stat.icon;
          const colorClasses = {
            green: "bg-green-50 text-green-600",
            orange: "bg-orange-50 text-orange-600",
            red: "bg-red-50 text-destructive",
            blue: "bg-blue-50 text-primary",
          };

          return (
            <Card key={stat.title} className="hover:shadow-md transition-shadow cursor-pointer">
              <CardContent className="min-w-0">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">{stat.title}</p>
                    <p className="text-2xl font-bold text-foreground mt-1">{stat.value}</p>
                  </div>
                  <div
                    className={`h-10 w-10 rounded-lg flex items-center justify-center ${colorClasses[stat.color as keyof typeof colorClasses]}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Alert>
        <AlertTitle>安全提示</AlertTitle>
        <AlertDescription>
          请妥善保管您的 API
          令牌，不要在公开场合分享。令牌创建后只会显示一次，请及时复制保存。如果令牌泄露，请立即删除并创建新令牌。
        </AlertDescription>
      </Alert>

      <Card>
        <CardContent className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              placeholder={"搜索令牌名称..."}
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
                { value: "active", label: "活跃" },
                { value: "inactive", label: "已停用" },
                { value: "expired", label: "已过期" },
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

      <Card size="sm">
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>令牌列表</CardTitle>
        </CardHeader>
        <CardContent className="min-w-0">
          <Table aria-busy={isLoading} className="min-w-[1000px]">
            <TableHeader>
              <TableRow>
                <TableHead className="max-w-0 truncate">令牌名称 / 脱敏标识</TableHead>
                <TableHead className="w-[90px]">权限</TableHead>
                <TableHead className="w-[90px]">状态</TableHead>
                <TableHead className="w-[160px]">创建时间</TableHead>
                <TableHead className="w-[160px]">最后使用</TableHead>
                <TableHead className="w-[160px]">过期时间</TableHead>
                <TableHead className="w-[160px]">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-28">
                    <Spinner className="mx-auto" aria-label="加载中" />
                  </TableCell>
                </TableRow>
              ) : !tokens.length ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-28 text-center text-muted-foreground">
                    没有找到令牌
                  </TableCell>
                </TableRow>
              ) : (
                tokens.map((token) => (
                  <TableRow key={token.id}>
                    <TableCell className="max-w-0 truncate">
                      <div>
                        <div className="truncate" title={token.name}>
                          {token.name}
                        </div>
                        <span className="font-mono text-xs text-muted-foreground">{token.tokenMasked}</span>
                      </div>
                    </TableCell>
                    <TableCell className="w-[90px]">
                      {permissionLabels[token.permissions] ?? token.permissions}
                    </TableCell>
                    <TableCell className="w-[90px]">
                      {!token.isActive ? (
                        <Badge variant="secondary">已停用</Badge>
                      ) : isTokenExpired(token.expiresAt) ? (
                        <Badge variant="destructive">已过期</Badge>
                      ) : (
                        <Badge>活跃</Badge>
                      )}
                    </TableCell>
                    <TableCell className="w-[160px]">
                      {new Date(token.createdAt).toLocaleString("zh-CN")}
                    </TableCell>
                    <TableCell className="w-[160px]">
                      {token.lastUsedAt ? new Date(token.lastUsedAt).toLocaleString("zh-CN") : "从未使用"}
                    </TableCell>
                    <TableCell className="w-[160px]">
                      {token.expiresAt ? (
                        <span className={isTokenExpired(token.expiresAt) ? "text-destructive" : undefined}>
                          {new Date(token.expiresAt).toLocaleString("zh-CN")}
                        </span>
                      ) : (
                        "永不过期"
                      )}
                    </TableCell>
                    <TableCell className="w-[160px]">
                      <div className="flex items-center">
                        <Button onClick={() => handleEditToken(token)} variant="link" size="sm">
                          编辑
                        </Button>
                        <Button
                          onClick={() => handleToggleStatus(token.id)}
                          variant="link"
                          size="sm"
                          disabled={isPending}
                        >
                          {token.isActive ? "停用" : "启用"}
                        </Button>
                        <Button onClick={() => handleDeleteToken(token)} variant="destructive" size="sm">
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

      <TokenFormDialog
        open={showTokenForm}
        onOpenChange={setShowTokenForm}
        token={editingToken}
        onSuccess={handleFormSuccess}
      />

      {deletingToken && (
        <DeleteTokenDialog
          open={!!deletingToken}
          onOpenChange={(open) => !open && setDeletingToken(null)}
          tokenId={deletingToken.id}
          tokenName={deletingToken.name}
          onSuccess={handleFormSuccess}
        />
      )}
    </div>
  );
}
