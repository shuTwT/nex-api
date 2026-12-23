import { useState } from "react";
import { Link, useLocation, Outlet } from "react-router";
import { Button } from "@/components/ui/button";
import { Zap, LogOut } from "lucide-react";
import { AuthModal } from "@/components/auth-modal";
import { useAuth } from "@/hooks/use-auth";
import { ThemeToggle } from "@/components/theme-toggle";
import { Footer } from "@/components/footer";

export function PublicLayout() {
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const location = useLocation();
  const pathname = location.pathname;
  const isConsole = pathname === "/console" || pathname.startsWith("/console/");
  const isReference = pathname === "/api-detail";
  const { user, isAuthenticated, logout } = useAuth();

  const isActive = (path: string) => {
    if (path === "/console") {
      return isConsole;
    }
    return pathname === path || (isReference && path === "/api-market");
  };

  const handleLogout = async () => {
    await logout();
  };

  return (
    <div className={isConsole ? "flex h-dvh flex-col" : "flex min-h-screen flex-col"}>
      {/* Header */}
      <header className="sticky top-0 z-50 w-full shrink-0 border-b bg-background/95 backdrop-blur">
        <div className="container mx-auto flex h-14 items-center justify-between gap-1 px-2 sm:px-4 md:px-6">
          <Link to="/" aria-label="NexApi 首页" className="flex shrink-0 items-center gap-2 lg:flex-1">
            <div className="h-8 w-8 rounded-lg bg-blue-600 flex items-center justify-center">
              <Zap className="h-5 w-5 text-white" />
            </div>
            <span className="hidden text-lg font-semibold lg:inline">NexApi 聚合管理系统</span>
          </Link>
          <nav className="flex items-center gap-2 whitespace-nowrap min-[365px]:gap-3 sm:gap-6">
            <Link
              to="/"
              className={`text-sm font-medium transition-colors ${
                isActive("/") ? "text-primary" : "hover:text-primary"
              }`}
            >
              首页
            </Link>
            <Link
              to="/api-market"
              className={`text-sm font-medium transition-colors ${
                isActive("/api-market") ? "text-primary" : "hover:text-primary"
              }`}
            >
              API 市场
            </Link>
            <Link
              to="/pricing"
              className={`text-sm font-medium transition-colors ${
                isActive("/pricing") ? "text-primary" : "hover:text-primary"
              }`}
            >
              定价
            </Link>
            <Link
              to="/console"
              className={`text-sm font-medium transition-colors ${
                isActive("/console") ? "text-primary" : "hover:text-primary"
              }`}
            >
              控制台
            </Link>
          </nav>
          <div className="flex shrink-0 items-center justify-end sm:gap-4 lg:flex-1">
            <ThemeToggle />
            {isAuthenticated && user ? (
              <>
                <div className="hidden items-center gap-2 sm:flex">
                  <div className="h-8 w-8 rounded-full bg-gradient-to-br from-blue-500 to-cyan-500 flex items-center justify-center">
                    <span className="text-white text-sm font-medium">
                      {user.username.charAt(0).toUpperCase()}
                    </span>
                  </div>
                  <span className="hidden max-w-24 truncate text-sm font-medium xl:inline">
                    {user.username}
                  </span>
                </div>
                <Button variant="ghost" size="sm" onClick={handleLogout} className="cursor-pointer max-sm:px-1.5">
                  <LogOut className="hidden size-4 sm:inline" />
                  退出
                </Button>
              </>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setAuthModalOpen(true)}
                className="cursor-pointer max-sm:px-1.5"
              >
                登录
              </Button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="min-h-0 flex-1">
        <Outlet />
        {!isConsole && <Footer />}
      </main>

      {/* Auth Modal */}
      <AuthModal open={authModalOpen} onOpenChange={setAuthModalOpen} />
    </div>
  );
}
