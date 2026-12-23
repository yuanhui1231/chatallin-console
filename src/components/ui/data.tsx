import { useEffect, useState, type HTMLAttributes, type ReactNode } from "react";
import { Avatar as RAvatar } from "radix-ui";
import { Button } from "./button";
import { cx } from "./utils";

export function Table({ className, ...props }: HTMLAttributes<HTMLTableElement>) {
  return <div className="min-w-0 overflow-x-auto"><table {...props} className={cx("w-full !border-separate !border-spacing-0 whitespace-nowrap !text-left !text-[length:var(--ds-text-body)] !leading-[var(--ds-leading-body)] !font-normal !text-[color:var(--foreground)] [&_th]:!h-[var(--ds-control-md)] [&_th]:!border-0 [&_th]:!bg-transparent [&_th]:!px-3 [&_th]:!pt-0 [&_th]:!pb-[5px] [&_th]:!align-bottom [&_th]:!text-[length:var(--ds-text-footnote)] [&_th]:!leading-[var(--ds-leading-caption)] [&_th]:!font-medium [&_th]:!text-[color:var(--secondary)] [&_tbody_tr]:bg-[linear-gradient(var(--fill-field),var(--fill-field))] [&_tbody_tr]:bg-top [&_tbody_tr]:bg-no-repeat [&_tbody_tr]:[background-size:calc(100%-1.5rem)_1px] [&_td]:!box-content [&_td]:!h-7 [&_td]:!border-0 [&_td]:!bg-transparent [&_td]:!px-3 [&_td]:!py-2 [&_td]:!text-[color:var(--foreground)]", className)}/></div>;
}
export type DataColumn<T> = { key: string; header: string; cell: (row: T) => ReactNode; sortValue?: (row: T) => string | number };
export function DataTable<T>({ label, rows, columns, rowKey, pageSize = 10, emptyMessage = "暂无数据" }: { label?: string; rows: T[]; columns: DataColumn<T>[]; rowKey: (row: T) => string; pageSize?: number; emptyMessage?: string }) {
  const [page, setPage] = useState(1); const [sort, setSort] = useState<{ key: string; direction: "asc" | "desc" }>();
  const size = Math.max(1, Math.floor(pageSize) || 1); const pages = Math.max(1, Math.ceil(rows.length / size)); const activePage = Math.min(page, pages);
  useEffect(() => { if (page !== activePage) setPage(activePage); }, [activePage, page]);
  const column = columns.find((item) => item.key === sort?.key);
  const sorted = [...rows];
  if (sort && column?.sortValue) { const getValue = column.sortValue; sorted.sort((a, b) => { const left = getValue(a); const right = getValue(b); const comparison = typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right)); return sort.direction === "asc" ? comparison : -comparison; }); }
  return <div className="ds-data-table"><Table aria-label={label}><thead><tr>{columns.map((item) => <th key={item.key} scope="col" aria-sort={sort?.key === item.key ? (sort.direction === "asc" ? "ascending" : "descending") : undefined}>{item.sortValue ? <button type="button" className="ds-sort" onClick={() => { setSort({ key: item.key, direction: sort?.key === item.key && sort.direction === "asc" ? "desc" : "asc" }); setPage(1); }}>{item.header} <span aria-hidden="true">{sort?.key === item.key ? (sort.direction === "asc" ? "↑" : "↓") : "↕"}</span></button> : item.header}</th>)}</tr></thead><tbody>{sorted.slice((activePage - 1) * size, activePage * size).map((row) => <tr key={rowKey(row)}>{columns.map((item) => <td key={item.key}>{item.cell(row)}</td>)}</tr>)}{rows.length === 0 && <tr><td colSpan={columns.length} className="ds-table-empty"><span className="text-muted">{emptyMessage}</span></td></tr>}</tbody></Table><Pagination label={label && label + "分页"} page={activePage} totalPages={pages} onPageChange={setPage} /></div>;
}
export function Pagination({ label = "分页", page, totalPages, onPageChange }: { label?: string; page: number; totalPages: number; onPageChange: (page: number) => void }) { const total = Math.max(1, totalPages); const current = Math.min(Math.max(1, page), total); return <nav className="ds-pagination flex-wrap" aria-label={label}><span aria-live="polite" aria-atomic="true">第 {current} / {total} 页</span><div><Button size="sm" variant="outline" disabled={current <= 1} onClick={() => onPageChange(current - 1)}>上一页</Button><Button size="sm" variant="outline" disabled={current >= total} onClick={() => onPageChange(current + 1)}>下一页</Button></div></nav>; }
export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: string; action?: ReactNode }) { return <div className="ds-empty">{icon && <div className="ds-empty-icon" aria-hidden="true">{icon}</div>}<strong>{title}</strong>{description && <p>{description}</p>}{action}</div>; }
export function Avatar({ src, alt, fallback }: { src?: string; alt: string; fallback: string }) { return <RAvatar.Root className="ds-avatar"><RAvatar.Image className="ds-avatar-image" src={src} alt={alt}/><RAvatar.Fallback className="ds-avatar-fallback" aria-label={alt}>{fallback}</RAvatar.Fallback></RAvatar.Root>; }
export function StatusIndicator({ status, children }: { status: "success" | "warning" | "danger" | "neutral"; children: ReactNode }) { return <span className={cx("ds-status", `ds-status--${status}`)}><span className="ds-status-dot" aria-hidden="true"/>{children}</span>; }
export function CodeBlock({ code, language }: { code: string; language?: string }) {
  return <div className="ds-code-block">
    <div className="ds-code-header">
      <span>{language ?? "Code"}</span>
      <CopyCode key={code} code={code} />
    </div>
    <pre><code>{code}</code></pre>
  </div>;
}

function CopyCode({ code }: { code: string }) {
  const [feedback, setFeedback] = useState<"idle" | "copied" | "error">("idle");
  useEffect(() => {
    if (feedback !== "copied") return;
    const timer = window.setTimeout(() => setFeedback("idle"), 2000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setFeedback("copied");
    } catch {
      setFeedback("error");
    }
  }

  return <div className="flex min-w-0 items-center gap-2">
    <span className={feedback === "error" ? "whitespace-normal text-danger" : "ds-sr-only"} role="status">
      {feedback === "error" ? "复制失败，请手动选择文本" : feedback === "copied" ? "已复制" : ""}
    </span>
    <Button size="sm" variant="ghost" onClick={copy}>{feedback === "copied" ? "已复制" : "复制"}</Button>
  </div>;
}
