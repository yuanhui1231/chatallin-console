import { useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { Badge, IconButton, Radio, RadioGroup } from "../components/ui";
import { cx } from "../components/ui/utils";
import { displayCandidates, modelId, type Catalog, type DisplayDraft } from "./routing-catalog";

type Props = {
  data: Catalog;
  draft: DisplayDraft;
  disabled: boolean;
  onChange: (draft: DisplayDraft) => void;
};

export function ModelDisplayEditor({ data, draft, disabled, onChange }: Props) {
  const groupId = useId();
  const list = useRef<HTMLOListElement>(null);
  const keyboardMove = useRef<{ index: number; up: boolean } | null>(null);
  const [drag, setDrag] = useState<{ from: number; over: number }>();
  const [announcement, setAnnouncement] = useState("");
  const models = new Map(data.logical_models.map((model) => [model.id, model]));
  const available = displayCandidates(data);
  const { default_model_id: pinned, model_ids: order } = draft;
  const preview = pinned && available.has(pinned) ? pinned : order.find((id) => available.has(id));

  // The old arrow may become disabled when a row reaches either end.
  useLayoutEffect(() => {
    const moved = keyboardMove.current;
    if (!moved) return;
    keyboardMove.current = null;
    const row = list.current?.children[moved.index];
    const buttons = row?.querySelectorAll<HTMLButtonElement>("button[data-move]:enabled");
    if (!buttons?.length) return;
    buttons[moved.up ? 0 : buttons.length - 1].focus();
  }, [order]);

  function move(from: number, to: number, keyboard = false) {
    if (disabled || from === to || to < 0 || to >= order.length) return;
    if (keyboard) keyboardMove.current = { index: to, up: to < from };
    const next = [...order];
    const [id] = next.splice(from, 1);
    next.splice(to, 0, id);
    onChange({ ...draft, model_ids: next });
    setAnnouncement(`${models.get(id)?.name} 已移至第 ${to + 1} 位，共 ${order.length} 项`);
  }

  return (
    <RadioGroup
      aria-label="默认模型"
      orientation="vertical"
      disabled={disabled}
      value={pinned ?? "auto"}
      onValueChange={(value) => onChange({ ...draft, default_model_id: value === "auto" ? null : value })}
      className="grid min-w-0 gap-3"
    >
      <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl bg-[var(--ds-secondary-fill)] px-3 py-2.5">
        <span className="grid gap-0.5">
          <span className="text-sm font-medium">跟随排序</span>
          <span className="text-[13px] leading-5 text-secondary">新对话默认选中列表中第一个可用模型</span>
        </span>
        <span className="grid size-8 shrink-0 place-items-center">
          <Radio aria-label="跟随排序" value="auto" />
        </span>
      </label>
      <div className="min-w-0">
        <div className="flex items-center justify-between px-3 pb-1 text-[13px] text-secondary" aria-hidden="true">
          <span>显示顺序</span>
          <span className="w-8 text-center">默认</span>
        </div>
        <ol ref={list} className="m-0 max-h-[44dvh] list-none overflow-y-auto p-0" aria-label="模型显示顺序">
          {order.map((id, index) => {
            const row = models.get(id);
            if (!row) return null;
            const selectable = available.has(id);
            const target = drag?.over === index && drag.from !== index;
            return (
              <li
                key={id}
                className={cx(
                  "flex items-center gap-1.5 border-0 border-t border-solid border-border-default px-3 py-2.5 sm:gap-2",
                  drag?.from === index && "opacity-50",
                  target && "bg-selected",
                  target && (drag.from < index ? "shadow-[inset_0_-2px_var(--primary-fill)]" : "shadow-[inset_0_2px_var(--primary-fill)]"),
                )}
                onDragOver={(event) => {
                  if (!drag || disabled) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  if (drag.over !== index) setDrag({ ...drag, over: index });
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  if (drag) move(drag.from, index);
                  setDrag(undefined);
                }}
              >
                <span
                  draggable={!disabled}
                  aria-hidden="true"
                  className="-ml-1 hidden cursor-grab items-center py-2 pr-1 text-secondary active:cursor-grabbing sm:inline-flex"
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", id);
                    setDrag({ from: index, over: index });
                  }}
                  onDragEnd={() => setDrag(undefined)}
                >
                  <GripVertical size={16} />
                </span>
                <span className="min-w-4 text-center text-[13px] text-secondary tabular-nums" aria-hidden="true">{index + 1}</span>
                <label
                  className={cx("grid min-w-0 flex-1 gap-0.5 pr-1", selectable && !disabled && "cursor-pointer")}
                  htmlFor={`${groupId}-${id}`}
                >
                  <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                    <span className="text-sm font-medium leading-5 [overflow-wrap:anywhere]">{row.name}</span>
                    {id === preview && <Badge variant="info">默认预览</Badge>}
                    {!selectable && <Badge>{!row.enabled ? "已停用" : !row.published ? "未发布" : "暂无可用绑定"}</Badge>}
                  </span>
                  <span className="break-all font-mono text-xs leading-4 text-secondary">{modelId(row)}</span>
                </label>
                <div className="flex shrink-0 items-center">
                  <IconButton
                    label={`上移 ${row.name}`}
                    variant="ghost"
                    data-move="up"
                    disabled={disabled || index === 0}
                    onClick={(event) => move(index, index - 1, event.detail === 0)}
                  >
                    <ArrowUp size={16} />
                  </IconButton>
                  <IconButton
                    label={`下移 ${row.name}`}
                    variant="ghost"
                    data-move="down"
                    disabled={disabled || index === order.length - 1}
                    onClick={(event) => move(index, index + 1, event.detail === 0)}
                  >
                    <ArrowDown size={16} />
                  </IconButton>
                </div>
                <label className={cx("grid size-8 shrink-0 place-items-center", selectable ? "cursor-pointer" : "cursor-not-allowed")}>
                  <Radio id={`${groupId}-${id}`} aria-label={`设为默认模型，${row.name}`} value={id} disabled={!selectable} />
                </label>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="sr-only" aria-live="polite">{announcement}</div>
    </RadioGroup>
  );
}
