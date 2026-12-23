import { forwardRef, useImperativeHandle, useRef, type ComponentPropsWithoutRef } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Input } from "./fields";
import { cx } from "./utils";

export type NumberInputProps = Omit<ComponentPropsWithoutRef<"input">, "type"> & { showSteppers?: boolean };

export const NumberInput = forwardRef<HTMLInputElement, NumberInputProps>(function NumberInput(
  { showSteppers = true, className, ...props }, ref,
) {
  const input = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => input.current!, []);
  const steppers = showSteppers && props.step !== "any";

  function adjust(direction: number) {
    const field = input.current;
    if (!field || field.readOnly || field.matches(":disabled")) return;
    field.focus();
    const before = field.value;
    // Native stepping respects the browser's decimal step base, min and max.
    if (direction > 0) field.stepUp();
    else field.stepDown();
    if (before !== field.value) field.dispatchEvent(new Event("input", { bubbles: true }));
  }

  return <div className="relative min-w-0">
    <Input {...props} type="number" ref={input}
      className={cx("tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none", steppers && "!pr-9", className)} />
    {steppers && <div className="absolute inset-y-px right-px flex w-7 flex-col overflow-hidden rounded-r-lg">
      {[ChevronUp, ChevronDown].map((Icon, i) => <button key={i} type="button" tabIndex={-1}
        disabled={props.disabled || props.readOnly} aria-label={i === 0 ? "增加数值" : "减少数值"}
        aria-controls={props.id} onMouseDown={event => event.preventDefault()} onClick={() => adjust(i === 0 ? 1 : -1)}
        className="grid min-h-0 flex-1 place-items-center border-0 bg-transparent p-0 !text-secondary enabled:hover:bg-ghost-hover enabled:active:bg-selected">
        <Icon aria-hidden="true" size={13} />
      </button>)}
    </div>}
  </div>;
});
