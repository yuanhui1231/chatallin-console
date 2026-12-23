import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { IconButton } from "./button";
import { cx } from "./utils";

const variants = {
  neutral: [Info, "bg-secondary-fill text-foreground"],
  info: [Info, "bg-[var(--ds-info-surface)] text-[color:var(--link)]"],
  success: [CircleCheck, "bg-[var(--ds-success-surface)] text-success"],
  warning: [TriangleAlert, "bg-warning-surface text-warning"],
  danger: [CircleAlert, "bg-danger-surface text-danger"],
} as const;

export type BannerProps = Omit<ComponentPropsWithoutRef<"div">, "title"> & {
  variant?: keyof typeof variants;
  title?: ReactNode;
  action?: ReactNode;
};

export const Banner = forwardRef<HTMLDivElement, BannerProps>(function Banner(
  { variant = "neutral", title, action, children, role, className, ...props }, ref,
) {
  const [Icon, colors] = variants[variant];
  return <div {...props} ref={ref} role={role ?? (variant === "danger" ? "alert" : undefined)}
    className={cx("flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-xl px-4 py-3 text-sm leading-5 focus-visible:[box-shadow:var(--ds-focus-ring)] forced-colors:border forced-colors:border-solid", colors, className)}>
    <div className="flex min-w-0 flex-[1_1_14rem] items-start gap-2">
      <Icon aria-hidden="true" size={16} className="mt-0.5 shrink-0" />
      <div className="min-w-0 [overflow-wrap:anywhere]">
        {title && <div className="mb-0.5 font-medium">{title}</div>}
        {children}
      </div>
    </div>
    {action && <div className="ml-auto flex max-w-full flex-wrap gap-2">{action}</div>}
  </div>;
});

export function InfoTip({ label, children, side = "top" }: {
  label: string; children: string; side?: "top" | "bottom" | "left" | "right";
}) {
  return <IconButton label={label} variant="ghost" className="!size-6" tooltip={children} tooltipSide={side} tooltipOnPress>
    <Info aria-hidden="true" size={16} strokeWidth={1.65} />
  </IconButton>;
}

export function Shortcut({ keys, label, className }: { keys: readonly string[]; label?: string; className?: string }) {
  return <span role={label ? "group" : undefined} aria-label={label} className={cx("inline-flex shrink-0 items-center gap-1 align-middle", className)}>
    {keys.map((key, i) => <kbd key={i} aria-hidden={label ? true : undefined}
      className="inline-flex min-w-4 items-center justify-center whitespace-nowrap rounded border border-solid border-border-default px-1 font-sans text-xs leading-4">{key}</kbd>)}
  </span>;
}
