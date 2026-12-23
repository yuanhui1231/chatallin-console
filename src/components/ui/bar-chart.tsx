import { useId, useState, type KeyboardEvent } from "react";
import { cx } from "./utils";

export type ChartSeries = { key: string; label: string };
type Point = { label: string; shortLabel?: string };
export type BarChartProps = {
  label: string;
  formatValue?: (value: number) => string;
  emptyMessage?: string;
  className?: string;
} & (
  | { series?: undefined; data: readonly (Point & { value: number | null })[] }
  | { series: readonly ChartSeries[]; data: readonly (Point & { values: Record<string, number | null> })[]; stacked?: boolean }
);

function color(index: number) {
  return "var(--chart-" + (index % 8 + 1) + ")";
}

export function ChartLegend({ series, label = "图例" }: { series: readonly ChartSeries[]; label?: string }) {
  return <ul aria-label={label} className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs text-secondary">
    {series.map((item, i) => <li key={item.key} className="flex min-w-0 items-center gap-1.5 [overflow-wrap:anywhere]">
      <span aria-hidden="true" style={{backgroundColor:color(i)}} className="size-2 shrink-0 rounded-sm forced-colors:outline"/>{item.label}
    </li>)}
  </ul>;
}

function valid(value: number | null) {
  return value !== null && Number.isFinite(value) && value >= 0 ? value : null;
}

export function BarChart(props: BarChartProps) {
  const { label, data, formatValue = value => value.toLocaleString("zh-CN"), emptyMessage = "暂无数据", className } = props;
  const [active, setActive] = useState<number | null>(null);
  const description = useId();
  const series = props.series;
  const stacked = series && props.stacked;
  const values = series
    ? props.data.map(point => series.map(item => valid(point.values[item.key])))
    : props.data.map(point => [valid(point.value)]);
  if (!values.some(row => row.some(value => value !== null))) {
    return <div className={cx("text-xs text-secondary", className)}>{emptyMessage}</div>;
  }

  const max = values.reduce((peak, row) => Math.max(peak, row.reduce<number>((n, value) =>
    stacked ? n + (value ?? 0) : Math.max(n, value ?? 0), 0)), 0);
  const selected = active !== null && active < data.length ? active : null;
  const readings = values.map((row, i) => data[i].label + " " + row.map((value, j) =>
    (series ? series[j].label + " " : "") + (value === null ? "未知" : formatValue(value))).join(" · "));
  function inspect(event: KeyboardEvent<HTMLDivElement>) {
    switch (event.key) {
      case "Home": setActive(0); break;
      case "End": setActive(data.length - 1); break;
      case "ArrowLeft": setActive(Math.max(0, (selected ?? 0) - 1)); break;
      case "ArrowRight": setActive(Math.min(data.length - 1, (selected ?? -1) + 1)); break;
      case "Escape": setActive(null); break;
      default: return;
    }
    event.preventDefault();
  }

  return <div className={cx("relative min-w-0", className)}>
    {series && <ChartLegend series={series} />}
    <div role="status" aria-atomic="true" className="mb-1 min-h-5 text-right text-xs leading-5 text-secondary tabular-nums [overflow-wrap:anywhere]">
      {selected !== null && readings[selected]}
    </div>
    <div role="img" aria-label={label} aria-describedby={description} tabIndex={0}
      onFocus={() => setActive(0)} onBlur={() => setActive(null)} onKeyDown={inspect}
      onPointerLeave={event => { if (document.activeElement !== event.currentTarget) setActive(null); }}
      className="flex min-w-0 gap-1 rounded-md outline-offset-2 focus-visible:outline-2 focus-visible:outline-focus">
      {data.map((item, i) => {
        const row = values[i];
        return <div key={i} aria-hidden="true" className="flex min-w-0 flex-1 flex-col items-center gap-1.5"
          onPointerEnter={() => setActive(i)} onClick={event => { event.currentTarget.parentElement?.focus(); setActive(i); }}>
          <div className={cx("flex w-full items-end justify-center rounded-t-md border-0 border-b border-solid border-border-default",
            series ? "h-32" : "h-[76px]", selected === i && "bg-ghost-hover")}>
            <div className={cx("relative flex h-full w-[75%]", stacked ? "max-w-8 flex-col-reverse overflow-hidden rounded-t" : "items-end justify-center gap-px")}>
              {row.map((value, j) => value === null
                ? !stacked && <span key={j} className="min-w-0 max-w-6 flex-1 text-center text-xs text-secondary">—</span>
                : <div key={j} className={cx("forced-colors:bg-[Highlight] forced-colors:outline", !stacked && "min-w-0 max-w-6 flex-1 rounded-t-sm", !stacked && value > 0 && "min-h-px",
                  selected !== null && selected !== i && "opacity-50")}
                  style={{ backgroundColor: color(j), height: !value ? 0 : String(value / max * 100) + "%" }} />)}
              {stacked && row.includes(null) && <span className="absolute bottom-0 self-center rounded bg-surface-2 px-0.5 text-xs text-secondary">—</span>}
            </div>
          </div>
          <span className="max-w-full truncate text-[11px] text-secondary tabular-nums">{item.shortLabel ?? item.label}</span>
        </div>;
      })}
    </div>
    <span id={description} className="sr-only">{readings.join("，")}。可用左右方向键查看各项。</span>
  </div>;
}
