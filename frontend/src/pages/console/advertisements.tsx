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

import { ExternalLink, Eye, Image as ImageIcon, Megaphone, Plus, Power, Search } from "lucide-react";
import { ConsolePageHeader } from "@/components/console-page-header";
import { api, responseData, isOk, pageData } from "@/lib/api";
import { AdvertisementForm } from "@/components/advertisement-form";
import { DeleteAdvertisementDialog } from "@/components/delete-advertisement-dialog";
import { AdPositionLabels, AdPosition, AdPositionOptions } from "@/types/ad-position";

interface Advertisement {
  id: string;
  image: string;
  imageWidth: number;
  imageHeight: number;
  link: string;
  title: string;
  position: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}
interface AdvertisementStats {
  totalAds: number;
  activeAds: number;
  inactiveAds: number;
  positionStats: Array<{ position: string; _count: number }>;
}
interface PaginationInfo {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export default function AdvertisementsPage() {
  const [advertisements, setAdvertisements] = useState<Advertisement[]>([]);
  const [stats, setStats] = useState<AdvertisementStats | null>(null);
  const [pagination, setPagination] = useState<PaginationInfo | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [positionFilter, setPositionFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [appliedPosition, setAppliedPosition] = useState("all");
  const [appliedStatus, setAppliedStatus] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [isLoading, setIsLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingAd, setEditingAd] = useState<Advertisement | null>(null);
  const [deletingAd, setDeletingAd] = useState<Advertisement | null>(null);
  const [, startTransition] = useTransition();

  const loadAdvertisements = useCallback(async () => {
    setIsLoading(true);
    const query: Record<string, string | number | boolean> = { page: currentPage, limit: pageSize };
    if (appliedSearch) query.search = appliedSearch;
    if (appliedPosition !== "all") query.position = appliedPosition;
    if (appliedStatus !== "all") query.isActive = appliedStatus === "active";
    const result = await api.advertisements_route_get(query);
    if (isOk(result)) {
      const page = pageData<Advertisement>(result);
      if (page) {
        setAdvertisements(page.list);
        setPagination(page);
      }
    }
    setIsLoading(false);
  }, [appliedPosition, appliedSearch, appliedStatus, currentPage, pageSize]);
  useEffect(() => {
    void loadAdvertisements();
  }, [loadAdvertisements]);

  const loadStats = useCallback(async () => {
    const data = responseData<AdvertisementStats>(await api.advertisements_stats_route_get());
    if (data) setStats(data);
  }, []);
  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  function refresh() {
    startTransition(() => {
      void loadAdvertisements();
      void loadStats();
    });
  }
  function handleAddAdvertisement() {
    setEditingAd(null);
    setShowForm(true);
  }
  function handleQuery() {
    setAppliedSearch(searchInput);
    setAppliedPosition(positionFilter);
    setAppliedStatus(statusFilter);
    setCurrentPage(1);
  }
  function handleReset() {
    setSearchInput("");
    setPositionFilter("all");
    setStatusFilter("all");
    setAppliedSearch("");
    setAppliedPosition("all");
    setAppliedStatus("all");
    setCurrentPage(1);
  }
  function getPositionLabel(position: string) {
    return AdPositionLabels[position as AdPosition] || position;
  }
  async function handleToggleStatus(ad: Advertisement) {
    const result = await api.advertisements_id_toggle_route_put({ id: ad.id });
    if (isOk(result)) refresh();
  }

  const statsCards = [
    { title: "总广告数", value: stats?.totalAds || 0, icon: <Megaphone size={20} />, color: "#1677ff" },
    { title: "已启用", value: stats?.activeAds || 0, icon: <Power size={20} />, color: "#52c41a" },
    { title: "已禁用", value: stats?.inactiveAds || 0, icon: <Power size={20} />, color: "#8c8c8c" },
    {
      title: "广告位类型",
      value: stats?.positionStats.length || 0,
      icon: <Eye size={20} />,
      color: "#722ed1",
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <ConsolePageHeader title="广告位管理" subtitle="管理网站广告位和广告内容">
        <Button onClick={handleAddAdvertisement}>
          <Plus />
          添加广告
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
              placeholder={"搜索广告标题..."}
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              type="search"
              className="max-w-full sm:w-64"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) handleQuery();
              }}
            />
            <NativeSelect
              aria-label="广告位"
              className="w-[160px]"
              value={positionFilter}
              onChange={(e) => setPositionFilter(e.target.value)}
            >
              {[
                { value: "all", label: "全部广告位" },
                ...AdPositionOptions.map((option) => ({ value: option.value, label: option.label })),
              ].map(({ value, label }) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <NativeSelect
              aria-label="状态"
              className="w-[120px]"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              {[
                { value: "all", label: "全部" },
                { value: "active", label: "已启用" },
                { value: "inactive", label: "已禁用" },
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
          <CardTitle>广告列表</CardTitle>
        </CardHeader>
        <CardContent className="min-w-0">
          <Table aria-busy={isLoading} className="min-w-[1000px] ">
            <TableHeader>
              <TableRow>
                <TableHead>广告信息</TableHead>
                <TableHead>广告位</TableHead>
                <TableHead>图片尺寸</TableHead>
                <TableHead>状态</TableHead>
                <TableHead>创建时间</TableHead>
                <TableHead className="w-[180px]">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-28">
                    <Spinner className="mx-auto" aria-label="加载中" />
                  </TableCell>
                </TableRow>
              ) : !advertisements.length ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-28 text-center text-muted-foreground">
                    <div className="flex flex-col items-center gap-3">
                      <ImageIcon size={40} color="#bfbfbf" />
                      <span className="text-muted-foreground">没有找到广告</span>
                      <Button onClick={handleAddAdvertisement}>
                        <Plus />
                        添加广告
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                advertisements.map((ad) => (
                  <TableRow key={ad.id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <img
                          width={96}
                          height={64}
                          className="h-16 w-24 rounded object-cover"
                          src={ad.image}
                          alt={ad.title}
                        />
                        <div className="flex flex-col gap-0.5">
                          <strong>{ad.title}</strong>
                          <a href={ad.link} target={"_blank"} className="text-primary hover:underline">
                            <ExternalLink size={12} style={{ display: "inline", marginRight: 4 }} />
                            查看链接
                          </a>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={"default"}>{getPositionLabel(ad.position)}</Badge>
                    </TableCell>
                    <TableCell>{`${ad.imageWidth} × ${ad.imageHeight}`}</TableCell>
                    <TableCell>
                      <Badge variant={ad.isActive ? "default" : "outline"}>
                        {ad.isActive ? "已启用" : "已禁用"}
                      </Badge>
                    </TableCell>
                    <TableCell>{new Date(ad.createdAt).toLocaleDateString("zh-CN")}</TableCell>
                    <TableCell className="w-[180px]">
                      <div className="flex items-center">
                        <Button
                          onClick={() => {
                            setEditingAd(ad);
                            setShowForm(true);
                          }}
                          variant="link"
                          size="sm"
                        >
                          编辑
                        </Button>
                        <Button onClick={() => void handleToggleStatus(ad)} variant="link" size="sm">
                          {ad.isActive ? "禁用" : "启用"}
                        </Button>
                        <Button onClick={() => setDeletingAd(ad)} variant="destructive" size="sm">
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
            onPageChange={setCurrentPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setCurrentPage(1);
            }}
          />
        </CardContent>
      </Card>
      <Dialog
        open={showForm}
        onOpenChange={(open) => {
          if (!open) setShowForm(false);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[640px]">
          <DialogHeader>
            <DialogTitle className="pr-6">{editingAd ? "编辑广告" : "添加广告"}</DialogTitle>
          </DialogHeader>
          <AdvertisementForm
            advertisement={editingAd || undefined}
            onSuccess={() => {
              setShowForm(false);
              setEditingAd(null);
              refresh();
            }}
            formId="advertisement-form"
          />
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>取消</DialogClose>
            <Button type="submit" form="advertisement-form">
              {editingAd ? "保存" : "创建"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {deletingAd && (
        <DeleteAdvertisementDialog
          open
          onOpenChange={(open) => !open && setDeletingAd(null)}
          advertisementId={deletingAd.id}
          advertisementTitle={deletingAd.title}
          onSuccess={refresh}
        />
      )}
    </div>
  );
}
