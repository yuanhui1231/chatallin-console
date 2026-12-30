import { PresentationCatalog } from "./pages/PresentationCatalog";
import {ManagementPage, RecordPage} from "./pages/ManagementPage";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { LoaderCircle, Plus, ShieldCheck } from "lucide-react";
import { api, ApiError, modelPayload, type Model, type Provider, type User } from "./api";
import { applyTheme, readTheme, type Theme } from "./theme";
import {
  Banner,
  Button,
  Checkbox,
  ConsolePageHeader,
  OverflowTooltip,
  Dialog,
  DialogContent,
  Field,
  Input,
  SearchInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SkeletonGroup,
  Skeleton,
  ConsoleTable,
  StatusIndicator,
  TableRowActions,
} from "./components/ui";
import { ModelRoutingPage } from "./pages/ModelRoutingPage";
import { Dashboard } from "./pages/Dashboard";
import { Brand, ConsoleChrome, ThemeToggle } from "./pages/ConsoleChrome";
import { WorkbenchModels } from "./pages/WorkbenchModels";
import { pages, useConsoleNavigation } from "./pages/console-navigation";
import { BillingPage } from "./pages/BillingPage";
import { UsersPage } from "./pages/UsersPage";
import { UsagePage } from "./pages/AccountPages";
import { emptyData, loadConsole } from "./pages/console-data";
import { requiresRouting, type Catalog } from "./pages/routing-catalog";

function Models({
  models,
  providers,
  add,
  edit,
  toggle,
  onMigration,
}: {
  onMigration?: () => void;
  models: Model[];
  providers: Provider[];
  add: () => void;
  edit: (model: Model) => void;
  toggle: (model: Model) => void;
}) {
  const [query, setQuery] = useState("");
  const providerName = (model: Model) =>
    providers.find((p) => p.id === model.provider)?.display_name || (model.source === "config" ? "配置文件" : model.provider || "—");
  const filtered = models.filter((model) =>
    [model.name, model.display_name, model.model, model.provider, providerName(model)]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <div className="flex flex-col gap-6">
      {onMigration && (
        <button type="button" className="console-text-link" onClick={onMigration}>
          ← 返回模型迁移
        </button>
      )}
      <ConsolePageHeader title={onMigration ? "旧版模型配置" : "模型管理"} subtitle="配置模型供应商与 API Key，管理可用模型。">
        <Button variant="primary" leftIcon={<Plus size={16} />} onClick={add}>
          添加模型
        </Button>
      </ConsolePageHeader>
      <section>
        <div className="mb-4 flex items-center justify-between gap-3">
          <SearchInput
            className="w-64 max-w-full"
            aria-label="搜索模型"
            placeholder="搜索模型或供应商"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <span className="shrink-0 text-[13px] text-secondary">{filtered.length} 个模型</span>
        </div>
        <ConsoleTable
          label="模型"
          rows={filtered}
          rowKey={(model) => model.name}
          empty={query ? "没有找到模型" : "还没有模型配置"}
          columns={[
            {
              label: "模型",
              cell: (model) => (
                <>
                  <strong>
                    <OverflowTooltip className="max-w-60">{model.display_name || model.name}</OverflowTooltip>
                  </strong>
                  <small>
                    <OverflowTooltip className="max-w-60">{model.model}</OverflowTooltip>
                  </small>
                </>
              ),
            },
            { label: "供应商", cell: providerName },
            {
              label: "状态",
              cell: (model) => (
                <StatusIndicator status={model.enabled ? "success" : "neutral"}>{model.enabled ? "已启用" : "已停用"}</StatusIndicator>
              ),
            },
            { label: "来源", cell: (model) => (model.source === "config" ? "配置文件 · 只读" : "控制台") },
          ]}
          actions={(model) =>
            model.source === "managed" && !model.conflict ? (
              <TableRowActions
                label={(model.display_name || model.name) + " 操作"}
                desktopLimit={1}
                actions={[
                  { label: "编辑", onSelect: () => edit(model) },
                  { label: model.enabled ? "停用" : "启用", onSelect: () => toggle(model) },
                ]}
              />
            ) : (
              <span className="text-xs text-secondary">{model.conflict ? "配置冲突" : "只读"}</span>
            )
          }
        />
      </section>
      <p className="m-0 flex items-start gap-2 text-[13px] leading-5 text-secondary">
        <ShieldCheck size={15} className="mt-0.5 shrink-0" />
        API Key 由 Gateway 加密保存，保存后不会显示明文。配置文件中的模型需要在配置文件中修改。
      </p>
    </div>
  );
}

