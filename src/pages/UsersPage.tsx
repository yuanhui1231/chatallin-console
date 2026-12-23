import { useEffect, useRef, useState, type FormEvent } from "react";
import { CircleUserRound, Plus } from "lucide-react";
import { api, ApiError, type User } from "../api";
import {
  Badge,
  Banner,
  Button,
  ConsolePageHeader,
  ConsoleTable,
  Dialog,
  DialogContent,
  Field,
  Input,
  OverflowTooltip,
  Pagination,
  SearchInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  SkeletonGroup,
  StatusIndicator,
  TableRowActions,
  type RowAction,
} from "../components/ui";
import { Summary } from "./Summary";
import { formatNumber } from "./console-data";

const base = "/v1/admin/users";
const size = 10;
const roleLabel = (name: string) => (name === "admin" ? "管理员" : name === "user" ? "用户" : name);
const statusLabel = (user: User) => (user.disabled ? "已停用" : "已启用");
const source = (user: User) => user.oauth_provider || "本地账户";
type Action = { kind: "create"; user?: never } | { kind: "details" | "role" | "reset" | "toggle"; user: User };
type Props = {
  roleView?: boolean;
  users: User[];
  currentId: string;
  loading: boolean;
  failed: boolean;
  onUsage: (id: string) => void;
  onSaved: (user: User) => void;
  onExpired: () => void;
};

