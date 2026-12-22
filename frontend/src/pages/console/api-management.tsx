import { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Drawer,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
} from "antd";
import { Copy, ExternalLink, FolderOpen, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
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
    <Drawer
      open
      title={item.name}
      size="min(660px, 100vw)"
      onClose={onClose}
      extra={
        <Button type="primary" onClick={onEdit}>
          编辑接口
        </Button>
      }
    >
      <div className="flex flex-col gap-5 [overflow-wrap:anywhere]">
        <Space wrap>
          <Tag color="blue">{item.method}</Tag>
          <Typography.Text copyable code>
            {gatewayUrl(item.alias)}
          </Typography.Text>
        </Space>
        <div>
          <Typography.Text type="secondary">上游地址</Typography.Text>
          <br />
          <Typography.Text copyable>{item.endpoint}</Typography.Text>
        </div>
        <Space wrap>
          <Tag>{item.category.name}</Tag>
          <Tag>{formatPrice(item.pricing)}</Tag>
          {item.isActive && (
            <Typography.Link href={"/api-detail?id=" + item.id} target="_blank" rel="noopener noreferrer">
              查看公开文档 <ExternalLink size={13} className="inline" />
            </Typography.Link>
          )}
        </Space>
        <p>{item.description}</p>
        {item.details && <p className="whitespace-pre-wrap">{item.details}</p>}
        {([true, false] as const).map((request) => {
          const rows: (RequestField | ResponseField)[] | undefined = request
            ? item.parameters
            : item.responses;
          const example = request ? item.requestExample : item.responseExample;
          return (
            <section key={String(request)}>
              <Typography.Title level={5}>
                {request ? "请求参数" : "响应参数"}（{rows?.length ?? 0}）
              </Typography.Title>
              {rows?.map((field, index) => (
                <div key={index} className="border-b py-2">
                  <Space wrap>
                    <Typography.Text code>{field.name}</Typography.Text>
                    <Tag>{field.type}</Tag>
                    {"location" in field && (
                      <>
                        <Tag>{locations[field.location]}</Tag>
                        {field.required && <Tag color="red">必填</Tag>}
                        {field.defaultValue && <span>默认值 {field.defaultValue}</span>}
                      </>
                    )}
                  </Space>
                  {field.description && <p>{field.description}</p>}
                  {field.example && (
                    <Typography.Text type="secondary">示例值 {field.example}</Typography.Text>
                  )}
                </div>
              ))}
              {example && (
                <div className="mt-4">
                  <Typography.Text strong>{request ? "请求体示例" : "成功响应示例"}</Typography.Text>
                  <pre className="mt-2 overflow-auto rounded-lg bg-slate-50 p-3 text-xs">
                    {formatExample(example)}
                  </pre>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </Drawer>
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
  const disabled = busy || loading;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Typography.Title level={2} style={{ margin: 0 }}>
          HTTP 接口管理
        </Typography.Title>
        <Space wrap>
          <Button icon={<FolderOpen size={16} />} onClick={() => setCategoryOpen(true)}>
            管理分类
          </Button>
          <Button type="primary" icon={<Plus size={16} />} onClick={() => setEditor(null)}>
            添加接口
          </Button>
        </Space>
      </div>
      <Card size="small">
        <div className="grid grid-cols-2 gap-4 px-2 py-1 md:grid-cols-4">
          {[
            ["全部接口", stats?.totalApis],
            ["已启用", stats?.activeApis],
            ["已停用", stats?.inactiveApis],
            ["累计调用", stats?.totalCalls],
          ].map(([label, count]) => (
            <div key={label}>
              <Typography.Text type="secondary">{label}</Typography.Text>
              <div className="text-xl font-semibold tabular-nums">{count?.toLocaleString() ?? "—"}</div>
            </div>
          ))}
        </div>
      </Card>
      <Card size="small">
        <div className="mb-4 flex flex-wrap gap-2">
          <Input
            allowClear
            prefix={<Search size={15} />}
            className="min-w-48 flex-1"
            value={search}
            placeholder="搜索名称、别名、简介或上游地址"
            onChange={(event) => {
              setSearch(event.target.value);
              if (!event.target.value) filter({ search: "" });
            }}
            onPressEnter={() => filter({ search: search.trim() })}
          />
          <Select
            aria-label="分类筛选"
            style={{ width: 142 }}
            value={query.category}
            onChange={(category) => filter({ category })}
            options={[{ value: "", label: "全部分类" }, ...categoryOptions]}
          />
          <Select
            aria-label="方法筛选"
            style={{ width: 115 }}
            value={query.method}
            onChange={(method) => filter({ method })}
            options={[{ value: "", label: "全部方法" }, ...methods.map((value) => ({ value, label: value }))]}
          />
          <Select
            aria-label="计费筛选"
            style={{ width: 118 }}
            value={query.billing}
            onChange={(billing) => filter({ billing })}
            options={[
              { value: "", label: "全部计费" },
              { value: "free", label: "免费" },
              { value: "paid", label: "积分计费" },
            ]}
          />
          <Select
            aria-label="状态筛选"
            style={{ width: 112 }}
            value={query.status}
            onChange={(status) => filter({ status })}
            options={[
              { value: "", label: "全部状态" },
              { value: "active", label: "已启用" },
              { value: "inactive", label: "已停用" },
            ]}
          />
          <Button type="primary" onClick={() => filter({ search: search.trim() })}>
            查询
          </Button>
          <Button
            onClick={() => {
              setSearch("");
              filter({ ...initialQuery, limit: query.limit });
            }}
          >
            重置
          </Button>
        </div>
        {error && <Alert type="error" title={error} action={<Button onClick={refresh}>重试</Button>} />}
        {selected.length > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Typography.Text>本页已选 {selected.length} 项</Typography.Text>
            {(Object.keys(bulkLabels) as BulkAction[]).map((key) => (
              <Button
                key={key}
                disabled={disabled}
                onClick={() => {
                  setPrice(null);
                  setCategory(undefined);
                  setAction(key);
                }}
              >
                {bulkLabels[key]}
              </Button>
            ))}
            <Button type="link" onClick={() => setSelected([])}>
              取消选择
            </Button>
          </div>
        )}
        <Table<Api>
          rowKey="id"
          size="small"
          scroll={{ x: 940 }}
          loading={disabled}
          dataSource={page?.list ?? []}
          rowSelection={{ selectedRowKeys: selected, onChange: (keys) => setSelected(keys.map(String)) }}
          locale={{ emptyText: "没有符合条件的接口" }}
          pagination={{
            current: query.page,
            pageSize: query.limit,
            total: page?.total ?? 0,
            showSizeChanger: true,
            showTotal: (total) => "共 " + total + " 个接口",
            onChange: (page, limit) => filter({ page: query.limit === limit ? page : 1, limit }),
          }}
          columns={[
            {
              title: "接口 / 网关路径",
              key: "name",
              ellipsis: true,
              render: (_, item) => (
                <div className="flex min-w-0 flex-col items-start">
                  <button
                    className="max-w-full cursor-pointer truncate text-left font-medium text-blue-600 hover:underline"
                    title={item.name}
                    onClick={() => openItem(item.id, "preview")}
                  >
                    {item.name}
                  </button>
                  <Typography.Text
                    type="secondary"
                    ellipsis
                    copyable={{ text: gatewayUrl(item.alias), tooltips: ["复制网关地址", "已复制"] }}
                    style={{ fontSize: 12, maxWidth: "100%" }}
                  >
                    /api/v1/{item.alias}
                  </Typography.Text>
                </div>
              ),
            },
            {
              title: "方法",
              width: 94,
              dataIndex: "method",
              render: (method) => <Tag color={method === "GET" ? "green" : "blue"}>{method}</Tag>,
            },
            { title: "分类", width: 120, ellipsis: true, render: (_, item) => item.category.name },
            { title: "定价", width: 115, dataIndex: "pricing", render: formatPrice },
            {
              title: "累计调用",
              width: 100,
              align: "right",
              render: (_, item) => item.callCount.toLocaleString(),
            },
            {
              title: "启用",
              width: 74,
              align: "center",
              render: (_, item) => (
                <Switch
                  size="small"
                  aria-label={item.name + "启用状态"}
                  checked={item.isActive}
                  disabled={disabled}
                  onChange={(isActive) =>
                    run(async () => {
                      unwrap(await api.apis_id_route_put({ id: item.id }, { isActive }));
                      refresh();
                    })
                  }
                />
              ),
            },
            {
              title: "操作",
              key: "actions",
              width: 184,
              fixed: "right",
              render: (_, item) => (
                <Space size={2}>
                  <Button size="small" type="link" onClick={() => openItem(item.id, "edit")}>
                    编辑
                  </Button>
                  <Button size="small" type="link" onClick={() => openItem(item.id, "preview")}>
                    文档
                  </Button>
                  <Button
                    size="small"
                    type="text"
                    title="复制接口"
                    icon={<Copy size={15} />}
                    onClick={() => openItem(item.id, "copy")}
                  />
                  <Popconfirm
                    title={"删除「" + item.name + "」？"}
                    description="请求和响应参数也将删除，此操作无法撤销。"
                    okText="删除"
                    cancelText="取消"
                    onConfirm={() =>
                      run(async () => {
                        const result = await api.apis_id_route_delete({ id: item.id });
                        if (result.code && result.msg.includes("usage records"))
                          throw new Error("该接口已有调用记录，建议改为停用。");
                        unwrap(result);
                        toast.success("接口已删除");
                        refresh();
                      })
                    }
                  >
                    <Button size="small" type="text" danger title="删除接口" icon={<Trash2 size={15} />} />
                  </Popconfirm>
                </Space>
              ),
            },
          ]}
        />
      </Card>
      <Modal
        open={!!action}
        title={action && bulkLabels[action]}
        confirmLoading={busy}
        onCancel={() => setAction(null)}
        onOk={applyBatch}
        okText="确认修改"
        cancelText="取消"
        okButtonProps={{ disabled: action === "price" ? price == null : action === "category" && !category }}
      >
        <div className="flex flex-col gap-3">
          <p>将修改本页选中的 {selected.length} 个接口。</p>
          {action === "price" && (
            <InputNumber
              min={0}
              precision={0}
              value={price}
              onChange={setPrice}
              style={{ width: "100%" }}
              placeholder="积分/次，0 表示免费"
            />
          )}
          {action === "category" && (
            <Select
              value={category}
              onChange={setCategory}
              options={categoryOptions}
              placeholder="选择目标分类"
            />
          )}
        </div>
      </Modal>
      <Drawer
        title="接口分类"
        open={categoryOpen}
        onClose={() => setCategoryOpen(false)}
        extra={<Button onClick={() => setCategoryEditor(null)}>添加分类</Button>}
      >
        {categories.map((cat) => {
          const Icon = getIcon(cat.icon);
          return (
            <div key={cat.id} className="flex items-center gap-3 border-b py-3">
              <Icon size={17} />
              <span className="flex-1">
                {cat.name}（{cat.apiCount}）
              </span>
              <Button type="link" onClick={() => setCategoryEditor(cat)}>
                编辑
              </Button>
            </div>
          );
        })}
      </Drawer>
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
