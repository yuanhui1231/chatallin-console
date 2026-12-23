import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";
import { DayPicker, type DateRange } from "react-day-picker";
import { zhCN } from "react-day-picker/locale";
import { Button } from "./button";
import { formatDate, parseDate, longDate, weekday } from "./date-utils";
import { CalendarDay } from "./calendar-day";
import { Popover, PopoverContent, PopoverTrigger } from "./overlays";
import { cx } from "./utils";

export type DateRangeValue = { from: string; to: string } | null;
export type DateRangeFilterProps = {
  label: string;
  allowAllTime?: boolean;
  value?: DateRangeValue;
  defaultValue?: DateRangeValue;
  onValueChange?: (value: DateRangeValue) => void;
  min?: string;
  max?: string;
  today?: string;
  disabled?: boolean;
  className?: string;
};

function toCalendarRange(value: DateRangeValue): DateRange | undefined {
  if (!value) return undefined;
  const from = parseDate(value.from); const to = parseDate(value.to);
  return from && to && from <= to ? { from, to } : undefined;
}
function sameRange(a: DateRangeValue, b: DateRangeValue) { return a === b || (!!a && !!b && a.from === b.from && a.to === b.to); }
function shortDate(date: Date) { return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}${weekday(date)}`; }

export function DateRangeFilter({ label, allowAllTime = true, value, defaultValue = null, onValueChange, min, max, today, disabled, className }: DateRangeFilterProps) {
  const [internal, setInternal] = useState<DateRangeValue>(defaultValue);
  const current = value === undefined ? internal : value;
  const reference = parseDate(today ?? "") ?? parseDate(formatDate(new Date()))!;
  const minimum = parseDate(min ?? ""); const maximum = parseDate(max ?? "");
  const end = maximum && maximum < reference ? maximum : reference;
  const calendarMonth = (date: Date) => minimum && date < minimum ? minimum : maximum && date > maximum ? maximum : date;
  const [open, setOpen] = useState(false);
  useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
  const [draft, setDraft] = useState<DateRange | undefined>(() => toCalendarRange(current));
  const [changed, setChanged] = useState(false);
  const [chosenPreset, setChosenPreset] = useState<{ value: DateRangeValue; label: string } | null>(null);
  const [month, setMonth] = useState(() => calendarMonth(toCalendarRange(current)?.to ?? end));
  const [activePreset, setActivePreset] = useState(0);
  const presetRefs = useRef<(HTMLLIElement | null)[]>([]);

  function recent(days: number): DateRangeValue {
    const from = new Date(end); from.setDate(from.getDate() - (days - 1));
    if (minimum && minimum > end) return null;
    return { from: formatDate(minimum && from < minimum ? minimum : from), to: formatDate(end) };
  }
  const sevenDays = recent(7); const thirtyDays = recent(30);
  const selectedLabel = !current ? "所有时间" : chosenPreset && sameRange(current, chosenPreset.value) ? chosenPreset.label : `${current.from} – ${current.to}`;
  const presets = [...(allowAllTime ? [{ label: "所有时间", value: null, disabled: false }] : []), { label: "最近 7 天", value: sevenDays, disabled: !sevenDays }, { label: "最近 30 天", value: thirtyDays, disabled: !thirtyDays }];
  const selectedPreset = changed ? -1 : presets.findIndex((preset) => preset.label === selectedLabel);
  function commit(next: DateRangeValue, preset?: string) {
    if (disabled) return;
    setChosenPreset(preset ? { value: next, label: preset } : null);
    if (!sameRange(current, next)) { if (value === undefined) setInternal(next); onValueChange?.(next); }
    setOpen(false);
  }
  function toggle(next: boolean) {
    if (next) { setDraft(toCalendarRange(current)); setMonth(calendarMonth(toCalendarRange(current)?.to ?? end)); setChanged(false); setActivePreset(Math.max(0, presets.findIndex((preset) => preset.label === selectedLabel))); }
    setOpen(next);
  }
  function handlePresetKey(event: KeyboardEvent<HTMLUListElement>) {
    const enabled = presets.map((preset, index) => preset.disabled ? -1 : index).filter((index) => index >= 0);
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault(); const preset = presets[activePreset];
      if (preset && !preset.disabled) commit(preset.value, preset.label);
      return;
    }
    const position = enabled.indexOf(activePreset);
    let next: number | undefined;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") next = enabled[(position + 1) % enabled.length];
    if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = enabled[(position - 1 + enabled.length) % enabled.length];
    if (event.key === "Home") next = enabled[0];
    if (event.key === "End") next = enabled[enabled.length - 1];
    if (next !== undefined) { event.preventDefault(); setActivePreset(next); presetRefs.current[next]?.focus(); }
  }
  return <Popover open={open} onOpenChange={toggle}>
    <PopoverTrigger asChild><button type="button" className={cx("ds-date-range-trigger", className)} disabled={disabled}><span className="ds-date-range-prefix">{label}</span><span className="ds-date-range-value">{selectedLabel}</span><ChevronDown size={15} aria-hidden="true"/></button></PopoverTrigger>
    <PopoverContent className="ds-date-range-popover flex flex-col !overflow-hidden" align="start" collisionPadding={12} aria-label={label}>
      <div className="ds-date-range-body min-h-0 overflow-y-auto overscroll-contain max-[364px]:flex-col">
        <ul className="ds-date-range-presets max-[364px]:!flex-none max-[364px]:!flex-row max-[364px]:flex-wrap max-[364px]:justify-center max-[364px]:!border-r-0 max-[364px]:border-b max-[364px]:border-b-solid max-[364px]:border-border-default max-[364px]:[&>li]:!px-1.5 [&>li]:flex [&>li]:items-center [&>li[aria-selected=true]]:bg-selected" role="listbox" aria-label="快捷时间范围" onKeyDown={handlePresetKey}>
          {presets.map((preset, index) => <li key={preset.label} role="option" aria-selected={selectedPreset === index} aria-disabled={preset.disabled || undefined} tabIndex={!preset.disabled && activePreset === index ? 0 : -1} ref={(element) => { presetRefs.current[index] = element; }} onFocus={() => setActivePreset(index)} onClick={() => { if (!preset.disabled) commit(preset.value, preset.label); }}>{preset.label}</li>)}
        </ul>
        <div className="ds-date-range-calendar max-[364px]:self-center">
          <DayPicker mode="range" required selected={draft} onSelect={(range) => { setDraft(range); setChanged(true); }} month={month} onMonthChange={setMonth} startMonth={minimum} endMonth={maximum} today={reference} locale={zhCN} weekStartsOn={1} showOutsideDays fixedWeeks autoFocus components={{ Day: CalendarDay }} disabled={[...(minimum ? [{ before: minimum }] : []), ...(maximum ? [{ after: maximum }] : [])]} labels={{ labelDayButton: (date, modifiers) => {
            const range = modifiers.selected && (modifiers.range_start || modifiers.range_end) && draft?.from && draft.to ? `选定的范围：${shortDate(draft.from)} 至 ${shortDate(draft.to)}, ` : "";
            const prefix = `${modifiers.selected ? "已选择 " : ""}${modifiers.today ? "今天，即 " : ""}`;
            const last = maximum && formatDate(date) === formatDate(maximum) ? ", 最后一个可用日期" : "";
            return `${prefix}${range}${longDate(date)}${last}`;
          } }} />
        </div>
      </div>
      <div className="ds-date-range-actions shrink-0 !mt-0 px-2 pb-2 max-[364px]:w-[212px] max-[364px]:self-center"><Button variant="primary" disabled={!changed || !draft?.from} onClick={() => { if (draft?.from) commit({ from: formatDate(draft.from), to: formatDate(draft.to ?? draft.from) }); }}>应用</Button></div>
    </PopoverContent>
  </Popover>;
}