function Choice({
  label,
  value,
  options,
  change,
  disabled,
}: {
  label: string;
  value: string;
  options: [string, string][];
  change: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <Select value={value} onValueChange={change} disabled={disabled}>
      <SelectTrigger aria-label={label} className="!w-auto min-w-28">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map(([v, text]) => (
          <SelectItem value={v} key={v}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function UserDialog({
  action,
  roles,
  onClose,
  onUsage,
  onSaved,
  onExpired,
  restore,
}: Pick<Props, "onSaved" | "onExpired" | "onUsage"> & {
  action: Action;
  roles: string[];
  onClose: () => void;
  restore: () => void;
}) {
  const { kind, user } = action;
  const [role, setRole] = useState(user?.system_role ?? "user");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isPassword = kind === "create" || kind === "reset";
  const title = {
    details: "用户详情",
    create: "新增用户",
    role: "修改角色",
    toggle: user?.disabled ? "恢复账户" : "停用账户",
    reset: "重置密码",
  }[kind];
  const confirm = {
    details: "关闭",
    create: "确认创建",
    role: "确认修改",
    toggle: user?.disabled ? "确认恢复" : "确认停用",
    reset: "确认重置",
  }[kind];
  const destructive = kind === "reset" || (kind === "toggle" && !user.disabled);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || kind === "details") return;
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get("password") ?? "");
    if (isPassword && password !== fields.get("repeat")) return setError("两次输入的密码不一致");
    const path =
      kind === "create" ? base : base + "/" + encodeURIComponent(user.id) + (kind === "reset" ? "/reset-password" : "");
    const body =
      kind === "create"
        ? { email: String(fields.get("email")).trim(), password, system_role: role }
        : kind === "reset"
          ? { password }
          : kind === "toggle"
            ? { disabled: !user.disabled }
            : { system_role: role };
    setError("");
    setBusy(true);
    try {
      const saved = await api<User>(path, { method: isPassword ? "POST" : "PATCH", body: JSON.stringify(body) });
      onSaved(saved);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return onExpired();
      setError(
        e instanceof ApiError
          ? e.status === 403
            ? "当前会话无权执行此操作，请重新登录管理员账户。"
            : e.status === 409 && e.message.includes("admin")
              ? "至少保留一个已启用的管理员账户。"
              : e.status === 404
                ? "找不到用户或当前 Gateway 尚未提供此功能，请刷新后重试。"
                : e.status === 422 && e.message.startsWith("unknown role")
                  ? "该角色已不可用，请刷新后重试。"
                  : e.status === 422 && !e.message.startsWith("请选择")
                    ? "请检查邮箱、角色及密码格式。"
                    : e.message
          : "请求失败，请刷新核对账户状态。",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent
        title={title}
        description={user?.email ?? "创建本地账户，当前管理员将保持登录。"}
        closeDisabled={busy}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          restore();
        }}
        className={
          kind === "details"
            ? "!left-auto !right-0 !top-0 !h-dvh !max-h-dvh !w-[min(420px,100vw)] !translate-x-0 !translate-y-0 !rounded-none [overflow-wrap:anywhere]"
            : "[overflow-wrap:anywhere]"
        }
      >
        {kind === "details" ? (
          <>
            <dl className="mt-6 grid gap-4 text-sm">
              {[
                ["用户 ID", user.id],
                ["角色", roleLabel(user.system_role)],
                ["状态", statusLabel(user)],
                ["登录方式", source(user)],
                ["创建时间", user.created_at ? new Date(user.created_at).toLocaleString("zh-CN") : "—"],
                ["初始设置", user.needs_setup ? "待完成" : "无需设置"],
              ].map(([key, value]) => (
                <div key={key} className="grid gap-1">
                  <dt className="text-xs text-secondary">{key}</dt>
                  <dd className="m-0">{value}</dd>
                </div>
              ))}
            </dl>
            <Button className="mt-4" onClick={() => onUsage(user.id)}>
              查看用量
            </Button>
          </>
        ) : (
          <form onSubmit={submit} className="mt-5">
            <div className="grid gap-4">
              {kind === "create" && (
                <Field label="邮箱">
                  <Input name="email" type="email" required autoComplete="off" disabled={busy} />
                </Field>
              )}
              {(kind === "role" || kind === "create") && (
                <div className="grid gap-2 text-[13px]">
                  <span>账户角色</span>
                  <Choice
                    label="账户角色"
                    value={role}
                    change={setRole}
                    disabled={busy}
                    options={roles.map((r) => [r, roleLabel(r)])}
                  />
                  {role === "admin" && (
                    <Banner variant="warning">管理员可以管理所有用户、模型和密钥，并查看全平台用量。</Banner>
                  )}
                </div>
              )}
              {kind === "toggle" && (
                <Banner variant={destructive ? "warning" : "info"}>
                  {user.disabled ? "恢复后，该用户可以重新登录。" : "停用后，该用户将无法继续访问服务，账户数据会保留。"}
                </Banner>
              )}
              {kind === "reset" && (
                <Banner variant="warning">重置后，该用户的旧登录会话将失效。请通过安全渠道交付新密码。</Banner>
              )}
              {isPassword && (
                <>
                  <Field label={kind === "reset" ? "新密码" : "初始密码"} hint="至少 8 个字符，避免使用常见密码。">
                    <Input
                      type="password"
                      required
                      minLength={8}
                      name="password"
                      autoComplete="new-password"
                      disabled={busy}
                    />
                  </Field>
                  <Field label="确认密码">
                    <Input type="password" required name="repeat" autoComplete="new-password" disabled={busy} />
                  </Field>
                </>
              )}
              {error && <Banner variant="danger">{error}</Banner>}
            </div>
            <div className="ds-dialog-actions">
              <Button disabled={busy} onClick={onClose}>
                取消
              </Button>
              <Button
                type="submit"
                variant={destructive ? "danger" : "primary"}
                loading={busy}
                disabled={kind === "role" && role === user.system_role}
              >
                {confirm}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function UsersPage({ roleView, users, currentId, loading, failed, onSaved, onExpired, onUsage }: Props) {
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("*");
  const [status, setStatus] = useState("*");
  const [page, setPage] = useState(1);
  const [action, setAction] = useState<Action | null>(null);
  const [notice, setNotice] = useState("");
  const [roles, setRoles] = useState(["user", "admin"]);
  const [rolesError, setRolesError] = useState(false);
  const [retry, setRetry] = useState(0);
  const opener = useRef<HTMLButtonElement | null>(null);
  const add = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    api<string[]>(base + "/roles", { signal: controller.signal })
      .then((names) => {
        if (!controller.signal.aborted) {
          setRoles(names);
          setRolesError(false);
        }
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) onExpired();
        else setRolesError(true);
      });
    return () => controller.abort();
  }, [onExpired, retry]);
  const allRoles = Array.from(new Set([...roles, ...users.map((u) => u.system_role)]));
  const needle = query.trim().toLowerCase();
  const filtered = users.filter(
    (u) =>
      (u.email + " " + u.id).toLowerCase().includes(needle) &&
      (role === "*" || u.system_role === role) &&
      (status === "*" || !!u.disabled === (status === "disabled")),
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / size));
  const current = Math.min(page, totalPages);
  const disabled = users.filter((u) => u.disabled).length;
  function open(next: Action, element: HTMLButtonElement) {
    opener.current = element;
    setNotice("");
    setAction(next);
  }
  const [inspecting, setInspecting] = useState<User>();
  function actions(user: User): RowAction[] {
    if (roleView)
      return [
        { label: "查看权限", onSelect: () => setInspecting(user) },
        ...(user.id === currentId
          ? []
          : [{ label: "修改角色", onSelect: (el: HTMLButtonElement) => open({ kind: "role", user }, el) }]),
      ];
    const row: RowAction[] = [{ label: "详情", onSelect: (el) => open({ kind: "details", user }, el) }];
    if (user.id === currentId) return row;
    row.push({ label: "修改角色", onSelect: (el) => open({ kind: "role", user }, el) });
    if (!user.oauth_provider) row.push({ label: "重置密码", onSelect: (el) => open({ kind: "reset", user }, el) });
    row.push({
      label: user.disabled ? "恢复账户" : "停用账户",
      destructive: !user.disabled,
      onSelect: (el) => open({ kind: "toggle", user }, el),
    });
    return row;
  }
  return (
    <div className="flex min-w-0 flex-col gap-6">
      {inspecting && <Permissions user={inspecting} close={() => setInspecting(undefined)} onExpired={onExpired} />}
      <ConsolePageHeader
        title={roleView ? "角色与权限" : "用户"}
        subtitle={
          roleView
            ? "角色由服务端授权配置提供。可分配已有角色，或查看账户当前获准的接口权限。"
            : "管理成员的登录账户、角色和访问状态。"
        }
      >
        {!roleView && (
          <Button
            ref={add}
            variant="primary"
            leftIcon={<Plus size={16} />}
            onClick={(e) => open({ kind: "create" }, e.currentTarget)}
          >
            新增用户
          </Button>
        )}
      </ConsolePageHeader>
      {roleView && (
        <ConsoleTable
          label="角色权限概览"
          rows={allRoles}
          rowKey={(r) => r}
          empty="暂无角色"
          columns={[
            {
              label: "系统角色",
              cell: (r) => (
                <strong>
                  {roleLabel(r)} · {r}
                </strong>
              ),
            },
            { label: "管理台访问", cell: (r) => (r === "admin" ? "全部管理页面" : "仅我的模型") },
            { label: "成员数", cell: (r) => users.filter((u) => u.system_role === r).length },
          ]}
          actions={(r) => (
            <Button
              size="sm"
              onClick={() => {
                setRole(r);
                setPage(1);
              }}
            >
              筛选成员
            </Button>
          )}
        />
      )}
      {rolesError && (
        <Banner
          variant="warning"
          action={
            <Button size="sm" onClick={() => setRetry((n) => n + 1)}>
              重试
            </Button>
          }
        >
          无法读取角色配置，暂时只能分配内置角色。
        </Banner>
      )}
      {notice && (
        <Banner variant="success" role="status">
          {notice}
        </Banner>
      )}
      {loading ? (
        <SkeletonGroup label="正在加载用户">
          <Skeleton className="h-28" />
          <Skeleton className="h-52" />
        </SkeletonGroup>
      ) : failed ? (
        <Banner>用户目录暂不可用，请重试。</Banner>
      ) : (
        <>
          <section aria-label="用户概览" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Summary title="用户总数" value={formatNumber(users.length)} note="全部已注册账户，包含管理员。" />
            <Summary title="已启用" value={formatNumber(users.length - disabled)} note="未被停用的账户。" />
            <Summary title="已停用" value={formatNumber(disabled)} note="已暂停访问的账户。" />
            <Summary
              title="管理员"
              value={formatNumber(users.filter((u) => u.system_role === "admin").length)}
              note="拥有管理员角色的账户，包含已停用账户。"
            />
          </section>
          <section>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <SearchInput
                aria-label="搜索用户"
                placeholder="搜索邮箱或用户 ID"
                className="w-full sm:w-64"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
              />
              <Choice
                label="筛选角色"
                value={role}
                change={(v) => {
                  setRole(v);
                  setPage(1);
                }}
                options={[["*", "全部角色"], ...allRoles.map((r): [string, string] => [r, roleLabel(r)])]}
              />
              <Choice
                label="筛选状态"
                value={status}
                change={(v) => {
                  setStatus(v);
                  setPage(1);
                }}
                options={[
                  ["*", "全部状态"],
                  ["active", "已启用"],
                  ["disabled", "已停用"],
                ]}
              />
              <span role="status" className="ml-auto text-[13px] text-secondary">
                {filtered.length} 个账户
              </span>
            </div>
            <ConsoleTable
              label="用户"
              rows={filtered.slice((current - 1) * size, current * size)}
              rowKey={(u) => u.id}
              empty={users.length ? "没有匹配的用户" : "暂无用户数据"}
              columns={[
                {
                  label: "用户",
                  cell: (u) => (
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary-fill text-secondary">
                        <CircleUserRound size={19} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <strong>{u.email}</strong>
                          {u.id === currentId && <Badge>我</Badge>}
                        </div>
                        <small className="font-mono">
                          <OverflowTooltip className="max-w-56">{u.id}</OverflowTooltip>
                        </small>
                      </div>
                    </div>
                  ),
                },
                { label: "角色", cell: (u) => <Badge>{roleLabel(u.system_role)}</Badge> },
                {
                  label: "状态",
                  cell: (u) => (
                    <StatusIndicator status={u.disabled ? "neutral" : "success"}>{statusLabel(u)}</StatusIndicator>
                  ),
                },
                { label: "登录方式", cell: source },
              ]}
              actions={(u) => <TableRowActions label={u.email} collapseAfter={roleView ? 2 : 1} actions={actions(u)} />}
            />
            {totalPages > 1 && <Pagination label="用户分页" page={current} totalPages={totalPages} onPageChange={setPage} />}
          </section>
        </>
      )}
      {action && (
        <UserDialog
          action={action}
          onUsage={onUsage}
          roles={roles}
          onClose={() => setAction(null)}
          onExpired={onExpired}
          restore={() => (opener.current?.isConnected ? opener.current : add.current)?.focus()}
          onSaved={(saved) => {
            if (action.kind === "create") {
              setQuery("");
              setStatus("*");
              setRole("*");
              setPage(1);
            }
            setNotice(
              saved.email +
                " " +
                {
                  create: "已创建",
                  reset: "的密码已重置",
                  role: "的角色已更新",
                  toggle: saved.disabled ? "已停用" : "已恢复",
                  details: "",
                }[action.kind],
            );
            onSaved(saved);
            setAction(null);
          }}
        />
      )}
    </div>
  );
}

function Permissions({ user, close, onExpired }: { user: User; close: () => void; onExpired: () => void }) {
  const [data, setData] = useState<{ role: string; disabled: boolean; permissions: string[] }>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    api<{ role: string; disabled: boolean; permissions: string[] }>(base + "/" + user.id + "/permissions", {
      signal: controller.signal,
    })
      .then(setData)
      .catch((e) => {
        if (controller.signal.aborted) return;
        if (e instanceof ApiError && e.status === 401) onExpired();
        else setError("权限读取失败，请关闭后重试。");
      });
    return () => controller.abort();
  }, [user.id, onExpired]);
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <DialogContent title="账户权限" description={user.email}>
        {error ? (
          <Banner variant="danger">{error}</Banner>
        ) : !data ? (
          <Skeleton className="h-24" />
        ) : data.disabled ? (
          <Banner variant="warning">账户已停用</Banner>
        ) : (
          <div className="grid gap-3 text-sm">
            <strong>
              {roleLabel(data.role)} · {data.role === "admin" ? "可访问管理台" : "仅可访问我的模型"}
            </strong>
            <span className="text-secondary">以下为 Gateway 通用接口权限。管理员身份、会话及资源归属仍会单独校验。</span>
            <div className="flex max-h-80 flex-wrap gap-2 overflow-auto">
              {data.permissions.map((name) => (
                <Badge key={name}>{name}</Badge>
              ))}
              {!data.permissions.length && "暂无接口权限"}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
