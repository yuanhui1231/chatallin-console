import { useRef, useState, type ReactNode } from "react";
import { Box, Cable, KeyRound, Server } from "lucide-react";
import {
  ConsoleTable,
  Badge,
  Button,
  InfoTip,
  Meter,
  OverflowTooltip,
  RelativeTime,
  SearchInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StatusIndicator,
} from "../components/ui";
import { cx } from "../components/ui/utils";
import { displayCandidates, modelId, protocolName, readyKeys, type Binding, type Catalog, type Key, type Model, type Provider } from "./routing-catalog";

type DirectoryItem = Provider | Key | Model | Binding;
export type Resource = "providers" | "keys" | "models" | "bindings";
type DirectoryProps = {
  data: Catalog;
  actions: (resource: Resource, item: DirectoryItem) => ReactNode;
};

function ListTitle({ title, count, info, children }: { title: string; count: number; info?: string; children?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-h-7 items-center gap-2">
        <h2 className="m-0 text-[15px] leading-5 font-medium">{title}</h2>
        <Badge className="!px-1.5 !py-px tabular-nums">{count}</Badge>
        {info && <InfoTip label={"关于" + title}>{info}</InfoTip>}
      </div>
      {children}
    </div>
  );
}

function RecordName({ title, children, kind, badge }: { title: string; children?: ReactNode; kind: Resource; badge?: ReactNode }) {
  const [Icon, color] = (
    {
      providers: [Server, "bg-[var(--console-model-green)]"],
      keys: [KeyRound, "bg-[var(--console-model-orange)]"],
      models: [Box, "bg-[var(--console-model-blue)]"],
      bindings: [Cable, "bg-[var(--console-model-sand)]"],
    } as const
  )[kind];
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className={cx("grid size-8 shrink-0 place-items-center rounded-[9px] text-[#24211f] max-[480px]:hidden", color)}>
        <Icon size={16} strokeWidth={1.7} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <strong className="font-medium">
          {kind === "models" ? (
            <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span className="block max-w-[22rem] whitespace-normal leading-5 [overflow-wrap:anywhere]">{title}</span>
              {badge}
            </span>
          ) : (
            <OverflowTooltip className="max-w-56">{title}</OverflowTooltip>
          )}
        </strong>
        {children}
      </div>
    </div>
  );
}

function State({ enabled }: { enabled: boolean }) {
  return <StatusIndicator status={enabled ? "success" : "neutral"}>{enabled ? "已启用" : "已停用"}</StatusIndicator>;
}
function includes(value: string, query: string) {
  return value.toLowerCase().includes(query.trim().toLowerCase());
}
function byId({ id }: { id: string }) {
  return id;
}
function created(value: string | null) {
  return value ? new Date(value).toLocaleDateString("zh-CN") : "未知";
}

