import { cx } from "./utils";

const colors = {
  accent: "bg-focus", success: "bg-success", warning: "bg-warning", danger: "bg-danger", neutral: "bg-muted",
};
type Tone = keyof typeof colors;
const strokes = { accent: "stroke-focus", success: "stroke-success", warning: "stroke-warning", danger: "stroke-danger", neutral: "stroke-muted" };
const track = "flex h-2 w-full overflow-hidden rounded-full bg-secondary-fill forced-colors:outline";
const percent = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 1 });

export type MeterProps = {
  label: string;
  value: number | null;
  max?: number;
  shape?: "bar" | "ring";
  tone?: Tone;
  compact?: boolean;
  className?: string;
};

export function Meter({ label, value, max = 100, tone, shape = "bar", compact = false, className }: MeterProps) {
  const valid = value !== null && Number.isFinite(value) && Number.isFinite(max) && max > 0;
  const now = valid ? Math.max(0, Math.min(value, max)) : 0;
  const ratio = valid ? now / max : 0;
  const color = tone ?? (ratio >= 0.9 ? "danger" : ratio >= 0.75 ? "warning" : "accent");
  const reading = valid ? percent.format(ratio) : "未知";

  return <div className={cx("flex min-w-0", shape === "ring" ? "items-center gap-3" : "flex-col gap-1.5", className)}>
    {valid && <div role="meter" aria-label={label} aria-valuemin={0} aria-valuenow={now}
      aria-valuemax={max} aria-valuetext={reading} className={shape === "ring" ? "size-10 shrink-0" : "order-last w-full"}>
      {shape === "ring" ? <svg viewBox="0 0 40 40" className="block size-full -rotate-90" fill="none" strokeWidth={3.5} aria-hidden="true">
        <circle cx={20} cy={20} r={18} className="stroke-secondary-fill" />
        <circle cx={20} cy={20} r={18} pathLength={100} strokeDasharray={100} strokeDashoffset={100 * (1 - ratio)}
          strokeLinecap={ratio > 0 ? "round" : "butt"} className={cx(strokes[color], "transition-[stroke-dashoffset] duration-300 motion-reduce:transition-none forced-colors:stroke-[Highlight]")} />
      </svg> : <div className={track}><div className={cx("rounded-full transition-[width] duration-300 motion-reduce:transition-none forced-colors:bg-[Highlight]", colors[color])} style={{ width: String(ratio * 100) + "%" }} /></div>}
    </div>}
    {(!compact || !valid) && <div aria-hidden={valid || undefined} className={cx("flex text-[13px] leading-5 text-secondary", shape === "ring" ? "flex-col gap-0.5" : "flex-wrap justify-between gap-x-2")}>
      <span>{label}</span><strong className="font-medium text-foreground tabular-nums">{reading}</strong>
    </div>}
  </div>;
}

type Segment = { label: string; value: number; tone?: Tone };
const palette: Tone[] = ["accent", "success", "warning", "neutral", "danger"];

export function StackedMeter({ label, segments, className }: { label: string; segments: Segment[]; className?: string }) {
  const total = segments.reduce((sum, item) => sum + item.value, 0);
  const valid = Number.isFinite(total) && segments.every(item => item.value >= 0);
  const summary = segments.map(item => item.label + " " + item.value.toLocaleString("zh-CN")).join("，");
  const swatch = (item: Segment, i: number) => colors[item.tone ?? palette[i % palette.length]];

  if (!valid || !segments.length) return <div className={cx("text-sm text-secondary", className)}>{label} · 未知</div>;
  return <div className={cx("flex min-w-0 flex-col gap-2 text-[13px]", className)}>
    <div className="font-medium">{label}</div>
    <div role="img" aria-label={label + "，" + summary} className={track}>
      {total > 0 && segments.map((item, i) => <span key={i} className={cx("forced-colors:border forced-colors:border-solid", swatch(item, i))}
        style={{ width: String(item.value / total * 100) + "%" }} />)}
    </div>
    <div aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-1 text-secondary">
      {segments.map((item, i) => <span key={i} className="inline-flex items-center gap-1.5">
        <span className={cx("size-2 rounded-full", swatch(item, i))}/>{item.label}
        <span className="font-medium text-foreground tabular-nums">{item.value.toLocaleString("zh-CN")}</span>
      </span>)}
    </div>
  </div>;
}
