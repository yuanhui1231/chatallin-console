import { createContext, useContext, forwardRef, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Slot } from "radix-ui";
import { cx } from "./utils";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./overlays";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
export type ButtonSize = "xs" | "sm" | "default" | "lg" | "icon";
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> { variant?: ButtonVariant; size?: ButtonSize; loading?: boolean; leftIcon?: ReactNode; rightIcon?: ReactNode; asChild?: boolean }
const buttonBase = "ds-button box-border inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-[var(--ds-radius-md)] border-0 ![font-family:inherit] !text-[length:var(--ds-text-body)] !leading-[var(--ds-leading-body)] !font-normal transition-[background,border-color] duration-[60ms] disabled:cursor-not-allowed disabled:!opacity-100 aria-disabled:cursor-not-allowed [&:disabled:not([aria-busy])]:border-transparent [&:disabled:not([aria-busy])]:bg-[var(--ds-disabled-fill)] [&:disabled:not([aria-busy])]:!text-[color:var(--ds-disabled-text)] aria-disabled:border-transparent aria-disabled:bg-[var(--ds-disabled-fill)] aria-disabled:!text-[color:var(--ds-disabled-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:!outline-transparent focus-visible:[box-shadow:var(--ds-focus-ring)] forced-colors:focus-visible:!outline-[Highlight] forced-colors:focus-visible:shadow-none";
const pressedStyle = "[&[aria-pressed=true]:not(:disabled):not([aria-disabled=true])]:!text-[color:var(--ds-pressed-text)] [&[aria-pressed=true]:not(:disabled):not([aria-disabled=true])]:bg-selected [&[aria-pressed=true]:not(:disabled):not([aria-disabled=true])]:!bg-none forced-colors:aria-pressed:outline forced-colors:aria-pressed:outline-[Highlight]";
const buttonVariants: Record<ButtonVariant, string> = {
  primary: "bg-[var(--primary-fill)] !text-[color:var(--on-primary)] [&:hover:not(:disabled):not([aria-disabled=true])]:bg-[var(--ds-primary-hover)] [&:active:not(:disabled):not([aria-disabled=true])]:bg-[var(--ds-primary-hover)] [&:active:not(:disabled):not([aria-disabled=true])]:bg-[linear-gradient(var(--ds-primary-pressed-layer),var(--ds-primary-pressed-layer))]",
  secondary: cx(pressedStyle, "bg-[var(--ds-secondary-fill)] !text-[color:var(--ds-control-text)] [&:hover:not(:disabled):not([aria-disabled=true])]:bg-[linear-gradient(var(--ds-ghost-hover),var(--ds-ghost-hover))] [&:active:not(:disabled):not([aria-disabled=true])]:bg-[linear-gradient(var(--ds-ghost-hover),var(--ds-ghost-hover)),linear-gradient(var(--ds-ghost-hover),var(--ds-ghost-hover))]"),
  outline: "border border-solid border-[color:var(--border-strong)] bg-transparent !text-[color:var(--foreground)] [&:hover:not(:disabled):not([aria-disabled=true])]:bg-[var(--ds-ghost-hover)]",
  ghost: cx(pressedStyle, "bg-transparent !text-[color:var(--secondary)] [&:hover:not(:disabled):not([aria-disabled=true])]:bg-[var(--ds-ghost-hover)]"),
  danger: "bg-[var(--ds-danger-fill)] !text-[color:var(--ds-on-danger)] [&:hover:not(:disabled):not([aria-disabled=true])]:bg-[var(--ds-danger-hover)]",
};
const buttonSizes: Record<ButtonSize, string> = { xs: "h-6 px-1.5", sm: "h-[var(--ds-control-sm)] px-2", default: "h-[var(--ds-control-md)] px-[var(--ds-control-pad-max)]", lg: "h-[var(--ds-control-lg)] px-4", icon: "size-[var(--ds-control-md)] p-0" };
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ variant = "secondary", size = "default", loading = false, leftIcon, rightIcon, asChild = false, disabled, className, children, onClick, onClickCapture, type, ...props }, ref) {
  const blocked = !!disabled || loading;
  const inactive = props["aria-disabled"] === true || props["aria-disabled"] === "true";
  const capture: ButtonProps["onClickCapture"] = inactive ? event => {
    event.preventDefault();
    event.stopPropagation();
  } : onClickCapture;
  if (asChild) {
    if (blocked || leftIcon || rightIcon) throw new Error("Button asChild does not support disabled, loading, or icon props; use a native Button for disabled actions.");
    return <Slot.Root {...props} ref={ref} className={cx(buttonBase, buttonVariants[variant], buttonSizes[size], `ds-button--${variant}`, `ds-button--${size}`, className)} onClickCapture={capture as React.MouseEventHandler<HTMLElement>} onClick={inactive ? undefined : onClick as React.MouseEventHandler<HTMLElement>}>{children}</Slot.Root>;
  }
  const content = <>
    {leftIcon && <span className="inline-flex" aria-hidden="true">{leftIcon}</span>}
    {children}
    {rightIcon && <span className="inline-flex" aria-hidden="true">{rightIcon}</span>}
  </>;
  return <button {...props} ref={ref} type={type ?? "button"} disabled={blocked} aria-busy={loading || undefined}
    className={cx(buttonBase, buttonVariants[variant], buttonSizes[size], `ds-button--${variant}`, `ds-button--${size}`, loading && "relative", className)}
    onClick={inactive ? undefined : onClick} onClickCapture={capture}>
    {loading ? <>
      <span className="inline-flex items-center gap-1 opacity-0">{content}</span>
      <span className="pointer-events-none absolute inset-0 grid place-items-center"><Spinner decorative /></span>
    </> : content}
  </button>;
});
export interface TooltipButtonProps extends ButtonProps { tooltip?: ReactNode; tooltipDisabled?: boolean; tooltipOnFocus?: boolean; tooltipOnPress?: boolean; tooltipSide?: "top" | "right" | "bottom" | "left" }
export const TooltipButton = forwardRef<HTMLButtonElement, TooltipButtonProps>(function TooltipButton({ tooltip, tooltipDisabled = false, tooltipOnFocus = true, tooltipOnPress = false, tooltipSide = "top", disabled, loading, hidden, onClick, onPointerDownCapture, children, "aria-describedby": describedBy, ...props }, ref) {
  const [open, setOpen] = useState(false);
  const pointerType = useRef<string | undefined>(undefined);
  const openAtPress = useRef(false);
  const suppressPressClose = useRef(false);
  const canShow = tooltip !== undefined && tooltip !== null && tooltip !== false && tooltip !== "" && !tooltipDisabled && !hidden && props["aria-hidden"] !== true && props["aria-hidden"] !== "true";
  useEffect(() => { if (!canShow) setOpen(false); }, [canShow]);
  useEffect(() => { setOpen(false); }, [disabled, loading]);
  const button = <Button {...props} ref={ref} disabled={disabled} loading={loading} hidden={hidden} aria-describedby={canShow && !disabled && !loading ? undefined : describedBy} onPointerDownCapture={(event) => { pointerType.current = event.pointerType; openAtPress.current = open; onPointerDownCapture?.(event); }} onClick={(event) => {
    onClick?.(event);
    if (tooltipOnPress && pointerType.current === "touch" && !event.defaultPrevented && !disabled && !loading) {
      suppressPressClose.current = true;
      setOpen(!openAtPress.current);
      queueMicrotask(() => { suppressPressClose.current = false; });
    }
    pointerType.current = undefined;
  }}>{children}</Button>;
  if (!canShow) return button;
  return <TooltipProvider delayDuration={150}><Tooltip open={open} onOpenChange={(next) => { if (!next && suppressPressClose.current) return; setOpen(next); }}><TooltipTrigger asChild aria-describedby={disabled || loading ? undefined : describedBy} onFocus={(event) => { if (!tooltipOnFocus) event.preventDefault(); }}>{disabled || loading ? <span className="inline-flex cursor-not-allowed">{button}</span> : button}</TooltipTrigger><TooltipContent side={tooltipSide}>{tooltip}</TooltipContent></Tooltip></TooltipProvider>;
});
export const IconButton = forwardRef<HTMLButtonElement, Omit<TooltipButtonProps, "size" | "aria-label"> & { label: string }>(function IconButton({ label, tooltip = label, children, loading, ...props }, ref) { return <TooltipButton {...props} ref={ref} tooltip={tooltip} loading={loading} size="icon" aria-label={label}>{loading ? null : children}</TooltipButton>; });
export function Spinner({ decorative = false, label = "加载中", className }: { decorative?: boolean; label?: string; className?: string }) { return <span className={cx("ds-spinner inline-block size-[var(--ds-icon-size)] animate-spin rounded-full border-2 border-solid border-current border-r-transparent motion-reduce:animate-none", className)} role={decorative ? undefined : "status"} aria-label={decorative ? undefined : label} aria-hidden={decorative || undefined} />; }

const InSkeletonGroup = createContext(false);
type SkeletonProps = React.HTMLAttributes<HTMLDivElement> & { label?: string; decorative?: boolean };

export function SkeletonGroup({ children, label = "加载中", decorative, ...props }: SkeletonProps) {
  const hidden = useContext(InSkeletonGroup) || decorative;
  return <div {...props} role={hidden ? undefined : "status"} aria-label={hidden ? undefined : label} aria-hidden={hidden || undefined}>
    <InSkeletonGroup.Provider value={true}>{children}</InSkeletonGroup.Provider>
  </div>;
}

export function Skeleton({ label = "加载中", decorative, className, ...props }: SkeletonProps) {
  const hidden = useContext(InSkeletonGroup) || decorative;
  return <div {...props} role={hidden ? undefined : "status"} aria-label={hidden ? undefined : label} aria-hidden={hidden || undefined}
    className={cx("ds-skeleton h-[1em] max-w-full rounded bg-ghost-hover bg-[linear-gradient(90deg,transparent,var(--fill-ghost-hover),transparent)] bg-size-[200%_100%] motion-safe:animate-[ds-shimmer_2s_linear_infinite] motion-reduce:bg-none", className)} />;
}
