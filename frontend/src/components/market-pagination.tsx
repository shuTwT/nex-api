import { Button } from "@/components/ui/button";

interface Props {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}

export function MarketPagination({ page, totalPages, onChange }: Props) {
  if (totalPages <= 1) return null;
  function goTo(next: number) {
    onChange(next);
    document.getElementById("market-results")?.scrollIntoView({ block: "start" });
  }
  return (
    <nav aria-label="市场分页" className="flex items-center justify-center gap-4 py-4">
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => goTo(page - 1)}>上一页</Button>
      <span aria-live="polite" className="text-sm text-muted-foreground">第 {page} / {totalPages} 页</span>
      <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => goTo(page + 1)}>下一页</Button>
    </nav>
  );
}
