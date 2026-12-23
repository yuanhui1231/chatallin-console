import { useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { Badge, Button, Checkbox, Dialog, DialogContent, Field, Input, SearchInput, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Table, Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui";
import { LegacyMigrationPanel, type MigrationPreview, type RollbackCheck } from "./LegacyMigrationPanel";
import { UnknownAttemptsPanel, type UnknownAttempt, type UnknownAttemptPage } from "./UnknownAttemptsPanel";

type RecordBase = { id: string; revision: number; enabled: boolean };
type Provider = RecordBase & { name: string; protocol: string; key_count: number; endpoint_profile: string | null; configured: boolean };
type Key = RecordBase & { provider_id: string; name: string; masked_secret: string; credential_rejected?: boolean; endpoint_profile: string | null; max_concurrency: number; active_attempts: number; unknown_attempts: number; binding_count: number; priority: number; weight: number; quota_group_id: string | null; cooldown_until_epoch: number | null; created_at: string | null; last_used_at: string | null };
type Model = RecordBase & { name: string; protocol?: string; published: boolean; legacy_name?: string | null; default_binding_id?: string | null };
type ContextBudget = { window_tokens: number; overhead_tokens: number };
type Binding = RecordBase & { key_id: string; logical_model_id: string; upstream_model_id: string; display_name: string; validation_state: string; capabilities: string[]; output_ceiling?: number | null; context_budget?: ContextBudget | null; priority?: number; weight?: number; parameters: { temperature?: number; max_tokens?: number } };
type Attempt = UnknownAttempt & { state: string; is_retry: number };
type Catalog = { providers: Provider[]; keys: Key[]; logical_models: Model[]; bindings: Binding[] };
type Resource = "providers" | "keys" | "models" | "bindings";
type Item = Provider | Key | Model | Binding;
type Edit = { resource: Resource; item?: Item; action: "save" | "delete" | "rotate" | "test" | "sync"; key?: Key };
type DialogFailure = { message: string; conflict?: boolean };

const labels: Record<Resource, string> = { providers: "供应商", keys: "API Key", models: "逻辑模型", bindings: "模型绑定" };
const statusLabels: Record<string, string> = { verified: "验证成功", unverified: "未验证", failed: "验证失败", access_denied: "模型权限已隔离", model_access_denied: "模型访问被拒绝", routing_model_access_denied: "上游拒绝模型访问", unknown: "结果未知", reserved: "待发送", handed_off: "已交给传输层", not_sent: "未发送", completed: "完成", rate_limited: "限流拒绝", credential_rejected: "凭据已隔离", reconciled: "已核销", rpm_limited: "请求频率（RPM）限制", tpm_limited: "Token 速率（TPM）限制", daily_quota_limited: "日额度限制", quota_exhausted: "额度耗尽" };
const scopeLabels: Record<string, string> = { key: "Key", provider: "供应商", endpoint: "上游端点", binding: "模型绑定", quota_group: "共享额度组", unknown: "作用范围未知", request: "请求" };
const executionLabels: Record<string, string> = { cancelled: "本地已取消", partial_response: "上游响应不完整", execution_unknown: "上游执行结果未知", provider_unavailable: "上游服务暂不可用" };
const formatFailure = ({ failure_code, failure_scope }: Pick<UnknownAttempt, "failure_code" | "failure_scope">) => failure_code ? (executionLabels[failure_code] ?? statusLabels[failure_code] ?? failure_code) + (failure_scope ? " · " + (scopeLabels[failure_scope] ?? failure_scope) : "") : "原因未知";
const bindingCapabilities = [["tools", "工具调用"], ["parallel_tools", "并行工具"], ["streaming", "流式"], ["image", "内嵌图片"], ["web_search", "模型原生联网搜索"], ["json_mode", "JSON 模式"], ["json_schema", "原生 JSON Schema"], ["structured_streaming", "结构化流式"]] as const;
const time = (value: string | null) => value ? new Date(value).toLocaleString("zh-CN") : "未知";
const enabled = (value: boolean) => <Badge variant={value ? "success" : "neutral"}>{value ? "已启用" : "已停用"}</Badge>;

class RoutingConflict extends Error {}

async function request<T>(path: string, method = "GET", body?: object, signal?: AbortSignal): Promise<T> {
  const headers = new Headers();
  if (method !== "GET") {
    const csrf = document.cookie.split(";").map((value) => value.trim()).find((value) => value.startsWith("csrf_token="))?.slice(11);
    if (csrf) headers.set("X-CSRF-Token", decodeURIComponent(csrf));
  }
  if (body) headers.set("Content-Type", "application/json");
  const response = await fetch(`/api/model-routing${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined, credentials: "include", cache: "no-store", signal });
  if (response.status === 204) return undefined as T;
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 404) throw new Error("当前 Gateway 未启用模型路由扩展，或记录已不存在。");
    if (response.status === 409) throw new RoutingConflict("操作冲突：目录可能已变更，或当前记录仍有依赖。请刷新后重新确认。");
    if (response.status === 422) throw new Error("输入不符合要求，请检查填写内容后重试。");
    throw new Error(`请求未完成（${result?.detail?.code ?? response.status}）`);
  }
  return result as T;
}

const loadMigration = () => request<MigrationPreview>("/migration/preview");
async function loadUnknownAttempts(after: string | null, signal: AbortSignal) {
  const query = new URLSearchParams({ limit: "50" });
  if (after) query.set("after", after);
  const result = await request<UnknownAttemptPage>("/attempts/unknown?" + query, "GET", undefined, signal);
  if (result.next_cursor === undefined) throw new Error("当前 Gateway 不支持待核销分页，请升级模型路由扩展。");
  return result;
}
const checkMigrationRollback = (batchId: string) => request<RollbackCheck>(`/migration/${encodeURIComponent(batchId)}/rollback-check`);

function Choice({ label, name, options, value, onValueChange }: { onValueChange?: (id: string) => void; label: string; name: string; options: { id: string; name: string }[]; value?: string }) {
  return <Field label={label} required><Select name={name} onValueChange={onValueChange} defaultValue={value ?? options[0]?.id} required><SelectTrigger><SelectValue placeholder="请选择"/></SelectTrigger><SelectContent>{options.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select></Field>;
}

function ActionRow({ children }: { children: ReactNode }) { return <div className="flex flex-wrap gap-1.5">{children}</div>; }

function BindingCapabilities({ models, binding, children }: { models: Model[]; binding?: Binding; children: ReactNode }) {
  const [modelId, setModelId] = useState(binding?.logical_model_id ?? models[0]?.id);
  const [flags, setFlags] = useState(() => new Set(binding?.capabilities));
  const supportsSearch = models.find((model) => model.id === modelId)?.protocol === "openai-responses";

  function toggle(flag: string, checked: boolean) {
    const next = new Set(flags);
    if (checked) {
      next.add(flag);
      if (flag === "web_search") next.add("tools").add("streaming");
    } else {
      next.delete(flag);
      if (flag === "tools" || flag === "streaming") next.delete("web_search");
    }
    setFlags(next);
  }

  return <>
    <Choice name="logical_model_id" label="逻辑模型" options={models} value={modelId} onValueChange={(id) => {
      setModelId(id);
      if (id !== modelId) toggle("web_search", false);
    }}/>
    {children}
    <div className="flex flex-wrap gap-3">
      {bindingCapabilities.map(([flag, label]) => (flag !== "web_search" || supportsSearch) && (
        <label key={flag} className="inline-flex items-center gap-1.5">
          <Checkbox name={flag} checked={flags.has(flag)} onCheckedChange={(checked) => toggle(flag, checked === true)}/>{label}
        </label>
      ))}
    </div>
    {supportsSearch && <p>仅在上游支持时开启原生联网搜索。开启后将同时启用流式和工具调用，聊天优先使用原生搜索，也可调用已授权的平台搜索。</p>}
  </>;
}

function DialogError({ failure }: { failure: DialogFailure }) {
  const message = useRef<HTMLParagraphElement>(null);
  useEffect(() => { message.current?.focus(); }, [failure]);
  return <p ref={message} role="alert" tabIndex={-1} className="error-banner focus-visible:[box-shadow:var(--ds-focus-ring)]">{failure.message}</p>;
}

export function ModelRoutingPage() {
  const [data, setData] = useState<Catalog>();
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [profiles, setProfiles] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState("");
  const [dialogFailure, setDialogFailure] = useState<DialogFailure>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [edit, setEdit] = useState<Edit>();
  const [unknown, setUnknown] = useState<Pick<Attempt, "attempt_id">>();
  const [unknownQueueVersion, setUnknownQueueVersion] = useState(0);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [candidates, setCandidates] = useState<Record<string, string[]>>({});
  const [view, setView] = useState("keys");
  const page = useRef<HTMLElement>(null);
  const actionOpener = useRef<HTMLButtonElement>(null);

  async function load(reportFailure = true) {
    if (reportFailure) setError("");
    setLoading(true);
    try {
      const [catalog, endpoints, activity] = await Promise.all([request<Catalog>("/catalog"), request<{ profiles: { id: string }[] }>("/endpoint-profiles"), request<{ attempts: Attempt[] }>("/attempts")]);
      setData(catalog); setProfiles(endpoints.profiles.map(({ id }) => ({ id, name: id }))); setAttempts(activity.attempts);
      return true;
    } catch (failure) {
      if (reportFailure) setError(failure instanceof Error ? failure.message : "无法读取模型路由目录");
      return false;
    }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  function openEditor(next: Edit) {
    return (event: MouseEvent<HTMLButtonElement>) => {
      actionOpener.current = event.currentTarget;
      setError("");
      setDialogFailure(undefined);
      setEdit(next);
    };
  }

  function closeAction() {
    setEdit(undefined);
    setUnknown(undefined);
    setDialogFailure(undefined);
  }

  function openReconciliation(row: Pick<Attempt, "attempt_id">, opener: HTMLButtonElement) {
    actionOpener.current = opener;
    setError("");
    setDialogFailure(undefined);
    setUnknown(row);
  }

  function restoreActionFocus(event: Event) {
    event.preventDefault();
    const opener = actionOpener.current;
    const target = opener?.isConnected && !opener.disabled ? opener : page.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    target?.focus();
    actionOpener.current = null;
  }

  function reportDialogFailure(failure: unknown, fallback: string) {
    setDialogFailure({ message: failure instanceof Error ? failure.message : fallback, conflict: failure instanceof RoutingConflict });
  }

  async function discardAndRefresh() {
    if (busy) return;
    setBusy(true);
    try {
      if (await load(false)) {
        if (unknown) setUnknownQueueVersion((version) => version + 1);
        closeAction();
        setError("");
        setNotice("已刷新目录；原操作未重试，请重新确认后提交。");
      } else {
        setDialogFailure({ conflict: true, message: "刷新失败，原操作未重试。请稍后再刷新，或取消并返回目录。" });
      }
    } finally { setBusy(false); }
  }

  async function toggle(resource: Resource, item: Item) {
    setBusy(true); setError("");
    try {
      await request(`/${resource}/${item.id}`, "PATCH", { enabled: !item.enabled, revision: item.revision });
      await load();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "无法更新状态"); }
    finally { setBusy(false); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!edit || busy || dialogFailure?.conflict) return;
    const { resource, item, action } = edit;
    const values = new FormData(event.currentTarget);
    const value = (field: string) => String(values.get(field) ?? "");
    const path = item ? `/${resource}/${item.id}` : `/${resource}`;
    setBusy(true); setDialogFailure(undefined); setError(""); setNotice("");
    try {
      if (action === "delete" && item) await request(`${path}?revision=${item.revision}`, "DELETE");
      if (action === "rotate" && item) await request(`${path}/rotate`, "POST", { revision: item.revision, secret: value("secret") });
      if (action === "test") {
        const result = await request<{ ok: boolean; code: string | null; duration_ms: number; attempt?: Attempt }>(`${path}/test`, "POST");
        setNotice(result.ok ? `测试成功：${result.duration_ms} ms${result.attempt ? `，模型 ${result.attempt.upstream_model_id}，Key ${result.attempt.key_id}，Attempt ${result.attempt.attempt_id}` : "。连接成功不代表有模型调用权限。"}` : `测试未通过：${result.code ?? "未知"}`);
      }
      if (action === "sync" && item) {
        const result = await request<{ models: string[]; truncated: boolean }>(`${path}/sync`, "POST");
        setCandidates((current) => ({ ...current, [item.id]: result.models }));
        setNotice(`已获取 ${result.models.length} 个候选模型${result.truncated ? "（达到分页上限）" : ""}。未改动已有模型，可在新增绑定时选择。`);
      }
      if (action === "save") {
        const body: Record<string, unknown> = item ? { revision: item.revision } : {};
        if (resource !== "bindings") body.name = value("name").trim();
        if (resource === "models" && item && value("default_binding_id")) body.default_binding_id = value("default_binding_id") === "__auto" ? null : value("default_binding_id");
        if (resource === "providers" && value("endpoint_profile") && value("endpoint_profile") !== "__keep") body.endpoint_profile = value("endpoint_profile");
        if (resource === "keys") {
          for (const field of ["priority", "max_concurrency", "weight"]) body[field] = Number(value(field));
          if (!item) { body.provider_id = value("provider_id"); body.secret = value("secret"); if (value("quota_group_id").trim()) body.quota_group_id = value("quota_group_id").trim(); }
          const profile = value("endpoint_profile");
          if (profile && profile !== "__inherit") body.endpoint_profile = profile;
          if (profile === "__inherit" && item) body.inherit_endpoint = true;
        }
        if (resource === "bindings") {
          if (!item) body.key_id = value("key_id");
          body.upstream_model_id = (value("candidate") && value("candidate") !== "__manual" ? value("candidate") : value("upstream_model_id")).trim();
          body.display_name = value("display_name").trim(); body.logical_model_id = value("logical_model_id");
          body.priority = Number(value("binding_priority")); body.weight = Number(value("binding_weight"));
          const knownCapabilities = new Set<string>(bindingCapabilities.map(([flag]) => flag));
          const unchanged = item && "capabilities" in item ? item.capabilities.filter((flag) => !knownCapabilities.has(flag)) : [];
          body.capabilities = [...unchanged, ...bindingCapabilities.map(([flag]) => flag).filter((flag) => values.has(flag))];
          if (value("output_ceiling")) body.output_ceiling = Number(value("output_ceiling"));
          else if (item && "output_ceiling" in item && item.output_ceiling != null) body.output_ceiling = null;
          const windowTokens = value("context_window_tokens");
          const overhead = value("context_overhead_tokens");
          if (windowTokens !== "" || overhead !== "") {
            if (windowTokens === "" || overhead === "" || !body.output_ceiling) throw new Error("启用上下文预算时，需要填写上下文上限、协议预留和输出能力上限。");
            if (Number(windowTokens) <= Number(overhead) + Number(body.output_ceiling)) throw new Error("上下文上限必须为输入留出空间。");
            body.context_budget = { window_tokens: Number(windowTokens), overhead_tokens: Number(overhead) };
          } else if (item && "context_budget" in item && item.context_budget != null) {
            body.context_budget = null;
          }
          body.parameters = Object.fromEntries(["temperature", "max_tokens"].filter((field) => value(field) !== "").map((field) => [field, Number(value(field))]));
        }
        await request(path, item ? "PATCH" : "POST", body);
      }
      await load();
      closeAction();
    } catch (failure) { reportDialogFailure(failure, "操作未完成"); }
    finally { setBusy(false); }
  }

  async function reconcile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!unknown || busy || dialogFailure?.conflict) return;
    const values = new FormData(event.currentTarget);
    if (!values.has("upstream_done")) return;
    setBusy(true); setDialogFailure(undefined); setError(""); setNotice("");
    try {
      const result = await request<{ released: boolean }>(`/attempts/${unknown.attempt_id}/reconcile`, "POST", { receipt_sha256: values.get("receipt"), upstream_termination_confirmed: true });
      setNotice(result.released ? "已记录凭据并释放并发名额。" : "此尝试已核销，没有重复释放名额。");
      setAttempts((rows) => rows.map((row) => row.attempt_id === unknown.attempt_id ? { ...row, state: "reconciled" } : row));
      setUnknownQueueVersion((version) => version + 1);
      await load();
      closeAction();
    } catch (failure) { reportDialogFailure(failure, "核销失败"); }
    finally { setBusy(false); }
  }

  if (!data) return <section aria-label="多 Key 路由" className="space-y-3"><h1>多 Key 路由</h1>{error ? <p role="alert">{error}</p> : <p role="status">正在加载路由目录…</p>}<Button disabled={loading} onClick={() => void load()}>刷新路由目录</Button></section>;
  const actions = (resource: Resource, item: Item, extra: ReactNode = null) => <ActionRow><Button size="sm" disabled={busy} onClick={openEditor({ resource, item, action: "save" })}>编辑</Button><Button size="sm" disabled={busy} onClick={() => void toggle(resource, item)}>{item.enabled ? "停用" : "启用"}</Button>{extra}<Button size="sm" disabled={busy} onClick={openEditor({ resource, item, action: "delete" })}>删除</Button></ActionRow>;
  const testAction = (resource: Resource, item: Item) => <Button size="sm" disabled={busy || !item.enabled || ("validation_state" in item && item.validation_state === "access_denied")} onClick={openEditor({ resource, item, action: "test" })}>测试</Button>;
  const provider = (id: string) => data.providers.find((row) => row.id === id);
  const modelName = (id: string) => data.logical_models.find((row) => row.id === id)?.name ?? id;
  const keyName = (id: string) => data.keys.find((row) => row.id === id)?.name ?? id;
  const visible = data.bindings.filter((item) => (filter === "all" || (view === "models" ? item.logical_model_id : item.key_id) === filter) && [item.display_name, item.upstream_model_id, keyName(item.key_id), modelName(item.logical_model_id)].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const related = (id: string) => {
    const bindings = data.bindings.filter((row) => row.logical_model_id === id);
    const needsBudget = bindings.some((row) => row.context_budget != null);
    return [...new Set(bindings.filter((row) => row.enabled && row.validation_state !== "access_denied" && (!needsBudget || row.context_budget != null)).map((row) => row.key_id))]
      .map((keyId) => data.keys.find((row) => row.id === keyId)).filter((key): key is Key => Boolean(key?.enabled && !key.credential_rejected && provider(key.provider_id)?.enabled && key.active_attempts < key.max_concurrency && (key.cooldown_until_epoch ?? 0) * 1000 <= Date.now()));
  };
  const item = edit?.item;
  const savedBudget = item && "context_budget" in item ? item.context_budget : null;

  return <section ref={page} className="space-y-4" aria-label="多 Key 路由"><div className="page-heading"><div><div className="eyebrow">组织 / 模型</div><h1>多 Key 路由</h1><p>管理逻辑模型、模型绑定和供应商凭据。</p></div><Button disabled={loading || busy} onClick={() => void load()}>刷新路由目录</Button></div>
    {error && !edit && !unknown && <div role="alert" className="error-banner">{error}</div>}{notice && <p role="status" className="break-words">{notice}</p>}
    <Tabs defaultValue="keys"><TabsList aria-label="路由管理视图" className="max-w-full overflow-x-auto"><TabsTrigger value="keys">供应商与 API Key</TabsTrigger><TabsTrigger value="models">模型与绑定</TabsTrigger><TabsTrigger value="status">路由状态</TabsTrigger><TabsTrigger value="unknown">待核销</TabsTrigger><TabsTrigger value="migration">旧模型迁移</TabsTrigger></TabsList>
      <TabsContent value="keys" className="space-y-4"><ActionRow><Button onClick={openEditor({ resource: "providers", action: "save" })} disabled={!profiles.length || busy}>新增供应商</Button><Button onClick={openEditor({ resource: "keys", action: "save" })} disabled={!data.providers.length || busy}>新增 Key</Button></ActionRow>
        {!profiles.length && <p>未登记连接模板。需要由部署管理员在服务端配置可选地址。</p>}
        <div className="overflow-x-auto"><Table aria-label="供应商"><thead><tr><th>供应商</th><th>协议 / 地址模板</th><th>Key 数</th><th>状态</th><th>操作</th></tr></thead><tbody>{data.providers.map((row) => <tr key={row.id}><td>{row.name}</td><td>{row.protocol}<small>{row.endpoint_profile ?? "原部署配置"}</small></td><td>{row.key_count}</td><td>{enabled(row.enabled)}{!row.configured && <small>端点未登记</small>}</td><td>{actions("providers", row)}</td></tr>)}</tbody></Table></div>
        <div className="overflow-x-auto"><Table aria-label="API Key"><thead><tr><th>Key</th><th>状态</th><th>模型 / 并发</th><th>最近使用 / 创建</th><th>操作</th></tr></thead><tbody>{data.keys.map((row) => <tr key={row.id}><td><strong>{row.name}</strong><small>{provider(row.provider_id)?.name} · <code>{row.masked_secret}</code></small></td><td>{enabled(row.enabled)}{row.credential_rejected && <small>凭据已隔离，请更换密钥</small>}{(row.cooldown_until_epoch ?? 0) * 1000 > Date.now() && <small>冷却至 {time(new Date(row.cooldown_until_epoch! * 1000).toISOString())}</small>}{row.unknown_attempts > 0 && <small>{row.unknown_attempts} 次结果未知</small>}</td><td>{row.binding_count} 个模型<small>{row.active_attempts} / {row.max_concurrency} 并发</small></td><td>{time(row.last_used_at)}<small>{time(row.created_at)}</small></td><td>{actions("keys", row, <>{testAction("keys", row)}<Button size="sm" disabled={busy} onClick={openEditor({ resource: "keys", item: row, action: "rotate" })}>更换密钥</Button><Button size="sm" disabled={busy || !row.enabled || row.credential_rejected} onClick={openEditor({ resource: "keys", item: row, action: "sync" })}>同步模型</Button>{candidates[row.id]?.length > 0 && <Button size="sm" disabled={!data.logical_models.length || busy} onClick={openEditor({ resource: "bindings", key: row, action: "save" })}>从候选添加</Button>}</>)}</td></tr>)}</tbody></Table></div></TabsContent>
      <TabsContent value="models" className="space-y-4"><ActionRow><Button disabled={busy} onClick={openEditor({ resource: "models", action: "save" })}>新增逻辑模型</Button><Button disabled={!data.logical_models.length || !data.keys.length || busy} onClick={openEditor({ resource: "bindings", action: "save" })}>新增绑定</Button></ActionRow>
        <div className="overflow-x-auto"><Table aria-label="逻辑模型"><thead><tr><th>模型名称</th><th>状态</th><th>可用 Key（不含请求能力匹配）</th><th>操作</th></tr></thead><tbody>{data.logical_models.map((row) => <tr key={row.id}><td>{row.name}<small>{row.legacy_name || `routing:${row.id}`}</small></td><td>{enabled(row.enabled)}{!row.published && <small>未发布</small>}</td><td>{row.enabled && row.published ? related(row.id).length : 0}</td><td>{actions("models", row, testAction("models", row))}</td></tr>)}</tbody></Table></div>
        <div className="flex flex-wrap gap-2"><SearchInput aria-label="搜索绑定" placeholder="搜索绑定" value={query} onChange={(event) => setQuery(event.target.value)}/><Select value={view} onValueChange={(value) => { setView(value); setFilter("all"); }}><SelectTrigger aria-label="绑定视角" className="!w-36"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="keys">按 Key</SelectItem><SelectItem value="models">按逻辑模型</SelectItem></SelectContent></Select><Select value={filter} onValueChange={setFilter}><SelectTrigger aria-label="筛选绑定" className="!w-44"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">全部</SelectItem>{(view === "models" ? data.logical_models : data.keys).map((row) => <SelectItem key={row.id} value={row.id}>{row.name}</SelectItem>)}</SelectContent></Select></div>
        <div className="overflow-x-auto"><Table aria-label="模型绑定"><thead><tr><th>显示名称 / 上游模型</th><th>Key / 逻辑模型</th><th>状态 / 验证</th><th>操作</th></tr></thead><tbody>{visible.map((row) => <tr key={row.id}><td>{row.display_name}<small>{row.upstream_model_id}</small>{row.output_ceiling != null && <small>能力上限 {row.output_ceiling.toLocaleString()} Token</small>}{row.context_budget && <small>上下文 {row.context_budget.window_tokens.toLocaleString()} Token</small>}</td><td>{keyName(row.key_id)}<small>{modelName(row.logical_model_id)}</small></td><td>{enabled(row.enabled)}<small>{statusLabels[row.validation_state] ?? "未知"}</small></td><td>{actions("bindings", row, testAction("bindings", row))}</td></tr>)}</tbody></Table></div></TabsContent>
      <TabsContent value="status" className="space-y-4"><p>以下是已记录的尝试，不预测下一次 Key 选择。结果未知的尝试仍占用并发名额。</p><div className="overflow-x-auto"><Table aria-label="最近路由尝试"><thead><tr><th>逻辑模型</th><th>Key / 上游模型</th><th>状态 / 原因</th><th>请求标识</th><th>时间</th></tr></thead><tbody>{attempts.map((row) => <tr key={row.attempt_id}><td>{modelName(row.logical_model_id)}</td><td>{keyName(row.key_id)}<small>{row.upstream_model_id}</small></td><td>{statusLabels[row.state] ?? row.state}{row.is_retry ? <small>自动切换</small> : null}{row.failure_code && <small>{formatFailure(row)}</small>}{row.state === "unknown" && <Button size="sm" disabled={busy} onClick={(event) => openReconciliation(row, event.currentTarget)}>凭证核销</Button>}</td><td><small className="break-all">Request: {row.request_id}</small><small className="break-all">Attempt: {row.attempt_id}</small></td><td>{time(row.started_at)}</td></tr>)}</tbody></Table></div>{!attempts.length && <p>尚无路由尝试。</p>}</TabsContent>
      <TabsContent value="unknown"><UnknownAttemptsPanel key={unknownQueueVersion} loadPage={loadUnknownAttempts} keyName={keyName} modelName={modelName} formatTime={time} formatFailure={formatFailure} onReconcile={openReconciliation} busy={busy}/></TabsContent>
      <TabsContent value="migration"><LegacyMigrationPanel loadPreview={loadMigration} checkRollback={checkMigrationRollback} keys={data.keys}/></TabsContent>
    </Tabs>
    {unknown && <Dialog open onOpenChange={(open) => { if (!open && !busy) closeAction(); }}><DialogContent onCloseAutoFocus={restoreActionFocus} aria-busy={busy} title="凭证核销未知请求" description="只有取得上游请求实际终止的证据后才能核销。租约过期或客户端断开不是证据。" closeDisabled={busy}>
      <form className="mt-4 grid gap-3" onSubmit={(event) => void reconcile(event)}>
        <p className="break-all">Attempt: {unknown.attempt_id}</p>
        <Field label="证据 SHA-256" required><Input name="receipt" pattern="[0-9a-f]{64}" maxLength={64} required autoComplete="off"/></Field>
        <label className="inline-flex items-center gap-2"><Checkbox name="upstream_done" required/>已确认上游执行终止</label>
        {dialogFailure && <DialogError failure={dialogFailure}/>}
        <ActionRow><Button disabled={busy} onClick={closeAction}>取消</Button>{dialogFailure?.conflict && <Button variant="secondary" disabled={busy} onClick={() => void discardAndRefresh()}>放弃草稿并刷新目录</Button>}<Button variant="danger" type="submit" loading={busy} disabled={dialogFailure?.conflict}>确认核销</Button></ActionRow>
      </form>
    </DialogContent></Dialog>}
    {edit && <Dialog open onOpenChange={(open) => { if (!open && !busy) closeAction(); }}><DialogContent onCloseAutoFocus={restoreActionFocus} aria-busy={busy} title={`${{ save: item ? "编辑" : "新增", delete: "删除", rotate: "更换", test: "测试", sync: "同步" }[edit.action]}${labels[edit.resource]}`} description={edit.action === "test" ? edit.resource === "keys" ? "验证模型列表接口，不验证生成权限。" : "将发送短生成请求，可能产生上游费用。" : edit.action === "delete" ? "删除后不再参与新请求；有关联项的记录不会被删除。" : edit.action === "sync" ? "只读取候选模型，不覆盖或删除现有配置。" : "修改将按修订号保存。"} closeDisabled={busy}>
      <form className="mt-4 grid gap-3" onSubmit={(event) => void submit(event)}>
        {edit.action === "save" && edit.resource !== "bindings" && <Field label="名称" required><Input required name="name" defaultValue={item && "name" in item ? item.name : ""}/></Field>}
        {edit.action === "save" && edit.resource === "models" && item && "published" in item && <Choice name="default_binding_id" label="默认 Binding" options={[{ id: "__auto", name: "按优先级和权重自动选择" }, ...data.bindings.filter((binding) => binding.logical_model_id === item.id).map((binding) => ({ id: binding.id, name: binding.display_name + " / " + keyName(binding.key_id) }))]} value={item.default_binding_id ?? "__auto"}/>}
        {edit.action === "save" && edit.resource === "bindings" && <div className="grid grid-cols-2 gap-2"><Field label="绑定优先级"><Input name="binding_priority" type="number" required min="-10000" max="10000" defaultValue={item && "capabilities" in item ? item.priority ?? 0 : 0}/></Field><Field label="绑定权重"><Input name="binding_weight" type="number" required min="1" max="1000" defaultValue={item && "capabilities" in item ? item.weight ?? 1 : 1}/></Field></div>}
        {edit.action === "save" && edit.resource === "providers" && profiles.length > 0 && <Choice name="endpoint_profile" label="地址模板" options={item && "endpoint_profile" in item && !item.endpoint_profile ? [{ id: "__keep", name: "保留原部署配置" }, ...profiles] : profiles} value={item && "endpoint_profile" in item ? item.endpoint_profile ?? "__keep" : undefined}/>}
        {edit.action === "save" && edit.resource === "keys" && <>{!item && <><Choice name="provider_id" label="所属供应商" options={data.providers}/><Field label="共享额度组" hint="共用账号或项目额度的 Key 必须使用同一组。"><Input name="quota_group_id"/></Field></>}<Choice name="endpoint_profile" label="地址模板" options={[{ id: "__inherit", name: "继承供应商" }, ...profiles]} value={item && "active_attempts" in item ? item.endpoint_profile ?? "__inherit" : "__inherit"}/><div className="grid grid-cols-3 gap-2">{([["max_concurrency", "并发上限", 1], ["priority", "优先级", 0], ["weight", "权重", 1]] as const).map(([name, label, initial]) => <Field key={name} label={label}><Input required type="number" name={name} min={name === "priority" ? -10000 : 1} max={10000} defaultValue={item && "active_attempts" in item ? item[name] : initial}/></Field>)}</div></>}
        {(edit.action === "rotate" || (edit.action === "save" && edit.resource === "keys" && !item)) && <Field label="API Key" required hint="完整密钥只会通过此表单提交，不会再显示。"><Input required type="password" name="secret" autoComplete="new-password"/></Field>}
        {edit.action === "save" && edit.resource === "bindings" && <>{!item && <Choice name="key_id" label="所属 Key" options={edit.key ? [edit.key] : data.keys} value={edit.key?.id}/>}<BindingCapabilities models={data.logical_models} binding={item && "capabilities" in item ? item : undefined}>{edit.key && candidates[edit.key.id]?.length > 0 && <Choice name="candidate" label="同步候选" options={[{ id: "__manual", name: "手动输入" }, ...candidates[edit.key.id].map((id) => ({ id, name: id }))]}/>}<Field label="上游模型 ID"><Input name="upstream_model_id" defaultValue={item && "upstream_model_id" in item ? item.upstream_model_id : ""}/></Field><Field label="显示名称" required><Input required name="display_name" defaultValue={item && "display_name" in item ? item.display_name : ""}/></Field></BindingCapabilities><div className="grid grid-cols-2 gap-2"><Field label="温度"><Input name="temperature" type="number" min="0" max="2" step="any" defaultValue={item && "parameters" in item ? item.parameters.temperature : undefined}/></Field><Field label="默认输出 Token"><Input name="max_tokens" type="number" min="1" max="1000000" defaultValue={item && "parameters" in item ? item.parameters.max_tokens : undefined}/></Field></div><Field label="输出能力上限（Token）" hint="根据供应商文档填写，留空表示未声明。默认输出不能超过此上限。"><Input name="output_ceiling" type="number" min="1" max="1000000" defaultValue={item && "capabilities" in item ? item.output_ceiling ?? undefined : undefined}/></Field></>}
        {edit.action === "save" && edit.resource === "bindings" && <div className="grid gap-2 sm:grid-cols-2"><Field label="上下文上限（Token）" hint="仅在已确认上游的文本预算规则时填写。"><Input name="context_window_tokens" type="number" min="1" max="16000000" defaultValue={savedBudget?.window_tokens}/></Field><Field label="协议预留（Token）" hint="填写上游模板等固定开销。两项均留空表示不声明预算。"><Input name="context_overhead_tokens" type="number" min="0" max="15999999" defaultValue={savedBudget?.overhead_tokens}/></Field></div>}
        {dialogFailure && <DialogError failure={dialogFailure}/>}
        <ActionRow><Button disabled={busy} onClick={closeAction}>取消</Button>{dialogFailure?.conflict && <Button variant="secondary" disabled={busy} onClick={() => void discardAndRefresh()}>放弃草稿并刷新目录</Button>}<Button variant={edit.action === "delete" ? "danger" : "primary"} type="submit" loading={busy} disabled={dialogFailure?.conflict}>确认</Button></ActionRow>
      </form>
    </DialogContent></Dialog>}
  </section>;
}
