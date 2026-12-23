import { Shortcut } from "./feedback";
import { useEffect, useRef, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from "react";
import { Slot } from "radix-ui";
import { ArrowUpRight, ChevronRight, Search } from "lucide-react";
import { Dialog, DialogContent } from "./overlays";
import { cx } from "./utils";

export function ConsoleShell({
  brand,
  search,
  actions,
  navigation,
  account,
  menuOpen,
  onMenuOpenChange,
  children,
}: {
  brand: ReactNode;
  search: ReactNode;
  actions: ReactNode;
  navigation: ReactNode;
  account: ReactNode;
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  const returnFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!menuOpen || typeof window.matchMedia !== "function") return;
    const desktop = window.matchMedia("(min-width: 768px)");
    const closeOnDesktop = () => {
      if (desktop.matches) onMenuOpenChange(false);
    };
    closeOnDesktop();
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, [menuOpen, onMenuOpenChange]);
  const rail = (
    <>
      <nav aria-label="主导航" className="min-h-0 flex-1 overflow-y-auto p-2">
        {navigation}
      </nav>
      <div className="border-0 border-t border-solid border-[color:var(--border-default)] p-2">{account}</div>
    </>
  );
  return (
    <div className="grid min-h-dvh grid-cols-1 grid-rows-[3rem_minmax(calc(100dvh-3rem),auto)] bg-[var(--console-page-bg)] text-[color:var(--foreground)] md:grid-cols-[16rem_minmax(0,1fr)]">
      <header className="sticky top-0 z-20 col-span-full flex h-12 items-center gap-2 border-0 border-b border-solid border-[color:var(--border-default)] bg-[var(--console-chrome-bg)] px-3">
        <div className="flex min-w-0 flex-1 items-center">{brand}</div>
        {search && <div className="hidden w-[min(36vw,448px)] min-w-0 md:block">{search}</div>}
        <div className="flex shrink-0 items-center justify-end gap-0.5 sm:gap-2 md:flex-1">{actions}</div>
      </header>
      <aside className="sticky top-12 z-10 col-start-1 row-start-2 hidden h-[calc(100dvh-3rem)] min-h-0 w-64 flex-col self-start border-0 border-r border-solid border-[color:var(--border-default)] bg-[var(--console-chrome-bg)] md:flex">
        {rail}
      </aside>
      <Dialog open={menuOpen} onOpenChange={onMenuOpenChange}>
        <DialogContent
          title="导航"
          onOpenAutoFocus={() => {
            returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          }}
          onCloseAutoFocus={(event) => {
            if (returnFocus.current?.isConnected) {
              event.preventDefault();
              returnFocus.current.focus();
            }
          }}
          className="!top-0 !left-0 !h-[100dvh] !max-h-none !w-[min(320px,calc(100vw-32px))] !translate-x-0 !translate-y-0 !rounded-none !p-4 md:hidden"
        >
          <div className="mt-4 flex h-[calc(100%-48px)] min-h-0 flex-col">{rail}</div>
        </DialogContent>
      </Dialog>
      <main className="col-start-1 row-start-2 min-w-0 md:col-start-2">
        <div className="mx-auto w-full max-w-[992px] px-4 pt-5 pb-8 sm:px-5 sm:pt-6">{children}</div>
      </main>
    </div>
  );
}

export function ConsoleSearchButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      aria-keyshortcuts="Meta+K Control+K"
      className="flex h-[var(--ds-control-md)] w-full min-w-0 items-center gap-2 rounded-lg border-0 bg-[var(--fill-field)] px-2 text-left !text-[length:var(--ds-text-body)] !text-[color:var(--muted)] hover:bg-[var(--fill-secondary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:!outline-transparent focus-visible:[box-shadow:var(--ds-focus-ring)]"
    >
      <Search size={16} aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">搜索 Console…</span>
      <span aria-hidden="true">
        <Shortcut keys={[/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl", "K"]} />
      </span>
    </button>
  );
}

export function ConsoleNavItem({
  icon,
  children,
  current = false,
  trailing = false,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: ReactNode; current?: boolean; trailing?: boolean }) {
  return (
    <button
      {...props}
      type="button"
      aria-current={current ? "page" : undefined}
      className={cx(
        "flex h-9 w-full items-center gap-3 rounded-lg border-0 bg-transparent px-2 text-left !text-[length:var(--ds-text-body)] !text-[color:var(--foreground)] transition-colors duration-100 motion-reduce:transition-none hover:bg-[var(--fill-ghost-hover)] aria-[current=page]:bg-[var(--fill-selected)] aria-[current=page]:!text-[color:var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:!outline-transparent focus-visible:[box-shadow:var(--ds-focus-ring)]",
        className,
      )}
    >
      <span className="inline-flex shrink-0" aria-hidden="true">
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {trailing && <ChevronRight size={16} aria-hidden="true" />}
    </button>
  );
}
export function ConsoleNavLink({
  icon,
  children,
  className,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { icon: ReactNode }) {
  return (
    <a
      {...props}
      className={cx(
        "flex h-9 w-full items-center gap-3 rounded-lg px-2 !text-[length:var(--ds-text-body)] !text-[color:var(--foreground)] hover:bg-[var(--fill-ghost-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:!outline-transparent focus-visible:[box-shadow:var(--ds-focus-ring)]",
        className,
      )}
    >
      <span className="inline-flex shrink-0" aria-hidden="true">
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <ArrowUpRight size={15} aria-hidden="true" className="text-secondary" />
    </a>
  );
}
export function ConsoleNavGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-4">
      <h2 className="m-0 px-2 pb-1 text-xs font-normal text-[color:var(--secondary)]">{title}</h2>
      {children}
    </section>
  );
}

export function ConsoleCard({
  asChild = false,
  className,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement> & { asChild?: boolean }) {
  const Component = asChild ? Slot.Root : "div";
  return (
    <Component
      {...props}
      className={cx(
        "box-border min-w-0 rounded-xl border-0 forced-colors:border forced-colors:border-solid bg-[var(--console-card-fill)] p-4 text-[color:var(--foreground)] forced-colors:border-[CanvasText]",
        asChild &&
          "group/console-card text-left transition-colors duration-[60ms] hover:bg-[var(--console-card-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:!outline-transparent focus-visible:[box-shadow:var(--ds-focus-ring)] motion-reduce:transition-none",
        className,
      )}
    >
      {children}
    </Component>
  );
}

export function ConsoleMetricCard({
  title,
  info,
  children,
  className,
}: {
  title: string;
  info?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <ConsoleCard className={cx("flex min-h-[136px] min-w-0 flex-1 flex-col gap-2 max-sm:min-h-[112px]", className)}>
      <div className="flex min-h-7 items-center gap-1 text-[length:var(--ds-text-body)] text-[color:var(--secondary)]">
        <h3 className="m-0 min-w-0 truncate text-sm leading-5 font-normal">{title}</h3>
        {info}
      </div>
      {children}
    </ConsoleCard>
  );
}

export function ConsoleSection({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 items-center justify-between gap-3 px-1">
        <h2 className="m-0 text-[length:var(--ds-text-heading)] leading-5 font-medium text-[color:var(--foreground)]">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function ConsolePageHeader({ title, subtitle, children }: { title: string; subtitle: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-5 gap-y-3">
      <div className="min-w-0">
        <h1 tabIndex={-1} className="m-0 text-[22px] leading-7 font-medium tracking-tight">
          {title}
        </h1>
        <p className="mt-1 mb-0 text-sm leading-5 text-secondary">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}
