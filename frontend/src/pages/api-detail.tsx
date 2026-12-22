import { Link, useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  Book,
  Code,
  ArrowLeft,
  Link as LinkIcon,
  Tag,
  Info,
  Send,
  RotateCcw,
  AlertTriangle,
  CheckCircle,
  Copy,
  Users,
  Zap,
} from "lucide-react";
import { useState, useEffect, useCallback } from "react";
import { api, responseData } from "@/lib/api";
import { config } from "@/lib/config";
import { gatewayExamples } from "@/lib/gateway-examples";
import { toast } from "sonner";

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("已复制");
  } catch {
    toast.error("复制失败，请手动选择内容复制");
  }
}

interface ApiDetail {
  id: string;
  name: string;
  description: string;
  alias: string;
  method: string;
  pricing: number;
  category: string;
  isFree: boolean;
  isActive: boolean;
  todayCallCount: number;
  userCount: number;
  totalCallCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export default function ApiDetailPage() {
  const [searchParams] = useSearchParams();
  const apiId = searchParams.get("id");
  const [apiDetail, setApiDetail] = useState<ApiDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeSection, setActiveSection] = useState("detail");

  const loadApiDetail = useCallback(async () => {
    if (!apiId) return;

    setIsLoading(true);
    const result = await api.marketplace_apis_id_route_get({ id: apiId });
    const data = responseData<ApiDetail>(result);
    if (data) setApiDetail(data);
    setIsLoading(false);
  }, [apiId]);

  useEffect(() => {
    if (apiId) {
      loadApiDetail();
    }
  }, [apiId, loadApiDetail]);

