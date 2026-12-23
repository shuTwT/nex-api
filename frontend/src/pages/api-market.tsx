import { HeroDots } from "@/components/hero-dots";
import { useState } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Search,
  Zap,
  Star,
  Users,
  TrendingUp,
  Filter,
  Grid3x3,
  List,
  CheckCircle,
  Flame,
  Sparkles,
} from "lucide-react";
import { formatPrice } from "@/lib/api-description";
import { InlineAd } from "@/components/ads";
import { useMarketplace, type MarketFilter } from "@/hooks/use-marketplace";
import { MarketPagination } from "@/components/market-pagination";
import { AdPosition } from "@/types/ad-position";

interface MarketplaceApi {
  id: string;
  name: string;
  description: string;
  alias: string;
  endpoint: string;
  method: string;
  pricing: number;
  category: string;
  isFree: boolean;
  todayCallCount: number;
  userCount: number;
  totalCallCount: number;
}

interface MarketplaceStats {
  categories: MarketFilter[];
  totalApis: number;
  freeApis: number;
  paidApis: number;
  totalCallCount: number;
}

export default function ApiMarketPage() {
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const {
    stats, isLoading, error, searchQuery, setSearchQuery, submitSearch,
    selectedCategory, setSelectedCategory, sortBy, setSortBy,
    items, total, pagination,
  } = useMarketplace<MarketplaceApi, MarketplaceStats>();
  const categories = [
    { id: "", name: "全部", icon: Grid3x3, count: stats?.totalApis ?? 0 },
    ...(stats?.categories ?? []).map(c => ({ ...c, icon: Sparkles })),
  ];

  return (
    <>
      <section className="page-hero">
        <HeroDots />
        <div className="container relative px-4 py-16 md:px-6 mx-auto">
          <div className="flex flex-col items-center text-center space-y-6">
            <div>
              <h1 className="text-4xl md:text-5xl font-bold mb-3 text-foreground">
                API 市场
              </h1>
              <p className="text-lg text-muted-foreground">
                发现、探索、集成优质 API 接口
              </p>
            </div>

            <div className="w-full max-w-2xl">
              <form className="flex gap-2" onSubmit={event => { event.preventDefault(); submitSearch(); }}>
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    type="text"
                    placeholder="搜索 API 名称、别名或描述..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-10 h-12 bg-card shadow-sm"
                  />
                </div>
                <Button type="submit" size="lg" className="h-12 px-8">
                  搜索
                </Button>
              </form>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 w-full max-w-3xl mt-8">
              <div className="rounded-xl border bg-card/90 p-5 text-center shadow-sm sm:p-6">
                <div className="text-3xl font-bold mb-1 text-foreground">{stats?.totalApis || 0}+</div>
                <div className="text-sm text-muted-foreground">可用 API</div>
              </div>
              <div className="rounded-xl border bg-card/90 p-5 text-center shadow-sm sm:p-6">
                <div className="text-3xl font-bold mb-1 text-foreground">{stats?.freeApis || 0}</div>
                <div className="text-sm text-muted-foreground">免费接口</div>
              </div>
              <div className="rounded-xl border bg-card/90 p-5 text-center shadow-sm sm:p-6">
                <div className="text-3xl font-bold mb-1 text-foreground">{stats?.totalCallCount?.toLocaleString() || 0}</div>
                <div className="text-sm text-muted-foreground">累计调用</div>
              </div>
              <div className="rounded-xl border bg-card/90 p-5 text-center shadow-sm sm:p-6">
                <div className="text-3xl font-bold mb-1 text-foreground">99.9%</div>
                <div className="text-sm text-muted-foreground">服务可用性</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="flex-1 container px-4 py-8 md:px-6 mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-[240px_1fr] gap-6">
          <aside className="space-y-4">
            <div className="rounded-lg border bg-card p-4">
              <div className="flex items-center gap-2 mb-4">
                <Filter className="h-5 w-5 text-primary" />
                <h3 className="font-semibold">API 分类</h3>
              </div>
              <div className="space-y-2">
                {categories.map((category) => (
                  <button
                    key={category.id}
                    onClick={() => setSelectedCategory(category.id)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-sm transition-colors cursor-pointer ${
                      selectedCategory === category.id
                        ? "bg-accent text-primary"
                        : "text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <category.icon className="h-4 w-4" />
                      <span>{category.name}</span>
                    </div>
                    <Badge variant="outline" className="text-xs">
                      {category.count}
                    </Badge>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-lg border bg-card p-4">
              <div className="flex items-center gap-2 mb-4">
                <TrendingUp className="h-5 w-5 text-primary" />
                <h3 className="font-semibold">市场动态</h3>
              </div>
              <div className="space-y-3 text-sm">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Flame className="h-4 w-4 text-warning" />
                  <span>热门分类：{categories[1]?.name || "暂无"}</span>
                </div>
                <div className="flex items-center gap-2 text-muted-foreground">
                  <CheckCircle className="h-4 w-4 text-success" />
                  <span>免费接口：{stats?.freeApis || 0} 个</span>
                </div>
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Star className="h-4 w-4 text-warning" />
                  <span>积分计费：{stats?.paidApis || 0} 个</span>
                </div>
              </div>
            </div>

            <InlineAd size="lg" position={AdPosition.SIDEBAR_BOTTOM} />
          </aside>

          <main id="market-results" className="scroll-mt-20 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3">
                <div className="text-sm text-muted-foreground">
                  找到 <span className="font-semibold text-foreground">{total}</span> 个 API
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted-foreground">排序：</span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSortBy("popular")}
                    aria-pressed={sortBy === "popular"}
                    className="cursor-pointer aria-pressed:border-primary aria-pressed:text-primary"
                  >
                    <Flame className="h-4 w-4 mr-1" />
                    热门
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSortBy("calls")}
                    aria-pressed={sortBy === "calls"}
                    className="cursor-pointer aria-pressed:border-primary aria-pressed:text-primary"
                  >
                    <TrendingUp className="h-4 w-4 mr-1" />
                    调用量
                  </Button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => setViewMode("grid")}
                  aria-label="网格视图"
                  aria-pressed={viewMode === "grid"}
                  className="cursor-pointer aria-pressed:border-primary aria-pressed:text-primary"
                >
                  <Grid3x3 className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => setViewMode("list")}
                  aria-label="列表视图"
                  aria-pressed={viewMode === "list"}
                  className="cursor-pointer aria-pressed:border-primary aria-pressed:text-primary"
                >
                  <List className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {isLoading ? (
              <div className="flex items-center justify-center py-12">
                <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
              </div>
            ) : error ? (
              <div role="alert" className="flex items-center justify-center gap-3 py-12">
                加载失败，请重试
                <Button variant="outline" onClick={submitSearch}>重试</Button>
              </div>
            ) : items.length === 0 ? (
              <div className="text-center py-12">
                <Zap className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                <h3 className="text-lg font-medium text-foreground mb-2">暂无 API</h3>
                <p className="text-muted-foreground">请稍后再来查看</p>
              </div>
            ) : viewMode === "grid" ? (
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {items.map((item) => (
                  <div key={item.id}>
                    <Link to={`/api-detail?id=${item.id}`}>
                      <Card className="group hover:shadow-lg transition-all cursor-pointer border-0 shadow-md h-full">
                        <CardContent className="space-y-4">
                          <div className="flex items-start justify-between">
                            <div className="flex items-center gap-2">
                              <Badge variant="outline" className="bg-success/10 text-success border-success/25">
                                正常
                              </Badge>
                              <Badge variant="outline" className="bg-accent text-accent-foreground border-primary/25">
                                {item.method}
                              </Badge>
                            </div>
                            {item.isFree ? (
                              <div className="flex items-center gap-1 text-warning">
                                <Star className="h-4 w-4 fill-current" />
                                <span className="text-sm font-medium">免费</span>
                              </div>
                            ) : (
                              <Badge className="border-transparent bg-secondary text-secondary-foreground">
                                {formatPrice(item.pricing)}
                              </Badge>
                            )}
                          </div>
                          <div>
                            <h3 className="text-lg font-semibold mb-1 group-hover:text-primary transition-colors">
                              {item.name}
                            </h3>
                            <p className="line-clamp-2 text-sm text-muted-foreground [overflow-wrap:anywhere]">
                              {item.description}
                            </p>
                          </div>
                          <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <div className="flex items-center gap-1">
                              <Users className="h-3 w-3" />
                              <span>{item.userCount} 人使用</span>
                            </div>
                            <div className="flex items-center gap-1">
                              <Zap className="h-3 w-3" />
                              <span>今日：{item.todayCallCount.toLocaleString()}</span>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    </Link>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                {items.map((item) => (
                  <Link key={item.id} to={`/api-detail?id=${item.id}`}>
                    <Card className="group hover:shadow-lg transition-all cursor-pointer border-0 shadow-md">
                      <CardContent>
                        <div className="flex items-start justify-between gap-4">
                          <div className="min-w-0 flex-1 space-y-3">
                            <div className="flex items-center gap-2">
                              <Badge variant="outline" className="bg-success/10 text-success border-success/25">
                                正常
                              </Badge>
                              <Badge variant="outline" className="bg-accent text-accent-foreground border-primary/25">
                                {item.method}
                              </Badge>
                              {item.isFree ? (
                                <div className="flex items-center gap-1 text-warning">
                                  <Star className="h-4 w-4 fill-current" />
                                  <span className="text-sm font-medium">免费</span>
                                </div>
                              ) : (
                                <Badge className="border-transparent bg-secondary text-secondary-foreground">
                                  {formatPrice(item.pricing)}
                                </Badge>
                              )}
                            </div>
                            <div>
                              <h3 className="text-lg font-semibold mb-1 group-hover:text-primary transition-colors">
                                {item.name}
                              </h3>
                              <p className="line-clamp-2 text-sm text-muted-foreground [overflow-wrap:anywhere]">
                                {item.description}
                              </p>
                            </div>
                          </div>
                          <div className="flex flex-col items-end gap-2 text-sm text-muted-foreground">
                            <div className="flex items-center gap-1">
                              <Users className="h-3 w-3" />
                              <span>{item.userCount} 人使用</span>
                            </div>
                            <div className="flex items-center gap-1">
                              <Zap className="h-3 w-3" />
                              <span>今日 {item.todayCallCount.toLocaleString()} 次</span>
                            </div>
                            <div className="flex items-center gap-1">
                              <TrendingUp className="h-3 w-3" />
                              <span>累计 {item.totalCallCount.toLocaleString()}</span>
                            </div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </Link>
                ))}
              </div>
            )}
            {!isLoading && <MarketPagination {...pagination} />}
          </main>
        </div>
      </div>
    </>
  );
}
