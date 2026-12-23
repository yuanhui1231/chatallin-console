import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./overlays";
import { cx } from "./utils";

export function OverflowTooltip({ children, className }: { children: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [clipped, setClipped] = useState(false);
  const [open, setOpen] = useState(false);
  function measure() {
    const el = ref.current;
    const overflow = !!el && el.scrollWidth > el.clientWidth;
    setClipped(overflow);
    if (!overflow) setOpen(false);
    return overflow;
  }
  useLayoutEffect(() => {
    measure();
    if (!ref.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [children, className]);

  return <TooltipProvider delayDuration={150}><Tooltip open={open} onOpenChange={next => setOpen(next && measure())}>
    <TooltipTrigger asChild>
      <span ref={ref} tabIndex={clipped ? 0 : undefined} onPointerEnter={measure}
        onClick={() => { if (measure()) setOpen(true); }}
        className={cx("block min-w-0 truncate rounded-sm focus-visible:outline-2 focus-visible:outline-focus", className)}>{children}</span>
    </TooltipTrigger>
    <TooltipContent className="[overflow-wrap:anywhere]">{children}</TooltipContent>
  </Tooltip></TooltipProvider>;
}

// A single minute clock serves all visible table rows.
const listeners = new Set<() => void>();
let timer: number | undefined;
let current = Date.now();
function subscribe(listener: () => void) {
  if (!listeners.size) {
    current = Date.now();
    timer = window.setInterval(() => {
      current = Date.now();
      listeners.forEach(update => update());
    }, 60_000);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.clearInterval(timer);
  };
}
const clock = () => current;
const fixed = () => () => {};
const relative = new Intl.RelativeTimeFormat("zh-CN", { numeric: "always" });
const absolute = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "medium" });

export function RelativeTime({ value, now, fallback = "未知" }: {
  value: string | Date | number | null; now?: number; fallback?: string;
}) {
  const time = value === null ? NaN : new Date(value).getTime();
  const live = useSyncExternalStore(now === undefined && Number.isFinite(time) ? subscribe : fixed, clock, clock);
  if (!Number.isFinite(time)) return <>{fallback}</>;
  const delta = (time - (now ?? live)) / 60_000;
  const minutes = Math.abs(delta);
  const full = absolute.format(time);
  const text = minutes < 1 ? (delta > 0 ? "即将发生" : "刚刚")
    : minutes < 60 ? relative.format(Math.trunc(delta), "minute")
    : minutes < 1440 ? relative.format(Math.trunc(delta / 60), "hour")
    : minutes < 43200 ? relative.format(Math.trunc(delta / 1440), "day")
    : full;
  const stamp = new Date(time).toISOString();
  if (text === full) return <time dateTime={stamp}>{text}</time>;
  return <TooltipProvider delayDuration={150}><Tooltip>
    <TooltipTrigger asChild><time dateTime={stamp} tabIndex={0} className="rounded-sm focus-visible:outline-2 focus-visible:outline-focus">{text}</time></TooltipTrigger>
    <TooltipContent>{full}</TooltipContent>
  </Tooltip></TooltipProvider>;
}
