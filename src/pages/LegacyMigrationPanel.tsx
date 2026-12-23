import { useEffect, useState } from "react";
import { ArrowDownToLine, ArrowLeftRight, ChevronRight, RefreshCw } from "lucide-react";
import { Badge, Banner, Button, CodeBlock, ConsoleCard, Field, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Table } from "../components/ui";

type Provider = { id: string; name: string; revision: number };
type Key = Provider & { provider_id: string; masked_secret: string; enabled: boolean };
type Choice = { providerId: string; keyId: string };
type Record = { name: string; display_name: string; provider: string; upstream_model_id: string; revision: string; has_credential: boolean; blocker: string | null; providers: Provider[] };
export type MigrationPreview = { fingerprint: string; records: Record[]; batches: { id: string; created_at: string; rolled_back_at: string | null }[] };
export type RollbackCheck = { batch_id: string; eligible: boolean; blocker: string | null; requires_gateway_shutdown: boolean };

const blockers: { [key: string]: string } = {
  already_migrated: "已迁移", yaml_name_conflict: "同名 YAML 配置优先", missing_identity_or_credential: "缺少标识或凭据",
  unsupported_legacy_capabilities: "暂不支持原配置能力", unsupported_protocol: "暂不支持原协议",
  unregistered_endpoint: "连接地址未登记", invalid_legacy_parameters: "原参数不受支持",
};
const restoreBlockers: { [key: string]: string } = {
  source_changed: "旧目录已变更或被同名 YAML 覆盖", target_modified: "受管模型或绑定已修改",
  managed_access_denied: "受管访问已停用或被拒绝", endpoint_changed: "连接地址已变更", credential_changed: "Key 已更换，不能恢复旧凭据",
  new_dependents: "模型或 Key 仍有批次外的绑定", active_cooldown: "限流冷却尚未结束",
  unsettled_attempts: "仍有未结清请求，须先确认上游终态", active_probes: "仍有模型探测请求进行中", already_rolled_back: "批次已回滚",
};

