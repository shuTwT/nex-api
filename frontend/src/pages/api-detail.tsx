import { HeroDots } from "@/components/hero-dots";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  CircleAlert,
  CodeXml,
  ListTree,
  LockKeyhole,
  Search,
  X,
} from "lucide-react";
import { ApiDebugger, CopyButton } from "@/components/api-debugger";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, unwrap, type PageData } from "@/lib/api";
import {
  formatExample,
  formatPrice,
  locations,
  type ResponseField,
  type RequestField,
} from "@/lib/api-description";
import { config } from "@/lib/config";
import { gatewayExamples, gatewayRequest, initialDraft, type GatewayApi } from "@/lib/gateway-examples";
import { cn } from "cn";

interface Entry {
  id: string;
  name: string;
  category: string;
  method: string;
  alias: string;
}
interface Detail extends Entry, GatewayApi {
  description: string;
  todayCallCount: number;
  totalCallCount: number;
  userCount: number;
}

function Method({ value }: { value: string }) {
  return (
    <span
      className={cn(
        "shrink-0 font-mono text-[11px] font-bold tracking-wide",
        value === "GET" ? "text-[var(--http-read)]" : "text-[var(--http-write)]",
      )}
    >
      {value}
    </span>
  );
}

function Directory({ current }: { current: string }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(false);
      const items = new Map<string, Entry>();
      for (let page = 1; active; page++) {
        const result = unwrap<PageData<Entry>>(
          await api.marketplace_apis_route_get({ page, limit: 20, sort: "popular" }),
        );
        if (!active) return;
        for (const item of result.list) items.set(item.id, item);
        setEntries(Array.from(items.values()));
        if (page >= result.totalPages || !result.list.length) break;
      }
    }
    load()
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [retry]);
  useEffect(() => {
    if (loading || search) return;
    const frame = requestAnimationFrame(() => {
      const link = document.querySelector(
        open
          ? '[data-slot="sheet-content"] a[aria-current="page"]'
          : '.api-reference nav a[aria-current="page"]',
      );
      link?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [current, open, loading, search]);
  const groups = new Map<string, Entry[]>();
  const term = search.trim().toLowerCase();
  for (const item of entries) {
    if (![item.name, item.category, item.alias, item.method].some((s) => s.toLowerCase().includes(term)))
      continue;
    if (!groups.has(item.category)) groups.set(item.category, []);
    groups.get(item.category)!.push(item);
  }
  const content = (
    <div className="flex h-full min-h-0 flex-col gap-5">
      <div className="relative">
        <Search className="absolute top-2 left-2.5 size-4 text-muted-foreground" />
        <Input
          className="px-8"
          aria-label="搜索接口"
          placeholder="搜索接口或分类"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {search && (
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label="清空搜索"
            className="absolute top-1 right-1"
            onClick={() => setSearch("")}
          >
            <X />
          </Button>
        )}
      </div>
      <nav aria-label="接口目录" className="flex min-h-0 flex-col gap-5 overflow-y-auto pb-6">
        {Array.from(groups, ([group, items]) => (
          <div key={group} className="flex flex-col gap-1">
            <h3 className="mb-1 flex items-center justify-between px-2 text-xs font-medium text-muted-foreground">
              {group}
              <span className="font-mono">{items.length}</span>
            </h3>
            {items.map((item) => (
              <Link
                key={item.id}
                to={"/api-detail?id=" + encodeURIComponent(item.id)}
                aria-current={current === item.id ? "page" : undefined}
                onClick={() => setOpen(false)}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-sm transition-colors hover:bg-muted",
                  current === item.id && "bg-accent font-semibold text-primary",
                )}
              >
                <span className="truncate" title={item.name}>
                  {item.name}
                </span>
                <Method value={item.method} />
              </Link>
            ))}
          </div>
        ))}
        {loading && <Skeleton className="h-16" />}
        {error ? (
          <Button variant="outline" onClick={() => setRetry((n) => n + 1)}>
            目录加载失败，重试
          </Button>
        ) : (
          !loading && !groups.size && <p className="text-sm text-muted-foreground">没有匹配的接口</p>
        )}
      </nav>
    </div>
  );
  return (
    <>
      <aside className="sticky top-20 hidden h-[calc(100dvh-7rem)] flex-col gap-5 rounded-xl border bg-card p-4 shadow-sm lg:flex">
        <Link to="/api-market" className="flex items-center gap-2 text-sm font-medium hover:text-primary">
          <ArrowLeft className="size-4" />
          API 市场
        </Link>
        {content}
      </aside>
      <div className="flex items-center justify-between gap-2 lg:hidden">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger render={<Button variant="outline" size="sm" />}>
            <ListTree data-icon="inline-start" />
            接口目录
          </SheetTrigger>
          <SheetContent side="left" className="api-reference" aria-describedby={undefined}>
            <SheetHeader>
              <SheetTitle>接口目录</SheetTitle>
            </SheetHeader>
            <div className="min-h-0 flex-1 px-4">{content}</div>
          </SheetContent>
        </Sheet>
        <Link to="/api-market" className={buttonVariants({ size: "sm", variant: "ghost" })}>
          <ArrowLeft data-icon="inline-start" />
          API 市场
        </Link>
      </div>
    </>
  );
}

