import { useEffect, useMemo, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router";
import { Layout, Menu } from "antd";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { consoleMenuItems } from "@/config/console-menu";
import { useAuth } from "@/hooks/use-auth";
import { ConsolePageLoading } from "@/components/console-page-loading";
import { Footer } from "@/components/footer";
import { AntdThemeProvider } from "@/providers/antd-theme";

const { Content, Sider } = Layout;

export default function ConsoleLayout() {
  return (
    <AntdThemeProvider>
      <ConsoleShell />
    </AntdThemeProvider>
  );
}

function ConsoleShell() {
  const [collapsed, setCollapsed] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const pathname = location.pathname;
  const { user, isAuthenticated, isLoading } = useAuth();
  const isAdmin = user?.role === "admin";

  useEffect(() => {
    if (isLoading) return;

    if (!isAuthenticated) {
      navigate("/unauthorized", { replace: true });
      return;
    }

    const currentItem = consoleMenuItems.find((item) => item.href === pathname);
    if (currentItem?.adminOnly && !isAdmin) {
      navigate("/forbidden", { replace: true });
    }
  }, [isAuthenticated, isLoading, isAdmin, pathname, navigate]);

  const menuItems = useMemo(
    () => consoleMenuItems
      .filter((item) => !item.adminOnly || isAdmin)
      .map((item) => ({
        key: item.href,
        icon: <item.icon size={18} />,
        label: <Link to={item.href}>{item.name}</Link>,
      })),
    [isAdmin],
  );

  if (isLoading) {
    return <ConsolePageLoading fullHeight />;
  }

  if (!isAuthenticated) return null;

  const currentItem = consoleMenuItems.find((item) => item.href === pathname);
  if (currentItem?.adminOnly && !isAdmin) return null;

  return (
    <Layout className="h-full min-h-0 overflow-hidden">
      <Sider
        breakpoint="lg"
        collapsedWidth={64}
        collapsible
        collapsed={collapsed}
        onCollapse={setCollapsed}
        theme="light"
        trigger={null}
        width={256}
      >
        <div className="flex h-full min-h-0 flex-col">
          <Menu
            mode="inline"
            selectedKeys={[pathname]}
            items={menuItems}
            className="min-h-0 flex-1 overflow-y-auto border-e-0"
          />
          <div className="shrink-0 border-t border-black/10">
            <Menu
              mode="inline"
              selectable={false}
              className="border-e-0"
              onClick={() => setCollapsed((current) => !current)}
              items={[
                {
                  key: "toggle-sidebar",
                  icon: collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />,
                  label: collapsed ? "展开侧边栏" : "收起侧边栏",
                },
              ]}
            />
          </div>
        </div>
      </Sider>
      <Layout className="min-h-0 min-w-0">
        <Content className="console-content flex min-h-0 min-w-0 flex-col overflow-y-auto">
          <div className="flex-1 p-4 md:p-8">
            <Outlet />
          </div>
          <Footer />
        </Content>
      </Layout>
    </Layout>
  );
}
