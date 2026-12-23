import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

interface PaginationProps {
  currentPage: number;
  total: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
}

export function Pagination({
  currentPage,
  total,
  pageSize,
  onPageChange,
  onPageSizeChange,
}: PaginationProps) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const start = Math.max(1, Math.min(currentPage - 2, pages - 4));
  const visible = Array.from({ length: Math.min(pages, 5) }, (_, i) => i + start);
  return (
    <nav aria-label="分页" className="mt-4 flex flex-wrap items-center justify-end gap-1 text-sm">
      {onPageSizeChange && <span className="mr-2 text-muted-foreground">共 {total} 条</span>}
      <Button
        variant="outline"
        size="icon-sm"
        aria-label="上一页"
        disabled={currentPage <= 1}
        onClick={() => onPageChange(currentPage - 1)}
      >
        <ChevronLeft />
      </Button>
      {start > 1 && (
        <Button variant="ghost" size="sm" onClick={() => onPageChange(1)}>
          1
        </Button>
      )}
      {start > 2 && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="向前五页"
          onClick={() => onPageChange(Math.max(1, currentPage - 5))}
        >
          …
        </Button>
      )}
      {visible.map((n) => (
        <Button
          key={n}
          size="sm"
          variant={n === currentPage ? "default" : "ghost"}
          aria-current={n === currentPage ? "page" : undefined}
          onClick={() => onPageChange(n)}
        >
          {n}
        </Button>
      ))}
      {start + 5 < pages && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="向后五页"
          onClick={() => onPageChange(Math.min(pages, currentPage + 5))}
        >
          …
        </Button>
      )}
      {start + 4 < pages && (
        <Button variant="ghost" size="sm" onClick={() => onPageChange(pages)}>
          {pages}
        </Button>
      )}
      <Button
        variant="outline"
        size="icon-sm"
        aria-label="下一页"
        disabled={currentPage >= pages}
        onClick={() => onPageChange(currentPage + 1)}
      >
        <ChevronRight />
      </Button>
      {onPageSizeChange && (
        <NativeSelect
          size="sm"
          aria-label="每页条数"
          value={pageSize}
          onChange={(event) => onPageSizeChange(Number(event.target.value))}
        >
          {[10, 20, 50, 100].map((n) => (
            <NativeSelectOption key={n} value={n}>
              {n} 条/页
            </NativeSelectOption>
          ))}
        </NativeSelect>
      )}
    </nav>
  );
}
