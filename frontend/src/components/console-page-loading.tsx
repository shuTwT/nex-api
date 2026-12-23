import { Spinner } from "@/components/ui/spinner";
import { cn } from "cn";
export function ConsolePageLoading({ fullHeight = false }: { fullHeight?: boolean }) {
  return (
    <div className={cn("flex items-center justify-center", fullHeight ? "h-full" : "min-h-80")}>
      <Spinner className="size-6" aria-label="加载中" />
    </div>
  );
}
