import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import {
  FieldGroup,
  FieldSet,
  FieldLegend,
  Field,
  FieldLabel,
  FieldDescription,
  FieldError,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { useEffect, useRef, useState } from "react";

import {
  Braces,
  Check,
  ArrowLeft,
  MessageCircle,
  CircleEllipsis,
  CreditCard,
  Headphones,
  Layers,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  Ticket as TicketIcon,
} from "lucide-react";
import { ConsolePageHeader } from "@/components/console-page-header";
import { api, isOk, responseData } from "@/lib/api";

type Event = { id: number; staff: boolean; action: string; body: string; createdAt: string };
type Ticket = {
  id: number;
  owner: string;
  subject: string;
  category: string;
  reference: string;
  status: string;
  updatedAt: string;
  messages?: Event[];
};
type Page = { list: Ticket[]; total: number; counts: Record<string, number> };
type Draft = { subject: string; category: string; reference?: string; body: string };
const labels: Record<string, string> = { pending: "待处理", answered: "已回复", closed: "已关闭" };
const categories = [
  { value: "api", label: "接口调用", icon: Braces },
  { value: "billing", label: "支付与账单", icon: CreditCard },
  { value: "subscription", label: "订阅服务", icon: Layers },
  { value: "account", label: "账户与安全", icon: ShieldCheck },
  { value: "other", label: "其他问题", icon: CircleEllipsis },
];
const categoryOf = (value: string) => categories.find((item) => item.value === value) ?? categories[4];
const dateFormat = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" });
const formatTime = (value: string) => dateFormat.format(new Date(value));

function Status({ value }: { value: string }) {
  return (
    <Badge variant={value === "pending" ? "outline" : value === "answered" ? "default" : "secondary"}>
      {labels[value] || value}
    </Badge>
  );
}

function CategoryPicker({ value, onChange }: { value?: string; onChange?: (value: string) => void }) {
  return (
    <div role="radiogroup" aria-label="问题类型" className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {categories.map(({ value: key, label, icon: Icon }) => (
        <label
          key={key}
          className="relative flex cursor-pointer items-center justify-center gap-2 rounded-lg border px-1 py-2.5 text-[13px] transition-colors hover:border-blue-400 has-checked:border-blue-500 has-checked:bg-accent has-checked:text-accent-foreground has-focus-visible:ring-2 has-focus-visible:ring-blue-400 sm:flex-col sm:py-3"
        >
          <input
            type="radio"
            name="ticket-category"
            className="sr-only"
            checked={value === key}
            onChange={() => onChange?.(key)}
          />
          <Icon size={18} />
          {label}
          {value === key && <Check className="absolute top-1.5 right-1.5" size={13} />}
        </label>
      ))}
    </div>
  );
}

function NewTicket({
  open,
  onCancel,
  onCreated,
}: {
  open: boolean;
  onCancel: () => void;
  onCreated: (id?: number) => void;
}) {
  const [draft, setDraft] = useState<Draft>({ category: "", subject: "", body: "", reference: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const create = async (draft: Draft) => {
    setSaving(true);
    try {
      const r = await api.tickets_create(draft);
      if (!isOk(r)) return toast.error(r.msg || "提交失败");
      setDraft({ category: "", subject: "", body: "", reference: "" });
      setError("");
      toast.success("工单已提交");
      onCreated(responseData<Ticket>(r)?.id);
    } catch {
      toast.error("提交失败，请检查网络后重试");
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !saving) onCancel();
      }}
    >
      <DialogContent showCloseButton={!saving} className="max-h-[90dvh] overflow-y-auto sm:max-w-[644px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <TicketIcon size={20} />
            新建工单
          </DialogTitle>
          <DialogDescription>提交后可在工单中心查看回复</DialogDescription>
        </DialogHeader>
        <form
          id="new-ticket"
          onSubmit={(e) => {
            e.preventDefault();
            if (saving) return;
            if (!draft.category) return setError("请选择问题类型");
            if (!draft.subject.trim()) return setError("请输入问题主题");
            if (!draft.body.trim()) return setError("请描述问题");
            setError("");
            void create(draft);
          }}
        >
          <fieldset disabled={saving}>
            <FieldGroup>
              <FieldSet>
                <FieldLegend>问题类型</FieldLegend>
                <CategoryPicker
                  value={draft.category}
                  onChange={(category) => setDraft({ ...draft, category })}
                />
              </FieldSet>
              <Field>
                <FieldLabel htmlFor="ticket-subject">问题主题</FieldLabel>
                <Input
                  id="ticket-subject"
                  required
                  maxLength={100}
                  placeholder="例如：充值后余额未更新"
                  value={draft.subject}
                  onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
                />
                <FieldDescription className="text-right">{draft.subject.length} / 100</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="ticket-body">问题描述</FieldLabel>
                <Textarea
                  id="ticket-body"
                  required
                  rows={5}
                  maxLength={4000}
                  placeholder="请描述发生时间、操作步骤和报错信息。请勿填写密码或 API 密钥。"
                  value={draft.body}
                  onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                />
                <FieldDescription className="text-right">{draft.body.length} / 4000</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="ticket-reference">关联编号（选填）</FieldLabel>
                <Input
                  id="ticket-reference"
                  maxLength={80}
                  placeholder="支付订单号或 API 名称"
                  value={draft.reference}
                  onChange={(e) => setDraft({ ...draft, reference: e.target.value })}
                />
              </Field>
              {error && <FieldError>{error}</FieldError>}
            </FieldGroup>
          </fieldset>
        </form>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" disabled={saving} />}>取消</DialogClose>
          <Button type="submit" form="new-ticket" disabled={saving}>
            {saving ? <Spinner /> : <Send />}提交工单
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Conversation({ id, showChat, onUpdate }: { id: number; showChat: boolean; onUpdate: () => void }) {
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setFailed(false);
    void api
      .tickets_get({ id })
      .then((r) => {
        if (!active) return;
        const result = responseData<Ticket>(r);
        if (result) setTicket(result);
        else setFailed(true);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [id, retry]);

  const [reply, setReply] = useState("");
  const [action, setAction] = useState("");
  const thread = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [ticket?.messages, showChat]);
  const send = async (kind: "reply" | "close" | "reopen") => {
    setAction(kind);
    try {
      const r = await api.tickets_event({ id }, { action: kind, body: kind === "reply" ? reply : "" });
      const updated = responseData<Ticket>(r);
      if (!updated) return toast.error(r.msg || "操作失败");
      setReply("");
      setTicket(updated);
      onUpdate();
    } catch {
      toast.error("操作失败，请检查网络后重试");
    } finally {
      setAction("");
    }
  };

  if (failed)
    return (
      <Button onClick={() => setRetry(retry + 1)} variant="outline" className="m-auto">
        加载失败，点击重试
      </Button>
    );
  if (!ticket) return <Spinner className={"m-auto"} />;
  const closed = ticket.status === "closed";
  return (
    <>
      <div className="max-h-[22dvh] overflow-y-auto border-b px-4 py-4 sm:px-6">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-base font-semibold wrap-anywhere">{ticket.subject}</h2>
          <Status value={ticket.status} />
        </div>
        <div className="mt-1.5 text-xs wrap-anywhere text-muted-foreground">
          #{ticket.id}　·　{categoryOf(ticket.category).label}
          {ticket.reference && "　·　" + ticket.reference}
        </div>
      </div>
      <div ref={thread} className="min-h-0 flex-1 space-y-5 overflow-y-auto bg-muted px-5 py-6 sm:px-7">
        {ticket.messages?.map((m) =>
          m.action === "close" || m.action === "reopen" ? (
            <div key={m.id} className="text-center text-xs text-muted-foreground">
              {m.staff ? "支持团队" : ticket.owner || "我"}
              {m.action === "close" ? "关闭了工单" : "重新打开了工单"} · {formatTime(m.createdAt)}
            </div>
          ) : (
            <div key={m.id} className={"flex flex-col gap-1.5 " + (m.staff ? "items-start" : "items-end")}>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                {m.staff && <Headphones size={14} />} {m.staff ? "支持团队" : ticket.owner || "我"} ·{" "}
                {formatTime(m.createdAt)}
              </div>
              <div
                className={
                  "max-w-[88%] rounded-xl border px-4 py-2.5 leading-6 wrap-anywhere whitespace-pre-wrap " +
                  (m.staff ? "rounded-tl-sm bg-card" : "rounded-tr-sm border-blue-500/20 bg-accent")
                }
              >
                {m.body}
              </div>
            </div>
          ),
        )}
      </div>
      <div className="border-t px-3 py-3 text-left sm:px-6 sm:py-4">
        {!closed && (
          <Textarea
            value={reply}
            disabled={!!action}
            onChange={(e) => setReply(e.target.value)}
            rows={2}
            maxLength={4000}
            placeholder={"补充问题或回复支持团队…"}
          />
        )}
        <div className="mt-3 flex items-center justify-between">
          {closed ? (
            <>
              <span className="text-sm text-muted-foreground">此工单已关闭</span>
              <Button onClick={() => void send("reopen")} variant="outline" disabled={!!action}>
                {!!action ? <Spinner /> : <RotateCcw />}重新打开
              </Button>
            </>
          ) : (
            <>
              <Button
                onClick={() => void send("close")}
                variant="ghost"
                disabled={!!action || action === "close"}
              >
                {action === "close" ? <Spinner /> : <Check />}关闭工单
              </Button>
              <Button
                onClick={() => void send("reply")}
                disabled={!!action || !reply.trim() || action === "reply"}
              >
                {action === "reply" ? <Spinner /> : <Send />}发送回复
              </Button>
            </>
          )}
        </div>
      </div>
    </>
  );
}

export default function TicketsPage() {
  const [data, setData] = useState<Page>({ list: [], total: 0, counts: {} });
  const [selected, setSelected] = useState<number>();
  const [showChat, setShowChat] = useState(false);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState({ status: "", page: 1 });
  const { status, page } = filter;
  useEffect(() => {
    let active = true;

    void api
      .tickets_list({ page, status: status || undefined })
      .then((r) => {
        if (!active) return;
        const result = responseData<Page>(r);
        if (result && page > 1 && !result.list.length) {
          setFilter({ status, page: page - 1 });
          return;
        }
        if (result) {
          setData(result);
          setSelected((current) => result.list.find((t) => t.id === current)?.id ?? result.list[0]?.id);
          if (!result.list.length) setShowChat(false);
        } else toast.error(r.msg || "加载工单失败");
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          toast.error("加载工单失败，请检查网络");
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [filter]);
  const total = Object.values(data.counts).reduce((sum, count) => sum + count, 0);
  return (
    <div className="@container flex min-w-0 flex-col gap-5">
      <ConsolePageHeader title="工单中心" subtitle="提交问题、查看处理进度，与支持团队保持沟通">
        <Button onClick={() => setOpen(true)}>
          <Plus />
          新建工单
        </Button>
      </ConsolePageHeader>
      <Card className="py-0">
        <CardContent className="p-0">
          <div className="flex h-[max(460px,calc(100dvh-190px))] @min-[720px]:h-[max(500px,calc(100dvh-160px))]">
            <section
              className={
                (showChat ? "hidden" : "flex") +
                " w-full min-w-0 flex-col @min-[720px]:flex @min-[720px]:w-[clamp(300px,33%,396px)] @min-[720px]:border-r"
              }
            >
              <h2 className="flex h-14 shrink-0 items-center gap-2 px-4 text-base font-semibold">
                <TicketIcon size={18} />
                工单列表<span className="text-sm font-normal text-muted-foreground">{total}</span>
              </h2>
              <div className="px-3">
                <Tabs
                  value={status || "all"}
                  onValueChange={(key) => {
                    setLoading(true);
                    setFilter({ status: key === "all" ? "" : String(key), page: 1 });
                  }}
                >
                  <TabsList className="w-full" variant="line">
                    {Object.entries({ all: "全部", ...labels }).map(([key, label]) => (
                      <TabsTrigger key={key} value={key}>
                        {label}
                        {key !== "all" && !!data.counts[key] && (
                          <span className="text-xs opacity-70">{data.counts[key]}</span>
                        )}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
              </div>
              <div key={status + page} className="min-h-0 flex-1 overflow-y-auto p-2">
                {loading ? (
                  <div className="p-8 text-center">
                    <Spinner />
                  </div>
                ) : (
                  data.list.map((t) => {
                    const { icon: Icon, label } = categoryOf(t.category);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        aria-pressed={selected === t.id}
                        onClick={() => {
                          setSelected(t.id);
                          setShowChat(true);
                        }}
                        className="mb-1 flex w-full cursor-pointer flex-col gap-2 rounded-lg border border-transparent p-3 text-left hover:bg-muted aria-pressed:border-blue-500/20 aria-pressed:bg-accent"
                      >
                        <span className="flex w-full items-center justify-between gap-2">
                          <span className="truncate font-medium">{t.subject}</span>
                          <Status value={t.status} />
                        </span>
                        <span className="flex w-full flex-wrap items-center justify-between gap-1 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Icon size={14} />
                            {label} · #{t.id}
                          </span>
                          <span>{formatTime(t.updatedAt)}</span>
                        </span>
                      </button>
                    );
                  })
                )}
                {!loading && !data.list.length && (
                  <div className="py-12 text-center text-muted-foreground">
                    {status ? "暂无" + labels[status] + "的工单" : "还没有工单"}
                  </div>
                )}
              </div>
              {data.total > 10 && (
                <div className="flex justify-center border-t py-3">
                  <nav aria-label="工单分页" className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={page <= 1}
                      onClick={() => {
                        setLoading(true);
                        setFilter({ status, page: page - 1 });
                      }}
                    >
                      上一页
                    </Button>
                    <Input
                      key={page}
                      aria-label="页码"
                      type="number"
                      className="w-16"
                      min={1}
                      max={Math.ceil(data.total / 10)}
                      defaultValue={page}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.currentTarget.blur();
                      }}
                      onBlur={(e) => {
                        const next = e.target.valueAsNumber;
                        if (!Number.isInteger(next) || next < 1 || next > Math.ceil(data.total / 10)) {
                          e.target.value = String(page);
                          return;
                        }
                        if (next !== page) {
                          setLoading(true);
                          setFilter({ status, page: next });
                        }
                      }}
                    />
                    <span>/ {Math.ceil(data.total / 10)}</span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page * 10 >= data.total}
                      onClick={() => {
                        setLoading(true);
                        setFilter({ status, page: page + 1 });
                      }}
                    >
                      下一页
                    </Button>
                  </nav>
                </div>
              )}
            </section>
            <section
              className={(showChat ? "flex" : "hidden") + " min-w-0 flex-1 flex-col @min-[720px]:flex"}
            >
              <h2 className="flex h-14 shrink-0 items-center gap-2 border-b px-4 text-base font-semibold sm:px-6">
                <span className="@min-[720px]:hidden">
                  <Button
                    aria-label={"返回工单列表"}
                    onClick={() => setShowChat(false)}
                    variant="ghost"
                    size="icon-sm"
                  >
                    <ArrowLeft />
                  </Button>
                </span>
                <MessageCircle size={18} />
                聊天会话
              </h2>
              {selected ? (
                <Conversation
                  key={selected}
                  id={selected}
                  showChat={showChat}
                  onUpdate={() => setFilter((current) => ({ ...current }))}
                />
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-muted text-muted-foreground">
                  <Headphones size={36} strokeWidth={1.5} />
                  {loading ? "正在加载工单…" : status ? "当前状态下暂无会话" : "新建工单，与支持团队开始对话"}
                </div>
              )}
            </section>
          </div>
        </CardContent>
      </Card>
      <NewTicket
        open={open}
        onCancel={() => setOpen(false)}
        onCreated={(id) => {
          setOpen(false);
          setSelected(id);
          setShowChat(true);
          setFilter({ status: "", page: 1 });
        }}
      />
    </div>
  );
}
