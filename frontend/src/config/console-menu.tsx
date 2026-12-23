import {
  LayoutDashboard,
  Crown,
  Settings,
  BarChart3,
  FileText,
  Users,
  Key,
  Sliders,
  User,
  Wallet,
  Ticket as TicketIcon,
  CreditCard,
  Megaphone,
  Ticket,
  CalendarClock,
  type LucideIcon,
} from "lucide-react";

export interface MenuItem {
  name: string;
  icon: LucideIcon;
  href: string;
  adminOnly: boolean;
}

export const consoleMenuItems: MenuItem[] = [
  {
    name: "概览",
    icon: LayoutDashboard,
    href: "/console",
    adminOnly: false,
  },
  {
    name: "个人中心",
    icon: User,
    href: "/console/personal",
    adminOnly: false,
  },
  {
    name: "工单中心",
    icon: TicketIcon,
    href: "/console/tickets",
    adminOnly: false,
  },
  {
    name: "钱包",
    icon: Wallet,
    href: "/console/wallet",
    adminOnly: false,
  },
  {
    name: "我的会员",
    icon: Crown,
    href: "/console/membership",
    adminOnly: false,
  },
  {
    name: "令牌管理",
    icon: Key,
    href: "/console/tokens",
    adminOnly: false,
  },
  {
    name: "HTTP 接口管理",
    icon: Settings,
    href: "/console/api-management",
    adminOnly: true,
  },
  {
    name: "订阅计划",
    icon: CreditCard,
    href: "/console/subscription-plans",
    adminOnly: true,
  },
  {
    name: "兑换码管理",
    icon: Ticket,
    href: "/console/redemption-codes",
    adminOnly: true,
  },
  {
    name: "广告位管理",
    icon: Megaphone,
    href: "/console/advertisements",
    adminOnly: true,
  },
  {
    name: "定时任务管理",
    icon: CalendarClock,
    href: "/console/scheduled-jobs",
    adminOnly: true,
  },
  {
    name: "用量统计",
    icon: BarChart3,
    href: "/console/usage",
    adminOnly: false,
  },
  {
    name: "审计日志",
    icon: FileText,
    href: "/console/audit-logs",
    adminOnly: true,
  },
  {
    name: "用户管理",
    icon: Users,
    href: "/console/users",
    adminOnly: true,
  },
  {
    name: "系统设置",
    icon: Sliders,
    href: "/console/settings",
    adminOnly: true,
  },
];
