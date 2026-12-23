import { ConfigProvider, theme } from "antd";
import zhCN from "antd/locale/zh_CN";
import { useTheme } from "@/providers/theme";
import { useEffect, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { consoleMenuItems } from "@/config/console-menu";
import { useAuth } from "@/hooks/use-auth";
import { ConsolePageLoading } from "@/components/console-page-loading";
import { Footer } from "@/components/footer";

export default function ConsoleLayout() {
  const [collapsed, setCollapsed] = useState(() => window.matchMedia("(max-width: 991px)").matches);
  const { pathname } = useLocation();
  const { resolvedTheme } = useTheme();
  const navigate = useNavigate();
  const { user, isAuthenticated, isLoading } = useAuth();
  const isAdmin = user?.role === "admin";
  const forbidden = !isAdmin && consoleMenuItems.some((item) => item.href === pathname && item.adminOnly);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 991px)");
    const update = () => setCollapsed(mq.matches);
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated) navigate("/unauthorized", { replace: true });
    else if (forbidden) navigate("/forbidden", { replace: true });
  }, [isAuthenticated, isLoading, forbidden, navigate]);
  if (isLoading) return <ConsolePageLoading fullHeight />;
  if (!isAuthenticated || forbidden) return null;
  return (
    <TooltipProvider>
      <div className="relative flex h-full min-h-0 overflow-hidden">
        <aside
          className={cn(
            "flex min-h-0 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground",
            collapsed ? "w-16" : "w-64 max-md:absolute max-md:inset-y-0 max-md:z-10 max-md:shadow-xl",
          )}
        >
          <nav aria-label="控制台" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-2">
            {consoleMenuItems
              .filter((item) => !item.adminOnly || isAdmin)
              .map(({ href, name, icon: Icon }) => {
                const active = pathname === href;
                const link = (
                  <Button
                    key={href}
                    nativeButton={false}
                    render={
                      <Link
                        to={href}
                        aria-current={active ? "page" : undefined}
                        aria-label={name}
                        onClick={() => {
                          if (window.matchMedia("(max-width: 767px)").matches) setCollapsed(true);
                        }}
                      />
                    }
                    variant={active ? "secondary" : "ghost"}
                    size="lg"
                    className={cn("shrink-0", !collapsed && "justify-start")}
                  >
                    <Icon />
                    {!collapsed && name}
                  </Button>
                );
                return collapsed ? (
                  <Tooltip key={href}>
                    <TooltipTrigger render={link} />
                    <TooltipContent side="right">{name}</TooltipContent>
                  </Tooltip>
                ) : (
                  link
                );
              })}
          </nav>
          <div className="border-t p-2">
            <Button
              variant="ghost"
              className="w-full"
              aria-label={collapsed ? "展开侧边栏" : "收起侧边栏"}
              aria-expanded={!collapsed}
              onClick={() => setCollapsed((v) => !v)}
            >
              {collapsed ? (
                <PanelLeftOpen />
              ) : (
                <>
                  <PanelLeftClose />
                  收起侧边栏
                </>
              )}
            </Button>
          </div>
        </aside>
        {!collapsed && (
          <button
            aria-label="关闭侧边栏"
            className="absolute inset-0 bg-foreground/10 md:hidden"
            onClick={() => setCollapsed(true)}
          />
        )}
        <div className="console-content flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
          <div className="min-w-0 flex-1 p-4 md:p-8">
            <ConfigProvider
              locale={zhCN}
              theme={{ algorithm: resolvedTheme === "dark" ? theme.darkAlgorithm : theme.defaultAlgorithm }}
            >
              <Outlet />
            </ConfigProvider>
          </div>
          <Footer />
        </div>
      </div>
    </TooltipProvider>
  );
}