export function KeyDirectory({ data, actions, onlyProviders }: DirectoryProps & {onlyProviders?:boolean}) {
  const [query, setQuery] = useState("");
  const [provider, setProvider] = useState("all");
  const search = useRef<HTMLInputElement>(null);
  const providers = new Map(data.providers.map((p) => [p.id, p]));
  const filter = providers.has(provider) ? provider : "all";
  const visible = data.keys.filter(
    (key) =>
      (filter === "all" || key.provider_id === filter) &&
      includes([key.name, providers.get(key.provider_id)?.name, key.masked_secret].join(" "), query),
  );
  function clear() {
    setQuery("");
    setProvider("all");
    search.current?.focus();
  }
  return (
    <div className="flex min-w-0 flex-col gap-8">
      {!onlyProviders && <section>
        <ListTitle
          title="API Key"
          count={visible.length}
          info="密钥由 Gateway 加密保存。表格仅展示掩码，完整密钥只在新增或更换时提交。"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2 max-sm:w-full">
            <SearchInput
              ref={search}
              aria-label="搜索 API Key"
              placeholder="搜索名称、供应商或掩码"
              className="w-64 max-w-full max-sm:flex-1"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {data.providers.length > 1 && (
              <Select value={filter} onValueChange={setProvider}>
                <SelectTrigger aria-label="按供应商筛选" className="!w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部供应商</SelectItem>
                  {data.providers.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        </ListTitle>
        <ConsoleTable
          label="API Key"
          rows={visible}
          rowKey={byId}
          actions={(row) => actions("keys", row)}
          empty={
            data.keys.length ? (
              <>
                <span>没有匹配的 API Key</span>
                <Button size="sm" onClick={clear}>
                  清除搜索
                </Button>
              </>
            ) : data.providers.length ? (
              "暂无密钥，点击「新增 Key」关联供应商。"
            ) : (
              "暂无密钥。点击「新增 Key」可同时创建供应商。"
            )
          }
          columns={[
            {
              label: "名称 / 供应商",
              cell: (row) => (
                <RecordName kind="keys" title={row.name}>
                  <small>
                    <OverflowTooltip className="max-w-52">{providers.get(row.provider_id)?.name || row.provider_id}</OverflowTooltip>
                  </small>
                </RecordName>
              ),
            },
            { label: "密钥", cell: (row) => <code className="whitespace-nowrap font-mono text-[13px]">{row.masked_secret}</code> },
            {
              label: "状态",
              cell: (row) => (
                <>
                  <State enabled={row.enabled} />
                  {row.credential_rejected && <small className="!text-danger">凭据已隔离，请更换密钥</small>}
                  {!!row.cooldown_until_epoch && row.cooldown_until_epoch * 1000 > Date.now() && (
                    <small className="!text-warning">冷却至 {new Date(row.cooldown_until_epoch * 1000).toLocaleString("zh-CN")}</small>
                  )}
                  {row.unknown_attempts > 0 && <small className="!text-warning">{row.unknown_attempts} 次结果未知</small>}
                </>
              ),
            },
            {
              label: "绑定 / 并发",
              cell: (row) => (
                <div className="min-w-24 tabular-nums">
                  <span className="text-[13px]">{row.binding_count} 个绑定</span>
                  <small>
                    {row.active_attempts} / {row.max_concurrency} 并发
                  </small>
                  <Meter
                    compact
                    className="mt-1 max-w-24 [&_[role=meter]]:h-1"
                    label={row.name + " 并发占用"}
                    value={row.active_attempts}
                    max={row.max_concurrency}
                  />
                </div>
              ),
            },
            {
              label: "最近使用",
              cell: (row) => (
                <>
                  <RelativeTime value={row.last_used_at} fallback="暂无记录" />
                  <small className="whitespace-nowrap">创建于 {created(row.created_at)}</small>
                </>
              ),
            },
          ]}
        />
      </section>}
      {(onlyProviders || !data.console_settings) && <section>
        <ListTitle title="供应商" count={data.providers.length} />
        <ConsoleTable
          label="供应商"
          rows={data.providers}
          rowKey={byId}
          actions={(row) => actions("providers", row)}
          empty="暂无供应商。"
          columns={[
            { label: "名称", cell: (row) => <RecordName kind="providers" title={row.name} /> },
            { label: "协议", cell: (row) => protocolName(row.protocol, data) },
            {
              label: "服务地址 / 模板",
              cell: (row) => (
                <>
                  <OverflowTooltip className="max-w-60 font-mono text-[13px]">{row.base_url ?? row.endpoint_profile ?? "原部署配置"}</OverflowTooltip>
                  {!row.configured && <small className="!text-warning">端点未登记</small>}
                </>
              ),
            },
            { label: "Key 数", cell: (row) => row.key_count },
            { label: "状态", cell: (row) => <State enabled={row.enabled} /> },
          ]}
        />
      </section>}
    </div>
  );
}

export function ModelDirectory({ data, actions, statusLabels, displayAction }: DirectoryProps & { statusLabels: Record<string, string>; displayAction?: ReactNode }) {
  const candidates = data.model_display && displayCandidates(data);
  const pinned = data.model_display?.default_model_id;
  const preferred = pinned && candidates?.has(pinned) ? pinned : candidates?.values().next().value;
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [view, setView] = useState("models");
  const search = useRef<HTMLInputElement>(null);
  const keys = new Map(data.keys.map((k) => [k.id, k]));
  const models = new Map(data.logical_models.map((m) => [m.id, m]));
  const options = view === "models" ? data.logical_models : data.keys;
  const applied = options.some((o) => o.id === filter) ? filter : "all";
  const visible = data.bindings.filter((item) => {
    if (applied !== "all" && (view === "models" ? item.logical_model_id : item.key_id) !== applied) return false;
    const model = models.get(item.logical_model_id);
    return includes(
      [item.display_name, item.upstream_model_id, keys.get(item.key_id)?.name, model?.name, model && modelId(model)].join(" "),
      query,
    );
  });
  return (
    <div className="flex min-w-0 flex-col gap-8">
      <section>
        <ListTitle
          title="逻辑模型"
          count={data.logical_models.length}
          info="列表顺序与工作台一致。默认模型不可用时，系统选择当前账号可用的第一项。冷却、占满并发或已隔离的密钥不计入可用 Key。"
        >
          {displayAction}
        </ListTitle>
        <ConsoleTable
          label="逻辑模型"
          rows={data.logical_models}
          rowKey={byId}
          actions={(row) => actions("models", row)}
          empty="暂无逻辑模型。创建后即可绑定密钥和上游模型。"
          columns={[
            {
              label: "模型名称",
              cell: (row) => (
                <RecordName kind="models" title={row.name} badge={
                  row.id === preferred ? <Badge variant="info">默认</Badge> :
                    row.id === pinned ? <Badge>默认暂不可用</Badge> : null
                }>
                  <small>
                    <OverflowTooltip className="max-w-[18rem] font-mono">{modelId(row)}</OverflowTooltip>
                  </small>
                </RecordName>
              ),
            },
            {
              label: "状态",
              cell: (row) => (
                <>
                  <State enabled={row.enabled} />
                  {row.ultra_enabled && <Badge variant="info">Ultra</Badge>}
                  {!row.published && <small>未发布</small>}
                </>
              ),
            },
            { label: "可用 Key", cell: (row) => (row.enabled && row.published ? readyKeys(data, row.id).length : 0) },
            {
              label: "协议 / 策略",
              cell: (row) => (
                <>
                  <span>{protocolName(row.protocol, data)}</span>
                  <small>{row.default_binding_id ? "优先默认绑定" : "优先级与权重"}</small>
                </>
              ),
            },
          ]}
        />
      </section>
      <section>
        <ListTitle title="模型绑定" count={visible.length} />
        <div className="mb-4 flex min-w-0 flex-wrap items-center gap-2">
          <SearchInput
            ref={search}
            aria-label="搜索绑定"
            placeholder="搜索模型、绑定或 Key"
            className="w-64 max-w-full max-sm:w-full"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Select
            value={view}
            onValueChange={(value) => {
              setView(value);
              setFilter("all");
            }}
          >
            <SelectTrigger aria-label="绑定视角" className="!w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="keys">按 Key</SelectItem>
              <SelectItem value="models">按逻辑模型</SelectItem>
            </SelectContent>
          </Select>
          <Select value={applied} onValueChange={setFilter}>
            <SelectTrigger aria-label="筛选绑定" className="!w-44 max-sm:min-w-0 max-sm:flex-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{view === "models" ? "全部模型" : "全部 Key"}</SelectItem>
              {options.map((row) => (
                <SelectItem key={row.id} value={row.id}>
                  {row.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <ConsoleTable
          label="模型绑定"
          rows={visible}
          rowKey={byId}
          actions={(row) => actions("bindings", row)}
          empty={
            data.bindings.length ? (
              <>
                <span>没有匹配的绑定</span>
                <Button
                  size="sm"
                  onClick={() => {
                    setQuery("");
                    setFilter("all");
                    search.current?.focus();
                  }}
                >
                  清除筛选
                </Button>
              </>
            ) : (
              "暂无模型绑定。需要至少一个逻辑模型和一把 API 密钥。"
            )
          }
          columns={[
            {
              label: "名称 / 上游模型",
              cell: (row) => (
                <RecordName kind="bindings" title={row.display_name}>
                  {row.display_name !== row.upstream_model_id && (
                    <small>
                      <OverflowTooltip className="max-w-56 font-mono">{row.upstream_model_id}</OverflowTooltip>
                    </small>
                  )}
                  {row.output_ceiling != null && <small>能力上限 {row.output_ceiling.toLocaleString()} Token</small>}
                  {row.context_budget && <small>上下文 {row.context_budget.window_tokens.toLocaleString()} Token</small>}
                </RecordName>
              ),
            },
            {
              label: "逻辑模型",
              cell: (row) => (
                <>
                  <span className="block max-w-[19rem] whitespace-normal leading-5 [overflow-wrap:anywhere]">
                    {models.get(row.logical_model_id)?.name || row.logical_model_id}
                  </span>
                  {models.get(row.logical_model_id)?.default_binding_id === row.id && <Badge variant="info">默认绑定</Badge>}
                </>
              ),
            },
            {
              label: "API Key",
              cell: (row) => <OverflowTooltip className="max-w-40">{keys.get(row.key_id)?.name || row.key_id}</OverflowTooltip>,
            },
            {
              label: "状态 / 验证",
              cell: (row) => (
                <>
                  <State enabled={row.enabled} />
                  <small className={row.validation_state === "access_denied" ? "!text-danger" : undefined}>
                    {statusLabels[row.validation_state] ?? "未知"}
                  </small>
                </>
              ),
            },
          ]}
        />
      </section>
    </div>
  );
}
