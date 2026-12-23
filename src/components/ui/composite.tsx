import { Shortcut } from "./feedback";
import { useEffect, useRef, useState, type FormHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { Command as RCommand } from "cmdk";
import { Search, ChevronDown, Check, CornerDownLeft, X } from "lucide-react";
import { Dialog as RDialog, Popover as RPopover } from "radix-ui";
import { Button } from "./button";
import type { FieldChild } from "./fields";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, Popover, PopoverTrigger } from "./overlays";
import { cx } from "./utils";
import { menuSurface } from "./menu-styles";

export function SearchInput({ className, ref, ...props }: InputHTMLAttributes<HTMLInputElement> & { ref?: React.Ref<HTMLInputElement> }) {
  return <label className={cx("ds-search-control box-border inline-flex h-[var(--ds-control-md)] min-w-0 cursor-text items-center gap-1.5 rounded-lg bg-[var(--fill-field)] px-3 text-[color:var(--secondary)] transition-[background,box-shadow] duration-[60ms] [&:hover:not(:has(input:focus-visible)):not(:has(input[aria-invalid=true])):has(input:enabled)]:bg-[var(--fill-ghost-hover)] has-[input[aria-invalid=true]]:[box-shadow:inset_0_0_0_1px_var(--danger)] has-[input:focus-visible]:[box-shadow:var(--ds-focus-ring)] has-[input[aria-invalid=true]:focus-visible]:[box-shadow:inset_0_0_0_1px_var(--surface-2),0_0_0_1px_var(--ds-danger-fill)] has-[input:disabled]:cursor-not-allowed has-[input:disabled]:opacity-40 forced-colors:outline forced-colors:outline-1 forced-colors:outline-[CanvasText] forced-colors:has-[input[aria-invalid=true]]:outline-2 forced-colors:has-[input:focus-visible]:outline-2 forced-colors:has-[input:focus-visible]:outline-[Highlight] motion-reduce:transition-none", className)}><Search size={16} className="shrink-0" aria-hidden="true"/><input type="search" ref={ref} {...props} className="box-border h-full min-w-0 flex-1 border-0 bg-transparent p-0 ![font-family:inherit] !text-[length:var(--ds-text-body)] !leading-[var(--ds-leading-body)] !font-normal !text-[color:var(--foreground)] outline-none focus-visible:!outline-none focus-visible:!shadow-none placeholder:!text-[color:var(--muted)] disabled:cursor-not-allowed"/></label>;
}
export type SelectOption = { value: string; label: string; description?: string; disabled?: boolean };
type SearchableSelectProps = FieldChild & {
  options: SelectOption[];
  label: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
};

