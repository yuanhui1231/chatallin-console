import { createContext, forwardRef, useCallback, useContext, useState, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { AlertDialog as RAlert, ContextMenu as RContext, Dialog as RDialog, DropdownMenu as RDropdown, Popover as RPopover, Toast as RToast, Tooltip as RTooltip } from "radix-ui";
import { X } from "lucide-react";
import { cx } from "./utils";
import { menuItem, menuSurface } from "./menu-styles";

const overlayClasses = "ds-overlay fixed inset-0 z-[100] bg-[var(--overlay)] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 animation-duration-200 ease-[cubic-bezier(0,0,.2,1)] motion-reduce:animate-none";
const dialogClasses = "ds-dialog fixed left-1/2 top-1/2 z-[101] box-border max-h-[calc(100dvh-32px)] -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-[16px] border-0 bg-[var(--surface-2)] p-6 text-[length:var(--ds-text-body)] leading-[var(--ds-leading-body)] text-[color:var(--ds-control-text)] shadow-[0_0_0_1px_var(--border-subtle),0_4px_8px_rgba(11,11,11,0.08),0_12px_28px_-2px_rgba(11,11,11,0.08)] outline-none transition-[filter] duration-200 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-[0.98] data-[state=closed]:pointer-events-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-[0.98] animation-duration-200 ease-[cubic-bezier(0,0,.2,1)] motion-reduce:animate-none motion-reduce:transition-none forced-colors:border forced-colors:border-solid forced-colors:border-[CanvasText] [&_.ds-dialog-actions]:mt-6 [&_.ds-dialog-actions]:flex [&_.ds-dialog-actions]:flex-col-reverse [&_.ds-dialog-actions]:gap-2 sm:[&_.ds-dialog-actions]:flex-row sm:[&_.ds-dialog-actions]:justify-end max-sm:[&_.ds-dialog-actions>button]:w-full";
const nestedDialogClasses = "[body:has(.ds-dialog--alert[data-state=open])_&]:blur-[2px] after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:bg-black/40 after:opacity-0 after:transition-opacity after:duration-200 motion-reduce:after:transition-none [body:has(.ds-dialog--alert[data-state=open])_&]:after:opacity-100";

export const Dialog = RDialog.Root;
export const DialogTrigger = RDialog.Trigger;
export const DialogClose = RDialog.Close;
export const DialogContent = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<typeof RDialog.Content> & { title: string; description?: string; closeDisabled?: boolean }>(function DialogContent({ title, description, closeDisabled = false, children, className, onOpenAutoFocus, ...props }, ref) {
  return <RDialog.Portal><RDialog.Overlay className={cx(overlayClasses, "ds-overlay--standard")} /><RDialog.Content {...props} ref={ref} onOpenAutoFocus={(event) => {
    onOpenAutoFocus?.(event);
    if (event.defaultPrevented || !(event.target instanceof HTMLElement)) return;
    const fields = event.target.querySelectorAll<HTMLElement>('input:not([type="hidden"]):not(:disabled):not([tabindex="-1"]), textarea:not(:disabled):not([tabindex="-1"]), select:not(:disabled):not([tabindex="-1"])');
    for (const field of fields) {
      if (field.closest('[inert], [aria-hidden="true"]')) continue;
      field.focus();
      if (document.activeElement === field) { event.preventDefault(); break; }
    }
  }} className={cx(dialogClasses, nestedDialogClasses, "ds-dialog--standard w-[min(520px,calc(100vw-32px))]", className)}><div className="ds-dialog-heading -mt-1.5 -mr-1.5 flex items-start justify-between gap-1"><div className="min-w-0 flex-1"><RDialog.Title className="ds-dialog-title m-0 text-[20px] leading-7 font-[520]">{title}</RDialog.Title>{description && <RDialog.Description className="ds-dialog-description mt-1 mb-0 text-[length:var(--ds-text-body)] leading-[var(--ds-leading-body)] text-[color:var(--ds-dialog-muted)]">{description}</RDialog.Description>}</div><RDialog.Close disabled={closeDisabled} className="ds-dialog-close grid size-7 shrink-0 cursor-pointer place-items-center rounded-[var(--ds-radius-md)] border-0 bg-transparent p-1.5 !text-[color:var(--foreground)] enabled:hover:bg-[var(--fill-ghost-hover)] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:!outline-transparent focus-visible:[box-shadow:var(--ds-focus-ring)] forced-colors:focus-visible:!outline-[Highlight] forced-colors:focus-visible:shadow-none" aria-label="关闭"><X size={16} /></RDialog.Close></div>{!description && <RDialog.Description className="sr-only">{title}</RDialog.Description>}{children}</RDialog.Content></RDialog.Portal>;
});

export const AlertDialog = RAlert.Root;
export const AlertDialogTrigger = RAlert.Trigger;
export const AlertDialogCancel = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<typeof RAlert.Cancel>>(function AlertDialogCancel(props, ref) { return <RAlert.Cancel {...props} ref={ref} data-ds-alert-cancel=""/>; });
export const AlertDialogAction = RAlert.Action;
export const AlertDialogContent = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<typeof RAlert.Content> & { title: string; description: string }>(function AlertDialogContent({ title, description, children, className, ...props }, ref) {
  return <RAlert.Portal><RAlert.Overlay className={cx(overlayClasses, "ds-overlay--alert z-[102] [body:has(.ds-dialog--standard[data-state=open])_&]:bg-transparent")}/><RAlert.Content {...props} ref={ref} className={cx(dialogClasses, "ds-dialog--alert z-[103] w-[min(400px,calc(100vw-32px))] [&_[data-ds-alert-cancel]:focus]:outline-2 [&_[data-ds-alert-cancel]:focus]:outline-offset-2 [&_[data-ds-alert-cancel]:focus]:!outline-transparent [&_[data-ds-alert-cancel]:focus]:[box-shadow:var(--ds-focus-ring)] forced-colors:[&_[data-ds-alert-cancel]:focus]:!outline-[Highlight] forced-colors:[&_[data-ds-alert-cancel]:focus]:shadow-none [&_.ds-button--danger:not(:disabled)]:bg-[var(--ds-alert-danger-fill)] [&_.ds-button--danger:not(:disabled)]:!text-[color:var(--danger)] [&_.ds-button--danger:hover:not(:disabled)]:!bg-[var(--ds-alert-danger-fill)] [&_.ds-button--danger:hover:not(:disabled)]:bg-[linear-gradient(rgb(220_60_61_/_6%),rgb(220_60_61_/_6%))] [&_.ds-button--danger:active:not(:disabled)]:bg-[linear-gradient(rgb(220_60_61_/_6%),rgb(220_60_61_/_6%)),linear-gradient(rgb(220_60_61_/_6%),rgb(220_60_61_/_6%))]", className)}><RAlert.Title className="ds-dialog-title -mt-1.5 mb-0 py-1 text-[15px] leading-5 font-[520]">{title}</RAlert.Title><RAlert.Description className="ds-dialog-description m-0 text-[length:var(--ds-text-body)] leading-[var(--ds-leading-body)] text-[color:var(--ds-dialog-muted)]">{description}</RAlert.Description>{children}</RAlert.Content></RAlert.Portal>;
});

export const Popover = RPopover.Root;
export const PopoverTrigger = RPopover.Trigger;
export const PopoverClose = RPopover.Close;
export const PopoverContent = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<typeof RPopover.Content>>(function PopoverContent({ className, sideOffset = 6, ...props }, ref) { return <RPopover.Portal><RPopover.Content {...props} ref={ref} sideOffset={sideOffset} className={cx("ds-popover", className)}/></RPopover.Portal>; });
export const TooltipProvider = RTooltip.Provider;
export const Tooltip = RTooltip.Root;
export const TooltipTrigger = RTooltip.Trigger;
export const TooltipContent = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<typeof RTooltip.Content>>(function TooltipContent({ className, sideOffset = 6, collisionPadding = 12, ...props }, ref) { return <RTooltip.Portal><RTooltip.Content {...props} ref={ref} sideOffset={sideOffset} collisionPadding={collisionPadding} className={cx("ds-tooltip z-[120] box-border max-h-[var(--radix-tooltip-content-available-height)] max-w-[min(240px,var(--radix-tooltip-content-available-width))] overflow-y-auto whitespace-normal break-words rounded-[6px] bg-[var(--ds-tooltip-bg)] px-2 py-1.5 text-[13px] leading-[18px] font-normal text-[color:var(--ds-tooltip-fg)] shadow-sm outline-none [transform-origin:var(--radix-tooltip-content-transform-origin)] data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-[0.98] data-[state=instant-open]:animate-in data-[state=instant-open]:fade-in-0 data-[state=instant-open]:zoom-in-[0.98] data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-[0.98] duration-[120ms] ease-[cubic-bezier(.32,.72,0,1)] motion-reduce:animate-none forced-colors:border forced-colors:border-solid forced-colors:border-[CanvasText]", className)}/></RTooltip.Portal>; });

export const DropdownMenu = RDropdown.Root;
export const DropdownMenuTrigger = RDropdown.Trigger;
export const DropdownMenuContent = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<typeof RDropdown.Content>>(function DropdownMenuContent({ className, sideOffset = 6, ...props }, ref) { return <RDropdown.Portal><RDropdown.Content {...props} ref={ref} sideOffset={sideOffset} className={cx(menuSurface, "ds-dropdown-menu min-w-[min(128px,var(--radix-popper-available-width))] max-w-[min(320px,var(--radix-popper-available-width))]", className)}/></RDropdown.Portal>; });
export const DropdownMenuItem = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<typeof RDropdown.Item>>(function DropdownMenuItem({ className, ...props }, ref) { return <RDropdown.Item {...props} ref={ref} className={cx(menuItem, "ds-dropdown-item cursor-default", className)}/>; });
export const DropdownMenuSeparator = () => <RDropdown.Separator className="my-1 h-px bg-[var(--border-default)]"/>;
export const ContextMenu = RContext.Root;
export const ContextMenuTrigger = RContext.Trigger;
export const ContextMenuContent = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<typeof RContext.Content>>(function ContextMenuContent({ className, ...props }, ref) { return <RContext.Portal><RContext.Content {...props} ref={ref} className={cx("ds-menu", className)}/></RContext.Portal>; });
export const ContextMenuItem = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<typeof RContext.Item>>(function ContextMenuItem({ className, ...props }, ref) { return <RContext.Item {...props} ref={ref} className={cx("ds-menu-item", className)}/>; });

type ToastMessage = { title: string; description?: string };
const ToastContext = createContext<((message: ToastMessage) => void) | null>(null);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [messages, setMessages] = useState<(ToastMessage & { id: number })[]>([]);
  const add = useCallback((message: ToastMessage) => setMessages((current) => [...current, { ...message, id: Date.now() + Math.random() }]), []);
  return <ToastContext.Provider value={add}><RToast.Provider swipeDirection="right">{children}{messages.map((message) => <RToast.Root key={message.id} className="ds-toast" onOpenChange={(open) => { if (!open) setMessages((current) => current.filter((item) => item.id !== message.id)); }}><RToast.Title className="ds-toast-title">{message.title}</RToast.Title>{message.description && <RToast.Description className="ds-toast-description">{message.description}</RToast.Description>}<RToast.Close className="ds-toast-close" aria-label="关闭通知"><X size={15}/></RToast.Close></RToast.Root>)}<RToast.Viewport className="ds-toast-viewport" label="通知 (F8)"/></RToast.Provider></ToastContext.Provider>;
}
export function useToast() { const toast = useContext(ToastContext); if (!toast) throw new Error("useToast must be used within ToastProvider"); return toast; }
