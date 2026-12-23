import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Pagination } from "@/components/pagination";
import { useCallback, useEffect, useState, useTransition } from "react";

import { Calendar, Crown, Plus, Search, Shield, UserIcon, Users as UsersIcon } from "lucide-react";
import { ConsolePageHeader } from "@/components/console-page-header";
import { api, responseData, isOk, pageData } from "@/lib/api";
import { UserForm } from "@/components/user-form";
import { DeleteUserDialog } from "@/components/delete-user-dialog";

import { Button as StatusButton, Popconfirm } from "antd";
import { toast } from "sonner";

interface User {
  disabled: boolean;
  id: string;
  email: string;
  username: string;
  role: string;
  credits: number;
  createdAt: Date;
  accountBalance: number;
  subscriptions?: { planName: string }[];
}

interface UserStats {
  totalUsers: number;
  activeUsers: number;
  adminUsers: number;
  newUsersThisMonth: number;
}

interface PaginationInfo {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export default function UsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [stats, setStats] = useState<UserStats | null>(null);
  const [pagination, setPagination] = useState<PaginationInfo | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [appliedRole, setAppliedRole] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [isLoading, setIsLoading] = useState(true);
  const [showUserForm, setShowUserForm] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [deletingUser, setDeletingUser] = useState<User | null>(null);
  const [, startTransition] = useTransition();

