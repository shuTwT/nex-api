import { Alert, AlertTitle, AlertAction } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Copy } from "lucide-react";
import { Pagination } from "@/components/pagination";
import { useEffect, useState } from "react";

import { ExternalLink, FolderOpen, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { ConsolePageHeader } from "@/components/console-page-header";
import { api, unwrap, type PageData } from "@/lib/api";
import { config } from "@/lib/config";
import {
  formatPrice,
  locations,
  formatExample,
  type RequestField,
  type ResponseField,
} from "@/lib/api-description";
import type { Api } from "@/components/api-form";
import { ApiFormDialog } from "@/components/api-form-dialog";
import { CategoryFormDialog, type Category } from "@/components/category-form-dialog";
import { getIcon } from "@/lib/lucide-icons";

interface ApiStats {
  totalApis: number;
  activeApis: number;
  inactiveApis: number;
  totalCalls: number;
}

const initialQuery = { page: 1, limit: 10, search: "", category: "", status: "", method: "", billing: "" };
const methods = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];
const bulkLabels = { enable: "批量启用", disable: "批量停用", category: "修改分类", price: "修改定价" };
type BulkAction = keyof typeof bulkLabels;

function gatewayUrl(alias: string) {
  return new URL(
    config.apiUrl.replace(/\/$/, "") + "/api/v1/" + encodeURIComponent(alias),
    window.location.origin,
  ).href;
}

