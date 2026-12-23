import { useId, useRef, useState, type DragEvent, type ReactNode } from "react";
import { FileText, Upload, X } from "lucide-react";
import { Button, IconButton } from "./button";
import { cx } from "./utils";

type DropZoneProps = {
  label: string;
  disabled?: boolean;
  onFiles: (files: File[]) => void;
  children: ReactNode;
  className?: string;
};

export function DropZone({ label, disabled, onFiles, children, className }: DropZoneProps) {
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);
  function accepts(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes("Files")) return false;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = disabled ? "none" : "copy";
    return !disabled;
  }
  return <div role="group" aria-label={label} aria-disabled={disabled} data-dragging={dragging && !disabled}
    onDragEnter={event => { if (accepts(event)) { depth.current++; setDragging(true); } }}
    onDragOver={accepts}
    onDragLeave={() => { depth.current = Math.max(0, depth.current - 1); if (!depth.current) setDragging(false); }}
    onDrop={event => {
      depth.current = 0;
      setDragging(false);
      if (accepts(event) && event.dataTransfer.files.length) onFiles(Array.from(event.dataTransfer.files));
    }}
    className={cx("flex min-w-0 flex-col items-center gap-2 rounded-xl border border-dashed border-border-strong bg-field p-5 text-center text-sm transition-colors data-[dragging=true]:border-focus data-[dragging=true]:bg-[var(--ds-info-surface)] aria-disabled:opacity-50 motion-reduce:transition-none", className)}>
    {children}
  </div>;
}

export type FileUploadProps = {
  label: string;
  accept?: string;
  maxFiles?: number;
  maxBytes?: number;
  disabled?: boolean;
  files?: readonly File[];
  onFilesChange?: (files: File[]) => void;
};

function matches(file: File, accept: string) {
  const types = accept.toLowerCase().split(",").map(item => item.trim()).filter(Boolean);
  return !types.length || types.some(type => {
    if (type === "*/*") return true;
    if (type.startsWith(".")) return file.name.toLowerCase().endsWith(type);
    if (type.endsWith("/*")) return file.type.startsWith(type.slice(0, -1));
    return file.type === type;
  });
}
function size(bytes: number) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 ** 2) return Number((bytes / 1024).toFixed(1)) + " KB";
  return Number((bytes / 1024 ** 2).toFixed(1)) + " MB";
}
const identity = (file: File) => [file.name, file.size, file.lastModified].join(":");

export function FileUpload({ label, accept = "", maxFiles = 1, maxBytes, disabled, files, onFilesChange }: FileUploadProps) {
  const [local, setLocal] = useState<File[]>([]);
  const [error, setError] = useState("");
  const selected = files ?? local;
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const description = [accept.split(",").map(type => type.trim()).join("、"), maxBytes !== undefined && "每个文件不超过 " + size(maxBytes), "最多 " + maxFiles + " 个文件"].filter(Boolean).join(" · ");

  function commit(next: File[]) {
    setError("");
    if (files === undefined) setLocal(next);
    onFilesChange?.(next);
  }
  function add(incoming: File[]) {
    if (disabled || !incoming.length) return;
    const next = maxFiles === 1 ? [] : [...selected];
    const keys = new Set(next.map(identity));
    for (const file of incoming) {
      if (!matches(file, accept)) return setError(file.name + " 的格式不符合要求");
      if (maxBytes !== undefined && file.size > maxBytes) return setError(file.name + " 超过 " + size(maxBytes));
      if (keys.has(identity(file))) return setError(file.name + " 重复选择");
      if (next.length >= maxFiles) return setError("最多选择 " + maxFiles + " 个文件");
      keys.add(identity(file));
      next.push(file);
    }
    commit(next);
  }

  return <div className="flex min-w-0 flex-col gap-2">
    <DropZone label={label} disabled={disabled} onFiles={add} className={error ? "border-danger" : undefined}>
      <Upload size={20} className="text-secondary" aria-hidden="true" />
      <span>将文件拖放到此处</span>
      <span id={id} className="text-xs text-secondary [overflow-wrap:anywhere]">{description}</span>
      <input hidden type="file" ref={input} aria-label={label} accept={accept} disabled={disabled} multiple={maxFiles > 1}
        onChange={event => { const picked = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = ""; add(picked); }} />
      <Button ref={trigger} size="sm" disabled={disabled} aria-describedby={error ? id + " " + id + "-error" : id}
        onClick={() => input.current?.click()}>{maxFiles === 1 && selected.length ? "更换文件" : "选择文件"}</Button>
    </DropZone>
    {error && <span role="alert" id={id + "-error"} className="text-xs text-danger [overflow-wrap:anywhere]">{error}</span>}
    <span className="sr-only" role="status">已选择 {selected.length} 个文件</span>
    {selected.map((file, i) => <div key={identity(file)} className="flex min-w-0 items-center gap-2 rounded-lg bg-field px-3 py-1 text-sm">
      <FileText aria-hidden="true" size={16} className="shrink-0 text-secondary"/>
      <span title={file.name} className="min-w-0 flex-1 truncate">{file.name}</span>
      <span className="shrink-0 text-xs text-secondary">{size(file.size)}</span>
      <IconButton label={"移除 " + file.name} variant="ghost" disabled={disabled} tooltipDisabled
        onClick={() => { commit(selected.filter((_, index) => index !== i)); trigger.current?.focus(); }}><X size={14}/></IconButton>
    </div>)}
  </div>;
}