  const loadUsers = useCallback(async () => {
    setIsLoading(true);
    const result = await api.users_route_get({
      role: appliedRole,
      search: appliedSearch,
      page: currentPage,
      limit: pageSize,
    });
    if (isOk(result)) {
      const page = pageData<User>(result);
      if (page) {
        setUsers(page.list);
        setPagination(page);
      }
    }
    setIsLoading(false);
  }, [appliedRole, appliedSearch, currentPage, pageSize]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const loadStats = useCallback(async () => {
    const data = responseData<UserStats>(await api.users_stats_route_get());
    if (data) setStats(data);
  }, []);
  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  function refresh() {
    startTransition(() => {
      void loadUsers();
      void loadStats();
    });
  }
  function handleAddUser() {
    setEditingUser(null);
    setShowUserForm(true);
  }
  function handlePageChange(page: number) {
    setCurrentPage(page);
  }
  function handlePageSizeChange(size: number) {
    setPageSize(size);
    setCurrentPage(1);
  }
  function handleQuery() {
    setAppliedSearch(searchInput);
    setAppliedRole(roleFilter);
    setCurrentPage(1);
  }
  function handleReset() {
    setSearchInput("");
    setRoleFilter("all");
    setAppliedSearch("");
    setAppliedRole("all");
    setCurrentPage(1);
  }

  const statsCards = [
    { title: "总用户数", value: stats?.totalUsers || 0, icon: <UsersIcon size={20} />, color: "#1677ff" },
    { title: "活跃用户", value: stats?.activeUsers || 0, icon: <Shield size={20} />, color: "#52c41a" },
    { title: "管理员", value: stats?.adminUsers || 0, icon: <Crown size={20} />, color: "#722ed1" },
    {
      title: "本月新增",
      value: stats?.newUsersThisMonth || 0,
      icon: <Calendar size={20} />,
      color: "#13c2c2",
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <ConsolePageHeader title="用户管理" subtitle="管理系统用户和权限">
        <Button onClick={handleAddUser}>
          <Plus />
          添加用户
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
              placeholder={"搜索用户名或邮箱..."}
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              type="search"
              className="max-w-full sm:w-64"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) handleQuery();
              }}
            />
            <NativeSelect
              aria-label="角色"
              className="w-[130px]"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              {[
                { value: "all", label: "全部" },
                { value: "admin", label: "管理员" },
                { value: "user", label: "普通用户" },
              ].map(({ value, label }) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <Button onClick={handleQuery}>查询</Button>
            <Button onClick={handleReset} variant="outline">
              重置
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>用户列表</CardTitle>
        </CardHeader>
        <CardContent className="min-w-0">
          <Table aria-busy={isLoading} className="min-w-[900px] ">
            <TableHeader>
              <TableRow>
                <TableHead>用户信息</TableHead>
                <TableHead>角色</TableHead>
                <TableHead>订阅计划</TableHead>
                <TableHead>可用积分</TableHead>
                <TableHead>注册时间</TableHead>
                <TableHead className="w-[248px]">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-28">
                    <Spinner className="mx-auto" aria-label="加载中" />
                  </TableCell>
                </TableRow>
              ) : !users.length ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-28 text-center text-muted-foreground">
                    <div className="flex flex-col items-center gap-3">
                      <UserIcon size={40} color="#bfbfbf" />
                      <span className="text-muted-foreground">没有找到用户</span>
                      <Button onClick={handleAddUser}>
                        <Plus />
                        添加用户
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                users.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Avatar>
                          <AvatarFallback>{user.username.charAt(0).toUpperCase()}</AvatarFallback>
                        </Avatar>
                        <div className="flex flex-col">
                          <strong>
                            {user.username}
                            {user.disabled && "（已停用）"}
                          </strong>
                          <span className="text-muted-foreground">{user.email}</span>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={user.role === "admin" ? "outline" : "outline"}>
                        {user.role === "admin" ? "管理员" : "用户"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {user.subscriptions?.map((item) => item.planName).join("、") || "免费版"}
                    </TableCell>
                    <TableCell>{Number(user.accountBalance).toLocaleString()}</TableCell>
                    <TableCell>{new Date(user.createdAt).toLocaleDateString("zh-CN")}</TableCell>
                    <TableCell className="w-[248px]">
                      <div className="flex items-center">
                        <Button
                          onClick={() => {
                            setEditingUser(user);
                            setShowUserForm(true);
                          }}
                          variant="link"
                          size="sm"
                        >
                          编辑
                        </Button>
                        <Button variant="link" size="sm" disabled={true}>
                          重置密码
                        </Button>
                        <Popconfirm
                          title={
                            user.disabled
                              ? "恢复该用户及其有效密钥？"
                              : "停用后用户将退出登录，密钥暂停使用。"
                          }
                          okText="确认"
                          cancelText="取消"
                          onConfirm={async () => {
                            try {
                              const res = await api.users_id_route_put(
                                { id: user.id },
                                { disabled: !user.disabled },
                              );
                              if (!isOk(res)) return toast.error(res.msg || "状态更新失败");
                              await loadUsers();
                            } catch {
                              toast.error("状态更新失败");
                            }
                          }}
                        >
                          <StatusButton>{user.disabled ? "启用" : "停用"}</StatusButton>
                        </Popconfirm>
                        <Button onClick={() => setDeletingUser(user)} variant="destructive" size="sm">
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
            currentPage={pagination?.page ?? currentPage}
            pageSize={pagination?.limit ?? pageSize}
            total={pagination?.total ?? 0}
            onPageChange={handlePageChange}
            onPageSizeChange={handlePageSizeChange}
          />
        </CardContent>
      </Card>

      <Dialog
        open={showUserForm}
        onOpenChange={(open) => {
          if (!open) setShowUserForm(false);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle className="pr-6">{editingUser ? "编辑用户" : "添加用户"}</DialogTitle>
          </DialogHeader>
          <UserForm
            user={editingUser || undefined}
            onClose={() => setShowUserForm(false)}
            onSuccess={refresh}
            formId="user-form"
          />
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>取消</DialogClose>
            <Button type="submit" form="user-form">
              {editingUser ? "保存" : "创建"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {deletingUser && (
        <DeleteUserDialog
          open
          onOpenChange={(open) => !open && setDeletingUser(null)}
          userId={deletingUser.id}
          userName={deletingUser.username}
          onSuccess={refresh}
        />
      )}
    </div>
  );
}
