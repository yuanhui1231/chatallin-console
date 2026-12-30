import { useEffect, useState } from "react";
import {
  Presentation,
  Contact,
  KeySquare,
  ScrollText,
  Server,
  ShieldCheck,
  Tags,
  UsersRound,
  Receipt,
  Gauge,
  SlidersHorizontal,
  BookOpenCheck,
  Activity,
  ArrowLeftRight,
  Boxes,
  ChartColumn,
  FileClock,
  House,
  KeyRound,
  Box,
  Settings2,
  Users,
  Wallet,
} from "lucide-react";

export const pages = {
  "presentation-templates": { label: "PPT 模板与案例", icon: Presentation, keywords: ["模板库", "演示文稿", "幻灯片", "PowerPoint", "上架"] },
  groups: { label: "用户分组", icon: UsersRound, keywords: ["成员", "批量"] },
  roles: { label: "角色与权限", icon: ShieldCheck, keywords: ["授权", "权限", "管理员"] },
  providers: { label: "供应商", icon: Server, keywords: ["渠道", "连接", "服务地址"] },
  prices: { label: "模型价格", icon: Tags, keywords: ["价格库", "倍率", "定价"] },
  "user-usage": { label: "用户用量", icon: Contact, keywords: ["用户排行", "个人用量"] },
  "model-usage": { label: "模型用量", icon: Boxes, keywords: ["模型排行", "缓存命中"] },
  "key-usage": { label: "密钥用量", icon: KeySquare, keywords: ["路由成本", "API Key"] },
  expenses: { label: "消费明细", icon: Receipt, keywords: ["调用明细", "消费", "余额流水"] },
  quotas: { label: "用户额度", icon: Gauge, keywords: ["余额", "调账", "账户额度"] },
  policies: { label: "限额策略", icon: SlidersHorizontal, keywords: ["并发", "批量", "分组额度"] },
  requests: { label: "请求记录", icon: ScrollText, keywords: ["Request", "Attempt", "错误", "日志"] },
  logs: { label: "操作日志", icon: BookOpenCheck, keywords: ["审计", "管理员操作"] },
  settings: { label: "系统设置", icon: Settings2, keywords: ["默认值", "公告", "分页"] },
  dashboard: { label: "仪表板", icon: House, keywords: ["首页", "概览"] },
  "my-models": { label: "我的模型", icon: Box, keywords: ["聊天模型", "思考强度", "工作台模型"] },
  models: { label: "模型管理", icon: Boxes, keywords: ["模型与绑定", "逻辑模型", "多 Key 路由"] },
  keys: { label: "API 密钥", icon: KeyRound, keywords: ["供应商", "API Key", "多 Key 路由"] },
  status: { label: "路由状态", icon: Activity, keywords: ["最近请求", "尝试记录"] },
  unknown: { label: "待核销", icon: FileClock, keywords: ["结果未知", "核销请求"] },
  migration: { label: "模型迁移", icon: ArrowLeftRight, keywords: ["旧模型迁移", "回滚预检"] },
  legacy: { label: "旧版模型配置", icon: Settings2, keywords: ["旧目录"] },
  usage: {
    label: "支出与用量",
    icon: ChartColumn,
    keywords: ["Token", "成本", "费用", "全平台", "用量排行", "模型排行", "导出"],
  },
  billing: { label: "成本与额度", icon: Wallet, keywords: ["余额", "扣费", "限额", "价格", "账单", "流水"] },
  users: { label: "用户", icon: Users, keywords: ["账户", "成员", "用户管理", "角色", "重置密码"] },
} as const;
export type Page = keyof typeof pages;
export const navSections: { title: string; icon: typeof Users; items: Page[] }[] = [
  { title: "用户管理", icon: Users, items: ["users", "groups", "roles"] },
  { title: "模型管理", icon: Boxes, items: ["models", "providers", "keys", "prices", "migration"] },
  { title: "用量与费用", icon: ChartColumn, items: ["usage", "user-usage", "model-usage", "key-usage", "expenses"] },
  { title: "额度管理", icon: Wallet, items: ["quotas", "policies"] },
  { title: "运行监控", icon: Activity, items: ["status", "requests", "unknown"] },
  { title: "系统管理", icon: Settings2, items: ["presentation-templates", "logs", "settings"] },
];
export const navLabel = (id: Page) =>
  id === "users" ? "用户列表" : id === "models" ? "模型列表" : id === "usage" ? "用量概览" : pages[id].label;
export type RoutingSection = Extract<Page, "providers" | "models" | "keys" | "status" | "unknown" | "migration">;

function readPage(): Page {
  const hash = window.location.hash.slice(1);
  return Object.hasOwn(pages, hash) ? (hash as Page) : "dashboard";
}

export function useConsoleNavigation() {
  const [page, setPage] = useState(readPage);
  const [createModel, setCreateModel] = useState(false);

  useEffect(() => {
    const syncPage = () => {
      setPage(readPage());
      setCreateModel(false);
    };
    window.addEventListener("hashchange", syncPage);
    window.addEventListener("popstate", syncPage);
    return () => {
      window.removeEventListener("hashchange", syncPage);
      window.removeEventListener("popstate", syncPage);
    };
  }, []);
  useEffect(() => {
    document.documentElement.scrollTop = 0;
  }, [page]);

  function navigate(target: Page, add = false) {
    if (target !== page) {
      window.history.pushState(null, "", "#" + target);
      setPage(target);
    }
    // Drafts and actions never enter the URL or the browser's history.
    setCreateModel(add && target === "models");
  }
  return { page, navigate, createModel };
}
