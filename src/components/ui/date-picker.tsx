import { useEffect, useLayoutEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { CalendarDays } from "lucide-react";
import { DayPicker } from "react-day-picker";
import { zhCN } from "react-day-picker/locale";
import { Input } from "./fields";
import { Popover, PopoverContent, PopoverTrigger } from "./overlays";
import { formatDate, parseDate, longDate } from "./date-utils";
import { CalendarDay } from "./calendar-day";

export function DatePicker({
  value,
  defaultValue,
  onChange,
  min,
  max,
  disabled,
  readOnly,
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [internal, setInternal] = useState(String(defaultValue ?? ""));
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (disabled || readOnly) setOpen(false);
  }, [disabled, readOnly]);
  const current = String(value ?? internal);
  const selected = parseDate(current);
  const minimum = parseDate(String(min ?? ""));
  const maximum = parseDate(String(max ?? ""));
  const calendarMonth = (date: Date) => (minimum && date < minimum ? minimum : maximum && date > maximum ? maximum : date);
  const [month, setMonth] = useState(() => calendarMonth(selected ?? new Date()));
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    const valid = !current || (selected && (!minimum || selected >= minimum) && (!maximum || selected <= maximum));
    input.setCustomValidity(valid ? "" : "请输入有效范围内的日期（YYYY-MM-DD）");
  }, [current, min, max]);
  useEffect(() => {
    const form = inputRef.current?.form;
    const reset = () => {
      window.setTimeout(() => setInternal(inputRef.current?.value ?? ""), 0);
    };
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, []);
  function choose(date: Date | undefined) {
    if (disabled || readOnly || !date || !inputRef.current) return;
    const input = inputRef.current;
    // Use the native setter so React receives a real input event for controlled forms.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, formatDate(date));
    input.dispatchEvent(new Event("input", { bubbles: true }));
    setOpen(false);
  }
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setMonth(calendarMonth(parseDate(inputRef.current?.value ?? "") ?? new Date()));
        setOpen(next);
      }}
    >
      <div className="ds-date-picker">
        <Input
          {...props}
          ref={inputRef}
          className={className}
          type="text"
          inputMode={props.inputMode ?? "text"}
          placeholder={props.placeholder ?? "YYYY-MM-DD"}
          value={value}
          defaultValue={defaultValue}
          disabled={disabled}
          readOnly={readOnly}
          onChange={(event) => {
            if (value === undefined) setInternal(event.target.value);
            onChange?.(event);
          }}
        />
        <PopoverTrigger asChild>
          <button className="ds-date-trigger" type="button" aria-label="打开日历" disabled={disabled || readOnly}>
            <CalendarDays size={16} aria-hidden="true" />
          </button>
        </PopoverTrigger>
      </div>
      <PopoverContent className="ds-calendar-popover" align="end" collisionPadding={12} aria-label="选择日期">
        <DayPicker
          mode="single"
          required
          selected={selected}
          month={month}
          onMonthChange={setMonth}
          onSelect={choose}
          startMonth={minimum}
          endMonth={maximum}
          locale={zhCN}
          weekStartsOn={1}
          showOutsideDays
          fixedWeeks
          autoFocus
          components={{ Day: CalendarDay }}
          disabled={[...(minimum ? [{ before: minimum }] : []), ...(maximum ? [{ after: maximum }] : [])]}
          labels={{
            labelDayButton: (date, modifiers) =>
              (modifiers.selected ? "已选择 " : "") + (modifiers.today ? "今天 " : "") + longDate(date),
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
