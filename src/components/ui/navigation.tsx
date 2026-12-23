import { forwardRef, type ComponentPropsWithoutRef, type HTMLAttributes, type ReactNode } from "react";
import { Collapsible as RCollapsible, NavigationMenu as RNavigation, ScrollArea as RScroll, Separator as RSeparator, Tabs as RTabs } from "radix-ui";
import { cx } from "./utils";

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) { return <div {...props} className={cx("ds-card", className)}/>; }
export function Separator({ className, orientation = "horizontal", ...props }: ComponentPropsWithoutRef<typeof RSeparator.Root>) { return <RSeparator.Root {...props} orientation={orientation} className={cx("ds-separator", className)}/>; }
export const Tabs = RTabs.Root;
export const TabsList = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<typeof RTabs.List>>(function TabsList({ className, ...props }, ref) { return <RTabs.List {...props} ref={ref} className={cx("ds-tabs-list min-w-0 overflow-x-auto", className)}/>; });
export const TabsTrigger = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<typeof RTabs.Trigger>>(function TabsTrigger({ className, ...props }, ref) { return <RTabs.Trigger {...props} ref={ref} className={cx("ds-tabs-trigger shrink-0 whitespace-nowrap enabled:hover:!text-foreground disabled:cursor-not-allowed disabled:opacity-50 focus-visible:!outline-[color:var(--focus)] focus-visible:!outline-offset-[-2px] forced-colors:focus-visible:!outline-[Highlight] after:!bottom-0", className)}/>; });
export const TabsContent = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<typeof RTabs.Content>>(function TabsContent({ className, ...props }, ref) { return <RTabs.Content {...props} ref={ref} className={cx("ds-tabs-content", className)}/>; });
export function Sidebar({ className, ...props }: HTMLAttributes<HTMLElement>) { return <aside {...props} className={cx("ds-sidebar", className)}/>; }
export const NavigationMenu = RNavigation.Root;
export const NavigationMenuList = RNavigation.List;
export const NavigationMenuItem = RNavigation.Item;
export const NavigationMenuTrigger = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<typeof RNavigation.Trigger>>(function NavigationMenuTrigger({ className, ...props }, ref) { return <RNavigation.Trigger {...props} ref={ref} className={cx("ds-nav-link ds-nav-trigger", className)}/>; });
export const NavigationMenuContent = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<typeof RNavigation.Content>>(function NavigationMenuContent({ className, ...props }, ref) { return <RNavigation.Content {...props} ref={ref} className={cx("ds-menu", className)}/>; });
export const NavigationMenuViewport = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<typeof RNavigation.Viewport>>(function NavigationMenuViewport({ className, ...props }, ref) { return <RNavigation.Viewport {...props} ref={ref} className={cx("ds-navigation-viewport", className)}/>; });
export const NavigationMenuLink = forwardRef<HTMLAnchorElement, ComponentPropsWithoutRef<typeof RNavigation.Link>>(function NavigationMenuLink({ className, ...props }, ref) { return <RNavigation.Link {...props} ref={ref} className={cx("ds-nav-link", className)}/>; });
export function Breadcrumb({ children, label = "面包屑" }: { children: ReactNode; label?: string }) { return <nav aria-label={label}><ol className="ds-breadcrumb">{children}</ol></nav>; }
export function BreadcrumbItem({ children, current = false }: { children: ReactNode; current?: boolean }) { return <li aria-current={current ? "page" : undefined}>{children}</li>; }
export const Collapsible = RCollapsible.Root;
export const CollapsibleTrigger = RCollapsible.Trigger;
export const CollapsibleContent = RCollapsible.Content;
export function ScrollArea({ children, className, "aria-label": label, "aria-labelledby": labelledBy, tabIndex = 0, ...props }: ComponentPropsWithoutRef<typeof RScroll.Root>) {
  return <RScroll.Root {...props} className={cx("ds-scroll-area", className)}>
    <RScroll.Viewport tabIndex={tabIndex} role={label || labelledBy ? "region" : undefined}
      aria-label={label} aria-labelledby={labelledBy}
      className="ds-scroll-viewport focus-visible:!outline-2 focus-visible:!outline-offset-[-2px] focus-visible:!outline-[color:var(--focus)] forced-colors:focus-visible:!outline-[Highlight]">
      {children}
    </RScroll.Viewport>
    <RScroll.Scrollbar className="ds-scrollbar" orientation="vertical"><RScroll.Thumb className="ds-scroll-thumb"/></RScroll.Scrollbar>
    <RScroll.Corner/>
  </RScroll.Root>;
}
