import { Fragment, useRef, useSyncExternalStore, type ReactNode } from "react";
import { Ellipsis } from "lucide-react";
import { Button, IconButton } from "./button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "./overlays";
import { cx } from "./utils";

export function ButtonGroup({
  label,
  children,
  joined = false,
  vertical = false,
  className,
}: {
  label: string;
  children: ReactNode;
  joined?: boolean;
  vertical?: boolean;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cx(
        "inline-flex max-w-full items-stretch align-middle [&>*:focus-visible]:relative [&>*:focus-visible]:z-10",
        vertical && "flex-col",
        !joined && "flex-wrap gap-1.5",
        joined &&
          (vertical
            ? "gap-px [&>*:not(:first-child)]:rounded-t-none [&>*:not(:last-child)]:rounded-b-none"
            : "gap-px [&>*:not(:first-child)]:rounded-s-none [&>*:not(:last-child)]:rounded-e-none"),
        className,
      )}
    >
      {children}
    </div>
  );
}

export type RowAction = {
  label: string;
  disabled?: boolean;
  destructive?: boolean;
  icon?: ReactNode;
  onSelect: (opener: HTMLButtonElement) => void;
};

const query = "(max-width: 767px)";
function subscribeToWidth(update: () => void) {
  const media = window.matchMedia?.(query);
  media?.addEventListener("change", update);
  return () => media?.removeEventListener("change", update);
}
const narrow = () => window.matchMedia?.(query).matches ?? false;

export function TableRowActions({
  label,
  actions,
  collapseAfter,
  desktopLimit,
}: {
  label: string;
  actions: RowAction[];
  collapseAfter?: number;
  desktopLimit?: number;
}) {
  const mobile = useSyncExternalStore(subscribeToWidth, narrow, () => false);
  const trigger = useRef<HTMLButtonElement>(null);
  const limit = Math.max(0, collapseAfter ?? (mobile ? 1 : desktopLimit ?? actions.length));
  const overflow = actions.slice(limit);
  const style = (item: RowAction) => (item.destructive ? "[&&]:!text-danger" : undefined);
  return (
    <div className="inline-flex" onClick={(event) => event.stopPropagation()}>
      <ButtonGroup label={label} className="w-max !max-w-none !flex-nowrap">
        {actions.slice(0, limit).map((item, i) => (
          <Button
            key={item.label}
            size="sm"
            disabled={item.disabled}
            variant={item.destructive || (desktopLimit != null && i > 0) ? "ghost" : "secondary"}
            className={style(item)}
            onClick={(event) => item.onSelect(event.currentTarget)}
          >
            {item.label}
          </Button>
        ))}
        {overflow.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton ref={trigger} label={label + "，更多操作"} tooltipDisabled variant="ghost" className="!size-7">
                <Ellipsis size={16} aria-hidden="true" />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" aria-label={label} className="min-w-40">
              {overflow.map((item, i) => (
                <Fragment key={item.label}>
                  {item.destructive && i > 0 && !overflow[i - 1].destructive && <DropdownMenuSeparator />}
                  <DropdownMenuItem
                    disabled={item.disabled}
                    className={cx("cursor-pointer !justify-start", style(item))}
                    onSelect={() => {
                      if (trigger.current) item.onSelect(trigger.current);
                    }}
                  >
                    {item.icon && (
                      <span aria-hidden="true" className="inline-flex shrink-0">
                        {item.icon}
                      </span>
                    )}
                    {item.label}
                  </DropdownMenuItem>
                </Fragment>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </ButtonGroup>
    </div>
  );
}
