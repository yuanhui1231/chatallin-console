import { useEffect, useRef, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { api, ApiError } from "../api";
import {
  Banner,
  Button,
  ConsolePageHeader,
  ConsoleTable,
  Dialog,
  DialogContent,
  Field,
  FileUpload,
  Input,
  SearchInput,
  StatusIndicator,
  TableRowActions,
} from "../components/ui";

const base = "/codex-agent/v1/library/presentation-templates";
const labels = { title: "名称", category: "分类", purpose: "适用场景", audience: "目标受众" };
const slots = { reference: "纯模板", example: "完整案例", cover: "封面" };
type Slot = keyof typeof slots;
type Meta = keyof typeof labels;
type Entry = Record<Meta, string> & {
  template_id: string;
  revision: string;
  sha256: string;
  created: number;
  listed: boolean;
  archived: boolean;
  cover_sha256: string;
  example_sha256: string | null;
  reference_info: { slides: number } | null;
  example_info: { slides: number } | null;
};
type Page = { items: Entry[]; total: number; admin_catalog: boolean };
type Editor = { mode: "new" } | { mode: "meta" | "assets" | "replace"; item: Entry };
const headers = (user: string) => ({ "X-Expected-User-Id": user, "X-ChatAllIn-Template-Admin": "1" });
function resource(user: string, init?: RequestInit) {
  return { ...init, headers: headers(user), cache: "no-store" as const, redirect: "error" as const };
}
function message(e: unknown) {
  if (e instanceof ApiError) {
    if (e.status === 501) return "当前服务没有返回管理目录，请检查 Worker 版本和代理配置。";
    if (e.status === 409) return "已有更新，请刷新列表再操作。";
    if (e.status === 403) return "请检查管理员权限、登录账号和后台来源配置。";
    if (e.status === 422) return "请检查名称和文件格式。若 PPTX 没有内嵌缩略图，请补传 PNG 或 JPEG 封面。";
    if (e.status === 413) return "文件过大，请检查上传大小和代理配置。";
  }
  return "无法完成操作，请检查连接并刷新列表。";
}
async function asset(user: string, item: Entry, slot: Slot, signal: AbortSignal) {
  const expected = slot === "reference" ? item.sha256 : item[slot === "cover" ? "cover_sha256" : "example_sha256"];
  const path =
    base +
    "/" +
    encodeURIComponent(item.template_id) +
    "/" +
    encodeURIComponent(item.revision) +
    "/" +
    slot +
    "?sha256=" +
    encodeURIComponent(item.sha256);
  const res = await fetch("/api" + path, { ...resource(user, { signal }), credentials: "include" });
  if (!res.ok) throw new ApiError(res.status, "读取失败");
  const bytes = await res.arrayBuffer();
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  signal.throwIfAborted();
  if (Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, "0")).join("") !== expected) throw Error();
  return new Blob([bytes], {
    type: slot === "cover" ? "image/png" : "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  });
}
function Cover({ user, item }: { user: string; item: Entry }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    const c = new AbortController();
    let url = "";
    void asset(user, item, "cover", c.signal)
      .then((blob) => {
        if (!c.signal.aborted) setSrc((url = URL.createObjectURL(blob)));
      })
      .catch(() => {
        if (!c.signal.aborted) setSrc("failed");
      });
    return () => {
      c.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [user, item]);
  return src === "failed" ? (
    <small>封面不可用</small>
  ) : (
    <div className="aspect-video w-28 overflow-hidden rounded-lg bg-field">
      {src && <img src={src} alt={item.title + " 封面"} className="size-full object-contain" />}
    </div>
  );
}
const titles = { new: "添加模板", meta: "编辑信息", assets: "更新案例或封面", replace: "替换整套文件" };
function EditForm({
  edit,
  busy,
  save,
}: {
  edit: Editor;
  busy: boolean;
  save: (path: string, method: string, body: FormData | string) => void;
}) {
  const item = edit.mode === "new" ? undefined : edit.item;
  const [files, setFiles] = useState<Partial<Record<Slot, File>>>({});
  const [meta, setMeta] = useState<Record<Meta, string>>(
    item
      ? { title: item.title, category: item.category, purpose: item.purpose, audience: item.audience }
      : { title: "", category: "", purpose: "", audience: "" },
  );
  const onlyAssets = edit.mode === "assets";
  const onlyMeta = edit.mode === "meta";
  function submit() {
    const path = item ? "/" + item.template_id : "";
    if (onlyMeta) return save(path, "PATCH", JSON.stringify({ ...meta, revision: item?.revision }));
    const body = new FormData();
    if (item) body.set("revision", item.revision);
    if (!onlyAssets) for (const [key, value] of Object.entries(meta)) body.set(key, value.trim());
    for (const [key, file] of Object.entries(files)) if (file) body.set(key, file);
    save(path + (onlyAssets ? "/assets" : ""), onlyAssets ? "PATCH" : item ? "PUT" : "POST", body);
  }
  return (
    <div className="flex flex-col gap-4">
      {!onlyAssets && (
        <div className="grid gap-3 sm:grid-cols-2">
          {(Object.keys(labels) as Meta[]).map((key) => (
            <Field key={key} label={labels[key]} required={key === "title"}>
              <Input disabled={busy} value={meta[key]} onChange={(e) => setMeta({ ...meta, [key]: e.target.value })} />
            </Field>
          ))}
        </div>
      )}
      {!onlyMeta && (
        <div className={onlyAssets ? "grid gap-3 sm:grid-cols-2" : "grid gap-3 sm:grid-cols-3"}>
          {(Object.keys(slots) as Slot[])
            .filter((key) => !onlyAssets || key !== "reference")
            .map((key) => (
              <div key={key} className="min-w-0 text-sm">
                <p className="mb-2">
                  {slots[key]}
                  {key === "reference" ? "（必填）" : "（可选）"}
                </p>
                <FileUpload
                  label={slots[key]}
                  disabled={busy}
                  accept={key === "cover" ? ".png,.jpg,.jpeg" : ".pptx"}
                  onFilesChange={(list) => setFiles((old) => ({ ...old, [key]: list[0] }))}
                />
              </div>
            ))}
        </div>
      )}
      {edit.mode === "replace" && <Banner variant="info">整套替换时，未上传的旧案例和封面不会保留。</Banner>}
      {item?.listed && <Banner variant="info">保存会下架当前版本。核对新版本后请重新上架。</Banner>}
      <Button
        variant="primary"
        disabled={
          busy || !meta.title.trim() || (onlyAssets ? !files.example && !files.cover : !onlyMeta && !files.reference)
        }
        onClick={submit}
      >
        {busy ? "正在保存…" : "保存草稿"}
      </Button>
    </div>
  );
}

const views = { all: "全部", listed: "已上架", draft: "草稿", archived: "已归档" };
const size = 12;
export function PresentationCatalog({ user, onExpired }: { user: string; onExpired: () => void }) {
  const [query, setQuery] = useState("");
  const [view, setView] = useState<keyof typeof views>("all");
  const [history, setHistory] = useState<Entry>();
  const [offset, page] = useState(0);
  const [version, refresh] = useState(0);
  const [list, setList] = useState<Page>();
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  const [editor, edit] = useState<Editor>();
  const [confirm, ask] = useState<{ label: string; detail: string; run: () => void }>();
  const current = useRef<AbortController | null>(null);
  const expire = useRef(onExpired);
  expire.current = onExpired;
  useEffect(() => () => current.current?.abort(), []);
  useEffect(() => {
    const c = new AbortController();
    const params = new URLSearchParams({ offset: String(offset), limit: String(size) });
    if (history) {
      params.set("template_id", history.template_id);
      params.set("history", "true");
    } else {
      if (query) params.set("q", query);
      if (view === "archived") params.set("archived", "true");
      if (view === "listed" || view === "draft") params.set("listed", String(view === "listed"));
    }
    setList(undefined);
    fail("");
    void api<Page>(base + "?" + params, resource(user, { signal: c.signal }))
      .then((result) => {
        if (c.signal.aborted) return;
        if (result?.admin_catalog !== true || !Array.isArray(result.items)) throw new ApiError(501, "");
        if (!result.items.length && offset > 0) page(Math.max(0, offset - size));
        else setList(result);
      })
      .catch((e) => {
        if (c.signal.aborted) return;
        if (e instanceof ApiError && e.status === 401) expire.current();
        else fail(message(e));
      });
    return () => c.abort();
  }, [user, query, offset, view, version, history]);
  async function run(work: (signal: AbortSignal) => Promise<void>) {
    if (current.current || !list?.admin_catalog) return;
    const c = (current.current = new AbortController());
    lock(true);
    fail("");
    try {
      await work(c.signal);
    } catch (e) {
      if (!c.signal.aborted) {
        if (e instanceof ApiError && e.status === 401) onExpired();
        else fail(message(e));
      }
    } finally {
      current.current = null;
      if (!c.signal.aborted) lock(false);
    }
  }
  function save(path: string, method: string, body?: FormData | string) {
    void run(async (signal) => {
      await api(base + path, resource(user, { method, body, signal }));
      signal.throwIfAborted();
      edit(undefined);
      ask(undefined);
      if (history || editor) {
        setHistory(undefined);
        setQuery("");
        setView("draft");
        page(0);
      }
      refresh((v) => v + 1);
    });
  }
  function download(item: Entry, slot: Slot) {
    void run(async (signal) => {
      const blob = await asset(user, item, slot, signal);
      signal.throwIfAborted();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = item.title.replace(/[\\/:*?"<>|]/g, "_") + "-" + slots[slot] + ".pptx";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 0);
    });
  }
  function actions(item: Entry) {
    const path = "/" + item.template_id;
    const revision = item.revision;
    const action = (label: string, onSelect: () => void) => ({ label, disabled: busy, onSelect });
    if (item.archived)
      return [action("恢复为草稿", () => save(path + "/unarchive", "POST", JSON.stringify({ revision })))];
    const downloads = [action("下载纯模板", () => download(item, "reference"))];
    if (item.example_sha256) downloads.push(action("下载完整案例", () => download(item, "example")));
    if (history)
      return revision === history.revision
        ? downloads
        : [
            action("恢复此版本", () =>
              ask({
                label: "恢复此版本",
                detail: "恢复会创建一份新草稿，并下架现有版本。",
                run: () =>
                  save(
                    path + "/" + revision + "/restore",
                    "POST",
                    JSON.stringify({ revision: history.revision, sha256: item.sha256 }),
                  ),
              }),
            ),
            ...downloads,
          ];
    const label = item.listed ? "下架" : "上架";
    return [
      action(label, () =>
        ask({
          label,
          detail: item.listed
            ? "下架后，双端将无法从公共目录读取《" + item.title + "》。"
            : "将《" + item.title + "》的纯模板" + (item.example_sha256 ? "和完整案例" : "") + "发布到网页版和桌面端。",
          run: () => save(path + "/catalog", "PUT", JSON.stringify({ revision, listed: !item.listed })),
        }),
      ),
      ...(["meta", "assets", "replace"] as const).map((mode) =>
        action(titles[mode], () => {
          fail("");
          edit({ mode, item });
        }),
      ),
      ...downloads,
      action("版本历史", () => {
        setHistory(item);
        page(0);
      }),
      action("归档", () =>
        ask({
          label: "归档",
          detail: "《" + item.title + "》将下架并移入归档，之后可恢复为草稿。",
          run: () => save(path + "?revision=" + revision, "DELETE"),
        }),
      ),
    ];
  }
  const warning = error && <Banner variant="danger">{error}</Banner>;
  return (
    <div className="flex flex-col gap-5">
      <ConsolePageHeader
        title={history ? history.title + " · 版本历史" : "PPT 模板与案例"}
        subtitle="案例用于展示，生成任务只使用纯模板。上架后两端同步可见。"
      >
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => refresh((v) => v + 1)}>
            <RefreshCw size={15} />
            刷新
          </Button>
          {history ? (
            <Button
              onClick={() => {
                setHistory(undefined);
                page(0);
              }}
            >
              返回目录
            </Button>
          ) : (
            <Button
              variant="primary"
              disabled={busy || !list?.admin_catalog}
              onClick={() => {
                fail("");
                edit({ mode: "new" });
              }}
            >
              <Plus size={16} />
              添加模板
            </Button>
          )}
        </div>
      </ConsolePageHeader>
      {!history && (
        <div className="flex flex-wrap items-center gap-2">
          {(Object.keys(views) as (keyof typeof views)[]).map((key) => (
            <Button
              key={key}
              size="sm"
              variant={key === view ? "primary" : "ghost"}
              aria-pressed={key === view}
              onClick={() => {
                setView(key);
                page(0);
              }}
            >
              {views[key]}
            </Button>
          ))}
          <SearchInput
            aria-label="搜索模板"
            className="w-64 max-w-full sm:ml-auto"
            placeholder="搜索名称、分类、场景或受众"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              page(0);
            }}
          />
        </div>
      )}
      {!editor && !confirm && warning}
      <ConsoleTable
        label="PPT 模板与案例"
        rows={list?.items ?? []}
        rowKey={(item) => item.revision}
        empty={list ? "暂无匹配的模板" : error ? "请刷新列表" : "正在加载…"}
        columns={[
          {
            label: "模板",
            cell: (i) => (
              <div className="flex flex-wrap items-center gap-3">
                {!i.archived && <Cover user={user} item={i} />}
                <div>
                  <strong>{i.title}</strong>
                  <div className="text-xs text-secondary">
                    {[i.category, i.purpose, i.audience].filter(Boolean).join(" · ")}
                  </div>
                </div>
              </div>
            ),
          },
          {
            label: "配套文件",
            cell: (i) =>
              [
                "纯模板" + (i.reference_info ? " " + i.reference_info.slides + " 页" : ""),
                i.example_info ? "案例 " + i.example_info.slides + " 页" : i.example_sha256 ? "含案例" : "未配案例",
              ].join(" · "),
          },
          {
            label: "状态",
            cell: (i) => (
              <StatusIndicator status={i.listed ? "success" : "neutral"}>
                {i.archived
                  ? "已归档"
                  : i.listed
                    ? "已上架"
                    : history && history.revision !== i.revision
                      ? "历史版本"
                      : "草稿"}
              </StatusIndicator>
            ),
          },
          { label: "版本时间", cell: (i) => new Date(i.created * 1000).toLocaleString("zh-CN") },
        ]}
        actions={(i) => <TableRowActions label={i.title + " 操作"} desktopLimit={1} actions={actions(i)} />}
      />
      {list && (
        <div className="flex items-center justify-end gap-3 text-sm text-secondary">
          共 {list.total} 条
          <Button size="sm" disabled={!offset} onClick={() => page(offset - size)}>
            上一页
          </Button>
          <Button size="sm" disabled={offset + size >= list.total} onClick={() => page(offset + size)}>
            下一页
          </Button>
        </div>
      )}
      <Dialog
        open={!!editor || !!confirm}
        onOpenChange={(open) => {
          if (!open && !busy) {
            edit(undefined);
            ask(undefined);
            fail("");
          }
        }}
      >
        <DialogContent
          className={editor && editor.mode !== "meta" ? "sm:!w-[min(800px,calc(100vw-32px))]" : undefined}
          title={editor ? titles[editor.mode] : (confirm?.label ?? "")}
          closeDisabled={busy}
          description={confirm?.detail ?? "请确保模板与案例的风格和版式相同。未上传封面时使用 PPTX 内嵌缩略图。"}
        >
          {warning}
          {editor && <EditForm edit={editor} busy={busy} save={save} />}
          {confirm && (
            <div className="flex justify-end gap-2">
              <Button
                disabled={busy}
                onClick={() => {
                  ask(undefined);
                  fail("");
                }}
              >
                取消
              </Button>
              <Button variant="primary" disabled={busy} onClick={confirm.run}>
                确认{confirm.label}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