export function SearchableSelect({ options, label, name, value, defaultValue = "", onValueChange,
  placeholder = "请选择", searchPlaceholder = "搜索…", disabled, ...field }: SearchableSelectProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [internal, setInternal] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const selected = value ?? internal;
  const controlled = value !== undefined;

  useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
  useEffect(() => {
    const form = trigger.current?.form;
    function reset(event: Event) {
      queueMicrotask(() => {
        if (event.defaultPrevented) return;
        if (!controlled) setInternal(defaultValue);
        setOpen(false);
      });
    }
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, [controlled, defaultValue]);

  return <Popover open={open} onOpenChange={setOpen}>
    {name && <input type="hidden" name={name} value={selected} disabled={disabled}/>}
    <PopoverTrigger asChild>
      <button {...field} ref={trigger} type="button" role="combobox" aria-label={label} aria-expanded={open} disabled={disabled}
        onKeyDown={event => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className="ds-searchable-trigger aria-invalid:ring-1 aria-invalid:ring-inset aria-invalid:ring-danger box-border inline-flex h-[var(--ds-control-md)] w-full min-w-0 items-center gap-1.5 rounded-lg border-0 bg-[var(--fill-field)] px-2 text-left ![font-family:inherit] !text-[length:var(--ds-text-body)] !leading-5 !font-[435] !text-[color:var(--ds-control-text)] enabled:hover:bg-[var(--fill-secondary-hover)] disabled:cursor-not-allowed disabled:!opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:!outline-transparent focus-visible:[box-shadow:var(--ds-focus-ring)] forced-colors:focus-visible:!outline-[Highlight]">
        <span className="min-w-0 flex-1 truncate">{options.find((option) => option.value === selected)?.label ?? placeholder}</span>
        <span className="inline-flex shrink-0 items-center justify-center text-[color:var(--secondary)]"><ChevronDown size={15} aria-hidden="true"/></span>
      </button>
    </PopoverTrigger>
    <RPopover.Portal>
      <RPopover.Content align="start" sideOffset={5} collisionPadding={12} aria-label={label} className={cx(menuSurface, "ds-searchable-popup w-[max(320px,var(--radix-popover-trigger-width))] max-w-[var(--radix-popover-content-available-width)] !overflow-hidden !p-0")}>
        <RCommand label={label} defaultValue={selected || undefined} className="flex max-h-[min(320px,var(--radix-popover-content-available-height))] min-h-0 flex-col">
          <RCommand.Input aria-label={`搜索${label}`} placeholder={searchPlaceholder} className="box-border h-[37px] w-full shrink-0 border-0 border-b border-solid border-[color:var(--border-default)] bg-transparent px-4 py-2 ![font-family:inherit] !text-[length:var(--ds-text-body)] !leading-5 !text-[color:var(--ds-control-text)] outline-none focus-visible:!outline-none placeholder:text-[color:var(--muted)]"/>
          <RCommand.List className="min-h-0 overflow-y-auto p-1.5 pt-1">
            <RCommand.Empty className="px-2.5 py-3 text-[length:var(--ds-text-body)] text-[color:var(--secondary)]">没有匹配的选项</RCommand.Empty>
            {options.map((option) => <RCommand.Item key={option.value} value={option.value} keywords={[option.label, option.description ?? ""]} disabled={option.disabled} className="flex min-h-[var(--ds-control-md)] w-full select-none items-center gap-2 rounded-lg px-2.5 py-1 text-[length:var(--ds-text-body)] leading-5 text-[color:var(--ds-control-text)] data-[selected=true]:bg-[var(--fill-selected)] data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-40 forced-colors:data-[selected=true]:outline forced-colors:data-[selected=true]:outline-2 forced-colors:data-[selected=true]:outline-[Highlight]" onSelect={() => { if (value === undefined) setInternal(option.value); onValueChange?.(option.value); setOpen(false); }}><span className="flex min-w-0 flex-1 flex-col"><span className="break-words">{option.label}</span>{option.description && <span className="break-words text-[13px] leading-[19px] text-[color:var(--secondary)]">{option.description}</span>}</span>{selected === option.value && <Check className="shrink-0 text-[color:var(--focus)]" size={16} aria-label="当前选择"/>}</RCommand.Item>)}
          </RCommand.List>
        </RCommand>
      </RPopover.Content>
    </RPopover.Portal>
  </Popover>;
}
export function FilterBar({ children, className }: { children: ReactNode; className?: string }) { return <div className={cx("ds-filter-bar", className)} role="group" aria-label="筛选">{children}</div>; }
export function Form({ className, ...props }: FormHTMLAttributes<HTMLFormElement>) { return <form {...props} className={cx("ds-form", className)}/>; }
export function ConfirmationDialog({ open, onOpenChange, title, description, confirmLabel = "确认", cancelLabel = "取消", onConfirm, destructive = false }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; description: string; confirmLabel?: string; cancelLabel?: string; onConfirm: () => void; destructive?: boolean }) { return <AlertDialog open={open} onOpenChange={onOpenChange}><AlertDialogContent title={title} description={description}><div className="ds-dialog-actions"><AlertDialogCancel asChild><Button variant="secondary">{cancelLabel}</Button></AlertDialogCancel><AlertDialogAction asChild><Button variant={destructive ? "danger" : "primary"} onClick={onConfirm}>{confirmLabel}</Button></AlertDialogAction></div></AlertDialogContent></AlertDialog>; }
export function Command({ open, onOpenChange, label = "命令", placeholder = "搜索命令…", shortcut = false, children }: { open: boolean; onOpenChange: (open: boolean) => void; label?: string; placeholder?: string; shortcut?: boolean; children: ReactNode }) {
  const previousFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!shortcut) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey || event.shiftKey) return;
      if (event.metaKey === event.ctrlKey || event.key.toLowerCase() !== "k") return;
      if (!open && event.target instanceof Element && event.target.closest(
        '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]',
      )) return;
      event.preventDefault();
      onOpenChange(!open);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange, shortcut]);
  return <RDialog.Root open={open} onOpenChange={onOpenChange}><RDialog.Portal><RDialog.Overlay className="fixed inset-0 z-[100] bg-black/20 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 animation-duration-200 motion-reduce:animate-none"/><RDialog.Content onOpenAutoFocus={() => { previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; }} onCloseAutoFocus={(event) => { if (previousFocus.current?.isConnected) { event.preventDefault(); previousFocus.current.focus(); } }} className="ds-command-dialog fixed top-[max(16px,15vh)] left-1/2 z-[101] box-border w-[min(672px,calc(100vw-32px))] max-h-[min(calc(100dvh-32px),calc(85dvh-16px))] -translate-x-1/2 overflow-hidden rounded-xl bg-[var(--surface-2)] text-[color:var(--ds-control-text)] shadow-[0_0_0_1px_var(--border-subtle),0_4px_8px_rgba(11,11,11,0.08),0_12px_28px_-2px_rgba(11,11,11,0.08)] outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 animation-duration-200 motion-reduce:animate-none forced-colors:border forced-colors:border-solid forced-colors:border-[CanvasText]"><RDialog.Title className="sr-only">{label}</RDialog.Title><RDialog.Description className="sr-only">搜索并选择结果</RDialog.Description><RCommand label={label} className="flex max-h-[min(calc(100dvh-32px),calc(85dvh-16px))] min-h-0 flex-col"><div className="flex h-14 shrink-0 items-center gap-4 border-0 border-b border-solid border-[color:var(--border-default)] px-5"><Search size={16} aria-hidden="true" className="shrink-0 text-[color:var(--secondary)]"/><RCommand.Input placeholder={placeholder} className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 ![font-family:inherit] !text-[15px] !leading-6 !text-[color:var(--ds-control-text)] outline-none focus-visible:!outline-none placeholder:text-[color:var(--muted)]"/><RDialog.Close aria-label="关闭" className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg border-0 bg-transparent p-0 !text-[color:var(--ds-control-text)] hover:bg-[var(--fill-ghost-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:!outline-transparent focus-visible:[box-shadow:var(--ds-focus-ring)]"><X size={20}/></RDialog.Close></div><RCommand.List label="结果" className="h-[min(400px,50vh)] min-h-0 overflow-y-auto p-2"><RCommand.Empty className="px-3 py-4 text-[length:var(--ds-text-body)] text-[color:var(--secondary)]">没有匹配的命令</RCommand.Empty>{children}</RCommand.List><div className="flex min-h-[42px] shrink-0 flex-wrap items-center gap-x-6 gap-y-1 border-0 border-t border-solid border-[color:var(--border-default)] px-5 py-2 text-[12px] leading-[18px] text-[color:var(--secondary)]"><span>选择 <Shortcut keys={["↑", "↓"]} label="上、下方向键" className="ml-2"/></span>{shortcut && <span>打开菜单 <Shortcut keys={["⌘ / Ctrl", "K"]} label="Command 或 Control 加 K" className="ml-2"/></span>}</div></RCommand></RDialog.Content></RDialog.Portal></RDialog.Root>;
}
export function CommandGroup({ heading, children }: { heading: string; children: ReactNode }) { return <RCommand.Group heading={<span className="block px-3 pt-3 pb-2 text-[12px] leading-[17px] text-[color:var(--secondary)]">{heading}</span>}>{children}</RCommand.Group>; }
export function CommandItem({ children, onSelect, value, keywords, icon, disabled }: { children: ReactNode; onSelect: () => void; value?: string; keywords?: string[]; icon?: ReactNode; disabled?: boolean }) { return <RCommand.Item className="group flex min-h-9 select-none items-center gap-4 rounded-lg px-3 py-2 text-[length:var(--ds-text-body)] leading-5 text-[color:var(--secondary)] data-[selected=true]:bg-[var(--fill-field)] data-[selected=true]:text-[color:var(--ds-control-text)] data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-40 forced-colors:data-[selected=true]:outline forced-colors:data-[selected=true]:outline-2 forced-colors:data-[selected=true]:outline-[Highlight]" value={value} keywords={keywords} disabled={disabled} onSelect={onSelect}>{icon && <span className="inline-flex shrink-0 items-center justify-center text-[color:var(--secondary)]" aria-hidden="true">{icon}</span>}<span className="min-w-0 flex-1">{children}</span><CornerDownLeft size={15} className="invisible shrink-0 text-[color:var(--secondary)] group-data-[selected=true]:visible" aria-hidden="true"/></RCommand.Item>; }
