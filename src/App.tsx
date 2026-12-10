import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, BarChart3, BookOpen, CircleHelp, Database, KeyRound, LayoutDashboard, LoaderCircle, LogOut, Menu, Moon, Plus, RefreshCw, Search, ShieldCheck, Sparkles, Sun, Users } from "lucide-react";
import { api, ApiError, modelPayload, money, type Model, type Provider, type Run, type Stats, type Usage, type User } from "./api";
import { applyTheme, readTheme, type Theme } from "./theme";
import { cx } from "./components/ui/utils";
import { Button, Checkbox, Command, CommandGroup, CommandItem, ConsoleCard, ConsoleMetricCard, ConsoleNavGroup, ConsoleNavItem, ConsoleNavLink, ConsoleSearchButton, ConsoleSection, ConsoleShell, Dialog, DialogContent, Field, IconButton, Input, SearchInput, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Table, Tabs, TabsContent, TabsList, TabsTrigger } from "./components/ui";
import { ModelRoutingPage } from "./pages/ModelRoutingPage";

type Page = "dashboard" | "models" | "usage" | "users";
type Data = { stats: Stats | null; usage: Usage | null; models: Model[]; providers: Provider[]; runs: Run[]; users: User[]; errors: string[] };
const emptyData = (): Data => ({ stats: null, usage: null, models: [], providers: [], runs: [], users: [], errors: [] });
const number = (value: number | undefined) => value == null ? "—" : new Intl.NumberFormat("zh-CN").format(value);
const compact = (value: number | undefined) => value == null ? "—" : new Intl.NumberFormat("zh-CN", { notation: value >= 10000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(value);
const date = (value: string | null) => value ? new Date(value).toLocaleString("zh-CN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

function Brand() { return <div className="brand"><span className="brand-mark">✳</span><span>ChatAllIn <b>Console</b></span></div>; }
function ThemeToggle({ theme, toggle }: { theme: Theme; toggle: () => void }) { return <IconButton variant="ghost" label={theme === "dark" ? "切换为浅色主题" : "切换为深色主题"} onClick={toggle}>{theme === "dark" ? <Sun size={16}/> : <Moon size={16}/>}</IconButton>; }
function StatusBadge({ enabled }: { enabled: boolean }) { return <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--fill-secondary)] px-2 py-0.5 text-[10px] font-normal whitespace-nowrap text-[color:var(--secondary)]"><span aria-hidden="true" className={enabled ? "size-[5px] rounded-full bg-[var(--success)]" : "size-[5px] rounded-full bg-[var(--muted)]"}/>{enabled ? "已启用" : "已停用"}</span>; }
function Label({ children }: { children: ReactNode }) { return <span className="card-label">{children}<CircleHelp size={14} aria-hidden="true" /></span>; }

function Chart({ usage }: { usage: Usage | null }) {
  if (!usage) return <div className="flex flex-1 items-end justify-end text-xs text-[color:var(--muted)] max-sm:justify-start">用量数据暂不可用</div>;
  const days = usage.days.slice(-7);
  const max = Math.max(1, ...days.map((day) => day.total_tokens));
  if (!days.some((day) => day.total_tokens > 0)) return <div className="flex flex-1 items-end justify-end gap-2 text-xs text-[color:var(--muted)] max-sm:justify-start"><strong className="text-lg font-normal">—</strong><span>过去 7 天内暂无已记录用量</span></div>;
  return <div role="img" className="ml-auto flex w-full max-w-[460px] flex-1 items-stretch gap-3.5 max-sm:ml-0" aria-label="过去七天 Token 用量">{days.map((day) => <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5 text-[10px] text-[color:var(--muted)]" key={day.date} title={`${day.date}: ${number(day.total_tokens)} tokens`}><div className="flex h-[76px] w-full items-end justify-center border-0 border-b border-solid border-[color:var(--border-default)]"><div className="w-[min(24px,65%)] rounded-t bg-[var(--link)]" style={{ height: `${Math.max(day.total_tokens ? 4 : 0, day.total_tokens / max * 100)}%` }} /></div><span>{day.date.slice(5)}</span></div>)}</div>;
}

function ModelArt({ index, compact = false }: { index: number; compact?: boolean }) {
  const colors = ["bg-[var(--console-model-blue)]", "bg-[var(--console-model-orange)]", "bg-[var(--console-model-sand)]", "bg-[var(--console-model-green)]"];
  return <div className={cx(compact ? "flex size-10 shrink-0 items-center justify-center rounded-lg sm:hidden" : "hidden h-[90px] items-center justify-center sm:flex", colors[index % colors.length])} aria-hidden="true"><svg className={compact ? "h-[27px] w-[35px]" : "h-[61px] w-[78px]"} viewBox="0 0 80 62" fill="none"><path d="M11 38 28 15 43 35 66 12M28 15l10 36 28-39M11 38l27 13 5-16" stroke="#222" strokeWidth="1.5"/><circle cx="11" cy="38" r="4" fill="#222"/><circle cx="28" cy="15" r="5" fill="#222"/><circle cx="43" cy="35" r="5" fill="#222"/><circle cx="66" cy="12" r="4" fill="#222"/><circle cx="38" cy="51" r="4" fill="#222"/></svg></div>;
}

function Dashboard({ data, days, refreshing, navigate, addModel }: { data: Data; days: number; refreshing: boolean; navigate: (page: Page) => void; addModel: () => void }) {
  const { usage, stats, models } = data;
  const active = models.filter((model) => model.enabled).length;
  const modelsUnavailable = data.errors.some((error) => error.startsWith("模型："));
  return <div className="flex flex-col gap-6">
    <div className="flex flex-wrap items-center justify-between gap-4"><h1 className="m-0 px-1 font-serif text-[length:var(--ds-text-title)] leading-[var(--ds-leading-title)] font-medium">欢迎回来</h1><Button variant="secondary" leftIcon={<Plus size={16}/>} onClick={addModel}>添加模型</Button></div>
    <section aria-label="账户概览" className="-mx-1 flex flex-wrap gap-3">
      <ConsoleMetricCard title="已启用模型" info={<MetricInfo label="已启用模型" text="当前可用的模型配置数量。"/>}><div className="flex flex-1 items-center justify-between gap-2"><strong className="text-[22px] font-medium">{modelsUnavailable || (refreshing && !models.length) ? "—" : number(active)}</strong><Button size="sm" onClick={() => navigate("models")}>管理</Button></div><span className="text-xs text-[color:var(--muted)]">{modelsUnavailable ? "模型数据暂不可用" : refreshing && !models.length ? "正在加载模型" : "共 " + models.length + " 个模型配置"}</span></ConsoleMetricCard>
      <ConsoleMetricCard title={"近 " + days + " 天预估费用"} info={<MetricInfo label="预估费用" text="按当前配置价格估算，仅覆盖当前账户的已记录用量，不是供应商账单。"/>}><strong className="mt-auto text-[22px] font-medium">{money(usage?.total_cost, usage?.currency)}</strong><span className="text-xs text-[color:var(--muted)]">按配置价格估算，非供应商账单</span></ConsoleMetricCard>
      <ConsoleMetricCard title="运行次数" info={<MetricInfo label="运行次数" text="当前账户累计记录的运行次数。"/>}><strong className="mt-auto text-[22px] font-medium">{number(stats?.total_runs)}</strong><span className="text-xs text-[color:var(--muted)]">当前账户累计记录</span></ConsoleMetricCard>
      <ConsoleMetricCard title="Token 用量" info={<MetricInfo label="Token 用量" text="当前账户在所选周期内已记录的 Token 用量；未上报用量为未知。"/>} className="!basis-full"><div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-end"><div className="flex min-w-[180px] flex-col gap-2"><strong className="text-[22px] font-medium">{compact(usage?.total_tokens)}</strong><span className="text-xs text-[color:var(--muted)]">过去 {days} 天 · 当前账户</span><button className="text-link" onClick={() => navigate("usage")}>查看用量详情 <ArrowRight size={14}/></button></div><Chart usage={usage}/></div></ConsoleMetricCard>
    </section>
    <ConsoleSection title="模型" action={<button className="text-link" onClick={() => navigate("models")}>管理模型 <ArrowRight size={14}/></button>}>
      {models.length ? <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">{models.slice(0, 4).map((model, index) => <ConsoleCard asChild className="!p-0 overflow-hidden" key={model.name}><button type="button" onClick={() => navigate("models")}><ModelArt index={index}/><div className="flex gap-3 p-4"><ModelArt index={index} compact/><div className="flex min-w-0 flex-1 flex-col gap-2"><div className="flex min-w-0 items-start justify-between gap-2"><strong className="min-w-0 truncate text-sm font-semibold">{model.display_name || model.name}</strong><StatusBadge enabled={model.enabled}/></div><span className="truncate text-xs text-[color:var(--secondary)]">{model.model}</span></div></div></button></ConsoleCard>)}</div> : modelsUnavailable || refreshing ? <ConsoleCard className="flex min-h-[136px] items-center justify-center text-sm text-[color:var(--secondary)]">{modelsUnavailable ? "模型数据暂不可用" : "正在加载模型…"}</ConsoleCard> : <ConsoleCard className="flex min-h-[136px] flex-col items-center justify-center gap-2 text-sm text-[color:var(--secondary)]"><Sparkles size={20}/><strong>还没有模型配置</strong><span>添加一个模型，即可开始使用 ChatAllIn。</span><Button onClick={addModel}>添加模型</Button></ConsoleCard>}
    </ConsoleSection>
    <ConsoleSection title="资源"><div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <ResourceCard icon={<KeyRound size={19}/>} title="模型与密钥" description="管理供应商、模型 ID 和 API Key。" action="打开模型管理" onClick={() => navigate("models")}/>
      <ResourceCard icon={<BarChart3 size={19}/>} title="用量与成本" description="了解 Token 消耗及配置价格下的费用估算。" action="查看用量" onClick={() => navigate("usage")}/>
      <ResourceCard icon={<Users size={19}/>} title="用户管理" description="查看用户及其账户状态。" action="查看用户" onClick={() => navigate("users")}/>
      <ConsoleCard asChild className="min-h-[145px]"><a href="https://github.com/bytedance/deer-flow" target="_blank" rel="noreferrer"><BookOpen size={19} aria-hidden="true"/><strong className="mt-3 block text-sm font-semibold">上游项目文档</strong><span className="mt-2 block text-[13px] leading-5 text-[color:var(--secondary)]">了解 DeerFlow 的配置与使用方式。</span><span className="mt-4 inline-flex rounded-lg bg-[var(--ds-secondary-fill)] px-2 py-1 text-xs text-[color:var(--ds-control-text)] group-hover/console-card:bg-[var(--fill-secondary-hover)]">打开文档 ↗</span></a></ConsoleCard>
    </div></ConsoleSection>
  </div>;
}

function MetricInfo({ label, text }: { label: string; text: string }) { return <IconButton variant="ghost" className="!size-5" label={"关于" + label + "的更多信息"} tooltip={text}><CircleHelp size={14}/></IconButton>; }
function ResourceCard({ icon, title, description, action, onClick }: { icon: ReactNode; title: string; description: string; action: string; onClick: () => void }) { return <ConsoleCard asChild className="min-h-[145px]"><button type="button" onClick={onClick}><span className="inline-flex" aria-hidden="true">{icon}</span><strong className="mt-3 block text-sm font-semibold">{title}</strong><span className="mt-2 block text-[13px] leading-5 text-[color:var(--secondary)]">{description}</span><span className="mt-4 inline-flex rounded-lg bg-[var(--ds-secondary-fill)] px-2 py-1 text-xs text-[color:var(--ds-control-text)] group-hover/console-card:bg-[var(--fill-secondary-hover)]">{action} →</span></button></ConsoleCard>; }

function Models({ models, providers, add, edit, toggle }: { models: Model[]; providers: Provider[]; add: () => void; edit: (model: Model) => void; toggle: (model: Model) => void }) {
  const [query, setQuery] = useState("");
  const filtered = models.filter((model) => `${model.name} ${model.display_name} ${model.model} ${model.provider || ""}`.toLowerCase().includes(query.toLowerCase()));
  return <><div className="page-heading"><div><div className="eyebrow">组织 / 模型</div><h1>模型管理</h1><p>配置模型供应商与 API Key，管理可用模型。</p></div><Button variant="primary" leftIcon={<Plus size={16}/>} onClick={add}>添加模型</Button></div>
    <div className="toolbar"><SearchInput className="w-64 max-w-full" aria-label="搜索模型" placeholder="搜索模型或供应商" value={query} onChange={(event) => setQuery(event.target.value)}/><span>{filtered.length} 个模型</span></div>
    <div><Table aria-label="模型"><thead><tr><th>模型</th><th>供应商</th><th>状态</th><th>来源</th><th><span className="sr-only">操作</span></th></tr></thead><tbody>{filtered.map((model) => <tr key={model.name}><td><strong>{model.display_name || model.name}</strong><small>{model.model}</small></td><td>{providers.find((provider) => provider.id === model.provider)?.display_name || (model.source === "config" ? "配置文件" : model.provider || "—")}</td><td><StatusBadge enabled={model.enabled}/></td><td>{model.source === "config" ? "配置文件 · 只读" : "控制台"}</td><td className="actions">{model.source === "managed" && !model.conflict ? <><Button size="sm" onClick={() => edit(model)}>编辑</Button><Button size="sm" className="ml-1.5" onClick={() => toggle(model)}>{model.enabled ? "停用" : "启用"}</Button></> : <span className="subtle">{model.conflict ? "配置冲突" : "只读"}</span>}</td></tr>)}</tbody></Table>{!filtered.length && <div className="empty table-empty"><span>没有找到模型</span></div>}</div>
    <p className="footnote"><ShieldCheck size={15}/> API Key 由 Gateway 加密保存，保存后不会显示明文。配置文件中的模型需要在配置文件中修改。</p></>;
}

function UsagePage({ usage, runs, days, setDays }: { usage: Usage | null; runs: Run[]; days: number; setDays: (days: number) => void }) {
  return <><div className="page-heading"><div><div className="eyebrow">组织 / 支出与用量</div><h1>用量与成本</h1><p>查看当前账户的 Token 用量和估算成本。</p></div><Select value={String(days)} onValueChange={(value) => setDays(Number(value))}><SelectTrigger aria-label="统计周期" className="!w-auto min-w-[120px]"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="7">过去 7 天</SelectItem><SelectItem value="30">过去 30 天</SelectItem><SelectItem value="90">过去 90 天</SelectItem></SelectContent></Select></div>
    <div className="scope-note"><CircleHelp size={16}/> 当前数据仅覆盖已记录的本账户运行，不代表全平台账单；未上报的用量与费用为未知。</div>
    <div className="overview-grid"><article className="panel overview-card"><Label>总 Token</Label><strong>{number(usage?.total_tokens)}</strong><span className="subtle">统计周期内已记录用量</span></article><article className="panel overview-card"><Label>预估费用</Label><strong>{money(usage?.total_cost, usage?.currency)}</strong><span className="subtle">按当前配置价格估算</span></article><article className="panel overview-card"><Label>运行次数</Label><strong>{number(usage?.total_runs)}</strong><span className="subtle">统计周期内</span></article></div>
    <div className="section-heading"><div><h2>按模型统计</h2><span>模型用量与成本估算</span></div></div><div><Table aria-label="按模型统计"><thead><tr><th>模型</th><th>输入 Token</th><th>缓存读取</th><th>总 Token</th><th>运行次数</th><th>预估费用</th></tr></thead><tbody>{Object.entries(usage?.by_model || {}).map(([name, item]) => <tr key={name}><td><strong>{name}</strong></td><td>{number(item.input_tokens)}</td><td>{number(item.cache_read_tokens)}</td><td>{number(item.tokens)}</td><td>{number(item.runs)}</td><td>{money(item.cost, usage?.currency)}</td></tr>)}</tbody></Table>{!Object.keys(usage?.by_model || {}).length && <div className="empty table-empty"><span>暂无模型用量数据</span></div>}</div>
    <div className="section-heading"><div><h2>最近运行</h2><span>当前账户最近的运行记录，不受上方周期筛选影响</span></div></div><div><Table aria-label="最近运行"><thead><tr><th>任务</th><th>模型</th><th>状态</th><th>时间</th><th>Token</th><th>预估费用</th></tr></thead><tbody>{runs.map((run) => <tr key={run.run_id}><td><strong>{run.thread_title || "未命名任务"}</strong><small>{run.run_id.slice(0, 12)}</small></td><td>{run.model_name || "—"}</td><td>{run.status}</td><td>{date(run.created_at)}</td><td>{number(run.total_tokens)}</td><td>{money(run.cost, usage?.currency)}</td></tr>)}</tbody></Table>{!runs.length && <div className="empty table-empty"><span>暂无运行记录</span></div>}</div></>;
}

function UsersPage({ users }: { users: User[] }) { return <><div className="page-heading"><div><div className="eyebrow">组织 / 用户</div><h1>用户</h1><p>查看已注册的用户与账户状态。</p></div></div><div><Table aria-label="用户"><thead><tr><th>用户</th><th>角色</th><th>状态</th></tr></thead><tbody>{users.map((user) => <tr key={user.id}><td><strong>{user.email}</strong><small>{user.id}</small></td><td>{user.system_role}</td><td><StatusBadge enabled={!user.disabled}/></td></tr>)}</tbody></Table>{!users.length && <div className="empty table-empty">暂无用户数据</div>}</div></>; }

function ModelDialog({ open, model, providers, onClose, onSaved }: { open: boolean; model?: Model; providers: Provider[]; onClose: () => void; onSaved: () => void }) {
  const [draft, setDraft] = useState({ provider: model?.provider || providers[0]?.id || "openai", model: model?.model || "", display_name: model?.display_name || "", api_key: "", base_url: model?.base_url || "", enabled: model?.enabled ?? true });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const returnFocus = useRef(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const provider = providers.find((item) => item.id === draft.provider);
  const { config, expected_revision, sameConnection } = modelPayload(model, draft);
  const missingKey = provider?.requires_api_key && !draft.api_key && !(sameConnection && model?.has_api_key);
  async function submit(test: boolean) {
    if (missingKey && (test || draft.enabled)) { setMessage("请输入 API Key。"); return; }
    if (!draft.model.trim() || (provider?.custom_endpoint && !draft.base_url.trim())) { setMessage("请填写模型 ID 和所需的接口地址。"); return; }
    setBusy(true); setMessage("");
    try {
      const body = JSON.stringify({ config, expected_revision });
      if (test) { const result = await api<{ ok: boolean; message: string }>("/managed-models/test", { method: "POST", body }); setMessage(result.ok ? "连接测试成功。" : `连接测试未通过：${result.message}`); }
      else { await api("/managed-models", { method: "PUT", body }); setDraft((current) => ({ ...current, api_key: "" })); onSaved(); }
    } catch (error) { setMessage(error instanceof Error ? error.message : "请求失败"); } finally { setBusy(false); }
  }
  return <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) { setDraft((current) => ({ ...current, api_key: "" })); onClose(); } }}><DialogContent title={model ? "编辑模型" : "添加模型"} description="连接你的模型供应商。" closeDisabled={busy} onEscapeKeyDown={(event) => { if (busy) event.preventDefault(); }} onInteractOutside={(event) => { if (busy) event.preventDefault(); }} onCloseAutoFocus={(event) => { if (returnFocus.current?.isConnected) { event.preventDefault(); returnFocus.current.focus(); } }}>
    <form className="mt-5 flex flex-col gap-4" onSubmit={(event) => { event.preventDefault(); void submit(false); }}>
    <Field label="供应商"><Select value={draft.provider} onValueChange={(value) => setDraft({ ...draft, provider: value, api_key: "", base_url: "" })}><SelectTrigger><SelectValue placeholder="请选择供应商" /></SelectTrigger><SelectContent>{providers.map((item) => <SelectItem value={item.id} key={item.id}>{item.display_name}</SelectItem>)}</SelectContent></Select></Field>
    <Field label="模型 ID" required><Input required value={draft.model} onChange={(event) => setDraft({ ...draft, model: event.target.value })} placeholder="例如：claude-sonnet-4-5"/></Field>
    <Field label="显示名称" hint="可选"><Input value={draft.display_name} onChange={(event) => setDraft({ ...draft, display_name: event.target.value })} placeholder="在工作台中显示的名称"/></Field>
    {provider?.custom_endpoint && <Field label="接口地址" required><Input type="url" required value={draft.base_url} onChange={(event) => setDraft({ ...draft, base_url: event.target.value })} placeholder="https://api.example.com/v1"/></Field>}
    <Field label="API Key" hint={sameConnection && model?.has_api_key ? "留空以保留现有密钥" : provider?.requires_api_key ? "启用或测试连接时必填" : "可选"}><Input type="password" autoComplete="new-password" value={draft.api_key} onChange={(event) => setDraft({ ...draft, api_key: event.target.value })} placeholder={sameConnection && model?.has_api_key ? "已配置，留空不修改" : "输入 API Key"}/></Field>
    <div className="flex items-center gap-2"><Checkbox id="model-enabled" checked={draft.enabled} onCheckedChange={(checked) => setDraft({ ...draft, enabled: checked === true })}/><label htmlFor="model-enabled">启用模型</label></div>
    {message && <p className="form-message" role="status">{message}</p>}<div className="flex flex-wrap items-center justify-end gap-2 border-0 border-t border-solid border-[color:var(--border-default)] pt-4"><span className="mr-auto text-xs text-[color:var(--muted)]">连接测试可能产生供应商费用</span><Button disabled={busy} onClick={() => void submit(true)}>测试连接</Button><Button type="submit" variant="primary" loading={busy}>保存模型</Button></div></form></DialogContent></Dialog>;
}

function Login({ onLogin, error, theme, toggleTheme }: { onLogin: (email: string, password: string) => Promise<void>; error: string; theme: Theme; toggleTheme: () => void }) {
  const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [busy, setBusy] = useState(false); const [message, setMessage] = useState(error);
  async function submit(event: FormEvent) { event.preventDefault(); setBusy(true); setMessage(""); try { await onLogin(email, password); setPassword(""); } catch (reason) { setMessage(reason instanceof Error ? reason.message : "登录失败"); } finally { setBusy(false); } }
  return <main className="login-page"><Brand/><form className="panel flex w-[min(420px,100%)] flex-col gap-[15px] p-7" onSubmit={(event) => void submit(event)}><div className="login-theme"><span className="eyebrow">ADMIN CONSOLE</span><ThemeToggle theme={theme} toggle={toggleTheme}/></div><h1 className="m-0 text-[23px] font-semibold">登录管理控制台</h1><p className="-mt-[7px] mb-2 text-[13px] text-[color:var(--muted)]">使用 ChatAllIn 管理员账户登录。</p><Field label="邮箱" required><Input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)}/></Field><Field label="密码" required><Input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)}/></Field>{message && <p className="form-message" role="alert">{message}</p>}<Button type="submit" variant="primary" loading={busy}>登录</Button></form></main>;
}

