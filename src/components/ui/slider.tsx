import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, useState, type ComponentPropsWithoutRef } from "react";
import { RadioGroup as RRadio, Slider as RSlider } from "radix-ui";
import { cx } from "./utils";

type SliderProps = Omit<ComponentPropsWithoutRef<typeof RSlider.Root>, "children" | "orientation"> & { orientation?: "horizontal"; thumbLabels?: string[] };
export const Slider = forwardRef<HTMLSpanElement, SliderProps>(function Slider({ className, value, defaultValue, thumbLabels, "aria-label": label, "aria-labelledby": labelledBy, ...props }, ref) {
  const count = value?.length ?? defaultValue?.length ?? 1;
  return <RSlider.Root {...props} ref={ref} value={value} defaultValue={defaultValue} className={cx("ds-slider relative flex h-[var(--ds-control-md)] w-full touch-none select-none items-center data-[disabled]:opacity-40", className)}>
    <RSlider.Track className="relative h-6 w-full grow overflow-hidden rounded-lg bg-[var(--ds-slider-track)] forced-colors:outline forced-colors:outline-1 forced-colors:outline-[CanvasText]"><RSlider.Range className="absolute h-full bg-[var(--ds-slider-fill)] forced-colors:bg-[Highlight]"/></RSlider.Track>
    {Array.from({ length: count }, (_, index) => <RSlider.Thumb key={index} aria-label={thumbLabels?.[index] ?? label} aria-labelledby={thumbLabels?.[index] ? undefined : labelledBy} className="block h-6 w-5 rounded-lg bg-[var(--ds-slider-handle)] shadow-[0_0_0_1px_var(--border-subtle),0_0_12px_rgba(0,0,0,0.06)] outline-none transition-transform duration-[120ms] ease-[cubic-bezier(.34,1.3,.64,1)] active:scale-[1.12] focus-visible:[box-shadow:var(--ds-focus-ring)] data-[disabled]:cursor-not-allowed motion-reduce:transition-none forced-colors:border forced-colors:border-solid forced-colors:border-[CanvasText] forced-colors:focus-visible:outline forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-[Highlight]"/>)}
  </RSlider.Root>;
});

type SegmentedControlProps = Omit<ComponentPropsWithoutRef<typeof RRadio.Root>, "orientation"> & { orientation?: "horizontal" };
export const SegmentedControl = forwardRef<HTMLDivElement, SegmentedControlProps>(function SegmentedControl({ children, className, value, defaultValue, onValueChange, ...props }, ref) {
  const root = useRef<HTMLDivElement>(null);
  const [internalValue, setInternalValue] = useState(defaultValue);
  const selected = value === undefined ? internalValue : value;
  const [indicator, setIndicator] = useState<{ left: number; width: number } | null>(null);
  useImperativeHandle(ref, () => root.current!);
  useLayoutEffect(() => {
    const container = root.current;
    if (!container) return;
    const measure = () => {
      const item = container.querySelector<HTMLElement>('[role=radio][data-state=checked]');
      setIndicator(item ? { left: item.offsetLeft, width: item.offsetWidth } : null);
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    container.querySelectorAll<HTMLElement>('[role=radio]').forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, [selected, children]);
  return <RRadio.Root {...props} ref={root} value={selected} onValueChange={(next) => { if (value === undefined) setInternalValue(next); onValueChange?.(next); }} className={cx("ds-segmented relative inline-flex h-[var(--ds-control-md)] w-fit max-w-full shrink-0 items-stretch rounded-lg bg-[var(--fill-field)] p-px", className)}>
    <span aria-hidden="true" className="pointer-events-none absolute top-px bottom-px left-0 rounded-[7px] bg-[var(--surface-2)] shadow-[0_0_0_1px_var(--border-subtle)] transition-[transform,width] duration-[120ms] ease-[cubic-bezier(.34,1.3,.64,1)] motion-reduce:transition-none forced-colors:border forced-colors:border-solid forced-colors:border-[Highlight]" style={{ width: indicator?.width ?? 0, transform: `translateX(${indicator?.left ?? 0}px)`, visibility: indicator ? "visible" : "hidden" }}/>{children}
  </RRadio.Root>;
});
export const SegmentedControlItem = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<typeof RRadio.Item>>(function SegmentedControlItem({ children, className, ...props }, ref) {
  return <RRadio.Item {...props} ref={ref} className={cx("relative z-[1] inline-flex h-full shrink-0 select-none items-center justify-center rounded-[6px] border-0 bg-transparent px-3 ![font-family:inherit] !text-[length:var(--ds-text-body)] !leading-5 !font-[435] !text-[color:var(--ds-control-text)] disabled:cursor-not-allowed disabled:!opacity-40 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:!outline-transparent focus-visible:[box-shadow:var(--ds-focus-ring)] forced-colors:focus-visible:!outline-[Highlight]", className)}>{children}</RRadio.Item>;
});
