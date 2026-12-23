import type { ReactNode } from "react";
import { Typography } from "antd";

interface ConsolePageHeaderProps {
  title: string;
  subtitle: string;
  children?: ReactNode;
}

export function ConsolePageHeader({ title, subtitle, children }: ConsolePageHeaderProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <Typography.Title level={1} style={{ margin: 0, fontSize: 24, lineHeight: "32px", fontWeight: 600 }}>
          {title}
        </Typography.Title>
        <Typography.Text type="secondary" style={{ fontSize: 14, lineHeight: "22px" }}>
          {subtitle}
        </Typography.Text>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}