function ModelDialog({
  open,
  model,
  providers,
  onClose,
  onSaved,
}: {
  open: boolean;
  model?: Model;
  providers: Provider[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState({
    provider: model?.provider || providers[0]?.id || "openai",
    model: model?.model || "",
    display_name: model?.display_name || "",
    api_key: "",
    base_url: model?.base_url || "",
    enabled: model?.enabled ?? true,
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const returnFocus = useRef(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const provider = providers.find((item) => item.id === draft.provider);
  const { config, expected_revision, sameConnection } = modelPayload(model, draft);
  const missingKey = provider?.requires_api_key && !draft.api_key && !(sameConnection && model?.has_api_key);
  async function submit(test: boolean) {
    if (missingKey && (test || draft.enabled)) {
      setMessage("请输入 API Key。");
      return;
    }
    if (!draft.model.trim() || (provider?.custom_endpoint && !draft.base_url.trim())) {
      setMessage("请填写模型 ID 和所需的接口地址。");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const body = JSON.stringify({ config, expected_revision });
      if (test) {
        const result = await api<{ ok: boolean; message: string }>("/managed-models/test", { method: "POST", body });
        setMessage(result.ok ? "连接测试成功。" : `连接测试未通过：${result.message}`);
      } else {
        await api("/managed-models", { method: "PUT", body });
        setDraft((current) => ({ ...current, api_key: "" }));
        onSaved();
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "请求失败");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) {
          setDraft((current) => ({ ...current, api_key: "" }));
          onClose();
        }
      }}
    >
      <DialogContent
        title={model ? "编辑模型" : "添加模型"}
        description="连接你的模型供应商。"
        closeDisabled={busy}
        onEscapeKeyDown={(event) => {
          if (busy) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (busy) event.preventDefault();
        }}
        onCloseAutoFocus={(event) => {
          if (returnFocus.current?.isConnected) {
            event.preventDefault();
            returnFocus.current.focus();
          }
        }}
      >
        <form
          className="mt-5 flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit(false);
          }}
        >
          <Field label="供应商">
            <Select
              value={draft.provider}
              onValueChange={(value) => setDraft({ ...draft, provider: value, api_key: "", base_url: "" })}
            >
              <SelectTrigger>
                <SelectValue placeholder="请选择供应商" />
              </SelectTrigger>
              <SelectContent>
                {providers.map((item) => (
                  <SelectItem value={item.id} key={item.id}>
                    {item.display_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="模型 ID" required>
            <Input
              required
              value={draft.model}
              onChange={(event) => setDraft({ ...draft, model: event.target.value })}
              placeholder="例如：claude-sonnet-4-5"
            />
          </Field>
          <Field label="显示名称" hint="可选">
            <Input
              value={draft.display_name}
              onChange={(event) => setDraft({ ...draft, display_name: event.target.value })}
              placeholder="在工作台中显示的名称"
            />
          </Field>
          {provider?.custom_endpoint && (
            <Field label="接口地址" required>
              <Input
                type="url"
                required
                value={draft.base_url}
                onChange={(event) => setDraft({ ...draft, base_url: event.target.value })}
                placeholder="https://api.example.com/v1"
              />
            </Field>
          )}
          <Field
            label="API Key"
            hint={
              sameConnection && model?.has_api_key
                ? "留空以保留现有密钥"
                : provider?.requires_api_key
                  ? "启用或测试连接时必填"
                  : "可选"
            }
          >
            <Input
              type="password"
              autoComplete="new-password"
              value={draft.api_key}
              onChange={(event) => setDraft({ ...draft, api_key: event.target.value })}
              placeholder={sameConnection && model?.has_api_key ? "已配置，留空不修改" : "输入 API Key"}
            />
          </Field>
          <div className="flex items-center gap-2">
            <Checkbox
              id="model-enabled"
              checked={draft.enabled}
              onCheckedChange={(checked) => setDraft({ ...draft, enabled: checked === true })}
            />
            <label htmlFor="model-enabled">启用模型</label>
          </div>
          {message && (
            <p className="m-0 text-[13px] leading-5 text-secondary" role="status">
              {message}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2 border-0 border-t border-solid border-[color:var(--border-default)] pt-4">
            <span className="mr-auto text-xs text-[color:var(--muted)]">连接测试可能产生供应商费用</span>
            <Button disabled={busy} onClick={() => void submit(true)}>
              测试连接
            </Button>
            <Button type="submit" variant="primary" loading={busy}>
              保存模型
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Login({
  personal,
  onLogin,
  error,
  theme,
  toggleTheme,
}: {
  personal: boolean;
  onLogin: (email: string, password: string) => Promise<void>;
  error: string;
  theme: Theme;
  toggleTheme: () => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(error);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      await onLogin(email, password);
      setPassword("");
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "登录失败");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-[var(--console-page-bg)] px-5 py-8">
      <Brand />
      <form
        className="flex w-full max-w-[400px] flex-col gap-5 rounded-2xl bg-[var(--console-card-fill)] p-6 sm:p-7"
        onSubmit={(event) => void submit(event)}
      >
        <div>
          <div className="flex items-center justify-between gap-3">
            <h1 className="m-0 text-[22px] leading-7 font-medium tracking-tight">
              {personal ? "登录查看我的模型" : "登录管理控制台"}
            </h1>
            <ThemeToggle theme={theme} toggle={toggleTheme} />
          </div>
          <p className="mt-1 mb-0 text-sm text-secondary">
            {personal ? "使用工作台账号登录，查看可用的聊天模型。" : "使用 ChatAllIn 管理员账户登录。"}
          </p>
        </div>
        <Field label="邮箱" required>
          <Input
            type="email"
            autoComplete="username"
            placeholder="name@example.com"
            required
            className="!h-10 !bg-surface-1"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        <Field label="密码" required>
          <Input
            type="password"
            autoComplete="current-password"
            required
            className="!h-10 !bg-surface-1"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        {message && <Banner variant="danger">{message}</Banner>}
        <Button type="submit" size="lg" variant="primary" loading={busy}>
          登录
        </Button>
      </form>
    </main>
  );
}

export default function App() {
  const [theme, setTheme] = useState<Theme>(readTheme);
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);
  const toggleTheme = () => setTheme((current) => (current === "dark" ? "light" : "dark"));
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState("");
  const [logoutError, setLogoutError] = useState("");
  const [data, setData] = useState(emptyData);
  const { page: requested, navigate, createModel } = useConsoleNavigation();
  const canManage = user?.system_role === "admin";
  const target = requested === "legacy" && requiresRouting() ? "models" : requested;
  const page = target === "models" && user && !canManage ? "my-models" : target;
  const personal = page === "my-models";
  const title = authLoading ? "正在连接" : !user ? "登录" : !canManage && !personal ? "需要管理员权限" : pages[page].label;
  useEffect(() => {
    document.title = title + " · ChatAllIn Console";
  }, [title]);
  const [days, setDays] = useState(7);
  const [usageUser, setUsageUser] = useState("");
  useEffect(() => {
    if (page !== "usage" || !user) setUsageUser("");
  }, [page, user]);
  const showLegacy = page === "legacy";
  const [dialog, setDialog] = useState<Model | "new" | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogVersion, setDialogVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  // A browser history change can leave the editor without clicking Cancel.
  useEffect(() => {
    setDialog(null);
    setDialogOpen(false);
  }, [page]);
  const loadEpoch = useRef(0);
  const loadUser = useCallback(async () => {
    const current = await api<User>("/v1/auth/me");
    setUser(current);
    return current;
  }, []);
  useEffect(() => {
    void loadUser()
      .catch((error) => {
        if (!(error instanceof ApiError && error.status === 401))
          setAuthError(error instanceof Error ? error.message : "无法连接 Gateway");
      })
      .finally(() => setAuthLoading(false));
  }, [loadUser]);
  const expireSession = useCallback(() => {
    loadEpoch.current++;
    setDialog(null);
    setDialogOpen(false);
    setUser(null);
    setLogoutError("");
    setData(emptyData());
    setRefreshing(false);
  }, []);
  const load = useCallback(async () => {
    if (!user || user.system_role !== "admin" || personal) return;
    const epoch = ++loadEpoch.current;
    setRefreshing(true);
    try {
      const result = await loadConsole(days, showLegacy);
      if (epoch === loadEpoch.current) setData(result);
    } catch (error) {
      if (epoch !== loadEpoch.current) return;
      if (error instanceof ApiError && error.status === 401) {
        expireSession();
      } else {
        setData((old) => ({ ...old, errors: [error instanceof Error ? error.message : "无法读取管理数据"] }));
      }
    } finally {
      if (epoch === loadEpoch.current) setRefreshing(false);
    }
  }, [user, days, showLegacy, personal, expireSession]);
  useEffect(() => {
    void load();
    return () => {
      loadEpoch.current++;
    };
  }, [load]);
  const updateCatalog = useCallback((catalog: Catalog) => setData((old) => ({ ...old, catalog })), []);
  function logout() {
    setLogoutError("");
    void api("/v1/auth/logout", { method: "POST" })
      .then(() => {
        expireSession();
        navigate("dashboard");
      })
      .catch((error) => {
        if (error instanceof ApiError && error.status === 401) expireSession();
        else setLogoutError("退出登录失败，请稍后重试。");
      });
  }
  function openModelDialog(model: Model | "new") {
    setDialog(model);
    setDialogVersion((current) => current + 1);
    setDialogOpen(true);
  }
  async function login(email: string, password: string) {
    await api("/v1/auth/login/local", { method: "POST", body: new URLSearchParams({ username: email, password }) });
    await loadUser();
  }
  async function toggle(model: Model) {
    const { config, expected_revision } = modelPayload(model, {
      provider: model.provider || "",
      model: model.model,
      display_name: model.display_name,
      base_url: model.base_url || "",
      api_key: "",
      enabled: !model.enabled,
    });
    try {
      await api("/managed-models", { method: "PUT", body: JSON.stringify({ config, expected_revision }) });
      await load();
    } catch (error) {
      setData((old) => ({ ...old, errors: [error instanceof Error ? error.message : "操作失败"] }));
    }
  }
  if (authLoading)
    return (
      <div role="status" className="flex min-h-dvh items-center justify-center gap-2.5 text-sm text-secondary">
        <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" />
        正在连接 ChatAllIn…
      </div>
    );
  if (!user)
    return (
      <Login personal={personal || requested === "models"} onLogin={login} error={authError} theme={theme} toggleTheme={toggleTheme} />
    );
  if (!canManage && !personal)
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-5">
        <Brand />
        <div className="flex w-full max-w-[400px] flex-col gap-4 rounded-2xl bg-[var(--console-card-fill)] p-6">
          <ShieldCheck size={26} />
          <h1 className="m-0 text-[22px] font-medium">需要管理员权限</h1>
          <p className="m-0 text-sm text-secondary">当前账户没有访问管理控制台的权限。</p>
          <Button variant="primary" onClick={() => navigate("my-models")}>
            查看我的模型
          </Button>
          <Button onClick={logout}>退出登录</Button>
          {logoutError && <Banner variant="danger">{logoutError}</Banner>}
        </div>
      </main>
    );
  const name = user.email.split("@")[0];
  const { catalog } = data;
  const setup = catalog?.console_settings;
  const routingSection =
    page === "providers" || page === "models" || page === "status" || page === "unknown" || page === "keys" || page === "migration" ? page : null;
  const managed = showLegacy || (page === "models" && catalog === null);
  const waiting = catalog === undefined && !data.errors.length;
  return (
    <>
      <ConsoleChrome
        name={name}
        email={user.email}
        page={page}
        navigate={navigate}
        theme={theme}
        toggleTheme={toggleTheme}
        expandedMenu={!!setup}
        routed={personal ? !!catalog : catalog !== null}
        canManage={canManage}
        refresh={personal || page === "presentation-templates" || (routingSection && !managed) ? undefined : load}
        refreshing={refreshing}
        dialogOpen={dialogOpen}
        logout={logout}
      >
        {!personal && setup?.notice && <Banner className="mb-4" variant="info">{setup.notice}</Banner>}
        {logoutError && (
          <Banner className="mb-4" variant="danger">
            {logoutError}
          </Banner>
        )}
        {!personal && page !== "presentation-templates" && data.errors.length > 0 && (
          <Banner
            variant="danger"
            className="mb-4"
            action={
              <Button size="sm" variant="ghost" onClick={() => void load()}>
                重试
              </Button>
            }
          >
            {data.errors.join("；")}
          </Banner>
        )}
        {personal ? (
          <WorkbenchModels key={user.id} onExpired={expireSession} />
        ) : page === "presentation-templates" ? (
          <PresentationCatalog key={user.id} user={user.id} onExpired={expireSession} />
        ) : page === "dashboard" ? (
          <Dashboard
            data={data}
            name={name}
            days={days}
            refreshing={refreshing || waiting}
            navigate={navigate}
            addModel={() => (catalog || requiresRouting() ? navigate("models", true) : openModelDialog("new"))}
          />
        ) : page === "requests" || page === "logs" ? (
          <RecordPage key={page} page={page} users={data.users} onExpired={expireSession} />
        ) : page === "groups" || page === "policies" || page === "settings" ? (
          catalog ? <ManagementPage key={page} page={page} catalog={catalog} users={data.users} onExpired={expireSession} refresh={load} /> : <Banner variant="info">{waiting?"正在加载…":"此页面需要模型路由扩展"}</Banner>
        ) : page === "user-usage" || page === "model-usage" ? (
          <UsagePage key={page} focus={page} routed={!!catalog} initialUser="" users={data.users} onExpired={expireSession} usage={data.usage} runs={data.runs} days={days} setDays={setDays}/>
        ) : page === "usage" ? (
          <UsagePage
            routed={!!catalog}
            initialUser={usageUser}
            users={data.users}
            onExpired={expireSession}
            usage={data.usage}
            runs={data.runs}
            days={days}
            setDays={setDays}
          />
        ) : page === "billing" || page === "key-usage" || page === "expenses" || page === "prices" || page === "quotas" ? (
          catalog ? (
            <BillingPage key={page} focus={page} catalog={catalog} users={data.users} onExpired={expireSession} />
          ) : (
            <Banner variant="info">{waiting ? "正在读取路由目录…" : "成本与额度需要启用模型路由扩展。"}</Banner>
          )
        ) : page === "users" || page === "roles" ? (
          <UsersPage key={page} roleView={page==="roles"}
            users={data.users}
            currentId={user.id}
            onExpired={expireSession}
            onUsage={(id) => {
              setUsageUser(id);
              navigate("usage");
            }}
            loading={waiting}
            failed={data.errors.some((message) => message.startsWith("用户："))}
            onSaved={(saved) =>
              setData((old) => ({
                ...old,
                users: old.users.some((u) => u.id === saved.id)
                  ? old.users.map((u) => (u.id === saved.id ? saved : u))
                  : [saved, ...old.users],
              }))
            }
          />
        ) : waiting || (showLegacy && refreshing) ? (
          <SkeletonGroup label="正在加载目录" className="grid gap-4">
            <Skeleton className="w-1/3" />
            <Skeleton className="!h-28 w-full" />
          </SkeletonGroup>
        ) : managed ? (
          <Models
            models={data.models}
            providers={data.providers}
            add={() => openModelDialog("new")}
            edit={openModelDialog}
            toggle={(model) => void toggle(model)}
            onMigration={catalog ? () => navigate("migration") : undefined}
          />
        ) : routingSection && catalog ? (
          <ModelRoutingPage
            section={routingSection}
            onSectionChange={navigate}
            onCatalog={updateCatalog}
            createModel={createModel}
            onLegacy={requiresRouting() ? undefined : () => navigate("legacy")}
          />
        ) : (
          catalog === null && (
            <Banner variant="warning" action={<Button onClick={() => navigate("models")}>模型管理</Button>}>
              当前 Gateway 未启用模型路由扩展。
            </Banner>
          )
        )}
      </ConsoleChrome>
      {dialog && (
        <ModelDialog
          key={dialogVersion}
          open={dialogOpen}
          model={dialog === "new" ? undefined : dialog}
          providers={data.providers}
          onClose={() => setDialogOpen(false)}
          onSaved={() => {
            setDialogOpen(false);
            void load();
          }}
        />
      )}
    </>
  );
}
