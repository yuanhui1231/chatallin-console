import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { ArrowUpDown, ChevronDown, FlaskConical, KeyRound, Pencil, Plus, Power, RefreshCw, Trash2, X } from "lucide-react";
import { pages, type RoutingSection } from "./console-navigation";
import { useCapabilityProbes } from "./CapabilityProbe";
import { ModelCapabilities, useCapabilitySelection } from "./ModelCapabilities";
import { LogicalModelEffort, useEffortSelection } from "./ModelEffort";
import { ModelMultiSelect } from "./ModelMultiSelect";
import { AUTO, CHAT, modelProtocol } from "./model-protocol";
import { NewModelPricing } from "./PriceLibrary";
import { ModelDisplayEditor } from "./ModelDisplayEditor";
import { addressError, Choice, FixedAddress, KeyFields, NewProviderFields, providerInput } from "./RoutingFields";
import { KeyDirectory, ModelDirectory, type Resource } from "./RoutingDirectory";
import {
  ConsoleTable,
  ConsoleMetricCard,
  Banner,
  Button,
  ButtonGroup,
  Checkbox,
  ConsolePageHeader,
  IconButton,
  NumberInput,
  OverflowTooltip,
  RelativeTime,
  SearchableSelect,
  StatusIndicator,
  TableRowActions,
  type RowAction,
  Dialog,
  DialogContent,
  Field,
  Input,
  SkeletonGroup,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "../components/ui";
import { LegacyMigrationPanel, type MigrationPreview, type RollbackCheck } from "./LegacyMigrationPanel";
import { UnknownAttemptsPanel, type UnknownAttempt, type UnknownAttemptPage } from "./UnknownAttemptsPanel";

import {
  keyProtocol,
  modelId,
  protocolName,
  type Catalog,
  type DisplayDraft,
  type Key,
  type Model,
  type Binding,
  type Provider,
  type InferenceProfile,
} from "./routing-catalog";
type Attempt = UnknownAttempt & { state: string; is_retry: number };
type Item = Provider | Key | Model | Binding;
type Edit = { resource: Resource; item?: Item; action: "save" | "delete" | "rotate" | "test" | "sync"; key?: Key; model?: Model; provider?: Provider };
type Restore = { id: string; revision: number };
type DialogFailure = { message: string; conflict?: boolean; restore?: Restore };

class DeletedBinding extends Error {
  constructor(readonly restore: Restore) {
    super("这个 Key 的上游模型曾被删除。恢复将沿用原绑定 ID，并应用当前填写的配置。");
  }
}

const labels: Record<Resource, string> = { providers: "供应商", keys: "API Key", models: "逻辑模型", bindings: "模型绑定" };
const statusLabels: Record<string, string> = {
  routing_invalid_protocol: "请核对接入协议、凭据格式、上游模型 ID 和所选模型能力",
  routing_incompatible: "当前协议或模型不支持这些请求参数",
  routing_endpoint_not_public: "网关无法将供应商域名解析为公网 IP。请检查域名和 DNS。若代理启用了虚拟 IP，请为该域名开启真实解析后重试。",
  routing_discovery_not_supported: "供应商未提供模型列表，可直接填写上游模型 ID。",
  routing_discovery_timeout: "获取模型列表超时，请检查网关网络后重试。",
  routing_discovery_failed: "获取模型列表失败，请检查供应商地址和网关网络后重试。",
  routing_discovery_invalid_response: "模型列表格式异常，请核对供应商地址和接入协议。",
  routing_discovery_response_too_large: "模型列表超出网关大小限制，可手动填写模型 ID。",
  routing_provider_auth: "供应商拒绝了此密钥，请检查密钥是否有效。",
  routing_provider_forbidden: "供应商拒绝访问，请检查此密钥的权限和访问限制。",
  routing_provider_rate_limited: "供应商限制了请求频率，请稍后重试。",
  routing_keys_busy: "密钥正在使用中，请稍后重试。",
  routing_key_unavailable: "密钥暂不可用，请检查密钥和供应商状态。",
  verified: "验证成功",
  unverified: "未验证",
  failed: "验证失败",
  access_denied: "模型权限已隔离",
  model_access_denied: "模型访问被拒绝",
  routing_model_access_denied: "上游拒绝模型访问",
  unknown: "结果未知",
  reserved: "待发送",
  handed_off: "已交给传输层",
  not_sent: "未发送",
  completed: "完成",
  rate_limited: "限流拒绝",
  credential_rejected: "凭据已隔离",
  reconciled: "已核销",
  rpm_limited: "请求频率（RPM）限制",
  tpm_limited: "Token 速率（TPM）限制",
  daily_quota_limited: "日额度限制",
  quota_exhausted: "额度耗尽",
};
const scopeLabels: Record<string, string> = {
  key: "Key",
  provider: "供应商",
  endpoint: "上游端点",
  binding: "模型绑定",
  quota_group: "共享额度组",
  unknown: "作用范围未知",
  request: "请求",
};
const executionLabels: Record<string, string> = {
  cancelled: "本地已取消",
  partial_response: "上游响应不完整",
  execution_unknown: "上游执行结果未知",
  provider_unavailable: "上游服务暂不可用",
};
const formatFailure = ({ failure_code, failure_scope }: Pick<UnknownAttempt, "failure_code" | "failure_scope">) =>
  failure_code
    ? (executionLabels[failure_code] ?? statusLabels[failure_code] ?? failure_code) +
      (failure_scope ? " · " + (scopeLabels[failure_scope] ?? failure_scope) : "")
    : "原因未知";
const bindingCapabilities = ["tools", "parallel_tools", "streaming", "image", "web_search", "json_mode", "json_schema", "structured_streaming"] as const;
const time = (value: string | null) => (value ? new Date(value).toLocaleString("zh-CN") : "未知");

class RoutingConflict extends Error {}
class RoutingStatusError extends Error {}

async function request<T>(path: string, method = "GET", body?: object, signal?: AbortSignal): Promise<T> {
  const headers = new Headers();
  if (method !== "GET") {
    const csrf = document.cookie
      .split(";")
      .map((value) => value.trim())
      .find((value) => value.startsWith("csrf_token="))
      ?.slice(11);
    if (csrf) headers.set("X-CSRF-Token", decodeURIComponent(csrf));
  }
  if (body) headers.set("Content-Type", "application/json");
  const response = await fetch(`/api/model-routing${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    credentials: "include",
    cache: "no-store",
    signal,
  });
  if (response.status === 204) return undefined as T;
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 404) throw new Error("当前 Gateway 未启用模型路由扩展，或记录已不存在。");
    if (response.status === 409 && result?.detail?.code === "routing_display_conflict") {
      throw new RoutingConflict("模型目录或排序已变更。请刷新目录后重新调整。");
    }
    if (result?.detail?.code === "routing_invalid_base_url") throw new Error(addressError);
    if (result?.detail?.code && Object.hasOwn(statusLabels, result.detail.code)) throw new RoutingStatusError(statusLabels[result.detail.code]);
    if (response.status === 422 && path === "/model-display") {
      throw new Error("无法保存。请检查所选模型的启用状态和绑定，或改为跟随排序。");
    }
    if (response.status === 409 && result?.detail?.code === "routing_binding_deleted") {
      const { id, revision } = result.detail;
      if (/^[a-f0-9]{32}$/.test(id) && Number.isSafeInteger(revision) && revision > 0) throw new DeletedBinding({ id, revision });
    }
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

function ProfileSummary({ profile }: { profile: InferenceProfile }) {
  if (profile.context_window == null || profile.max_tokens == null) {
    return <p className="m-0 text-[13px] leading-5 text-secondary">使用无状态 Responses。思考强度按模型匹配，未指定的 Token 上限由上游决定。</p>;
  }
  return (
    <p className="m-0 text-[13px] leading-5 text-secondary">
      {protocolName(profile.protocol)} · 上下文 {profile.context_window.toLocaleString("zh-CN")} · 最大输出{" "}
      {profile.max_tokens.toLocaleString("zh-CN")} Token
      {profile.supports_vision ? " · 支持图片" : ""}
    </p>
  );
}

type ModelList = { models: string[]; truncated: boolean };
type Candidates = Partial<Record<string, ModelList>>;

function loadModels(keyId: string, signal?: AbortSignal) {
  return request<ModelList>(`/keys/${encodeURIComponent(keyId)}/sync`, "POST", undefined, signal);
}

function availableKey(data: Catalog, row: Key) {
  const provider = data.providers.find((p) => p.id === row.provider_id);
  return row.enabled && !row.credential_rejected && provider?.enabled && provider.configured;
}

// Mount a fresh picker for each Key so a late response cannot replace another Key's list.
function UpstreamPicker({ data, keyId, cached, name, value, onChange, multiple, onPicking }: {
  onPicking: (active: boolean) => void;
  multiple?: { selected: string[]; onChange: (ids: string[]) => void };
  data: Catalog;
  keyId: string;
  cached?: ModelList;
  name: string;
  value: string;
  onChange: (id: string) => void;
}) {
  const row = data.keys.find((k) => k.id === keyId);
  const supported = keyProtocol(data, keyId)?.discovery !== false;
  const canLoad = supported && row && availableKey(data, row);
  const [result, setResult] = useState<ModelList | { error: string } | undefined>(cached?.models.length ? cached : undefined);
  const list = result && "models" in result ? result : undefined;
  const failure = result && "error" in result ? result.error : undefined;
  const [manual, setManual] = useState(false);

  useEffect(() => {
    if (!canLoad || result !== undefined) return;
    const controller = new AbortController();
    const { signal } = controller;
    // Defer dispatch until after StrictMode's initial effect cleanup.
    const timer = window.setTimeout(async () => {
      try {
        const models = await loadModels(keyId, signal);
        if (!signal.aborted) setResult(models);
      } catch (error) {
        if (!signal.aborted) setResult({ error: error instanceof RoutingStatusError ? error.message : "获取模型列表失败，请检查网关连接后重试。" });
      }
    }, 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [canLoad, keyId, result]);

  const bound = new Set(data.bindings.filter((binding) => binding.key_id === keyId).map((binding) => binding.upstream_model_id));
  const loading = canLoad && result === undefined;
  const showList = canLoad && !manual;
  const placeholder = loading ? "正在获取模型列表…" : list?.models.length ? "请选择模型" : "暂无可选模型";
  const hint = !supported ? "此协议不提供模型列表，请手动填写上游模型 ID。"
    : !canLoad ? "密钥或供应商不可用，无法获取模型列表。"
    : failure ? failure
    : list && !list.models.length ? "供应商未返回模型，可重试或手动填写。"
    : list?.truncated ? "仅显示部分模型，找不到时可手动填写。" : undefined;
  return (
    <div className="grid min-w-0 gap-1.5">
      {showList ? (
        <Field label="上游模型" required>
          {multiple ? (
            <ModelMultiSelect {...multiple} onPicking={onPicking} models={list?.models ?? []} bound={bound}
              placeholder={placeholder} />
          ) : (
            <SearchableSelect
              label="上游模型"
              name={name}
              value={value}
              onValueChange={onChange}
              disabled={!list?.models.length}
              placeholder={placeholder}
              searchPlaceholder="搜索模型 ID"
              options={(list?.models ?? []).map((id) => ({
                value: id,
                label: bound.has(id) ? id + "（已绑定）" : id,
                disabled: bound.has(id),
              }))}
            />
          )}
        </Field>
      ) : (
        <Field label="上游模型 ID" required>
          <Input name={name} required value={value} onFocus={() => onPicking(true)} onBlur={() => onPicking(false)} onChange={(e) => onChange(e.target.value)} placeholder="填写供应商 API 中的模型标识（model）" />
        </Field>
      )}
      <div className="flex flex-wrap items-center justify-end gap-x-2">
        {hint && <span role="status" className="mr-auto text-[13px] text-secondary">{hint}</span>}
        {canLoad && (showList || !!list?.models.length) && (multiple?.selected.length ?? 0) < 2 && (
          <Button type="button" size="xs" variant="ghost" onClick={() => {
            if (manual && (!list?.models.includes(value) || bound.has(value))) onChange("");
            setManual(!manual);
          }}>{showList ? "手动输入" : "从列表选择"}</Button>
        )}
        {canLoad && !loading && !list?.models.length && (
          <Button type="button" size="xs" variant="ghost" onClick={() => {
            setResult(undefined);
            setManual(!!value);
          }}>重试</Button>
        )}
      </div>
    </div>
  );
}

function ModelSetup({ data, initialKey, candidates, busy, setBusy, onClose, onSaved }: {
  data: Catalog;
  initialKey?: Key;
  candidates: Candidates;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onClose: () => void;
  onSaved: (count: number, done: boolean) => Promise<void>;
}) {
  const keys = data.keys.filter((row) => availableKey(data, row));
  const [key, setKey] = useState(initialKey?.id ?? (keys.length === 1 ? keys[0].id : keys.length ? "" : "__later"));
  const [ids, setIds] = useState<string[]>([]);
  const [names, setNames] = useState(new Map<string, string>());
  const [protocol, setProtocol] = useState(AUTO);
  const [failure, setFailure] = useState<DialogFailure>();
  const [progress, setProgress] = useState("");
  const [saved, setSaved] = useState(0);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const bindNow = !!key && key !== "__later";
  const profiles = data.inference_profiles ?? [];
  const wire = keyProtocol(data, key);
  const native = wire?.uses_profiles === false;
  const batch = ids.length > 1;
  const upstream = ids[0] ?? "";
  const capabilitiesFor = useCapabilitySelection(data, key);
  const effortFor = useEffortSelection(data);
  const [picking, setPicking] = useState(false);
  const matches = (ids.length ? ids : [""]).map((id) => ({ id, ...modelProtocol(data, key, id, protocol) }));
  const probe = useCapabilityProbes(data, key, matches, false, picking || busy);
  const rows = matches.map(({ id, ...match }) => {
    const capabilities = capabilitiesFor(id, match.profile, probe.get(id, match.profile));
    const streamingTools = bindNow && capabilities.flags.includes("streaming") && capabilities.flags.includes("tools");
    return {
      id, name: names.get(id) ?? id, ...match, capabilities,
      effort: effortFor(key, match.profile?.id, [id], undefined, { streamingTools }),
    };
  });
  const selected = rows[0].profile;
  const notStreaming = rows.filter((row) => !row.capabilities.flags.includes("streaming")).length;

  function select(next: string[]) {
    setFailure(undefined);
    if (ids.length === 0 && next.length && names.has("")) {
      setNames(new Map([[next[0], names.get("")!]]));
    }
    setIds(next);
  }

  function manual(value: string) {
    const custom = names.get(upstream);
    setNames(custom === undefined ? new Map() : new Map([[value, custom]]));
    setIds(value ? [value] : []);
    setFailure(undefined);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || probe.pending) return;
    if (!key || (bindNow && !upstream.trim())) {
      setFailure({ message: "请选择密钥和上游模型，或选择稍后绑定。" });
      return;
    }
    if (rows.some((row) => !row.name.trim())) {
      setFailure({ message: "请填写工作台显示名称。" });
      return;
    }
    const values = new FormData(event.currentTarget);
    const multiplier = String(values.get("multiplier") ?? "");
    const errors: { id: string; message: string; restore?: Restore }[] = [];
    setFailure(undefined);
    setBusy(true);
    try {
      for (const [i, row] of rows.entries()) {
        if (!active.current) return;
        if (batch) setProgress(`正在添加 ${i + 1} / ${rows.length}`);
        const id = row.id.trim();
        try {
          await request("/models", "POST", {
            name: row.name.trim(),
            inference_profile: row.profile?.id,
            default_effort: row.effort.changed,
            ultra_enabled: row.effort.ultra,
            multiplier: multiplier && (data.pricing_available || multiplier !== "1") ? multiplier : undefined,
            first_binding: bindNow ? {
              key_id: key, upstream_model_id: id, display_name: id, capabilities: row.capabilities.flags,
              restore: batch ? undefined : failure?.restore,
            } : undefined,
          });
        } catch (error) {
          errors.push({
            id: row.id, message: error instanceof Error ? error.message : "请求未完成，请核对模型列表。",
            restore: error instanceof DeletedBinding ? error.restore : undefined,
          });
        }
      }
      if (!active.current) return;
      const added = rows.length - errors.length;
      const total = saved + added;
      if (added) {
        setSaved(total);
        await onSaved(total, !errors.length);
      }
      if (!active.current || !errors.length) return;
      if (batch) setIds(errors.map((error) => error.id));
      const details = errors.slice(0, 3).map((error) => batch ? error.id + " · " + error.message : error.message);
      setFailure({
        message: (batch ? `已添加 ${added} 个，${errors.length} 个未完成。仅保留未完成项。 ` : "") + details.join(" "),
        restore: errors.length === 1 ? errors[0].restore : undefined,
      });
    } finally {
      if (active.current) setProgress("");
      setBusy(false);
    }
  }

  return (
    <form className="mt-5 grid min-w-0 gap-4" onSubmit={(event) => void save(event)}>
      <fieldset disabled={busy} className="m-0 grid min-w-0 gap-4 border-0 p-0">
        <div className="grid gap-2">
          <Choice name="initial_key" label="绑定密钥" value={key} onValueChange={(id) => {
            setKey(id);
            setPicking(false);
            setIds([]);
            setFailure(undefined);
            setNames(names.has("") ? new Map([["", names.get("")!]]) : new Map());
            if (key) setProtocol(AUTO);
          }} options={[
            ...data.keys.map((row) => ({
              id: row.id,
              name: row.name + (row.credential_rejected ? "（已隔离）" : row.enabled ? "" : "（已停用）"),
            })),
            { id: "__later", name: "稍后绑定" },
          ]} />
          {key === "__later" && (
            <p className="m-0 text-[13px] text-secondary">
              {data.keys.length ? "绑定支持流式输出的密钥后，工作台才能使用此模型。" : "请先在「API 密钥」添加密钥，或保存后再绑定。"}
            </p>
          )}
        </div>
        {bindNow && probe.controls}
        {bindNow && (
          <UpstreamPicker onPicking={setPicking} key={key} data={data} keyId={key} cached={candidates[key]} name="initial_upstream"
            value={upstream} onChange={manual} multiple={{ selected: ids, onChange: select }} />
        )}
        {batch ? (
          <div className="grid min-w-0 gap-2">
            <div className="flex justify-between text-[13px] font-medium">
              <span>工作台名称</span><span>推理协议</span>
            </div>
            <div className="grid max-h-[clamp(13rem,calc(100dvh-34rem),24rem)] min-w-0 gap-2 overflow-y-auto overscroll-contain p-0.5">
              {rows.map((row) => (
                <div key={row.id} className="grid min-w-0 gap-0.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <Input required aria-label={row.id + " 的名称"} value={row.name}
                        onChange={(e) => setNames(new Map(names).set(row.id, e.target.value))} />
                      {row.name !== row.id && <div className="truncate text-xs text-secondary">{row.id}</div>}
                    </div>
                    <span className="max-w-[35%] truncate text-xs text-secondary" title={row.reason}>{row.label}</span>
                    <IconButton label={"移除 " + row.id} variant="ghost" onClick={() => select(ids.filter((id) => id !== row.id))}><X size={14}/></IconButton>
                  </div>
                  <ModelCapabilities batchId={row.id} testing={probe.pending && !row.capabilities.report} selection={row.capabilities} effort={row.effort} />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <Field label="名称" required>
            <Input required name="name" value={rows[0].name} onChange={(e) => setNames(new Map(names).set(upstream, e.target.value))} placeholder="工作台显示名称" />
          </Field>
        )}
        {native ? (
          <p className="m-0 text-[13px] text-secondary">接入协议 · {wire.name}（跟随密钥）</p>
        ) : !!profiles.length && (
          <div className="grid min-w-0 gap-1.5">
            <Choice key={key} name="inference_profile" label="推理协议" value={protocol} onValueChange={setProtocol}
              options={[
                { id: AUTO, name: batch ? "自动匹配 · 逐个推荐" : upstream ? `自动匹配 · ${modelProtocol(data, key, upstream).label}` : "自动匹配（推荐）" },
                { id: CHAT, name: "Chat Completions" },
                ...profiles.map(({ id, protocol }) => ({
                  id,
                  name: id === "builtin-responses" ? "Responses · 通用" : profiles.some((p) => p.id !== id && p.protocol === protocol)
                    ? `${protocolName(protocol)} · ${id}` : protocolName(protocol),
                })),
              ]}
            />
            {protocol === AUTO ? !batch && (
              <p className="m-0 text-[13px] text-secondary">{rows[0].reason}。{upstream && "保存后可单独测试。"}</p>
            ) : selected && <ProfileSummary profile={selected} />}
          </div>
        )}
        {batch ? (
          <div className="text-[13px] leading-5 text-secondary">
            展开每个模型可调整能力和默认思考强度。手动选择的协议和倍率适用于整批。
            {notStreaming > 0 && <div className="text-warning">{notStreaming} 个模型未开启流式，无法用于工作台聊天。</div>}
          </div>
        ) : bindNow && (
          <ModelCapabilities testing={probe.pending} selection={rows[0].capabilities} effort={rows[0].effort} />
        )}
        <NewModelPricing data={data} keyId={key} upstream={batch ? "" : upstream} />
      </fieldset>
      {failure && <DialogError failure={failure} />}
      <ActionRow>
        {progress && <span role="status" className="mr-auto self-center text-[13px]">{progress}</span>}
        <Button disabled={busy} onClick={onClose}>{saved ? "关闭" : "取消"}</Button>
        <Button variant="primary" type="submit" loading={busy} disabled={probe.pending}>
          {failure?.restore ? "恢复绑定并保存" : batch ? `添加 ${ids.length} 个模型` : "确认"}
        </Button>
      </ActionRow>
    </form>
  );
}

function BindingFields({
  onTesting,
  binding,
  data,
  selectedKey,
  selectedModel,
  candidates,
}: {
  onTesting: (testing: boolean) => void;
  binding?: Binding;
  data: Catalog;
  selectedKey?: Key;
  selectedModel?: Model;
  candidates: Candidates;
}) {
  const [expanded, setExpanded] = useState(false);
  const section = useId();
  const [upstream, setUpstream] = useState(binding?.upstream_model_id ?? "");
  const [customName, setCustomName] = useState(binding?.display_name);
  const savedBudget = binding?.context_budget;
  const fixedKey = binding?.key_id ?? selectedKey?.id;
  const fixedWire = keyProtocol(data, fixedKey);
  const models = data.logical_models.filter((row) => fixedWire?.uses_profiles !== false || !row.inference_profile);
  const [logicalId, setLogicalId] = useState(binding?.logical_model_id ?? selectedModel?.id ?? models[0]?.id);
  const model = data.logical_models.find((row) => row.id === logicalId);
  const profile = data.inference_profiles?.find((row) => row.id === model?.inference_profile);
  const options = (selectedKey ? [selectedKey] : data.keys).filter(
    (row) => !model?.inference_profile || keyProtocol(data, row.id)?.uses_profiles !== false,
  );
  const [chosen, setChosen] = useState(fixedKey);
  const keyId = fixedKey ?? options.find((row) => row.id === chosen)?.id ?? options[0]?.id;
  const wire = keyProtocol(data, keyId);
  const capabilitiesFor = useCapabilitySelection(data, keyId ?? "", binding);
  const effortFor = useEffortSelection(data);
  const siblings = data.bindings.filter((b) => b.logical_model_id === logicalId && b.id !== binding?.id);
  const effort = effortFor(logicalId, profile?.id, [...siblings.map((b) => b.upstream_model_id), upstream], model);
  const native = wire?.uses_profiles === false;
  const [picking, setPicking] = useState(false);
  const probe = useCapabilityProbes(data, keyId ?? "", [{ id: upstream, profile }], !!binding, picking);
  useEffect(() => {
    onTesting(probe.pending);
    return () => onTesting(false);
  }, [probe.pending, onTesting]);
  const tokenCap = String(profile?.max_tokens ?? 1000000);
  return (
    <>
      <div className={binding ? "" : "grid min-w-0 gap-3 sm:grid-cols-2"}>
        <Choice
          name="logical_model_id"
          label="逻辑模型"
          options={models}
          value={logicalId}
          onValueChange={(id) => { setLogicalId(id); if (!fixedKey) setUpstream(""); }}
        />
        {!binding && (
          <Choice
            key={logicalId}
            name="key_id"
            label="所属 Key"
            options={options}
            value={keyId ?? ""}
            onValueChange={(id) => { setChosen(id); setUpstream(""); }}
          />
        )}
      </div>
      {profile && <ProfileSummary profile={profile} />}
      {!keyId || !logicalId ? (
        <p role="alert" className="m-0 text-[13px] text-danger">当前选择没有可匹配的模型或密钥，请切换逻辑模型或先创建对应连接。</p>
      ) : native && (
        <p className="m-0 text-[13px] text-secondary">接入协议 · {wire.name}{binding && !wire.discovery && "，请手动填写上游模型 ID。"}</p>
      )}
      {probe.controls}
      {binding ? (
        <Field label="上游模型 ID" required>
          <Input name="upstream_model_id" required value={upstream} onChange={(event) => setUpstream(event.target.value)} />
        </Field>
      ) : keyId && (
        <UpstreamPicker onPicking={setPicking} key={keyId} data={data} keyId={keyId} cached={candidates[keyId]} name="upstream_model_id" value={upstream} onChange={setUpstream} />
      )}
      {!binding && <NewModelPricing data={data} keyId={keyId} modelId={logicalId} upstream={upstream} />}
      <Field label="显示名称" required>
        <Input required name="display_name" value={customName ?? upstream} onChange={(e) => setCustomName(e.target.value)} placeholder="为这条绑定起一个便于识别的名称" />
      </Field>
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="mb-2 p-0 text-[13px] font-medium">模型能力</legend>
        <ModelCapabilities testing={probe.pending} selection={capabilitiesFor(upstream, profile, probe.get(upstream, profile))} effort={effort} named />
      </fieldset>
      <div className="rounded-xl bg-secondary-fill">
        <button
          type="button"
          aria-controls={section}
          aria-expanded={expanded}
          aria-label="高级设置"
          className="flex w-full items-center gap-3 rounded-xl border-0 bg-transparent px-3 py-2.5 text-left hover:bg-ghost-hover"
          onClick={(event) => {
            const invalid = event.currentTarget.parentElement?.querySelector<HTMLInputElement>("input:invalid");
            if (expanded && invalid) {
              invalid.reportValidity();
              return;
            }
            setExpanded(!expanded);
          }}
        >
          <span className="font-medium">高级设置</span>
          <span className="min-w-0 flex-1 truncate text-xs text-secondary">优先级、权重与 Token 预算</span>
          <ChevronDown size={16} aria-hidden="true" className={expanded ? "rotate-180" : ""} />
        </button>
        {/* Collapsing must not remove edited limits from FormData. */}
        <div id={section} className={expanded ? "grid gap-4 px-3 pt-1 pb-4" : "hidden"} hidden={!expanded}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="绑定优先级">
              <NumberInput name="binding_priority" required min="-10000" max="10000" defaultValue={binding?.priority ?? 0} />
            </Field>
            <Field label="绑定权重">
              <NumberInput name="binding_weight" required min="1" max="1000" defaultValue={binding?.weight ?? 1} />
            </Field>
            <Field label="温度">
              <NumberInput name="temperature" min="0" max="2" step="any" defaultValue={binding?.parameters.temperature} />
            </Field>
            {wire?.supports_output_limit !== false && (
              <Field label="默认输出 Token">
                <NumberInput name="max_tokens" min="1" max={tokenCap} defaultValue={binding?.parameters.max_tokens} />
              </Field>
            )}
          </div>
          {wire?.supports_output_limit === false ? (
            <p className="m-0 text-[13px] text-secondary">输出长度由上游控制，此协议不能设置 Token 上限。</p>
          ) : (
            <Field label="输出能力上限（Token）" hint="按供应商文档填写，留空表示未声明。默认输出不能超过此上限。">
              <NumberInput name="output_ceiling" min="1" max={tokenCap} defaultValue={binding?.output_ceiling ?? undefined} />
            </Field>
          )}
          {!native && !model?.inference_profile && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="上下文上限（Token）" hint="仅在已确认上游的文本预算规则时填写。">
                <NumberInput name="context_window_tokens" min="1" max="16000000" defaultValue={savedBudget?.window_tokens} />
              </Field>
              <Field label="协议预留（Token）" hint="填写上游模板等固定开销。两项均留空表示不声明预算。">
                <NumberInput name="context_overhead_tokens" min="0" max="15999999" defaultValue={savedBudget?.overhead_tokens} />
              </Field>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function ActionRow({ children }: { children: ReactNode }) {
  return (
    <div className="mt-1 flex flex-wrap justify-end gap-2 border-0 border-t border-solid border-border-default pt-4">{children}</div>
  );
}

function DialogError({ failure }: { failure: DialogFailure }) {
  const message = useRef<HTMLDivElement>(null);
  useEffect(() => {
    message.current?.focus();
  }, [failure]);
  return (
    <Banner ref={message} variant="danger" tabIndex={-1}>
      {failure.message}
    </Banner>
  );
}

type RoutingPageProps = {
  section?: RoutingSection;
  onSectionChange?: (section: RoutingSection) => void;
  onLegacy?: () => void;
  createModel?: boolean;
  onCatalog?: (data: Catalog) => void;
};

export function ModelRoutingPage({ section = "keys", onSectionChange, onLegacy, createModel, onCatalog }: RoutingPageProps) {
  const [data, setData] = useState<Catalog>();
  const [attempts, setAttempts] = useState<Attempt[]>();
  const [profiles, setProfiles] = useState<{ id: string; name: string }[]>([]);
  const [allowCustom, setAllowCustom] = useState(false);
  const [nextStep, setNextStep] = useState<{ resource: "keys" | "providers"; id: string }>();
  const [error, setError] = useState("");
  const [dialogFailure, setDialogFailure] = useState<DialogFailure>();
  const [notice, setNotice] = useState("");
  const [testing, setTesting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [edit, setEdit] = useState<Edit | undefined>(() =>
    createModel && section === "models" ? { resource: "models", action: "save" } : undefined,
  );
  const [display, setDisplay] = useState<DisplayDraft>();
  const [unknown, setUnknown] = useState<Pick<Attempt, "attempt_id">>();
  const [unknownQueueVersion, setUnknownQueueVersion] = useState(0);
  const addModelButton = useRef<HTMLButtonElement>(null);
  const [candidates, setCandidates] = useState<Candidates>({});
  const page = useRef<HTMLElement>(null);
  const actionOpener = useRef<HTMLButtonElement>(null);

  const epoch = useRef(0);
  const load = useCallback(
    async (reportFailure = true, signal?: AbortSignal) => {
      const current = ++epoch.current;
      if (reportFailure) setError("");
      setLoading(true);
      try {
        const [catalog, endpoints, activity] = await Promise.all([
          request<Catalog>("/catalog", "GET", undefined, signal),
          (section === "keys" || section === "providers") ? request<{ profiles: { id: string }[]; allow_custom_providers?: boolean }>("/endpoint-profiles", "GET", undefined, signal) : undefined,
          section === "status" ? request<{ attempts: Attempt[] }>("/attempts", "GET", undefined, signal) : undefined,
        ]);
        if (current !== epoch.current) return false;
        onCatalog?.(catalog);
        setData(catalog);
        setProfiles(endpoints?.profiles.map(({ id }) => ({ id, name: id })) ?? []);
        setAllowCustom(endpoints?.allow_custom_providers === true);
        setAttempts(activity?.attempts);
        return true;
      } catch (failure) {
        if (reportFailure && current === epoch.current) setError(failure instanceof Error ? failure.message : "无法读取模型路由目录");
        return false;
      } finally {
        if (current === epoch.current) setLoading(false);
      }
    },
    [section, onCatalog],
  );

  const previousSection = useRef(section);
  useEffect(() => {
    // Back and Forward can move between sections while a modal is open.
    if (previousSection.current !== section) {
      previousSection.current = section;
      actionOpener.current = null;
      setEdit(undefined);
      setDisplay(undefined);
      setUnknown(undefined);
      setNextStep(undefined);
      setDialogFailure(undefined);
      setNotice("");
    }
    const controller = new AbortController();
    void load(true, controller.signal);
    return () => {
      epoch.current++;
      controller.abort();
    };
  }, [load, section]);

  function showEditor(next: Edit, opener: HTMLButtonElement) {
    actionOpener.current = opener;
    setError("");
    setDialogFailure(undefined);
    setEdit(next);
  }

  function openEditor(next: Edit) {
    return (event: MouseEvent<HTMLButtonElement>) => showEditor(next, event.currentTarget);
  }

  function closeAction() {
    setEdit(undefined);
    setDisplay(undefined);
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
    const target =
      opener?.isConnected && !opener.disabled
        ? opener
        : (page.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ??
          addModelButton.current ??
          page.current?.querySelector("h1"));
    target?.focus();
    actionOpener.current = null;
  }

  function reportDialogFailure(failure: unknown, fallback: string) {
    setDialogFailure({
      message: failure instanceof Error ? failure.message : fallback,
      conflict: failure instanceof RoutingConflict,
      restore: failure instanceof DeletedBinding ? failure.restore : undefined,
    });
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
    } finally {
      setBusy(false);
    }
  }

  const displayChanged = !!display && (
    display.default_model_id !== data?.model_display?.default_model_id ||
    display.model_ids.some((id, i) => id !== data?.logical_models[i]?.id)
  );

  function openDisplay(event: MouseEvent<HTMLButtonElement>) {
    if (!data?.model_display) return;
    actionOpener.current = event.currentTarget;
    setError("");
    setNotice("");
    setDialogFailure(undefined);
    const { revision, default_model_id } = data.model_display;
    setDisplay({ revision, default_model_id, model_ids: data.logical_models.map((model) => model.id) });
  }

  async function saveDisplay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!display || !displayChanged || busy || dialogFailure?.conflict) return;
    const current = epoch.current;
    setBusy(true);
    setDialogFailure(undefined);
    try {
      await request("/model-display", "PUT", display);
      if (current !== epoch.current) return;
      const refreshed = await load();
      if (previousSection.current !== section) return;
      closeAction();
      if (refreshed) setNotice("已保存排序和默认模型。切回工作台或刷新页面即可查看。");
      else setError("已保存，但未能重新读取模型目录。请刷新后查看。");
    } catch (failure) {
      if (current === epoch.current) reportDialogFailure(failure, "无法保存排序与默认模型。");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(resource: Resource, item: Item) {
    setBusy(true);
    setError("");
    try {
      await request(`/${resource}/${item.id}`, "PATCH", { enabled: !item.enabled, revision: item.revision });
      await load();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "无法更新状态");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!edit || busy || testing || dialogFailure?.conflict) return;
    const { resource, item, action } = edit;
    const values = new FormData(event.currentTarget);
    const value = (field: string) => String(values.get(field) ?? "");
    const path = item ? `/${resource}/${item.id}` : `/${resource}`;
    setNextStep(undefined);
    setBusy(true);
    setDialogFailure(undefined);
    setError("");
    setNotice("");
    try {
      if (action === "delete" && item) {
        if (removing.length) {
          await request(`${path}/remove`, "POST", {
            revision: item.revision,
            bindings: Object.fromEntries(removing.map((binding) => [binding.id, binding.revision])),
          });
        } else await request(`${path}?revision=${item.revision}`, "DELETE");
      }
      if (action === "rotate" && item) {
        await request(`${path}/rotate`, "POST", { revision: item.revision, secret: value("secret") });
        setCandidates((current) => ({ ...current, [item.id]: undefined }));
      }
      if (action === "test") {
        const result = await request<{ ok: boolean; code: string | null; duration_ms: number; attempt?: Attempt }>(
          `${path}/test`,
          "POST",
        );
        setNotice(
          result.ok
            ? `测试成功：${result.duration_ms} ms${
                result.attempt
                  ? `，模型 ${result.attempt.upstream_model_id}，Key ${result.attempt.key_id}，Attempt ${result.attempt.attempt_id}`
                  : "。连接成功不代表有模型调用权限。"
              }`
            : `测试未通过，${statusLabels[result.code ?? ""] ?? result.code ?? "未知错误"}`,
        );
      }
      if (action === "sync" && item) {
        const result = await loadModels(item.id);
        setCandidates((current) => ({ ...current, [item.id]: result }));
        setNextStep({ resource: "keys", id: item.id });
        setNotice(
          `已获取 ${result.models.length} 个候选模型${
            result.truncated ? "（达到分页上限）" : ""
          }。可在添加模型或新增绑定时选择。`,
        );
      }
      if (action === "save") {
        const body: Record<string, unknown> = item ? { revision: item.revision } : {};
        if (!item && (resource === "models" || resource === "bindings") && value("multiplier") && (data?.pricing_available || value("multiplier") !== "1"))
          body.multiplier = value("multiplier");
        if ((resource === "models" || resource === "bindings") && value("default_effort")) {
          body.default_effort = value("default_effort");
          if (resource === "bindings") body.model_revision = data?.logical_models.find((m) => m.id === value("logical_model_id"))?.revision;
        }
        if (resource === "models" && data?.ultra_configurable && values.has("ultra_enabled"))
          body.ultra_enabled = value("ultra_enabled") === "true";
        if (resource !== "bindings") body.name = value("name").trim();
        if (resource === "models" && item && value("default_binding_id"))
          body.default_binding_id = value("default_binding_id") === "__auto" ? null : value("default_binding_id");
        if (resource === "providers" && !item) Object.assign(body, providerInput(values, data?.provider_protocols));
        if (resource === "providers" && item && value("endpoint_profile") && value("endpoint_profile") !== "__keep" &&
            "endpoint_profile" in item && item.endpoint_profile !== value("endpoint_profile"))
          body.endpoint_profile = value("endpoint_profile");
        if (resource === "keys") {
          for (const field of ["priority", "max_concurrency", "weight"]) body[field] = Number(value(field));
          if (!item) {
            if (values.has("provider_name")) body.new_provider = providerInput(values, data?.provider_protocols);
            else if (value("provider_id")) body.provider_id = value("provider_id");
            else throw new Error("请选择所属供应商。");
            if (values.has("secret")) body.secret = value("secret");
            if (value("quota_group_id").trim()) body.quota_group_id = value("quota_group_id").trim();
          }
          const profile = value("endpoint_profile");
          if (profile && profile !== "__inherit") body.endpoint_profile = profile;
          if (profile === "__inherit" && item) body.inherit_endpoint = true;
        }
        if (resource === "bindings") {
          if (!value("logical_model_id") || (!item && !value("key_id"))) throw new Error("请选择协议匹配的逻辑模型和密钥。");
          if (!item) {
            body.key_id = value("key_id");
            if (dialogFailure?.restore) body.restore = dialogFailure.restore;
          }
          body.upstream_model_id = value("upstream_model_id").trim();
          if (!body.upstream_model_id) throw new Error("请选择或填写上游模型。");
          body.display_name = value("display_name").trim();
          body.logical_model_id = value("logical_model_id");
          body.priority = Number(value("binding_priority"));
          body.weight = Number(value("binding_weight"));
          if (values.has("web_search") && !(values.has("tools") && values.has("streaming")))
            throw new Error("模型原生联网搜索需要同时开启流式和工具调用。");
          const knownCapabilities = new Set<string>(bindingCapabilities);
          const unchanged = item && "capabilities" in item ? item.capabilities.filter((flag) => !knownCapabilities.has(flag)) : [];
          body.capabilities = [...unchanged, ...bindingCapabilities.filter((flag) => values.has(flag))];
          if (value("output_ceiling")) body.output_ceiling = Number(value("output_ceiling"));
          else if (item && "output_ceiling" in item && item.output_ceiling != null) body.output_ceiling = null;
          const windowTokens = value("context_window_tokens");
          const overhead = value("context_overhead_tokens");
          if (windowTokens !== "" || overhead !== "") {
            if (windowTokens === "" || overhead === "" || !body.output_ceiling)
              throw new Error("启用上下文预算时，需要填写上下文上限、协议预留和输出能力上限。");
            if (Number(windowTokens) <= Number(overhead) + Number(body.output_ceiling))
              throw new Error("上下文上限必须为输入留出空间。");
            body.context_budget = { window_tokens: Number(windowTokens), overhead_tokens: Number(overhead) };
          } else if (item && "context_budget" in item && item.context_budget != null) {
            body.context_budget = null;
          }
          body.parameters = Object.fromEntries(
            ["temperature", "max_tokens"].filter((field) => value(field) !== "").map((field) => [field, Number(value(field))]),
          );
        }
        const saved = await request<{ id?: string }>(path, item ? "PATCH" : "POST", body);
        if (resource === "keys" && !item && saved?.id) {
          setNextStep({ resource, id: saved.id });
          setNotice(body.new_provider ? "已保存供应商和密钥。现在可以为这把 Key 添加模型。" : "已保存密钥。现在可以为这把 Key 添加模型。");
        }
        if (resource === "providers" && !item && saved?.id) {
          setNextStep({ resource, id: saved.id });
          setNotice("供应商已创建，可以继续添加密钥。");
        }
      }
      await load();
      closeAction();
    } catch (failure) {
      reportDialogFailure(failure, "操作未完成");
    } finally {
      setBusy(false);
    }
  }

  async function reconcile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!unknown || busy || dialogFailure?.conflict) return;
    const values = new FormData(event.currentTarget);
    if (!values.has("upstream_done")) return;
    setBusy(true);
    setDialogFailure(undefined);
    setError("");
    setNotice("");
    try {
      const result = await request<{ released: boolean }>(`/attempts/${unknown.attempt_id}/reconcile`, "POST", {
        receipt_sha256: values.get("receipt"),
        upstream_termination_confirmed: true,
      });
      setNotice(result.released ? "已记录凭据并释放并发名额。" : "此尝试已核销，没有重复释放名额。");
      setAttempts((rows) => rows?.map((row) => (row.attempt_id === unknown.attempt_id ? { ...row, state: "reconciled" } : row)));
      setUnknownQueueVersion((version) => version + 1);
      await load();
      closeAction();
    } catch (failure) {
      reportDialogFailure(failure, "核销失败");
    } finally {
      setBusy(false);
    }
  }

  if (!data)
    return (
      <section aria-label="多 Key 路由" className="space-y-4">
        <h1 className="m-0 text-[22px] leading-7 font-medium">{pages[section].label}</h1>
        {error ? (
          <Banner
            variant="danger"
            action={
              <Button disabled={loading} onClick={() => void load()}>
                刷新路由目录
              </Button>
            }
          >
            {error}
          </Banner>
        ) : (
          <SkeletonGroup label="正在加载路由目录" className="grid gap-4">
            <Skeleton className="w-1/2" />
            <Skeleton className="!h-24 w-full" />
          </SkeletonGroup>
        )}
      </section>
    );
  const actions = (resource: Resource, item: Item) => {
    const editor = (label: string, action: Edit["action"], disabled = false): RowAction => ({
      label,
      disabled: busy || disabled,
      destructive: action === "delete",
      icon: {
        save: <Pencil size={15} />,
        delete: <Trash2 size={15} />,
        test: <FlaskConical size={15} />,
        rotate: <KeyRound size={15} />,
        sync: <RefreshCw size={15} />,
      }[action],
      onSelect: (opener) => showEditor({ resource, item, action }, opener),
    });
    const items: RowAction[] = [editor("编辑", "save")];
    const wire = "masked_secret" in item ? keyProtocol(data, item.id) : undefined;
    if (resource !== "providers" && wire?.discovery !== false) {
      items.push(editor("测试", "test", !item.enabled || ("validation_state" in item && item.validation_state === "access_denied")));
    }
    if ("configured" in item) {
      items.push({
        label: "新增 Key",
        icon: <Plus size={15} />,
        disabled: busy || !item.configured,
        onSelect: (opener) => showEditor({ resource: "keys", provider: item, action: "save" }, opener),
      });
    }
    if ("published" in item) {
      items.push({
        label: "新增绑定",
        icon: <Plus size={15} />,
        disabled: !data.keys.length || busy,
        onSelect: (opener) => showEditor({ resource: "bindings", model: item, action: "save" }, opener),
      });
    }
    if ("masked_secret" in item) {
      if (data.inference_profiles) {
        items.push({
          label: "添加模型",
          icon: <Plus size={15} />,
          disabled: busy || !item.enabled || item.credential_rejected,
          onSelect: (opener) => showEditor({ resource: "models", key: item, action: "save" }, opener),
        });
      }
      if (wire?.discovery !== false) items.push(editor("同步模型", "sync", !item.enabled || item.credential_rejected));
      if (candidates[item.id]?.models.length) {
        items.push({
          label: "从候选添加",
          icon: <Plus size={15} />,
          disabled: !data.logical_models.length || busy,
          onSelect: (opener) => showEditor({ resource: "bindings", key: item, action: "save" }, opener),
        });
      }
      if (wire?.secret_label !== "") items.push(editor("更换密钥", "rotate"));
    }
    items.push({
      label: item.enabled ? "停用" : "启用",
      icon: <Power size={15} />,
      disabled: busy,
      onSelect: () => void toggle(resource, item),
    });
    items.push(editor("删除", "delete"));
    return (
      <TableRowActions
        desktopLimit={resource === "providers" ? 1 : 2}
        label={("name" in item ? item.name : item.display_name) + " 操作"}
        actions={items}
      />
    );
  };
  const modelName = (id: string) => data.logical_models.find((row) => row.id === id)?.name ?? id;
  const suggestedKey = (section === "keys" || section === "providers") && nextStep?.resource === "keys" && data.inference_profiles &&
    data.keys.find((row) => row.id === nextStep.id && row.enabled && !row.credential_rejected);
  const suggestedProvider = (section === "keys" || section === "providers") && nextStep?.resource === "providers" &&
    data.providers.find((row) => row.id === nextStep.id && row.configured);
  const canCreateProvider = allowCustom || profiles.length > 0;
  const keyName = (id: string) => data.keys.find((row) => row.id === id)?.name ?? id;
  const item = edit?.item;
  const fixedProvider = item && "configured" in item && data.provider_protocols?.some(
    (p) => p.id === item.protocol && p.id !== "openai-compatible",
  );
  const removing =
    edit?.action === "delete" && edit.resource === "models" && data.inference_profiles
      ? data.bindings.filter((row) => row.logical_model_id === item?.id)
      : [];
  const monitoring = section === "status" || section === "unknown";
  const heading = section === "unknown" && data.console_settings ? "待核销" : monitoring ? "路由状态" : section === "models" && data.console_settings ? "模型列表" : pages[section].label;
  const description =
    section === "models"
      ? "将工作台中的逻辑模型关联到上游模型和密钥。"
      : (section === "keys" || section === "providers")
        ? "管理供应商连接，添加或更换密钥，设置并发上限。"
        : section === "migration"
          ? "预览迁移计划，或检查已迁移批次的回滚条件。"
          : "查看实际请求的分配、重试和核销情况。";
  const operations =
    (section === "keys" || section === "providers") ? (
      <ButtonGroup label="供应商与密钥操作">
        <Button
          variant="secondary"
          leftIcon={<Plus size={15} />}
          onClick={openEditor({ resource: "providers", action: "save" })}
          disabled={!canCreateProvider || busy}
        >
          新增供应商
        </Button>
        <Button
          variant="primary"
          leftIcon={<Plus size={15} />}
          onClick={openEditor({ resource: "keys", action: "save" })}
          disabled={(!canCreateProvider && !data.providers.some((p) => p.configured)) || busy}
        >
          新增 Key
        </Button>
      </ButtonGroup>
    ) : section === "models" ? (
      <ButtonGroup label="模型与绑定操作">
        <Button
          ref={addModelButton}
          variant="primary"
          leftIcon={<Plus size={15} />}
          disabled={busy}
          onClick={openEditor({ resource: "models", action: "save" })}
        >
          新增逻辑模型
        </Button>
        <Button
          variant="secondary"
          leftIcon={<Plus size={15} />}
          disabled={!data.logical_models.length || !data.keys.length || busy}
          onClick={openEditor({ resource: "bindings", action: "save" })}
        >
          新增绑定
        </Button>
      </ButtonGroup>
    ) : section === "migration" && onLegacy ? (
      <Button onClick={onLegacy}>旧版模型配置</Button>
    ) : null;

  return (
    <section ref={page} className="flex min-w-0 flex-col gap-6" aria-label="多 Key 路由">
      <ConsolePageHeader title={heading} subtitle={description}>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {section !== "migration" && section !== "unknown" && (
            <IconButton
              variant="ghost"
              label="刷新路由目录"
              disabled={busy}
              loading={loading}
              onClick={() =>
                void load().then((ok) => {
                  if (ok) setUnknownQueueVersion((v) => v + 1);
                })
              }
            >
              <RefreshCw size={16} />
            </IconButton>
          )}
          {operations}
        </div>
      </ConsolePageHeader>
      {error && !edit && !unknown && !display && <Banner variant="danger">{error}</Banner>}
      {notice && (
        <Banner
          variant="neutral"
          role="status"
          action={
            <div className="flex flex-wrap items-center gap-1">
              {suggestedProvider && (
                <Button size="sm" disabled={busy || loading} onClick={openEditor({ resource: "keys", action: "save", provider: suggestedProvider })}>
                  为此供应商添加 Key
                </Button>
              )}
              {suggestedKey && (
                <Button size="sm" disabled={busy || loading} onClick={openEditor({ resource: "models", action: "save", key: suggestedKey })}>
                  为此 Key 添加模型
                </Button>
              )}
              <IconButton variant="ghost" label="关闭提示" onClick={() => setNotice("")}>
                <X size={16} />
              </IconButton>
            </div>
          }
        >
          {notice}
        </Banner>
      )}
      {(section === "keys" || section === "providers") && (
        <>
          {!canCreateProvider && !loading && !error && (
            <Banner variant="warning">未登记连接模板。需要由部署管理员在服务端配置可选地址。</Banner>
          )}
          <KeyDirectory onlyProviders={section === "providers"} data={data} actions={actions} />
        </>
      )}
      {section === "models" && (
        <ModelDirectory
          data={data}
          actions={actions}
          statusLabels={statusLabels}
          displayAction={data.model_display && (
            <Button
              size="sm"
              leftIcon={<ArrowUpDown size={15} />}
              disabled={busy || loading || !data.logical_models.length}
              onClick={openDisplay}
            >
              排序与默认
            </Button>
          )}
        />
      )}
      {monitoring && (
        <Tabs
          value={onSectionChange ? section : undefined}
          defaultValue={section}
          onValueChange={(tab) => onSectionChange?.(tab === "unknown" ? "unknown" : "status")}
        >
          <TabsList aria-label="路由管理视图" className="!gap-5">
            <TabsTrigger value="status" className="!text-sm">
              最近请求
            </TabsTrigger>
            <TabsTrigger value="unknown" className="!text-sm">
              待核销
            </TabsTrigger>
          </TabsList>
          <TabsContent value="status" className="!pt-5">
            {data.console_settings && <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
             {[["可用供应商", data.providers.filter(p=>p.enabled && p.configured).length],["已启用密钥",data.keys.filter(k=>k.enabled).length],["在途及待确认",data.keys.reduce((a,k)=>a+k.active_attempts,0)],["待核销",data.keys.reduce((a,k)=>a+k.unknown_attempts,0)]].map(([title,value])=><ConsoleMetricCard key={title} title={String(title)} className="!min-h-24"><strong className="mt-auto text-xl font-medium">{value}</strong></ConsoleMetricCard>)}
            </div>}
            <p className="mt-0 mb-4 text-[13px] leading-5">最近 50 次路由尝试。结果未知的尝试仍占用并发名额。</p>
            {!attempts && !error && <Skeleton label="正在加载请求" className="!h-16 w-full" />}
            {attempts && (
              <ConsoleTable
                label="最近路由尝试"
                rows={attempts}
                rowKey={(row) => row.attempt_id}
                empty="尚无路由尝试。"
                columns={[
                  {
                    label: "逻辑模型",
                    cell: (row) => (
                      <strong>
                        <OverflowTooltip className="max-w-44">{modelName(row.logical_model_id)}</OverflowTooltip>
                      </strong>
                    ),
                  },
                  {
                    label: "Key / 上游模型",
                    cell: (row) => (
                      <>
                        <OverflowTooltip className="max-w-40">{keyName(row.key_id)}</OverflowTooltip>
                        <small>
                          <OverflowTooltip className="max-w-40">{row.upstream_model_id}</OverflowTooltip>
                        </small>
                      </>
                    ),
                  },
                  {
                    label: "状态 / 原因",
                    cell: (row) => (
                      <>
                        <StatusIndicator
                          status={row.state === "completed" ? "success" : row.state === "unknown" ? "warning" : "neutral"}
                        >
                          {statusLabels[row.state] ?? row.state}
                        </StatusIndicator>
                        {!!row.is_retry && <small>自动切换</small>}
                        {row.failure_code && <small>{formatFailure(row)}</small>}
                        {row.state === "unknown" && (
                          <Button
                            size="sm"
                            className="mt-1"
                            disabled={busy}
                            onClick={(event) => openReconciliation(row, event.currentTarget)}
                          >
                            凭证核销
                          </Button>
                        )}
                      </>
                    ),
                  },
                  {
                    label: "请求标识",
                    cell: (row) => (
                      <div className="max-w-52 font-mono">
                        <small>
                          <OverflowTooltip>{"Request: " + row.request_id}</OverflowTooltip>
                        </small>
                        <small>
                          <OverflowTooltip>{"Attempt: " + row.attempt_id}</OverflowTooltip>
                        </small>
                      </div>
                    ),
                  },
                  { label: "时间", cell: (row) => <RelativeTime value={row.started_at} /> },
                ]}
              />
            )}
          </TabsContent>
          <TabsContent value="unknown" className="!pt-5">
            <UnknownAttemptsPanel
              key={unknownQueueVersion}
              loadPage={loadUnknownAttempts}
              keyName={keyName}
              modelName={modelName}
              formatTime={time}
              formatFailure={formatFailure}
              onReconcile={openReconciliation}
              busy={busy}
            />
          </TabsContent>
        </Tabs>
      )}
      {section === "migration" && (
        <LegacyMigrationPanel loadPreview={loadMigration} checkRollback={checkMigrationRollback} keys={data.keys} />
      )}

      {display && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) closeAction();
          }}
        >
          <DialogContent
            className="!w-[min(620px,calc(100vw-32px))]"
            onCloseAutoFocus={restoreActionFocus}
            aria-busy={busy}
            title="排序与默认模型"
            description="拖动或用箭头排序，点击模型名称设为默认。密钥优先级和权重不变。"
            closeDisabled={busy}
          >
            <form className="mt-5 grid gap-4" onSubmit={(event) => void saveDisplay(event)}>
              <ModelDisplayEditor data={data} draft={display} onChange={setDisplay} disabled={busy || !!dialogFailure?.conflict} />
              <p className="m-0 text-[13px] leading-5 text-secondary">
                默认项不可用时，按顺序选择首个可用模型。已有会话和手动选择保持不变。
              </p>
              {dialogFailure && <DialogError failure={dialogFailure} />}
              <ActionRow>
                <Button disabled={busy} onClick={closeAction}>取消</Button>
                {dialogFailure?.conflict && (
                  <Button disabled={busy} onClick={() => void discardAndRefresh()}>放弃草稿并刷新目录</Button>
                )}
                <Button variant="primary" type="submit" loading={busy} disabled={dialogFailure?.conflict || !displayChanged}>
                  保存
                </Button>
              </ActionRow>
            </form>
          </DialogContent>
        </Dialog>
      )}
      {unknown && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) closeAction();
          }}
        >
          <DialogContent
            onCloseAutoFocus={restoreActionFocus}
            aria-busy={busy}
            title="凭证核销未知请求"
            description="只有取得上游请求实际终止的证据后才能核销。租约过期或客户端断开不是证据。"
            closeDisabled={busy}
          >
            <form className="mt-4 grid gap-3" onSubmit={(event) => void reconcile(event)}>
              <p className="break-all">Attempt: {unknown.attempt_id}</p>
              <Field label="证据 SHA-256" required>
                <Input name="receipt" pattern="[0-9a-f]{64}" maxLength={64} required autoComplete="off" />
              </Field>
              <label className="inline-flex items-center gap-2">
                <Checkbox name="upstream_done" required />
                已确认上游执行终止
              </label>
              {dialogFailure && <DialogError failure={dialogFailure} />}
              <ActionRow>
                <Button disabled={busy} onClick={closeAction}>
                  取消
                </Button>
                {dialogFailure?.conflict && (
                  <Button variant="secondary" disabled={busy} onClick={() => void discardAndRefresh()}>
                    放弃草稿并刷新目录
                  </Button>
                )}
                <Button variant="danger" type="submit" loading={busy} disabled={dialogFailure?.conflict}>
                  确认核销
                </Button>
              </ActionRow>
            </form>
          </DialogContent>
        </Dialog>
      )}
      {edit && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) closeAction();
          }}
        >
          <DialogContent
            onCloseAutoFocus={restoreActionFocus}
            aria-busy={busy}
            title={`${{ save: item ? "编辑" : "新增", delete: "删除", rotate: "更换", test: "测试", sync: "同步" }[edit.action]}${
              edit.resource === "keys" ? " " : ""
            }${labels[edit.resource]}`}
            description={
              edit.action === "test"
                ? edit.resource === "keys"
                  ? "验证模型列表接口，不验证生成权限。"
                  : "将发送短生成请求，可能产生上游费用。"
                : edit.action === "delete"
                  ? removing.length
                    ? `同时删除以下 ${removing.length} 条绑定，保留 API Key 和历史记录。此模型将从工作台移除。`
                    : "删除后不再参与新请求。仍有关联项的记录无法删除。"
                  : edit.action === "sync"
                    ? "只读取候选模型，不覆盖或删除现有配置。"
                    : edit.action === "rotate"
                      ? "保存后，新请求将改用新密钥。"
                      : edit.resource === "models"
                        ? !item && data.inference_profiles && data.keys.length
                          ? "可多选，自动推荐协议和模型能力。"
                          : "逻辑模型是工作台里显示的模型。通过绑定指定上游模型和密钥。"
                        : edit.resource === "bindings"
                          ? "设置上游连接和可用能力，按优先级和权重选择绑定。"
                          : edit.resource === "providers"
                            ? allowCustom && !item ? "选择接入协议，填写服务地址或选用已登记的模板。" : "管理供应商的连接信息。"
                            : item ? "管理调用凭据和并发策略。" : "为已有供应商添加密钥，或同时创建供应商。"
            }
            closeDisabled={busy}
          >
            {edit.action === "save" && edit.resource === "models" && !item && data.inference_profiles ? (
              <ModelSetup data={data} initialKey={edit.key} candidates={candidates} busy={busy} setBusy={setBusy}
                onClose={closeAction} onSaved={async (count, done) => {
                  setNextStep(undefined);
                  const refreshed = await load();
                  if (previousSection.current !== section) return;
                  if (done) closeAction();
                  if (refreshed) setNotice(`已添加 ${count} 个模型，可在「模型管理」调整排序和默认模型。`);
                  else setError(`已添加 ${count} 个模型，但未能刷新目录，请刷新页面查看。`);
                }} />
            ) : (
            <form className="mt-5 grid gap-4" onSubmit={(event) => void submit(event)}>
              {item && edit.action !== "save" && (
                <div className="rounded-lg bg-secondary-fill px-3 py-2 font-medium [overflow-wrap:anywhere]">
                  {"name" in item ? item.name : item.display_name}
                </div>
              )}
              {removing.length > 0 && (
                <ul className="m-0 max-h-48 space-y-2 overflow-y-auto pl-5 text-[13px] [overflow-wrap:anywhere]">
                  {removing.map((row) => (
                    <li key={row.id}>
                      {keyName(row.key_id)} · {row.upstream_model_id}
                    </li>
                  ))}
                </ul>
              )}
              {edit.action === "save" && (
                (edit.resource === "providers" && item) ||
                (edit.resource === "models" && (item || !data.inference_profiles))
              ) && (
                <Field label="名称" required>
                  <Input required name="name" defaultValue={item && "name" in item ? item.name : ""} />
                </Field>
              )}
              {edit.action === "save" && edit.resource === "models" && !item && !data.inference_profiles && data.pricing_available && <NewModelPricing data={data} />}
              {edit.action === "save" && edit.resource === "models" && item && "published" in item && (
                <LogicalModelEffort data={data} model={item} />
              )}
              {edit.action === "save" && edit.resource === "models" && item && "published" in item && (
                <div className="rounded-xl bg-secondary-fill px-3 py-2 text-[13px]">
                  <span className="font-medium">{protocolName(item.protocol, data)}</span>
                  <p className="m-0 mt-1 text-secondary [overflow-wrap:anywhere]">工作台 ID · {modelId(item)}</p>
                  {data.capability_probes && <p className="m-0 mt-1 text-secondary">每条绑定的能力可能不同。可在「模型绑定 → 编辑」查看上次实测或重新检测。</p>}
                </div>
              )}
              {edit.action === "save" && edit.resource === "models" && item && "published" in item && (
                <Choice
                  name="default_binding_id"
                  label="默认绑定"
                  options={[
                    { id: "__auto", name: "按优先级和权重自动选择" },
                    ...data.bindings
                      .filter((binding) => binding.logical_model_id === item.id)
                      .map((binding) => ({ id: binding.id, name: binding.display_name + " / " + keyName(binding.key_id) })),
                  ]}
                  value={item.default_binding_id ?? "__auto"}
                />
              )}
              {edit.action === "save" && edit.resource === "providers" && !item && (
                <NewProviderFields
                  profiles={profiles}
                  allowCustom={allowCustom}
                  protocols={data.provider_protocols}
                  presets={data.provider_presets}
                />
              )}
              {edit.action === "save" && edit.resource === "providers" && item && "configured" in item && item.base_url && (
                <FixedAddress provider={item} />
              )}
              {edit.action === "save" && edit.resource === "providers" && item && "configured" in item && fixedProvider && (
                <p className="m-0 text-[13px] text-secondary">
                  接入协议 · {protocolName(item.protocol, data)}
                  {item.endpoint_profile && " · 地址模板 " + item.endpoint_profile}
                </p>
              )}
              {edit.action === "save" && edit.resource === "providers" && item && "configured" in item && !fixedProvider && !item.base_url && profiles.length > 0 && (
                <Choice
                  name="endpoint_profile"
                  label="地址模板"
                  options={
                    item && "endpoint_profile" in item && !item.endpoint_profile
                      ? [{ id: "__keep", name: "保留原部署配置" }, ...profiles]
                      : profiles
                  }
                  value={item && "endpoint_profile" in item ? (item.endpoint_profile ?? "__keep") : undefined}
                />
              )}
              {edit.action === "save" && edit.resource === "keys" && (
                <KeyFields
                  providers={data.providers}
                  protocols={data.provider_protocols}
                  presets={data.provider_presets}
                  initialProvider={edit.provider}
                  profiles={profiles}
                  allowCustom={allowCustom}
                  item={item && "active_attempts" in item ? item : undefined}
                />
              )}
              {edit.action === "rotate" && (
                <Field label={keyProtocol(data, item?.id)?.secret_label || "API Key"} required hint="完整密钥只会通过此表单提交，不会再显示。">
                  <Input required type="password" name="secret" autoComplete="new-password" />
                </Field>
              )}
              {edit.action === "save" && edit.resource === "bindings" && (
                <BindingFields
                  onTesting={setTesting}
                  binding={item && "capabilities" in item ? item : undefined}
                  data={data}
                  selectedKey={edit.key}
                  selectedModel={edit.model}
                  candidates={candidates}
                />
              )}
              {dialogFailure && <DialogError failure={dialogFailure} />}
              <ActionRow>
                <Button disabled={busy} onClick={closeAction}>
                  取消
                </Button>
                {dialogFailure?.conflict && (
                  <Button variant="secondary" disabled={busy} onClick={() => void discardAndRefresh()}>
                    放弃草稿并刷新目录
                  </Button>
                )}
                <Button
                  variant={edit.action === "delete" ? "danger" : "primary"}
                  type="submit"
                  loading={busy}
                  disabled={testing || dialogFailure?.conflict}
                >
                  {dialogFailure?.restore ? "恢复绑定并保存" : removing.length ? "确认删除" : "确认"}
                </Button>
              </ActionRow>
            </form>
            )}
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