function DocumentPreview({ item, onClose, onEdit }: { item: Api; onClose: () => void; onEdit: () => void }) {
  return (
    <Sheet
      open={true}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent className="w-full overflow-y-auto sm:max-w-[660px]">
        <SheetHeader className="flex-row items-center justify-between pr-12">
          <SheetTitle>{item.name}</SheetTitle>
          {<Button onClick={onEdit}>编辑接口</Button>}
        </SheetHeader>
        <div className="min-w-0 px-4 pb-5">
          <div className="flex flex-col gap-5 [overflow-wrap:anywhere]">
            <div className="flex items-center flex-wrap gap-2">
              <Badge variant={"default"}>{item.method}</Badge>
              <span className="inline-flex max-w-full items-center gap-1">
                <code className="rounded bg-muted px-1 font-mono text-xs">{gatewayUrl(item.alias)}</code>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  title="复制网关地址"
                  aria-label="复制网关地址"
                  onClick={() =>
                    navigator.clipboard.writeText(gatewayUrl(item.alias)).then(
                      () => toast.success("网关地址已复制"),
                      () => toast.error("复制失败"),
                    )
                  }
                >
                  <Copy />
                </Button>
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">上游地址</span>
              <br />
              <span className="inline-flex max-w-full items-center gap-1">
                <span>{item.endpoint}</span>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  title="复制上游地址"
                  aria-label="复制上游地址"
                  onClick={() =>
                    navigator.clipboard.writeText(item.endpoint).then(
                      () => toast.success("上游地址已复制"),
                      () => toast.error("复制失败"),
                    )
                  }
                >
                  <Copy />
                </Button>
              </span>
            </div>
            <div className="flex items-center flex-wrap gap-2">
              <Badge variant={"secondary"}>{item.category.name}</Badge>
              <Badge variant={"secondary"}>{formatPrice(item.pricing)}</Badge>
              {item.isActive && (
                <a
                  href={"/api-detail?id=" + item.id}
                  target={"_blank"}
                  rel={"noopener noreferrer"}
                  className="text-primary hover:underline"
                >
                  查看公开文档 <ExternalLink size={13} className="inline" />
                </a>
              )}
            </div>
            <p>{item.description}</p>
            {item.details && <p className="whitespace-pre-wrap">{item.details}</p>}
            {([true, false] as const).map((request) => {
              const rows: (RequestField | ResponseField)[] | undefined = request
                ? item.parameters
                : item.responses;
              const example = request ? item.requestExample : item.responseExample;
              return (
                <section key={String(request)}>
                  <h3 className="text-lg font-semibold">
                    {request ? "请求参数" : "响应参数"}（{rows?.length ?? 0}）
                  </h3>
                  {rows?.map((field, index) => (
                    <div key={index} className="border-b py-2">
                      <div className="flex items-center flex-wrap gap-2">
                        <code className="rounded bg-muted px-1 font-mono text-xs">{field.name}</code>
                        <Badge variant={"secondary"}>{field.type}</Badge>
                        {"location" in field && (
                          <>
                            <Badge variant={"secondary"}>{locations[field.location]}</Badge>
                            {field.required && <Badge variant={"destructive"}>必填</Badge>}
                            {field.defaultValue && <span>默认值 {field.defaultValue}</span>}
                          </>
                        )}
                      </div>
                      {field.description && <p>{field.description}</p>}
                      {field.example && <span className="text-muted-foreground">示例值 {field.example}</span>}
                    </div>
                  ))}
                  {example && (
                    <div className="mt-4">
                      <strong>{request ? "请求体示例" : "成功响应示例"}</strong>
                      <pre className="mt-2 overflow-auto rounded-lg bg-muted p-3 text-xs">
                        {formatExample(example)}
                      </pre>
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export default function APIManagementPage() {
  const [query, setQuery] = useState(initialQuery);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState<PageData<Api> | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [stats, setStats] = useState<ApiStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Api | null>(null);
  const [editor, setEditor] = useState<Api | null>();
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [categoryEditor, setCategoryEditor] = useState<Category | null>();
  const [selected, setSelected] = useState<string[]>([]);
  const [action, setAction] = useState<BulkAction | null>(null);
  const [price, setPrice] = useState<number | null>(null);
  const [category, setCategory] = useState<string>();

  function refresh() {
    setRevision((value) => value + 1);
  }
  function filter(patch: Partial<typeof query>) {
    setSelected([]);
    setQuery((current) => ({ ...current, page: 1, ...patch }));
  }
  useEffect(() => {
    let current = true;
    setLoading(true);
    setError("");
    api
      .apis_route_get({
        ...query,
        billing: query.billing === "paid" || query.billing === "free" ? query.billing : undefined,
      })
      .then((result) => {
        if (!current) return;
        const data = unwrap<PageData<Api>>(result);
        if (!data.list.length && query.page > 1) {
          setQuery({ ...query, page: Math.max(1, data.totalPages) });
          return;
        }
        setPage(data);
        setSelected((ids) => ids.filter((id) => data.list.some((item) => item.id === id)));
      })
      .catch(() => {
        if (current) {
          setError("接口列表加载失败，请重试");
          setPage(null);
        }
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [query, revision]);

  useEffect(() => {
    let current = true;
    Promise.all([api.categories_route_get(), api.apis_stats_route_get()])
      .then(([cats, totals]) => {
        if (!current) return;
        setCategories(unwrap<Category[]>(cats));
        setStats(unwrap<ApiStats>(totals));
      })
      .catch(() => {
        if (current) toast.error("分类或统计数据加载失败");
      });
    return () => {
      current = false;
    };
  }, [revision]);

  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await task();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "操作失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  function openItem(id: string, mode: "preview" | "edit" | "copy") {
    void run(async () => {
      const detail = unwrap<Api>(await api.apis_id_route_get({ id }));
      if (mode === "preview") setPreview(detail);
      else if (mode === "edit") setEditor(detail);
      else
        setEditor({
          ...detail,
          id: "",
          name: detail.name + " 副本",
          alias: "",
          endpoint: "",
          documentation: null,
          isActive: false,
        });
    });
  }

  function applyBatch() {
    if (!action || !selected.length) return;
    const patch =
      action === "price"
        ? { pricing: price! }
        : action === "category"
          ? { categoryId: category! }
          : { isActive: action === "enable" };
    void run(async () => {
      const failed: string[] = [];
      for (const id of selected) {
        try {
          unwrap(await api.apis_id_route_put({ id }, patch));
        } catch {
          failed.push(id);
        }
      }
      if (failed.length) toast.error(failed.length + " 个接口更新失败，已保留勾选，可重试");
      else toast.success("已更新 " + selected.length + " 个接口");
      setSelected(failed);
      setAction(null);
      refresh();
    });
  }

  const categoryOptions = categories.map((c) => ({ value: c.id, label: c.name }));
  const apis = page?.list ?? [];
  const disabled = busy || loading;
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <ConsolePageHeader title="HTTP 接口管理" subtitle="管理 HTTP 接口、分类和调用定价">
        <Button onClick={() => setCategoryOpen(true)} variant="outline">
          <FolderOpen />
          管理分类
        </Button>
        <Button onClick={() => setEditor(null)}>
          <Plus />
          添加接口
        </Button>
      </ConsolePageHeader>
      <Card size="sm">
        <CardContent className="min-w-0">
          <div className="grid grid-cols-2 gap-4 px-2 py-1 md:grid-cols-4">
            {[
              ["全部接口", stats?.totalApis],
              ["已启用", stats?.activeApis],
              ["已停用", stats?.inactiveApis],
              ["累计调用", stats?.totalCalls],
            ].map(([label, count]) => (
              <div key={label}>
                <span className="text-muted-foreground">{label}</span>
                <div className="text-xl font-semibold tabular-nums">{count?.toLocaleString() ?? "—"}</div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
      <Card size="sm">
        <CardContent className="min-w-0">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Input
              value={search}
              placeholder={"搜索名称、别名、简介或上游地址"}
              onChange={(event) => {
                setSearch(event.target.value);
                if (!event.target.value) filter({ search: "" });
              }}
              type="search"
              className="max-w-full sm:w-64"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) filter({ search: search.trim() });
              }}
            />
            <NativeSelect
              aria-label={"分类筛选"}
              className="w-[142px]"
              value={query.category}
              onChange={(e) => {
                const category = e.target.value;
                filter({ category });
              }}
            >
              {[{ value: "", label: "全部分类" }, ...categoryOptions].map(({ value, label }) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <NativeSelect
              aria-label={"方法筛选"}
              className="w-[115px]"
              value={query.method}
              onChange={(e) => {
                const method = e.target.value;
                filter({ method });
              }}
            >
              {[{ value: "", label: "全部方法" }, ...methods.map((value) => ({ value, label: value }))].map(
                ({ value, label }) => (
                  <NativeSelectOption key={value} value={value}>
                    {label}
                  </NativeSelectOption>
                ),
              )}
            </NativeSelect>
            <NativeSelect
              aria-label={"计费筛选"}
              className="w-[118px]"
              value={query.billing}
              onChange={(e) => {
                const billing = e.target.value;
                filter({ billing });
              }}
            >
              {[
                { value: "", label: "全部计费" },
                { value: "free", label: "免费" },
                { value: "paid", label: "积分计费" },
              ].map(({ value, label }) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <NativeSelect
              aria-label={"状态筛选"}
              className="w-[112px]"
              value={query.status}
              onChange={(e) => {
                const status = e.target.value;
                filter({ status });
              }}
            >
              {[
                { value: "", label: "全部状态" },
                { value: "active", label: "已启用" },
                { value: "inactive", label: "已停用" },
              ].map(({ value, label }) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <div className="flex gap-2">
              <Button onClick={() => filter({ search: search.trim() })}>查询</Button>
              <Button
                onClick={() => {
                  setSearch("");
                  filter({ ...initialQuery, limit: query.limit });
                }}
                variant="outline"
              >
                重置
              </Button>
            </div>
          </div>
          {error && (
            <Alert variant="destructive">
              <AlertTitle>{error}</AlertTitle>
              <AlertAction>
                {
                  <Button onClick={refresh} variant="outline">
                    重试
                  </Button>
                }
              </AlertAction>
            </Alert>
          )}
          {selected.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span>本页已选 {selected.length} 项</span>
              {(Object.keys(bulkLabels) as BulkAction[]).map((key) => (
                <Button
                  onClick={() => {
                    setPrice(null);
                    setCategory(undefined);
                    setAction(key);
                  }}
                  key={key}
                  variant="outline"
                  disabled={disabled}
                >
                  {bulkLabels[key]}
                </Button>
              ))}
              <Button onClick={() => setSelected([])} variant="link">
                取消选择
              </Button>
            </div>
          )}
          <Table aria-busy={disabled} className="min-w-[940px]">
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    aria-label="全选本页"
                    checked={apis.length > 0 && selected.length === apis.length}
                    indeterminate={selected.length > 0 && selected.length < apis.length}
                    disabled={disabled || !apis.length}
                    onCheckedChange={(checked) => setSelected(checked ? apis.map((row) => row.id) : [])}
                  />
                </TableHead>
                <TableHead className="max-w-0 truncate">接口 / 网关路径</TableHead>
                <TableHead className="w-[94px]">方法</TableHead>
                <TableHead className="w-[120px]">分类</TableHead>
                <TableHead className="w-[115px]">定价</TableHead>
                <TableHead className="text-right w-[100px]">累计调用</TableHead>
                <TableHead className="text-center w-[74px]">启用</TableHead>
                <TableHead className="w-[208px]">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {disabled ? (
                <TableRow>
                  <TableCell colSpan={8} className="h-28">
                    <Spinner className="mx-auto" aria-label="加载中" />
                  </TableCell>
                </TableRow>
              ) : !apis.length ? (
                <TableRow>
                  <TableCell colSpan={8} className="h-28 text-center text-muted-foreground">
                    没有符合条件的接口
                  </TableCell>
                </TableRow>
              ) : (
                apis.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      <Checkbox
                        aria-label={"选择" + item.name}
                        checked={selected.includes(item.id)}
                        disabled={disabled}
                        onCheckedChange={(checked) =>
                          setSelected((ids) =>
                            checked ? [...ids, item.id] : ids.filter((id) => id !== item.id),
                          )
                        }
                      />
                    </TableCell>
                    <TableCell className="max-w-0 truncate">
                      <div className="flex min-w-0 flex-col items-start">
                        <button
                          className="max-w-full cursor-pointer truncate text-left font-medium text-primary hover:underline"
                          title={item.name}
                          onClick={() => openItem(item.id, "preview")}
                        >
                          {item.name}
                        </button>
                        <span className="inline-flex max-w-full items-center gap-1">
                          <span
                            style={{ fontSize: 12, maxWidth: "100%" }}
                            className="text-muted-foreground truncate"
                          >
                            /api/v1/{item.alias}
                          </span>
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            title="复制网关地址"
                            aria-label="复制网关地址"
                            onClick={() =>
                              navigator.clipboard.writeText(gatewayUrl(item.alias)).then(
                                () => toast.success("网关地址已复制"),
                                () => toast.error("复制失败"),
                              )
                            }
                          >
                            <Copy />
                          </Button>
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="w-[94px]">
                      <Badge variant={item.method === "GET" ? "default" : "default"}>{item.method}</Badge>
                    </TableCell>
                    <TableCell className="w-[120px]">{item.category.name}</TableCell>
                    <TableCell className="w-[115px]">{formatPrice(item.pricing)}</TableCell>
                    <TableCell className="text-right w-[100px]">{item.callCount.toLocaleString()}</TableCell>
                    <TableCell className="text-center w-[74px]">
                      <Switch
                        aria-label={item.name + "启用状态"}
                        checked={item.isActive}
                        disabled={disabled}
                        size="sm"
                        onCheckedChange={(isActive) =>
                          run(async () => {
                            unwrap(await api.apis_id_route_put({ id: item.id }, { isActive }));
                            refresh();
                          })
                        }
                      />
                    </TableCell>
                    <TableCell className="w-[208px]">
                      <div className="flex items-center">
                        <Button onClick={() => openItem(item.id, "edit")} variant="link" size="sm">
                          编辑
                        </Button>
                        <Button onClick={() => openItem(item.id, "preview")} variant="link" size="sm">
                          文档
                        </Button>
                        <Button
                          title={"复制接口"}
                          onClick={() => openItem(item.id, "copy")}
                          variant="link"
                          size="sm"
                        >
                          复制
                        </Button>
                        <Dialog>
                          <DialogTrigger
                            render={
                              <Button title={"删除接口"} variant="destructive" size="sm">
                                删除
                              </Button>
                            }
                          />
                          <DialogContent>
                            <DialogHeader>
                              <DialogTitle>{"删除「" + item.name + "」？"}</DialogTitle>
                              <DialogDescription>请求和响应参数也将删除，此操作无法撤销。</DialogDescription>
                            </DialogHeader>
                            <DialogFooter>
                              <DialogClose render={<Button variant="outline" />}>取消</DialogClose>
                              <DialogClose
                                render={
                                  <Button
                                    variant="destructive"
                                    onClick={() =>
                                      run(async () => {
                                        const result = await api.apis_id_route_delete({ id: item.id });
                                        if (result.code && result.msg.includes("usage records"))
                                          throw new Error("该接口已有调用记录，建议改为停用。");
                                        unwrap(result);
                                        toast.success("接口已删除");
                                        refresh();
                                      })
                                    }
                                  />
                                }
                              >
                                删除
                              </DialogClose>
                            </DialogFooter>
                          </DialogContent>
                        </Dialog>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
          <Pagination
            currentPage={query.page}
            pageSize={query.limit}
            total={page?.total ?? 0}
            onPageChange={(page) => filter({ page })}
            onPageSizeChange={(limit) => filter({ limit })}
          />
        </CardContent>
      </Card>
      <Dialog
        open={!!action}
        onOpenChange={(open) => {
          if (!open) setAction(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle className="pr-6">{action && bulkLabels[action]}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <p>将修改本页选中的 {selected.length} 个接口。</p>
            {action === "price" && (
              <Input
                type="number"
                min={0}
                placeholder={"积分/次，0 表示免费"}
                value={price ?? ""}
                onChange={(e) => setPrice(e.target.value === "" ? null : e.target.valueAsNumber)}
              />
            )}
            {action === "category" && (
              <NativeSelect
                aria-label="目标分类"
                className="w-full"
                value={category ?? ""}
                onChange={(e) => setCategory(e.target.value)}
              >
                <NativeSelectOption value="" disabled>
                  选择目标分类
                </NativeSelectOption>
                {categoryOptions.map(({ value, label }) => (
                  <NativeSelectOption key={value} value={value}>
                    {label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            )}
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" disabled={busy} />}>取消</DialogClose>
            <Button
              onClick={applyBatch}
              disabled={busy || (action === "price" ? price == null : action === "category" && !category)}
            >
              {busy && <Spinner />}确认修改
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Sheet
        open={categoryOpen}
        onOpenChange={(open) => {
          if (!open) setCategoryOpen(false);
        }}
      >
        <SheetContent className="w-full overflow-y-auto ">
          <SheetHeader className="flex-row items-center justify-between pr-12">
            <SheetTitle>接口分类</SheetTitle>
            {
              <Button onClick={() => setCategoryEditor(null)} variant="outline">
                添加分类
              </Button>
            }
          </SheetHeader>
          <div className="min-w-0 px-4 pb-5">
            {categories.map((cat) => {
              const Icon = getIcon(cat.icon);
              return (
                <div key={cat.id} className="flex items-center gap-3 border-b py-3">
                  <Icon size={17} />
                  <span className="flex-1">
                    {cat.name}（{cat.apiCount}）
                  </span>
                  <Button onClick={() => setCategoryEditor(cat)} variant="link">
                    编辑
                  </Button>
                </div>
              );
            })}
          </div>
        </SheetContent>
      </Sheet>
      {preview && (
        <DocumentPreview
          item={preview}
          onClose={() => setPreview(null)}
          onEdit={() => {
            setEditor(preview);
            setPreview(null);
          }}
        />
      )}
      <ApiFormDialog
        open={editor !== undefined}
        onOpenChange={() => setEditor(undefined)}
        api={editor}
        categories={categories}
        onSuccess={() => {
          toast.success("接口已保存");
          refresh();
        }}
      />
      <CategoryFormDialog
        open={categoryEditor !== undefined}
        onOpenChange={() => setCategoryEditor(undefined)}
        category={categoryEditor}
        onSuccess={refresh}
      />
    </div>
  );
}
