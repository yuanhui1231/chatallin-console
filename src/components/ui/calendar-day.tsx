import { Day, type DayProps } from "react-day-picker";

export function CalendarDay({ day, modifiers, children, ...props }: DayProps) {
  if (modifiers.outside && modifiers.hidden) {
    return <Day {...props} day={day} modifiers={modifiers} aria-hidden="true"><span className="ds-calendar-outside-disabled">{day.date.getDate()}</span></Day>;
  }
  return <Day {...props} day={day} modifiers={modifiers}>{children}</Day>;
}
