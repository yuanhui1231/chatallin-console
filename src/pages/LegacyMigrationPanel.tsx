import { useEffect, useState } from "react";
import { Badge, Button, Field, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Table } from "../components/ui";

type Provider = { id: string; name: string; revision: number };
type Key = Provider & { provider_id: string; masked_secret: string; enabled: boolean };
type Choice = { providerId: string; keyId: string };
type Record = { name: string; display_name: string; provider: string; upstream_model_id: string; revision: string; has_credential: boolean; blocker: string | null; providers: Provider[] };
export type MigrationPreview = { fingerprint: string; records: Record[]; batches: { id: string; created_at: string; rolled_back_at: string | null }[] };

const blockers: { [key: string]: string } = {
  already_migrated: "已迁移", yaml_name_conflict: "同名 YAML 配置优先", missing_identity_or_credential: "缺少标识或凭据",
  unsupported_legacy_capabilities: "暂不支持原配置能力", unsupported_protocol: "暂不支持原协议",
  unregistered_endpoint: "连接地址未登记", invalid_legacy_parameters: "原参数不受支持",
};

export function LegacyMigrationPanel({ loadPreview, keys }: { loadPreview: () => Promise<MigrationPreview>; keys: Key[] }) {
  const [preview, setPreview] = useState<MigrationPreview>();
  const [choices, setChoices] = useState<{ [name: string]: Choice }>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);

  async function refresh() {
    setBusy(true); setError(""); setPreview(undefined); setChoices({});
    try { setPreview(await loadPreview()); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "无法读取迁移预览"); }
    finally { setBusy(false); }
  }
  useEffect(() => { void refresh(); }, [loadPreview]);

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

  return <section className="space-y-4" aria-label="旧模型迁移预览">
    <p>扫描 Gateway 的旧加密目录。每条记录单独确认 Key 归属，不会根据密钥自动合并。</p>
    <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={() => void refresh()}>刷新迁移预览</Button><Button disabled={!plan.length || plan.length > 500 || busy} onClick={exportPlan}>导出计划（{plan.length} 条）</Button></div>
    {busy && <p role="status">正在读取旧目录…</p>}{error && <p role="alert">{error}</p>}
    {!!preview && !preview.records.length && <p>未找到旧目录记录。</p>}
    {!!preview?.records.length && <div className="overflow-x-auto"><Table aria-label="旧目录记录"><thead><tr><th>原模型 / 内部标识</th><th>原供应商 / 凭据</th><th>目标上游模型</th><th>归属确认</th></tr></thead><tbody>{preview.records.map((row) => {
      const choice = choices[row.name];
      return <tr key={row.name}><td>{row.display_name || row.name}<small>{row.name}</small></td><td>{row.provider}<small>{row.has_credential ? "已保存" : "缺少密钥"}</small></td><td>{row.upstream_model_id}</td><td>{row.blocker || !row.providers.length ? <Badge variant="neutral">{row.blocker ? blockers[row.blocker] ?? row.blocker : "无可用的匹配供应商"}</Badge> : <div className="grid min-w-48 gap-2">
        <Field label="目标供应商"><Select value={choice?.providerId ?? ""} onValueChange={(providerId) => setChoices((current) => ({ ...current, [row.name]: { providerId, keyId: "" } }))}><SelectTrigger aria-label={row.name + " 的目标供应商"}><SelectValue placeholder="选择匹配供应商"/></SelectTrigger><SelectContent>{row.providers.map((provider) => <SelectItem key={provider.id} value={provider.id}>{provider.name}</SelectItem>)}</SelectContent></Select></Field>
        <Field label="Key 归属"><Select disabled={!choice?.providerId} value={choice?.keyId ?? ""} onValueChange={(keyId) => setChoices((current) => ({ ...current, [row.name]: { providerId: choice!.providerId, keyId } }))}><SelectTrigger aria-label={row.name + " 的 Key 归属"}><SelectValue placeholder="确认 Key 归属"/></SelectTrigger><SelectContent><SelectItem value="__new">为此记录单独创建 Key</SelectItem>{keys.filter((key) => key.enabled && key.provider_id === choice?.providerId).map((key) => <SelectItem key={key.id} value={key.id}>{key.name} · {key.masked_secret}</SelectItem>)}</SelectContent></Select></Field>
      </div>}</td></tr>;
    })}</tbody></Table></div>}
    <p>导出不执行迁移。停止所有 Gateway 进程后，由部署管理员执行 <code className="break-all">python -m deerflow_extension_model_routing.migrate_legacy apply legacy-model-migration.json --confirm-all-gateways-stopped</code>。已有 Key 的地址、凭据和修订号会在执行时复核。</p>
    {!!preview?.batches.length && <div className="overflow-x-auto"><Table aria-label="迁移批次"><thead><tr><th>批次</th><th>执行时间</th><th>状态 / 回滚</th></tr></thead><tbody>{preview.batches.map((batch) => <tr key={batch.id}><td><code>{batch.id}</code></td><td>{new Date(batch.created_at).toLocaleString("zh-CN")}</td><td>{batch.rolled_back_at ? "已回滚" : <><span>已迁移</span><small className="max-w-[24rem] whitespace-normal break-all">停机后运行 <code>migrate_legacy rollback {batch.id} --confirm-all-gateways-stopped</code></small></>}</td></tr>)}</tbody></Table></div>}
  </section>;
}