export default function App() {
  const [theme, setTheme] = useState<Theme>(readTheme);
  useEffect(() => { applyTheme(theme); }, [theme]);
  const toggleTheme = () => setTheme((current) => current === "dark" ? "light" : "dark");
  const [user, setUser] = useState<User | null>(null); const [authLoading, setAuthLoading] = useState(true); const [authError, setAuthError] = useState("");
  const [data, setData] = useState<Data>(emptyData); const [page, setPage] = useState<Page>("dashboard"); const [days, setDays] = useState(7);
  const [dialog, setDialog] = useState<Model | "new" | null>(null); const [dialogOpen, setDialogOpen] = useState(false); const [dialogVersion, setDialogVersion] = useState(0); const [refreshing, setRefreshing] = useState(false); const [menuOpen, setMenuOpen] = useState(false); const [searchOpen, setSearchOpen] = useState(false);
  const loadEpoch = useRef(0);
  const loadUser = useCallback(async () => { const current = await api<User>("/v1/auth/me"); setUser(current); return current; }, []);
  useEffect(() => { void loadUser().catch((error) => { if (!(error instanceof ApiError && error.status === 401)) setAuthError(error instanceof Error ? error.message : "无法连接 Gateway"); }).finally(() => setAuthLoading(false)); }, [loadUser]);
  const load = useCallback(async () => {
    if (!user || user.system_role !== "admin") return;
    const epoch = ++loadEpoch.current;
    setRefreshing(true);
    const paths = ["/console/stats", `/console/usage?days=${days}&tz_offset_minutes=${-new Date().getTimezoneOffset()}`, "/managed-models", "/managed-models/providers", "/console/runs?limit=10", "/v1/admin/users"];
    const labels = ["概览", "用量", "模型", "供应商", "运行", "用户"];
    const result = await Promise.allSettled(paths.map((path) => api<unknown>(path)));
    if (epoch !== loadEpoch.current) return;
    if (result.some((item) => item.status === "rejected" && item.reason instanceof ApiError && item.reason.status === 401)) { setUser(null); setData(emptyData()); setRefreshing(false); return; }
    const get = (index: number) => result[index].status === "fulfilled" ? (result[index] as PromiseFulfilledResult<unknown>).value : null;
    setData({ stats: get(0) as Stats | null, usage: get(1) as Usage | null, models: ((get(2) as { models: Model[] } | null)?.models || []), providers: ((get(3) as { providers: Provider[] } | null)?.providers || []), runs: ((get(4) as { runs: Run[] } | null)?.runs || []), users: (get(5) as User[] | null) || [], errors: result.flatMap((item, index) => item.status === "rejected" ? [`${labels[index]}：${item.reason instanceof Error ? item.reason.message : "加载失败"}`] : []) });
    setRefreshing(false);
  }, [user, days]);
  useEffect(() => { void load(); return () => { loadEpoch.current++; }; }, [load]);
  function navigate(target: Page) { setPage(target); setMenuOpen(false); }
  function openModelDialog(model: Model | "new") { setDialog(model); setDialogVersion((current) => current + 1); setDialogOpen(true); }
  async function login(email: string, password: string) { await api("/v1/auth/login/local", { method: "POST", body: new URLSearchParams({ username: email, password }) }); await loadUser(); }
  async function toggle(model: Model) {
    const { config, expected_revision } = modelPayload(model, { provider: model.provider || "", model: model.model, display_name: model.display_name, base_url: model.base_url || "", api_key: "", enabled: !model.enabled });
    try { await api("/managed-models", { method: "PUT", body: JSON.stringify({ config, expected_revision }) }); await load(); } catch (error) { setData((old) => ({ ...old, errors: [error instanceof Error ? error.message : "操作失败"] })); }
  }
  if (authLoading) return <div className="loading-screen"><LoaderCircle className="spin"/>正在连接 ChatAllIn…</div>;
  if (!user) return <Login onLogin={login} error={authError} theme={theme} toggleTheme={toggleTheme}/>;
  if (user.system_role !== "admin") return <main className="login-page"><Brand/><div className="login-card panel"><ShieldCheck size={26}/><h1>需要管理员权限</h1><p>当前账户没有访问管理控制台的权限。</p><Button onClick={() => { void api("/v1/auth/logout", { method: "POST" }).finally(() => setUser(null)); }}>退出登录</Button></div></main>;
  const name = user.email.split("@")[0];
  const navigation = <><ConsoleNavItem icon={<LayoutDashboard size={20}/>} current={page === "dashboard"} onClick={() => navigate("dashboard")}>仪表板</ConsoleNavItem><ConsoleNavGroup title="管理"><ConsoleNavItem icon={<KeyRound size={20}/>} current={page === "models"} trailing onClick={() => navigate("models")}>模型管理</ConsoleNavItem><ConsoleNavItem icon={<BarChart3 size={20}/>} current={page === "usage"} trailing onClick={() => navigate("usage")}>支出与用量</ConsoleNavItem><ConsoleNavItem icon={<Users size={20}/>} current={page === "users"} trailing onClick={() => navigate("users")}>用户</ConsoleNavItem></ConsoleNavGroup><ConsoleNavGroup title="工作区"><ConsoleNavLink href="http://127.0.0.1:2026" icon={<Database size={20}/>}>打开工作台</ConsoleNavLink></ConsoleNavGroup></>;
  const account = <div className="flex min-w-0 items-center gap-2 px-2 py-1"><div className="grid size-8 shrink-0 place-items-center rounded-lg bg-[var(--fill-secondary)] text-sm font-medium text-[color:var(--secondary)]">{name.slice(0, 1).toUpperCase()}</div><div className="min-w-0 flex-1"><strong className="block truncate text-sm font-medium">{name}</strong><span className="block text-xs text-[color:var(--muted)]">管理员</span></div><IconButton variant="ghost" label="退出登录" onClick={() => { void api("/v1/auth/logout", { method: "POST" }).then(() => { setUser(null); setData(emptyData()); }).catch((error) => setData((old) => ({ ...old, errors: [error instanceof Error ? error.message : "退出失败"] }))); }}><LogOut size={16}/></IconButton></div>;
  const actions = <><div className="hidden md:block"><Button asChild variant="ghost" size="sm"><a href="https://github.com/bytedance/deer-flow" target="_blank" rel="noreferrer"><BookOpen size={16}/>上游文档</a></Button></div><IconButton className="md:hidden" variant="ghost" label="搜索" onClick={() => setSearchOpen(true)}><Search size={18}/></IconButton><ThemeToggle theme={theme} toggle={toggleTheme}/><IconButton variant="ghost" onClick={() => void load()} label="刷新数据" loading={refreshing}><RefreshCw size={16}/></IconButton><IconButton className="md:hidden" variant="ghost" label="打开导航" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu size={20}/></IconButton></>;
  return <><ConsoleShell brand={<Brand/>} search={<ConsoleSearchButton onClick={() => setSearchOpen(true)}/>} actions={actions} navigation={navigation} account={account} menuOpen={menuOpen} onMenuOpenChange={setMenuOpen}>
    {data.errors.length > 0 && <div className="error-banner" role="alert">{data.errors.join("；")}<button onClick={() => void load()}>重试</button></div>}{page === "dashboard" ? <Dashboard data={data} days={days} refreshing={refreshing} navigate={navigate} addModel={() => openModelDialog("new")}/> : page === "models" ? <Tabs defaultValue="legacy"><TabsList aria-label="模型配置来源"><TabsTrigger value="legacy">旧版模型配置</TabsTrigger><TabsTrigger value="routing">多 Key 路由</TabsTrigger></TabsList><TabsContent value="legacy"><Models models={data.models} providers={data.providers} add={() => openModelDialog("new")} edit={openModelDialog} toggle={(model) => void toggle(model)}/></TabsContent><TabsContent value="routing"><ModelRoutingPage/></TabsContent></Tabs> : page === "usage" ? <UsagePage usage={data.usage} runs={data.runs} days={days} setDays={setDays}/> : <UsersPage users={data.users}/>}
  </ConsoleShell><Command open={searchOpen} onOpenChange={setSearchOpen} label="搜索 Console" placeholder="搜索管理页面…" shortcut={!dialogOpen && !menuOpen}><CommandGroup heading="页面">{([{ id: "dashboard", label: "仪表板", icon: <LayoutDashboard size={16}/> }, { id: "models", label: "模型管理", icon: <KeyRound size={16}/> }, { id: "usage", label: "支出与用量", icon: <BarChart3 size={16}/> }, { id: "users", label: "用户", icon: <Users size={16}/> }] as const).map((item) => <CommandItem key={item.id} value={item.id} keywords={[item.label]} icon={item.icon} onSelect={() => { setSearchOpen(false); navigate(item.id); }}>{item.label}</CommandItem>)}</CommandGroup></Command>
    {dialog && <ModelDialog key={dialogVersion} open={dialogOpen} model={dialog === "new" ? undefined : dialog} providers={data.providers} onClose={() => setDialogOpen(false)} onSaved={() => { setDialogOpen(false); void load(); }}/>}</>;
}
