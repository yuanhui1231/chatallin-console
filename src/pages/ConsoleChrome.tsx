import { useEffect, useState, type ReactNode } from "react";
import { BookOpen, Building2, ChevronDown, LogOut, Menu, Moon, PanelsTopLeft, RefreshCw, Search, Sun } from "lucide-react";
import {
  Button,
  Command,
  CommandGroup,
  CommandItem,
  ConsoleNavGroup,
  ConsoleNavItem,
  ConsoleNavLink,
  ConsoleSearchButton,
  ConsoleShell,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
} from "../components/ui";
import type { Theme } from "../theme";
import { navSections, navLabel, pages, type Page } from "./console-navigation";

import { requiresRouting } from "./routing-catalog";

// Only the workbench opens on a different origin. All console APIs stay local.
function workbenchLink() {
  const raw = document.querySelector<HTMLMetaElement>('meta[name="chatallin-workbench-url"]')?.content;
  if (!raw) return;
  try {
    const url = new URL(raw);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) return;
    return url;
  } catch {
    return;
  }
}

export function Brand() {
  return (
    <span className="brand">
      <img src="/console.svg" width="20" height="20" alt="" />
      <span>
        ChatAllIn <b>Console</b>
      </span>
    </span>
  );
}

export function ThemeToggle({ theme, toggle }: { theme: Theme; toggle: () => void }) {
  return (
    <IconButton variant="ghost" label={theme === "dark" ? "切换为浅色主题" : "切换为深色主题"} onClick={toggle}>
      {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
    </IconButton>
  );
}

type Props = {
  page: Page;
  name: string;
  email: string;
  theme: Theme;
  toggleTheme: () => void;
  logout: () => void;
  routed: boolean;
  expandedMenu?: boolean;
  canManage: boolean;
  navigate: (page: Page) => void;
  refresh?: () => void;
  refreshing: boolean;
  dialogOpen: boolean;
  children: ReactNode;
};

export function ConsoleChrome({
  page,
  name,
  email,
  theme,
  toggleTheme,
  logout,
  routed,
  expandedMenu,
  canManage,
  navigate,
  refresh,
  refreshing,
  dialogOpen,
  children,
}: Props) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  function go(id: Page) {
    setSearchOpen(false);
    setMenuOpen(false);
    navigate(id);
  }
  const workbench = workbenchLink()?.href ?? "http://127.0.0.1:2026/";
  const selected =
    page === "legacy"
      ? "migration"
      : page === "billing"
        ? "key-usage"
        : page === "unknown" && !expandedMenu
          ? "status"
          : page;
  const activeGroup = navSections.find((section) => section.items.includes(selected))?.title;
  const [opened, setOpened] = useState<string[]>(activeGroup ? [activeGroup] : ["用户管理", "模型管理"]);
  useEffect(() => {
    if (activeGroup) setOpened((old) => (old.includes(activeGroup) ? old : [...old, activeGroup]));
  }, [page, activeGroup]);
  const models: Page[] = routed ? ["models", "keys", "status", "migration"] : ["models"];
  const organization: Page[] = routed ? ["usage", "billing", "users", "presentation-templates"] : ["usage", "users", "presentation-templates"];
  function item(id: Page) {
    const { label, icon: Icon } = pages[id];
    return (
      <ConsoleNavItem key={id} icon={<Icon size={19} strokeWidth={1.7} />} current={selected === id} onClick={() => go(id)}>
        {expandedMenu ? navLabel(id) : label}
      </ConsoleNavItem>
    );
  }
  function command(id: Page) {
    const { label, icon: Icon, keywords } = pages[id];
    return (
      <CommandItem
        key={id}
        value={id}
        keywords={[label, navLabel(id), ...keywords]}
        icon={<Icon size={16} />}
        onSelect={() => go(id)}
      >
        {expandedMenu ? navLabel(id) : label}
      </CommandItem>
    );
  }
  const navigation = (
    <>
      {canManage && (
        <>
          {item("dashboard")}
          {expandedMenu ? (
            navSections.map(({ title, icon: Icon, items }) => {
              const open = opened.includes(title);
              return (
                <div key={title} className="mt-1">
                  <ConsoleNavItem
                    aria-expanded={open}
                    icon={<Icon size={19} strokeWidth={1.7} />}
                    onClick={() => setOpened((old) => (open ? old.filter((t) => t !== title) : [...old, title]))}
                  >
                    <span className="flex items-center justify-between">
                      {title}
                      <ChevronDown aria-hidden size={15} className={open ? "text-secondary" : "-rotate-90 text-secondary"} />
                    </span>
                  </ConsoleNavItem>
                  {open && (
                    <div className="ml-4 border-0 border-l border-solid border-[color:var(--border-default)] pl-2">
                      {items.map(item)}
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <>
              <ConsoleNavGroup title={routed ? "模型与路由" : "开发"}>{models.map(item)}</ConsoleNavGroup>
              <ConsoleNavGroup title="组织">{organization.map(item)}</ConsoleNavGroup>
            </>
          )}
        </>
      )}
      <ConsoleNavGroup title="工作区">
        {item("my-models")}
        <ConsoleNavLink
          href={workbench}
          target="_blank"
          rel="noreferrer"
          icon={<PanelsTopLeft size={19} strokeWidth={1.7} />}
        >
          打开工作台
        </ConsoleNavLink>
      </ConsoleNavGroup>
    </>
  );
  const account = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={"账户菜单，" + name}
          className="flex w-full min-w-0 items-center gap-2.5 rounded-lg border-0 bg-transparent px-2 py-1.5 text-left hover:bg-ghost-hover data-[state=open]:bg-selected"
        >
          <span className="grid size-[34px] shrink-0 place-items-center rounded-lg bg-secondary-fill">
            <Building2 size={18} strokeWidth={1.7} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm leading-5 font-medium">{name}</span>
            <span className="block text-xs leading-[17px] text-secondary">{canManage ? "管理员" : "成员 · 只读"}</span>
          </span>
          <ChevronDown size={16} aria-hidden="true" className="text-secondary" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="start"
        className="w-[var(--radix-dropdown-menu-trigger-width)]"
        aria-label="账户"
      >
        <div className="px-2.5 py-2 text-[13px] text-secondary [overflow-wrap:anywhere]">{email}</div>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={toggleTheme} className="cursor-pointer !justify-start">
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          {theme === "dark" ? "切换到浅色" : "切换到深色"}
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => {
            setMenuOpen(false);
            logout();
          }}
          className="cursor-pointer !justify-start"
        >
          <LogOut size={16} />
          退出登录
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const actions = (
    <>
      <div className="hidden lg:block">
        <Button asChild variant="ghost" size="sm">
          <a href="https://github.com/bytedance/deer-flow" target="_blank" rel="noreferrer">
            <BookOpen size={16} />
            文档
          </a>
        </Button>
      </div>
      {canManage && (
        <IconButton className="md:hidden" variant="ghost" label="搜索" onClick={() => setSearchOpen(true)}>
          <Search size={18} />
        </IconButton>
      )}
      <ThemeToggle theme={theme} toggle={toggleTheme} />
      {refresh && (
        <IconButton variant="ghost" onClick={refresh} label="刷新数据" loading={refreshing}>
          <RefreshCw size={16} />
        </IconButton>
      )}
      <IconButton
        className="md:hidden"
        variant="ghost"
        tooltipOnFocus={false}
        label="打开导航"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen(true)}
      >
        <Menu size={20} />
      </IconButton>
    </>
  );
  return (
    <>
      <ConsoleShell
        brand={
          <button
            type="button"
            aria-label={canManage ? "返回仪表板" : "返回我的模型"}
            onClick={() => go(canManage ? "dashboard" : "my-models")}
            className="rounded border-0 bg-transparent p-0"
          >
            <Brand />
          </button>
        }
        search={canManage && <ConsoleSearchButton onClick={() => setSearchOpen(true)} />}
        actions={actions}
        navigation={navigation}
        account={account}
        menuOpen={menuOpen}
        onMenuOpenChange={setMenuOpen}
      >
        {children}
      </ConsoleShell>
      {canManage && (
        <Command
          open={searchOpen}
          onOpenChange={setSearchOpen}
          label="搜索 Console"
          placeholder="搜索管理页面…"
          shortcut={!dialogOpen && !menuOpen}
        >
          <CommandGroup heading="页面">
            {command("dashboard")}
            {!expandedMenu && models.map(command)}
            {routed && !expandedMenu && command("unknown")}
            {command("my-models")}
          </CommandGroup>
          {expandedMenu &&
            navSections.map((section) => (
              <CommandGroup key={section.title} heading={section.title}>
                {section.items.map(command)}
              </CommandGroup>
            ))}
          <CommandGroup heading="组织">
            {expandedMenu ? command("billing") : organization.map(command)}
            {routed && !requiresRouting() && command("legacy")}
          </CommandGroup>
        </Command>
      )}
    </>
  );
}
