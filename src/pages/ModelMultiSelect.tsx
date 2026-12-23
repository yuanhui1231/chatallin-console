import { useId, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Button, Popover, PopoverContent, PopoverTrigger, SearchInput, type FieldChild } from "../components/ui";
import { otherModality } from "./model-capabilities";

type Props = FieldChild & {
  onPicking?: (active: boolean) => void;
  models: string[];
  selected: string[];
  bound: Set<string>;
  placeholder: string;
  onChange: (ids: string[]) => void;
};

export function ModelMultiSelect({ models, selected, bound, placeholder, onChange, onPicking, ...field }: Props) {
  const [open, setVisible] = useState(false);
  function setOpen(value: boolean) {
    setVisible(value);
    onPicking?.(value);
    if (!value) setQuery("");
  }
  const [query, setQuery] = useState("");
  const [includeOther, setIncludeOther] = useState(false);
  const listId = useId();
  const chosen = new Set(selected);
  const matches = models.filter((id) => id.toLowerCase().includes(query.trim().toLowerCase()));
  const visible = matches.filter((id) => includeOther || !otherModality(id) || chosen.has(id));
  const selectable = visible.filter((id) => !bound.has(id));
  const all = selectable.length > 0 && selectable.every((id) => chosen.has(id));

  function move(event: KeyboardEvent) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const items = Array.from(document.getElementById(listId)?.querySelectorAll<HTMLButtonElement>('button:enabled') ?? []);
    const current = items.findIndex((item) => item === document.activeElement);
    const next = event.key === "ArrowDown" ? current + 1 : current < 0 ? items.length - 1 : current - 1;
    items[next]?.focus();
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button {...field} type="button" role="combobox" aria-label="上游模型" aria-expanded={open}
          disabled={!models.length} onKeyDown={(e) => { if (e.key === "ArrowDown") setOpen(true); }}
          className="flex h-[var(--ds-control-md)] w-full min-w-0 items-center gap-2 rounded-lg border-0 bg-field px-2 text-left text-inherit enabled:hover:bg-[var(--fill-secondary-hover)] disabled:opacity-50">
          <span className="min-w-0 flex-1 truncate">{selected.length > 1 ? `已选 ${selected.length} 个模型` : selected[0] || placeholder}</span>
          {!!models.length && !selected.length && <span className="text-xs text-secondary">可多选</span>}
          <ChevronDown size={15} className="shrink-0 text-secondary" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={12} aria-label="选择上游模型" onKeyDown={move}
        className="flex max-h-[min(420px,var(--radix-popover-content-available-height))] w-[var(--radix-popover-trigger-width)] max-w-[var(--radix-popover-content-available-width)] flex-col gap-1 !rounded-xl !p-2">
        <SearchInput className="shrink-0" aria-label="搜索上游模型" placeholder="搜索模型 ID" value={query} onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (selectable.length === 1 && !all) onChange([...selected, selectable[0]]);
            }
          }} />
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-1">
          <Button size="xs" variant="ghost" disabled={!selectable.length} onClick={() => {
            const subset = new Set(selectable);
            onChange(all ? selected.filter((id) => !subset.has(id)) : [...new Set([...selected, ...selectable])]);
          }}>{all ? "取消全选" : query.trim() ? "全选搜索结果" : "全选"} ({selectable.length})</Button>
          {(includeOther || matches.length > visible.length) && (
            <Button size="xs" variant="ghost" aria-pressed={includeOther} onClick={() => setIncludeOther(!includeOther)}>
              {includeOther ? "隐藏其他类型" : `显示其他类型 (${matches.length - visible.length})`}
            </Button>
          )}
        </div>
        <div id={listId} role="listbox" aria-label="模型列表" aria-multiselectable="true" className="min-h-0 overflow-y-auto overscroll-contain">
          {!visible.length && <p className="my-3 text-center text-[13px] text-secondary">没有匹配的模型</p>}
          {visible.map((id) => (
            <button type="button" key={id} role="option" aria-selected={chosen.has(id)} disabled={bound.has(id)}
              onClick={() => onChange(chosen.has(id) ? selected.filter((item) => item !== id) : [...selected, id])}
              className="flex w-full items-center gap-2 rounded-lg border-0 bg-transparent px-2 py-2 text-left text-inherit enabled:hover:bg-[var(--fill-ghost-hover)] aria-selected:bg-[var(--fill-selected)] disabled:opacity-50">
              <span aria-hidden className={`grid size-4 shrink-0 place-items-center rounded border border-solid ${chosen.has(id) ? "border-transparent bg-primary-fill text-on-primary" : "border-border-strong"}`}>
                {chosen.has(id) && <Check size={12} strokeWidth={3} />}
              </span>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{id}</span>
              {bound.has(id) ? <span className="text-xs">已绑定</span> : otherModality(id) && <span className="text-xs text-secondary">其他类型</span>}
            </button>
          ))}
        </div>
        <div className="flex shrink-0 items-center gap-2 border-0 border-t border-solid border-border-default pt-2">
          <span role="status" className="mr-auto pl-1 text-[13px] text-secondary">已选 {selected.length} 个</span>
          <Button size="sm" variant="ghost" disabled={!selected.length} onClick={() => onChange([])}>清空</Button>
          <Button size="sm" variant="primary" onClick={() => setOpen(false)}>完成</Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
