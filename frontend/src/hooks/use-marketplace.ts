import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { api, pageData, responseData, type PageData } from "@/lib/api";

export interface MarketFilter {
  id: string;
  name: string;
  count: number;
}

interface Query {
  page: number;
  sort: "popular" | "calls";
  category: string;
  search: string;
}

export function useMarketplace<Item, Stats>() {
  const [params] = useSearchParams();
  const [searchQuery, setSearchQuery] = useState(params.get("q") ?? "");
  const [query, setQuery] = useState<Query>({
    page: 1, sort: "popular", category: "", search: searchQuery.trim(),
  });
  const [stats, setStats] = useState<Stats | null>(null);
  const [result, setResult] = useState<PageData<Item> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(false);

  function filter(changes: Partial<Omit<Query, "page">>) {
    setQuery(current => ({ ...current, ...changes, page: 1 }));
  }

  useEffect(() => {
    if (searchQuery.trim() === query.search) return;
    const timer = window.setTimeout(() => filter({ search: searchQuery.trim() }), 300);
    return () => window.clearTimeout(timer);
  }, [searchQuery, query.search]);

  useEffect(() => {
    let active = true;
    api.marketplace_stats_route_get().then(res => {
      if (active) setStats(responseData<Stats>(res));
    }).catch(() => { if (active) setStats(null); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setError(false);
    api.marketplace_apis_route_get({ ...query, limit: 12 }).then(res => {
      if (!active) return;
      const data = pageData<Item>(res);
      if (!data) throw new Error(res.msg);
      if (query.page > Math.max(1, data.totalPages)) {
        setQuery({ ...query, page: Math.max(1, data.totalPages) });
        return;
      }
      setResult(data);
    }).catch(() => {
      if (active) { setResult(null); setError(true); }
    }).finally(() => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, [query]);

  return {
    stats, isLoading, error, searchQuery, setSearchQuery,
    submitSearch: () => filter({ search: searchQuery.trim() }),
    selectedCategory: query.category, setSelectedCategory: (category: string) => filter({ category }),
    sortBy: query.sort, setSortBy: (sort: Query["sort"]) => filter({ sort }),
    items: result?.list ?? [], total: result?.total ?? 0,
    pagination: {
      page: result?.page ?? 1, totalPages: result?.totalPages ?? 0,
      onChange: (page: number) => setQuery(current => ({ ...current, page })),
    },
  };
}