function Fields({ rows }: { rows: (RequestField | ResponseField)[] }) {
  return (
    <dl className="divide-y rounded-xl border px-4">
      {rows.map((row) => (
        <div key={row.name} className="flex flex-col gap-1.5 py-3.5 text-sm [overflow-wrap:anywhere]">
          <dt className="flex flex-wrap items-center gap-2">
            <code className="font-semibold">{row.name}</code>
            <span className="font-mono text-xs text-muted-foreground">{row.type}</span>
            {"required" in row && (
              <span
                className={cn("ml-auto text-xs", row.required ? "text-destructive" : "text-muted-foreground")}
              >
                {row.required ? "必填" : "可选"}
              </span>
            )}
          </dt>
          {row.description && (
            <dd className="whitespace-pre-wrap text-muted-foreground">{row.description}</dd>
          )}
          {(row.example || ("defaultValue" in row && row.defaultValue)) && (
            <dd className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {"defaultValue" in row && row.defaultValue && (
                <span>
                  默认值 <code className="text-foreground">{row.defaultValue}</code>
                </span>
              )}
              {row.example && (
                <span>
                  示例 <code className="text-foreground">{row.example}</code>
                </span>
              )}
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}

function CodeBlock({ title, text }: { title: string; text: string }) {
  return (
    <div className="min-w-0 overflow-hidden rounded-xl bg-[var(--code-surface)] text-[var(--code-ink)]">
      <div className="flex items-center justify-between border-b border-current/15 px-4 py-1.5 text-xs">
        <span>{title}</span>
        <CopyButton text={text} label={"复制" + title} />
      </div>
      <pre className="max-h-96 overflow-auto p-4 font-mono text-xs leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]">
        <code>{text}</code>
      </pre>
    </div>
  );
}

const errors = [
  [400, "请求参数错误，请检查必填项与 JSON 格式。"],
  [401, "令牌无效或已过期，请检查 API 令牌。"],
  [402, "积分不足，请充值或兑换积分。"],
  [403, "无权访问，请确认接口已启用。"],
  [404, "接口不存在，请检查网关地址。"],
  [405, "请求方法不匹配，请核对 HTTP 方法。"],
  [429, "请求过于频繁，请降低调用频率。"],
  [500, "服务处理失败，请稍后重试。"],
  [502, "无法连接上游服务。"],
  [504, "上游响应超时。"],
] as const;

function Reference({ item, request }: { item: Detail; request: ReturnType<typeof gatewayRequest> }) {
  const [language, setLanguage] = useState<keyof ReturnType<typeof gatewayExamples>>("cURL");
  const examples = gatewayExamples(request);
  const languages = Object.keys(examples).map((name) => ({ value: name, label: name }));
  return (
    <Tabs defaultValue="request" className="min-w-0 gap-5">
      <div className="border-b">
        <TabsList variant="line">
          <TabsTrigger value="request">请求参数</TabsTrigger>
          <TabsTrigger value="response">响应参数</TabsTrigger>
          <TabsTrigger value="errors">错误码</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="request" className="flex min-w-0 flex-col gap-6">
        <div className="flex flex-col gap-2 text-sm">
          <h2 className="flex items-center gap-2 font-semibold">
            <LockKeyhole className="size-4" />
            身份验证
          </h2>
          <p className="text-muted-foreground">
            在请求头中使用 Bearer 令牌。将 <code>YOUR_TOKEN</code> 替换为你的 API 令牌。
          </p>
          <code className="rounded-lg bg-muted px-3 py-2 text-xs [overflow-wrap:anywhere]">
            Authorization: Bearer YOUR_TOKEN
          </code>
        </div>
        {Object.entries(locations).map(([loc, label]) => {
          const rows = item.parameters?.filter((field) => field.location === loc);
          return rows?.length ? (
            <section key={loc} className="flex flex-col gap-3">
              <h2 className="font-semibold">
                {label} <span className="ml-1 text-sm font-normal text-muted-foreground">{rows.length}</span>
              </h2>
              <Fields rows={rows} />
            </section>
          ) : null;
        })}
        {!item.parameters?.length && (
          <p className="text-sm text-muted-foreground">文档未列出额外请求参数。</p>
        )}
        {item.requestExample && <CodeBlock title="请求体示例" text={formatExample(item.requestExample)} />}
        <section className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold">
              <CodeXml className="size-4" />
              调用示例
            </h2>
            <Select<keyof typeof examples>
              items={languages}
              value={language}
              onValueChange={(value) => {
                if (value !== null) setLanguage(value);
              }}
            >
              <SelectTrigger aria-label="示例语言">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {languages.map(({ value, label }) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          <p className="text-xs text-muted-foreground">示例随调试参数更新，复制前请核对参数。</p>
          <CodeBlock title={language} text={examples[language]} />
        </section>
      </TabsContent>
      <TabsContent value="response" className="flex min-w-0 flex-col gap-5">
        {item.responseExample && (
          <CodeBlock title="成功响应示例" text={formatExample(item.responseExample)} />
        )}
        {item.responses?.length ? (
          <Fields rows={item.responses} />
        ) : (
          <p className="text-sm text-muted-foreground">暂无响应字段说明。</p>
        )}
      </TabsContent>
      <TabsContent value="errors" className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          网关错误包含 code 和 msg。上游返回的错误格式可能不同。
        </p>
        <CodeBlock
          title="网关错误示例"
          text={JSON.stringify({ code: 40100, msg: "invalid API token", data: null }, null, 2)}
        />
        <dl className="divide-y">
          {errors.map(([status, message]) => (
            <div className="flex gap-4 py-3 text-sm" key={status}>
              <dt className="font-mono font-semibold">{status}</dt>
              <dd>{message}</dd>
            </div>
          ))}
        </dl>
      </TabsContent>
    </Tabs>
  );
}

function Workspace({ item }: { item: Detail }) {
  const [draft, setDraft] = useState(() => initialDraft(item));
  const request = gatewayRequest(new URL(config.apiUrl || "/", window.location.origin).href, item, draft);
  return (
    <article className="min-w-0 rounded-xl border bg-card shadow-sm">
      <div className="flex flex-col gap-6 p-4 md:p-8">
        <header className="flex flex-col gap-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <BookOpen className="size-3.5" />
            接口文档
            <ChevronRight className="size-3" />
            <span className="min-w-0 truncate">{item.category}</span>
            <ApiDebugger api={item} request={request} draft={draft} setDraft={setDraft} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-bold tracking-tight [overflow-wrap:anywhere]">{item.name}</h1>
            <Badge variant="secondary">{formatPrice(item.pricing)}</Badge>
          </div>
          <p className="text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]">
            {item.description}
          </p>
          <div className="flex items-center gap-3 rounded-lg border bg-muted/40 py-2 pr-2 pl-3">
            <Method value={item.method} />
            <code className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">{request.endpoint}</code>
            <CopyButton label="复制接口地址" text={request.endpoint} />
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>近 24 小时 {item.todayCallCount.toLocaleString()} 次</span>
            <span>累计 {item.totalCallCount.toLocaleString()} 次</span>
            <span>{item.userCount.toLocaleString()} 人使用</span>
          </div>
          {item.details && (
            <details className="text-sm text-muted-foreground">
              <summary className="cursor-pointer">补充说明</summary>
              <p className="mt-2 leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]">{item.details}</p>
            </details>
          )}
          {item.pricing > 0 && (
            <p className="text-xs text-muted-foreground">
              调用前预扣积分，仅 HTTP 2xx 结算，其他状态退回预扣积分。
            </p>
          )}
        </header>
        <Reference item={item} request={request} />
      </div>
    </article>
  );
}

function DetailPane({ id }: { id: string }) {
  const [item, setItem] = useState<Detail>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!id) return;
    let active = true;
    setError("");
    api
      .marketplace_apis_id_route_get({ id })
      .then((result) => {
        if (!active) return;
        if (result.code === 40400) setError("接口不存在或已停用");
        else setItem(unwrap<Detail>(result));
      })
      .catch(() => {
        if (active) setError("接口文档加载失败，请检查网络后重试。");
      });
    return () => {
      active = false;
    };
  }, [id, retry]);
  if (!id || error)
    return (
      <div className="mx-auto mt-12 w-full max-w-md p-4">
        <Alert>
          <CircleAlert />
          <AlertTitle>{error || "请选择要查看的接口"}</AlertTitle>
          <AlertDescription>
            <div className="mt-3 flex gap-2">
              {id && (
                <Button variant="outline" onClick={() => setRetry((n) => n + 1)}>
                  重试
                </Button>
              )}
              <Link to="/api-market" className={buttonVariants()}>
                返回 API 市场
              </Link>
            </div>
          </AlertDescription>
        </Alert>
      </div>
    );
  if (!item)
    return (
      <div className="flex flex-col gap-6 p-8">
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-24" />
        <Skeleton className="h-48" />
      </div>
    );
  return <Workspace item={item} />;
}

export default function ApiDetailPage() {
  const [params] = useSearchParams();
  const id = params.get("id") ?? "";
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);
  return (
    <div className="api-reference min-h-[calc(100dvh-3.5rem)] page-hero">
      <HeroDots />
      <div className="container mx-auto grid grid-cols-1 items-start gap-4 px-4 py-4 md:gap-6 md:px-6 md:py-8 lg:grid-cols-[240px_minmax(0,1fr)]">
        <Directory current={id} />
        <DetailPane key={id} id={id} />
      </div>
    </div>
  );
}
