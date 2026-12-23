import type { ReactNode } from "react";

interface ConsolePageHeaderProps {
  title: string;
  subtitle: string;
  children?: ReactNode;
}

export function ConsolePageHeader({ title, subtitle, children }: ConsolePageHeaderProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{subtitle}</p>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}
