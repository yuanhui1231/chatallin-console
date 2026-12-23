import { useEffect, useRef, useState } from "react";
import { CircleCheck, RefreshCw } from "lucide-react";
import { Banner, Button, ConsoleCard, Table } from "../components/ui";

export type UnknownAttempt = {
  attempt_id: string;
  request_id: string;
  key_id: string;
  logical_model_id: string;
  upstream_model_id: string;
  started_at: string;
  failure_code: string | null;
  failure_scope?: string | null;
};

export type UnknownAttemptPage = { attempts: UnknownAttempt[]; next_cursor: string | null };

type Props = {
  loadPage: (after: string | null, signal: AbortSignal) => Promise<UnknownAttemptPage>;
  keyName: (id: string) => string;
  modelName: (id: string) => string;
  formatTime: (value: string) => string;
  formatFailure: (row: UnknownAttempt) => string;
  onReconcile: (row: UnknownAttempt, opener: HTMLButtonElement) => void;
  busy: boolean;
};

export function UnknownAttemptsPanel({ loadPage, keyName, modelName, formatTime, formatFailure, onReconcile, busy }: Props) {
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [reload, setReload] = useState(0);
  const [page, setPage] = useState<UnknownAttemptPage>();
  const [error, setError] = useState("");
  const refresh = useRef<HTMLButtonElement>(null);
  const after = cursors.at(-1) ?? null;

  useEffect(() => {
    const controller = new AbortController();
    void loadPage(after, controller.signal).then((result) => {
      if (!controller.signal.aborted) setPage(result);
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "无法读取待核销记录。");
    });
    return () => controller.abort();
  }, [after, loadPage, reload]);

  function navigate(next: (string | null)[]) {
    setPage(undefined);
    setError("");
    setCursors(next);
    setReload((value) => value + 1);
  }

  const next = page?.next_cursor;
  const loading = !page && !error;
  const status = loading ? "正在读取待核销记录…" : !page ? "" : page.attempts.length ? `第 ${cursors.length} 页，共显示 ${page.attempts.length} 条` : after ? "本页已没有待核销的尝试。" : "没有待核销的尝试。";

  const empty = page && !page.attempts.length;
  return <section aria-label="待核销请求" className="flex min-w-0 flex-col gap-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 flex-[1_1_320px] text-[13px] leading-5 text-secondary">
        按尝试时间从早到晚显示全部未知请求。仅在确认上游已终止后核销。
      </div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="待核销分页">
        <Button ref={refresh} leftIcon={<RefreshCw size={14}/>} size="sm" aria-disabled={busy || loading} onClick={() => { if (!busy && !loading) navigate([null]); }}>从最早刷新</Button>
        {(cursors.length > 1 || next) && <>
          <Button size="sm" aria-disabled={busy || loading || cursors.length === 1} onClick={() => { if (!busy && !loading && cursors.length > 1) navigate(cursors.slice(0, -1)); }}>上一页</Button>
          <Button size="sm" aria-disabled={busy || !next} onClick={() => { if (!busy && next) navigate([...cursors, next]); }}>下一页</Button>
        </>}
      </div>
    </div>
    {empty ? <ConsoleCard className="flex min-h-36 flex-col items-center justify-center gap-3 text-center">
      <CircleCheck aria-hidden="true" size={24} strokeWidth={1.6} className="text-success"/>
      <p className="m-0 text-sm font-medium" role="status">{status}</p>
    </ConsoleCard> : <p className="m-0 text-[13px] text-secondary" role="status">{status}</p>}
    {error && <Banner variant="danger" action={<Button size="sm" onClick={() => { refresh.current?.focus(); navigate(cursors); }}>重试本页</Button>}>{error}</Banner>}
    {!!page?.attempts.length && <Table role="table" aria-label="待核销尝试" className="max-md:block max-md:whitespace-normal! max-md:[&&_td]:h-auto! max-md:[&&_tbody_tr]:bg-none">
      <thead role="rowgroup" className="max-md:sr-only"><tr role="row"><th role="columnheader" scope="col">逻辑模型</th><th role="columnheader" scope="col">Key / 上游模型</th><th role="columnheader" scope="col">请求标识</th><th role="columnheader" scope="col">时间 / 原因</th><th role="columnheader" scope="col">操作</th></tr></thead>
      <tbody role="rowgroup" className="max-md:grid max-md:gap-2">{page.attempts.map((row) => <tr role="row" key={row.attempt_id} className="max-md:grid max-md:grid-cols-2 max-md:rounded-md max-md:border max-md:border-[var(--border-default)] max-md:[&>td]:min-w-0">
        <td role="cell" className="[overflow-wrap:anywhere]"><small aria-hidden="true" className="md:hidden!">逻辑模型</small>{modelName(row.logical_model_id)}</td>
        <td role="cell" className="[overflow-wrap:anywhere]"><small aria-hidden="true" className="md:hidden!">Key / 上游模型</small>{keyName(row.key_id)}<small>{row.upstream_model_id}</small></td>
        <td role="cell" className="max-md:col-span-2"><small className="break-all">Request: {row.request_id}</small><small className="break-all">Attempt: {row.attempt_id}</small></td>
        <td role="cell">{formatTime(row.started_at)}<small className="[overflow-wrap:anywhere]">{formatFailure(row)}</small></td>
        <td role="cell" className="max-md:justify-self-end"><Button size="sm" disabled={busy} onClick={(event) => onReconcile(row, event.currentTarget)}>凭证核销</Button></td>
      </tr>)}</tbody>
    </Table>}
  </section>;
}
