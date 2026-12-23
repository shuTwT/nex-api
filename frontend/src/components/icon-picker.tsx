import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Empty, EmptyHeader, EmptyDescription } from "@/components/ui/empty";
import { ChevronDown, X } from "lucide-react";
import { ICON_REGISTRY, getIcon } from "@/lib/lucide-icons";

interface IconPickerProps {
  value?: string | null;
  onChange?: (value: string) => void;
  disabled?: boolean;
}

export function IconPicker({ value, onChange, disabled }: IconPickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return ICON_REGISTRY;
    return ICON_REGISTRY.filter(
      (entry) => entry.name.toLowerCase().includes(keyword) || entry.keywords.includes(keyword),
    );
  }, [search]);

  const SelectedIcon = getIcon(value);
  const hasValue = !!value && !!ICON_REGISTRY.some((entry) => entry.name === value);

  function close(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) setSearch("");
  }

  return (
    <div className="flex gap-2">
      <Popover open={open} onOpenChange={close}>
        <PopoverTrigger
          render={
            <Button type="button" disabled={disabled} variant="outline" className="flex-1 justify-between" />
          }
        >
          <SelectedIcon />
          {hasValue ? value : "点击选择图标"}
          <ChevronDown />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80 max-w-[90vw]">
          <Input
            type="search"
            placeholder="搜索图标名称或用途，如 zap / 闪电"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="grid max-h-60 grid-cols-7 gap-1 overflow-y-auto">
            {filtered.map(({ name, icon: Icon, keywords }) => (
              <Button
                key={name}
                type="button"
                size="icon"
                variant={value === name ? "secondary" : "ghost"}
                aria-label={name}
                title={name + " · " + keywords}
                onClick={() => {
                  onChange?.(name);
                  close(false);
                }}
              >
                <Icon />
              </Button>
            ))}
          </div>
          {!filtered.length && (
            <Empty>
              <EmptyHeader>
                <EmptyDescription>没有匹配的图标</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </PopoverContent>
      </Popover>
      {hasValue && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="清除图标"
          disabled={disabled}
          onClick={() => onChange?.("")}
        >
          <X />
        </Button>
      )}
    </div>
  );
}