export function LegacyMigrationPanel({ loadPreview, checkRollback, keys }: { loadPreview: () => Promise<MigrationPreview>; checkRollback: (batchId: string) => Promise<RollbackCheck>; keys: Key[] }) {
  const [preview, setPreview] = useState<MigrationPreview>();
  const [choices, setChoices] = useState<{ [name: string]: Choice }>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [rollback, setRollback] = useState<{ id: string; pending?: boolean; result?: RollbackCheck; error?: string }>();

  async function refresh() {
    setBusy(true); setError(""); setPreview(undefined); setChoices({}); setRollback(undefined);
    try { setPreview(await loadPreview()); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "无法读取迁移预览"); }
    finally { setBusy(false); }
  }
  useEffect(() => { void refresh(); }, [loadPreview]);

  async function preflight(batchId: string) {
    setRollback({ id: batchId, pending: true });
    try { setRollback({ id: batchId, result: await checkRollback(batchId) }); }
    catch (failure) { setRollback({ id: batchId, error: failure instanceof Error ? failure.message : "无法读取回滚预检" }); }
  }

  const plan = preview?.records.flatMap((row) => {
    const choice = choices[row.name];
    const provider = row.providers.find(({ id }) => id === choice?.providerId);
    if (row.blocker || !provider || !choice?.keyId) return [];
    const key = keys.find(({ id, provider_id, enabled }) => id === choice.keyId && provider_id === provider.id && enabled);
    if (choice.keyId !== "__new" && !key) return [];
    return [{ name: row.name, revision: row.revision, provider_id: provider.id, provider_revision: provider.revision, ...(key ? { key_id: key.id, key_revision: key.revision } : {}) }];
  }) ?? [];

  function exportPlan() {
    if (!plan.length || !preview) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify({ fingerprint: preview.fingerprint, choices: plan }, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "legacy-model-migration.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <section className="flex min-w-0 flex-col gap-4 text-sm leading-5" aria-label="旧模型迁移预览">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <h2 className="m-0 text-[15px] font-medium">旧目录记录</h2>
        {preview && <Badge>{preview.records.length}</Badge>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy || rollback?.pending} leftIcon={<RefreshCw size={15}/>} onClick={() => void refresh()}>刷新迁移预览</Button>
        <Button variant="primary" leftIcon={<ArrowDownToLine size={15}/>} disabled={!plan.length || plan.length > 500 || busy} onClick={exportPlan}>导出计划（{plan.length} 条）</Button>
      </div>
    </div>
    {busy && <p className="m-0 text-secondary" role="status">正在读取旧目录…</p>}
    {error && <Banner variant="danger">{error}</Banner>}
    {!!preview && !preview.records.length && <ConsoleCard className="flex min-h-36 flex-col items-center justify-center gap-2 text-center">
      <ArrowLeftRight size={22} strokeWidth={1.6} aria-hidden="true" className="text-secondary"/>
      <p role="status" className="m-0 font-medium">未找到旧目录记录。</p>
      <p className="m-0 text-[13px] text-secondary">此处仅显示 Gateway 旧加密目录中的模型。</p>
    </ConsoleCard>}
    {!!preview?.records.length && <p className="m-0 text-[13px] text-secondary">请逐条确认 Key 归属。系统不会根据密钥自动合并。</p>}
    {!!preview?.records.length && <div className="min-w-0"><Table aria-label="旧目录记录"><thead><tr><th>原模型 / 内部标识</th><th>原供应商 / 凭据</th><th>目标上游模型</th><th>归属确认</th></tr></thead><tbody>{preview.records.map((row) => {
      const choice = choices[row.name];
      return <tr key={row.name}><td>{row.display_name || row.name}<small>{row.name}</small></td><td>{row.provider}<small>{row.has_credential ? "已保存" : "缺少密钥"}</small></td><td>{row.upstream_model_id}</td><td>{row.blocker || !row.providers.length ? <Badge variant="neutral">{row.blocker ? blockers[row.blocker] ?? row.blocker : "无可用的匹配供应商"}</Badge> : <div className="grid min-w-48 gap-2">
        <Field label="目标供应商"><Select value={choice?.providerId ?? ""} onValueChange={(providerId) => setChoices((current) => ({ ...current, [row.name]: { providerId, keyId: "" } }))}><SelectTrigger aria-label={row.name + " 的目标供应商"}><SelectValue placeholder="选择匹配供应商"/></SelectTrigger><SelectContent>{row.providers.map((provider) => <SelectItem key={provider.id} value={provider.id}>{provider.name}</SelectItem>)}</SelectContent></Select></Field>
        <Field label="Key 归属"><Select disabled={!choice?.providerId} value={choice?.keyId ?? ""} onValueChange={(keyId) => setChoices((current) => ({ ...current, [row.name]: { providerId: choice!.providerId, keyId } }))}><SelectTrigger aria-label={row.name + " 的 Key 归属"}><SelectValue placeholder="确认 Key 归属"/></SelectTrigger><SelectContent><SelectItem value="__new">为此记录单独创建 Key</SelectItem>{keys.filter((key) => key.enabled && key.provider_id === choice?.providerId).map((key) => <SelectItem key={key.id} value={key.id}>{key.name} · {key.masked_secret}</SelectItem>)}</SelectContent></Select></Field>
      </div>}</td></tr>;
    })}</tbody></Table></div>}
    <details className="group rounded-xl border border-solid border-border-default">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl p-4 text-[13px] hover:bg-ghost-hover">
        <ChevronRight size={16} className="shrink-0 group-open:rotate-90" aria-hidden="true"/>
        <span>如何执行迁移</span>
        <span className="ml-auto text-right text-secondary">导出只生成计划，执行前需要停服</span>
      </summary>
      <div className="flex min-w-0 flex-col gap-3 px-4 pb-4 text-[13px] leading-5 text-secondary">
        <span>停止所有 Gateway 和相关模型进程后，由部署管理员执行。迁移时将复核已有 Key 的地址、凭据和修订号。</span>
        <CodeBlock language="Shell" code="python -m deerflow_extension_model_routing.migrate_legacy apply legacy-model-migration.json --confirm-all-gateways-stopped"/>
      </div>
    </details>
    {!!preview?.batches.length && <h2 className="mt-2 mb-0 text-[15px] font-medium">迁移批次</h2>}
    {!!preview?.batches.length && <div className="min-w-0"><Table aria-label="迁移批次"><thead><tr><th>批次</th><th>执行时间</th><th>状态 / 回滚</th></tr></thead><tbody>{preview.batches.map((batch) => {
      const check = rollback?.id === batch.id ? rollback : undefined;
      return <tr key={batch.id}><td><code>{batch.id}</code></td><td>{new Date(batch.created_at).toLocaleString("zh-CN")}</td><td>{batch.rolled_back_at ? "已回滚" : <div className="max-w-[24rem] space-y-1 whitespace-normal">
        <div className="flex flex-wrap items-center gap-2"><span>已迁移</span><Button size="sm" disabled={rollback?.pending} onClick={() => void preflight(batch.id)}>检查回滚条件</Button></div>
        {check?.pending && <small role="status">正在预检…</small>}
        {check?.error && <small role="alert">{check.error}</small>}
        {check?.result && <small role="status">{check.result.eligible ? "当时的目录检查已通过。仍须停止所有 Gateway，执行时重新核验。" : "不能回滚：" + (restoreBlockers[check.result.blocker ?? ""] ?? "条件不满足")}</small>}
        {check?.result?.eligible && <small className="break-all">停机后运行 <code>python -m deerflow_extension_model_routing.migrate_legacy rollback {batch.id} --confirm-all-gateways-stopped</code></small>}
      </div>}</td></tr>;
    })}</tbody></Table></div>}
  </section>;
}
