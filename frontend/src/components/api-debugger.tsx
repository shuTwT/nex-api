import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Braces, Copy, KeyRound, LoaderCircle, Play, RotateCcw, Square, Terminal } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatExample, formatPrice, locations } from "@/lib/api-description";
import {
  canHaveBody,
  fieldKey,
  initialDraft,
  type Draft,
  type GatewayApi,
  type gatewayRequest,
} from "@/lib/gateway-examples";
import { useAuth } from "@/hooks/use-auth";

export function CopyButton({ text, label }: { text: string; label: string }) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("已复制");
    } catch {
      toast.error("无法访问剪贴板，请手动复制");
    }
  }
  return (
    <Button type="button" size="icon-sm" variant="ghost" title={label} aria-label={label} onClick={copy}>
      <Copy />
    </Button>
  );
}

const booleanItems = [
  { value: "unset", label: "不传" },
  { value: "true", label: "true" },
  { value: "false", label: "false" },
];

interface Result {
  status: number;
  ms: number;
  headers: string;
  blob: Blob;
  text?: string;
}

function ResponseView({ result }: { result: Result }) {
  const { blob, status, ms, headers, text } = result;
  const [image, setImage] = useState("");
  useEffect(() => {
    if (!blob.type.startsWith("image/")) return;
    const url = URL.createObjectURL(blob);
    setImage(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  const size = blob.size < 1024 ? blob.size + " B" : (blob.size / 1024).toFixed(1) + " KB";
  const pretty = text && text.length < 200000 ? formatExample(text) : text;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums text-muted-foreground">
        <Badge variant={status >= 200 && status < 300 ? "secondary" : "destructive"}>HTTP {status}</Badge>
        <span>{ms} ms</span>
        <span>{size}</span>
        <span>{blob.type.split(";")[0]}</span>
      </div>
      <Tabs defaultValue="preview">
        <TabsList variant="line">
          <TabsTrigger value="preview">预览</TabsTrigger>
          {text !== undefined && <TabsTrigger value="raw">原文</TabsTrigger>}
          <TabsTrigger value="headers">响应头</TabsTrigger>
        </TabsList>
        <TabsContent value="preview">
          {!blob.size ? (
            <p className="text-sm text-muted-foreground">响应体为空</p>
          ) : image ? (
            <img
              className="mx-auto max-h-80 max-w-full rounded-lg object-contain"
              src={image}
              alt="接口返回的图片"
            />
          ) : pretty !== undefined ? (
            <DebugText value={pretty} />
          ) : (
            <p className="text-sm text-muted-foreground">二进制响应，暂不支持预览。</p>
          )}
        </TabsContent>
        {text !== undefined && (
          <TabsContent value="raw">
            <DebugText value={text} />
          </TabsContent>
        )}
        <TabsContent value="headers">
          <DebugText value={headers} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function DebugText({ value }: { value: string }) {
  return (
    <div className="relative rounded-lg border bg-background">
      <div className="absolute top-1 right-1">
        <CopyButton text={value} label="复制响应" />
      </div>
      <pre className="max-h-96 overflow-auto p-3 pr-9 text-xs leading-5 whitespace-pre-wrap [overflow-wrap:anywhere]">
        {value.slice(0, 200000)}
      </pre>
      {value.length > 200000 && (
        <p className="p-2 text-xs text-muted-foreground">预览仅显示前 20 万字符，复制可获取完整内容。</p>
      )}
    </div>
  );
}

interface Props {
  api: GatewayApi;
  request: ReturnType<typeof gatewayRequest>;
  draft: Draft;
  setDraft: (draft: Draft) => void;
}

export function ApiDebugger({ api, request, draft, setDraft }: Props) {
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const running = useRef<AbortController | null>(null);
  const output = useRef<HTMLDivElement>(null);
  const { isAuthenticated, user } = useAuth();
  const credential = token.trim().replace(/^Bearer\s+/i, "");
  useEffect(
    () => () => {
      running.current?.abort();
      running.current = null;
    },
    [],
  );
  useEffect(() => {
    setToken("");
    setResult(null);
    setConfirm(false);
  }, [user?.id]);
  useEffect(() => {
    if (result) output.current?.scrollIntoView({ block: "nearest" });
  }, [result]);

  function change(next: Draft) {
    setDraft(next);
    setError("");
    setResult(null);
  }
  async function send() {
    if (running.current) return;
    setConfirm(false);
    const controller = new AbortController();
    running.current = controller;
    setPending(true);
    setError("");
    setResult(null);
    const start = performance.now();
    const timeout = window.setTimeout(() => controller.abort("timeout"), 35000);
    try {
      const response = await fetch(request.url, {
        method: request.method,
        headers: { ...request.headers, Authorization: "Bearer " + credential },
        body: request.body || undefined,
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        signal: controller.signal,
      });
      const blob = await response.blob();
      const ms = Math.round(performance.now() - start);
      const readable =
        !blob.type ||
        /^(text\/|application\/(?:[^;]+\+)?(?:json|xml|javascript|x-www-form-urlencoded))/.test(blob.type);
      const text = readable ? await blob.text() : undefined;
      if (running.current !== controller) return;
      const headers = Array.from(response.headers, ([key, value]) => key + ": " + value).join("\n");
      setResult({ status: response.status, ms, blob, text, headers });
    } catch {
      if (running.current !== controller) return;
      setError(
        controller.signal.aborted
          ? controller.signal.reason === "timeout"
            ? "等待响应超时。"
            : "已取消等待，已发送的请求仍可能完成。"
          : "请求失败，请检查网络、请求头或网关配置。调试器不跟随重定向。",
      );
    } finally {
      clearTimeout(timeout);
      if (running.current === controller) {
        running.current = null;
        setPending(false);
      }
    }
  }
  function submit() {
    if (request.errors.length) return setError(request.errors.join("；"));
    if (!credential || /\s/.test(credential) || /^bearer$/i.test(credential))
      return setError("请填写有效的 API 令牌。");
    if (api.pricing > 0 || !["GET", "HEAD", "OPTIONS"].includes(api.method)) setConfirm(true);
    else void send();
  }
  return (
    <Sheet>
      <SheetTrigger render={<Button size="sm" className="ml-auto" />}>
        <Terminal data-icon="inline-start" />
        在线调试
      </SheetTrigger>
      <SheetContent
        aria-describedby={undefined}
        className="api-reference gap-5 overflow-y-auto p-5 data-[side=right]:w-full data-[side=right]:sm:max-w-md"
      >
        <div className="flex items-center justify-between pr-9">
          <SheetTitle>在线调试</SheetTitle>
          <Button
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() => {
              change(initialDraft(api));
              setToken("");
            }}
          >
            <RotateCcw data-icon="inline-start" />
            重置
          </Button>
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="truncate font-medium">{api.name}</p>
          <code className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {api.method} /api/v1/{api.alias}
          </code>
        </div>
        <fieldset className="flex min-w-0 flex-col gap-4" disabled={pending}>
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="debug-token" className="flex items-center gap-1.5">
                <KeyRound className="size-3.5" />
                API 令牌
              </Label>
              <Link
                className="text-xs text-primary hover:underline"
                to={isAuthenticated ? "/console/tokens" : "/auth/signin?callbackUrl=%2Fconsole%2Ftokens"}
                target="_blank"
                rel="noopener noreferrer"
              >
                {isAuthenticated ? "管理令牌" : "登录获取令牌"} ↗
              </Link>
            </div>
            <Input
              id="debug-token"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={token}
              onChange={(e) => {
                setToken(e.target.value);
                setError("");
                setResult(null);
              }}
              placeholder="粘贴完整令牌"
            />
            <p className="text-xs text-muted-foreground">令牌仅用于当前页面调试，不写入代码示例。</p>
          </div>
          {(["query", "header"] as const).map((location) => {
            const fields = api.parameters?.filter(
              (p) =>
                p.location === location &&
                !(location === "header" && p.name.toLowerCase() === "authorization"),
            );
            return fields?.length ? (
              <div key={location} className="flex flex-col gap-2">
                <h3 className="text-sm font-medium">{locations[location]}</h3>
                {fields.map((field) => {
                  const key = fieldKey(field),
                    id = "debug-" + key;
                  const value = draft.values[key] ?? "";
                  const update = (value: string) =>
                    change({ ...draft, values: { ...draft.values, [key]: value } });
                  return (
                    <div
                      key={key}
                      className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-3"
                    >
                      <Label htmlFor={id} className="[overflow-wrap:anywhere]">
                        <code>{field.name}</code>
                        {field.required && (
                          <span className="text-destructive" aria-label="必填">
                            *
                          </span>
                        )}
                      </Label>
                      {field.type === "boolean" ? (
                        <Select
                          items={booleanItems}
                          disabled={pending}
                          value={value || "unset"}
                          onValueChange={(v) => update(v === "unset" || v === null ? "" : v)}
                        >
                          <SelectTrigger className="w-full" id={id}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              {booleanItems.map((item) => (
                                <SelectItem key={item.value} value={item.value}>
                                  {item.label}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      ) : (
                        <Input
                          id={id}
                          aria-required={field.required}
                          value={value}
                          onChange={(event) => update(event.target.value)}
                          placeholder={field.required ? "必填" : "可选，留空不传"}
                          inputMode={field.type === "integer" ? "numeric" : "text"}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            ) : null;
          })}
          {canHaveBody(api.method) && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="debug-body">请求体 · JSON</Label>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => {
                    try {
                      JSON.parse(draft.body);
                      change({ ...draft, body: formatExample(draft.body) });
                    } catch {
                      setError("无法格式化，请检查 JSON 语法。");
                    }
                  }}
                >
                  <Braces data-icon="inline-start" />
                  格式化
                </Button>
              </div>
              <Textarea
                id="debug-body"
                className="max-h-72 min-h-32 font-mono"
                spellCheck={false}
                value={draft.body}
                onChange={(event) => change({ ...draft, body: event.target.value })}
                placeholder="{}"
              />
            </div>
          )}
        </fieldset>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {pending ? (
          <Button size="lg" variant="outline" onClick={() => running.current?.abort()}>
            <Square data-icon="inline-start" />
            取消请求
          </Button>
        ) : (
          <Button size="lg" onClick={submit}>
            <Play data-icon="inline-start" />
            发送请求 · {formatPrice(api.pricing)}
          </Button>
        )}
        <div ref={output} aria-live="polite" className="flex min-w-0 flex-col gap-3 border-t pt-4">
          <h3 className="text-sm font-semibold">实际响应</h3>
          {result ? (
            <ResponseView result={result} />
          ) : (
            <div className="flex min-h-28 flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
              {pending ? (
                <>
                  <LoaderCircle className="size-5 animate-spin" />
                  正在等待网关响应…
                </>
              ) : (
                <>
                  <Braces className="size-5" />
                  发送请求后在这里查看结果
                </>
              )}
            </div>
          )}
        </div>
        <Dialog open={confirm} onOpenChange={setConfirm}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>确认调用「{api.name}」？</DialogTitle>
              <DialogDescription>
                将向网关发送真实的 {api.method} 请求。
                {api.pricing > 0
                  ? "本次预计消耗 " + api.pricing + " 积分，按实际调用时的单价结算。"
                  : "本次调用免费。"}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setConfirm(false)}>
                取消
              </Button>
              <Button onClick={send}>确认发送</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </SheetContent>
    </Sheet>
  );
}