  useEffect(() => {
    const handleScroll = () => {
      const sections = ["detail", "request", "request-example", "response", "response-example", "error-codes", "examples"];
      const scrollPosition = window.scrollY + 100;

      for (const section of sections) {
        const element = document.getElementById(section);
        if (element) {
          const offsetTop = element.offsetTop;
          const offsetHeight = element.offsetHeight;

          if (scrollPosition >= offsetTop && scrollPosition < offsetTop + offsetHeight) {
            setActiveSection(section);
            break;
          }
        }
      }
    };

    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const scrollToSection = (sectionId: string) => {
    const element = document.getElementById(sectionId);
    if (element) {
      const offsetTop = element.offsetTop - 80;
      window.scrollTo({
        top: offsetTop,
        behavior: "smooth",
      });
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  if (!apiDetail) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <AlertTriangle className="h-12 w-12 text-slate-300 mb-4" />
        <h3 className="text-lg font-medium text-slate-900 mb-2">API 不存在</h3>
        <p className="text-slate-500 mb-4">请检查 API ID 是否正确</p>
        <Link to="/api-market">
          <Button>
            <ArrowLeft className="h-4 w-4 mr-2" />
            返回 API 市场
          </Button>
        </Link>
      </div>
    );
  }

  const { apiUrl, curl, http, examples } = gatewayExamples(config.apiUrl, apiDetail.alias, apiDetail.method);

  return (
    <>
      <section className="relative bg-gradient-to-br from-blue-50 via-white to-blue-50">
        <div className="absolute inset-0 overflow-hidden">
          <div className="absolute -top-40 -left-40 w-80 h-80 bg-blue-100/50 rounded-full blur-3xl"></div>
          <div className="absolute top-40 right-20 w-96 h-96 bg-blue-50/50 rounded-full blur-3xl"></div>
        </div>
        <div className="container relative px-4 py-16 md:px-6 mx-auto">
          <div className="flex flex-col items-center text-center space-y-6">
            <div>
              <h1 className="text-4xl md:text-5xl font-bold mb-3 text-slate-900">
                {apiDetail.name}
              </h1>
              <p className="text-lg text-slate-600">
                {apiDetail.description}
              </p>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
              <div className="text-center">
                <div className="text-sm text-slate-500 mb-1">接口状态</div>
                <div className="flex items-center justify-center gap-1">
                  <CheckCircle className="h-4 w-4 text-green-600" />
                  <span className="font-semibold text-slate-700">{apiDetail.isActive ? "正常" : "停用"}</span>
                </div>
              </div>
              <div className="text-center">
                <div className="text-sm text-slate-500 mb-1">请求方式</div>
                <Badge className="bg-blue-100 text-blue-700 border-blue-200">{apiDetail.method}</Badge>
              </div>
              <div className="text-center">
                <div className="text-sm text-slate-500 mb-1">计费方式</div>
                <div className="flex items-center justify-center gap-1">
                  <span className="font-semibold text-slate-700">
                    {apiDetail.isFree ? "免费" : `${apiDetail.pricing} 积分/次`}
                  </span>
                </div>
              </div>
              <div className="text-center">
                <div className="text-sm text-slate-500 mb-1">近 24 小时调用</div>
                <div className="flex items-center justify-center gap-1">
                  <Zap className="h-4 w-4 text-blue-600" />
                  <span className="font-semibold text-slate-700">{apiDetail.todayCallCount.toLocaleString()}</span>
                </div>
              </div>
            </div>

            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => scrollToSection("detail")}>
                接口详情
              </Button>
              <Button variant="outline" size="sm" onClick={() => scrollToSection("request-example")}>
                请求示例
              </Button>
              <Button variant="outline" size="sm" onClick={() => scrollToSection("response-example")}>
                响应示例
              </Button>
              <Button variant="outline" size="sm" onClick={() => scrollToSection("error-codes")}>
                错误代码
              </Button>
            </div>
          </div>
        </div>
      </section>

      <div className="flex-1 container px-4 py-8 md:px-6 mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-[280px_1fr] gap-6">
          <aside className="hidden md:block">
            <div className="sticky top-20 space-y-4">
              <div className="rounded-lg border bg-white dark:bg-black p-4">
                <div className="flex items-center gap-2 mb-4">
                  <Book className="h-5 w-5 text-blue-600" />
                  <h3 className="font-semibold">文档目录</h3>
                </div>
                <ScrollArea className="h-[600px]">
                  <nav className="space-y-1">
                    <div className="space-y-2">
                      <div className="text-sm font-medium text-gray-700 px-3 py-1">接口信息</div>
                      <button
                        onClick={() => scrollToSection("detail")}
                        className={`flex items-center gap-2 text-sm w-full text-left px-3 py-2 rounded-md transition-colors ${
                          activeSection === "detail"
                            ? "text-blue-600 bg-blue-50"
                            : "text-gray-600 hover:bg-gray-50"
                        }`}
                      >
                        <Info className="h-4 w-4" />
                        接口详情
                      </button>
                      <button
                        onClick={() => scrollToSection("request")}
                        className={`flex items-center gap-2 text-sm w-full text-left px-3 py-2 rounded-md transition-colors ${
                          activeSection === "request"
                            ? "text-blue-600 bg-blue-50"
                            : "text-gray-600 hover:bg-gray-50"
                        }`}
                      >
                        <Send className="h-4 w-4" />
                        请求参数
                      </button>
                      <button
                        onClick={() => scrollToSection("request-example")}
                        className={`flex items-center gap-2 text-sm w-full text-left px-3 py-2 rounded-md transition-colors ${
                          activeSection === "request-example"
                            ? "text-blue-600 bg-blue-50"
                            : "text-gray-600 hover:bg-gray-50"
                        }`}
                      >
                        <Send className="h-4 w-4" />
                        请求示例
                      </button>
                    </div>
                    <Separator className="my-2" />
                    <div className="space-y-2">
                      <div className="text-sm font-medium text-gray-700 px-3 py-1">返回信息</div>
                      <button
                        onClick={() => scrollToSection("response")}
                        className={`flex items-center gap-2 text-sm w-full text-left px-3 py-2 rounded-md transition-colors ${
                          activeSection === "response"
                            ? "text-blue-600 bg-blue-50"
                            : "text-gray-600 hover:bg-gray-50"
                        }`}
                      >
                        <RotateCcw className="h-4 w-4" />
                        返回参数
                      </button>
                      <button
                        onClick={() => scrollToSection("response-example")}
                        className={`flex items-center gap-2 text-sm w-full text-left px-3 py-2 rounded-md transition-colors ${
                          activeSection === "response-example"
                            ? "text-blue-600 bg-blue-50"
                            : "text-gray-600 hover:bg-gray-50"
                        }`}
                      >
                        <RotateCcw className="h-4 w-4" />
                        响应示例
                      </button>
                      <button
                        onClick={() => scrollToSection("error-codes")}
                        className={`flex items-center gap-2 text-sm w-full text-left px-3 py-2 rounded-md transition-colors ${
                          activeSection === "error-codes"
                            ? "text-blue-600 bg-blue-50"
                            : "text-gray-600 hover:bg-gray-50"
                        }`}
                      >
                        <AlertTriangle className="h-4 w-4" />
                        错误代码
                      </button>
                    </div>
                    <Separator className="my-2" />
                    <div className="space-y-2">
                      <div className="text-sm font-medium text-gray-700 px-3 py-1">代码示例</div>
                      <button
                        onClick={() => scrollToSection("examples")}
                        className={`flex items-center gap-2 text-sm w-full text-left px-3 py-2 rounded-md transition-colors ${
                          activeSection === "examples"
                            ? "text-blue-600 bg-blue-50"
                            : "text-gray-600 hover:bg-gray-50"
                        }`}
                      >
                        <Code className="h-4 w-4" />
                        代码示例
                      </button>
                    </div>
                  </nav>
                </ScrollArea>
              </div>

              <Link to="/api-market" className="block">
                <Button className="w-full gap-2" variant="outline">
                  <ArrowLeft className="h-4 w-4" />
                  返回 API 市场
                </Button>
              </Link>
            </div>
          </aside>

          <main className="space-y-6">
            <div id="detail" className="rounded-lg border bg-white">
              <div className="p-6 space-y-6">
                <div>
                  <h2 className="text-2xl font-bold flex items-center gap-2 mb-4">
                    <Info className="h-5 w-5 text-blue-600" />
                    接口详情
                  </h2>
                  <Separator />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <LinkIcon className="h-4 w-4 text-gray-500" />
                    接口地址
                  </div>
                  <div className="flex gap-2">
                    <code className="flex-1 block bg-slate-900 text-white p-3 rounded-md text-sm font-mono">
                      {apiUrl}
                    </code>
                    <Button size="icon" variant="outline" className="shrink-0" aria-label="复制接口地址" onClick={() => copyText(apiUrl)}>
                      <Copy className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <Tag className="h-4 w-4 text-purple-600" />
                    接口标签
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    <Badge className="bg-blue-50 text-blue-700 border-blue-200">{apiDetail.method}</Badge>
                    <Badge className="bg-green-50 text-green-700 border-green-200">{apiDetail.category}</Badge>
                    <Badge className={apiDetail.isActive ? "bg-green-50 text-green-700 border-green-200" : "bg-red-50 text-red-700 border-red-200"}>
                      {apiDetail.isActive ? "正常" : "停用"}
                    </Badge>
                    <Badge className={apiDetail.isFree ? "bg-orange-50 text-orange-700 border-orange-200" : "bg-purple-50 text-purple-700 border-purple-200"}>
                      {apiDetail.isFree ? "免费" : "会员专享"}
                    </Badge>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <Info className="h-4 w-4 text-gray-500" />
                    接口描述
                  </div>
                  <div className="bg-gray-50 p-4 rounded-md">
                    <p className="text-sm text-gray-700">{apiDetail.description}</p>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <Users className="h-4 w-4 text-gray-500" />
                    使用统计
                  </div>
                  <div className="grid grid-cols-3 gap-4">
                    <div className="bg-gray-50 p-4 rounded-md text-center">
                      <p className="text-2xl font-bold text-slate-900">{apiDetail.userCount}</p>
                      <p className="text-xs text-slate-500 mt-1">使用人数</p>
                    </div>
                    <div className="bg-gray-50 p-4 rounded-md text-center">
                      <p className="text-2xl font-bold text-slate-900">{apiDetail.todayCallCount.toLocaleString()}</p>
                      <p className="text-xs text-slate-500 mt-1">近 24 小时调用</p>
                    </div>
                    <div className="bg-gray-50 p-4 rounded-md text-center">
                      <p className="text-2xl font-bold text-slate-900">{apiDetail.totalCallCount.toLocaleString()}</p>
                      <p className="text-xs text-slate-500 mt-1">累计调用</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div id="request" className="rounded-lg border bg-white">
              <div className="p-6 space-y-4">
                <div>
                  <h2 className="text-2xl font-bold flex items-center gap-2 mb-4">
                    <Send className="h-5 w-5 text-blue-600" />
                    请求参数
                  </h2>
                  <Separator />
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-gray-50">
                        <th className="text-left p-3 font-medium">请求头</th>
                        <th className="text-left p-3 font-medium">类型</th>
                        <th className="text-left p-3 font-medium">必填</th>
                        <th className="text-left p-3 font-medium">说明</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b">
                        <td className="p-3 font-mono text-blue-600">Authorization</td>
                        <td className="p-3">string</td>
                        <td className="p-3"><Badge variant="outline" className="bg-red-50 text-red-700 border-red-200">是</Badge></td>
                        <td className="p-3">填写 Bearer 和一个空格，再接 API Token。请将示例中的 YOUR_TOKEN 替换为自己的令牌。</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div id="request-example" className="rounded-lg border bg-white p-6">
              <h2 className="text-2xl font-bold flex items-center gap-2 mb-4">
                <Send className="h-5 w-5 text-blue-600" />
                请求示例
              </h2>
              <Separator className="mb-6" />

              <div className="space-y-4">
                <div className="space-y-2">
                  <h3 className="font-semibold">cURL</h3>
                  <div className="bg-slate-900 text-white p-4 rounded-md overflow-x-auto">
                    <pre className="text-sm font-mono">{curl}</pre>
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="font-semibold">HTTP</h3>
                  <div className="bg-slate-900 text-white p-4 rounded-md overflow-x-auto">
                    <pre className="text-sm font-mono">{http}</pre>
                  </div>
                </div>
              </div>
            </div>

            <div id="response" className="rounded-lg border bg-white p-6">
              <h2 className="text-2xl font-bold flex items-center gap-2 mb-4">
                <RotateCcw className="h-5 w-5 text-blue-600" />
                返回参数说明
              </h2>
              <Separator className="mb-6" />

              <p>响应格式由具体接口及其响应转换脚本决定。网关鉴权或计费失败时，会返回包含 code 和 msg 的 JSON 对象。</p>
            </div>

            <div id="response-example" className="rounded-lg border bg-white p-6">
              <h2 className="text-2xl font-bold flex items-center gap-2 mb-4">
                <RotateCcw className="h-5 w-5 text-blue-600" />
                响应示例
              </h2>
              <Separator className="mb-6" />

              <div className="space-y-4">
                <div className="space-y-2">
                  <h3 className="font-semibold">成功响应</h3>
                  <div className="bg-slate-900 text-white p-4 rounded-md overflow-x-auto">
                    <pre className="text-sm font-mono">
{`// 未配置响应转换时，网关透传上游响应。
// 具体结构由上游接口决定，不会被包装成 { code, msg, data }。`}</pre>
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="font-semibold">失败响应</h3>
                  <div className="bg-slate-900 text-white p-4 rounded-md overflow-x-auto">
                    <pre className="text-sm font-mono">
{`// HTTP 状态码保持真实，code 前三位与状态码一致（如 40100 对应 401）
{
  "code": 40100,
  "msg": "错误信息描述",
  "data": null
}`}</pre>
                  </div>
                </div>
              </div>
            </div>

            <div id="error-codes" className="rounded-lg border bg-white p-6">
              <h2 className="text-2xl font-bold flex items-center gap-2 mb-4">
                <AlertTriangle className="h-5 w-5 text-orange-600" />
                错误代码
              </h2>
              <Separator className="mb-6" />

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-gray-50">
                      <th className="text-left p-3 font-medium">错误代码</th>
                      <th className="text-left p-3 font-medium">说明</th>
                      <th className="text-left p-3 font-medium">解决方案</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b">
                      <td className="p-3 font-mono text-red-600">400</td>
                      <td className="p-3">请求参数错误</td>
                      <td className="p-3">检查请求参数是否正确</td>
                    </tr>
                    <tr className="border-b">
                      <td className="p-3 font-mono text-red-600">401</td>
                      <td className="p-3">未授权访问</td>
                      <td className="p-3">请检查 Token 是否正确</td>
                    </tr>
                    <tr className="border-b">
                      <td className="p-3 font-mono text-red-600">402</td>
                      <td className="p-3">积分不足</td>
                      <td className="p-3">请充值后重试</td>
                    </tr>
                    <tr className="border-b">
                      <td className="p-3 font-mono text-red-600">403</td>
                      <td className="p-3">禁止访问</td>
                      <td className="p-3">检查接口是否已停用</td>
                    </tr>
                    <tr className="border-b">
                      <td className="p-3 font-mono text-red-600">404</td>
                      <td className="p-3">接口不存在</td>
                      <td className="p-3">检查请求的接口地址是否正确</td>
                    </tr>
                    <tr className="border-b">
                      <td className="p-3 font-mono text-red-600">429</td>
                      <td className="p-3">请求过于频繁</td>
                      <td className="p-3">降低请求频率或升级套餐</td>
                    </tr>
                    <tr className="border-b">
                      <td className="p-3 font-mono text-red-600">500</td>
                      <td className="p-3">服务器内部错误</td>
                      <td className="p-3">联系技术支持或稍后重试</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div id="examples" className="rounded-lg border bg-white p-6">
              <h2 className="text-2xl font-bold flex items-center gap-2 mb-4">
                <Code className="h-5 w-5 text-blue-600" />
                代码示例
              </h2>
              <Separator className="mb-6" />

              <p className="mb-4 text-sm text-muted-foreground">示例展示网关鉴权方式。请按接口要求补充查询参数和请求体。</p>
              <Tabs defaultValue="curl" className="flex flex-col gap-4">
                <TabsList>
                  {examples.map(({ id, label }) => <TabsTrigger key={id} value={id}>{label}</TabsTrigger>)}
                </TabsList>
                {examples.map(({ id, label, code }) => (
                  <TabsContent key={id} value={id} className="flex flex-col gap-4">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold">{label} 请求示例</h3>
                      <Button size="sm" variant="outline" onClick={() => copyText(code)}>
                        <Copy data-icon="inline-start" />复制
                      </Button>
                    </div>
                    <pre className="overflow-x-auto rounded-md bg-foreground p-4 text-sm text-background">{code}</pre>
                  </TabsContent>
                ))}
              </Tabs>
            </div>
          </main>
        </div>
      </div>
    </>
  );
}
