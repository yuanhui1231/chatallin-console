import { useEffect, useState, type FormEvent } from "react";
import { Plus, RefreshCw, UsersRound, SlidersHorizontal } from "lucide-react";
import { api, ApiError, type User } from "../api";
import {
  Badge,
  Banner,
  Button,
  Checkbox,
  ConsoleCard,
  ConsolePageHeader,
  ConsoleTable,
  Dialog,
  DialogContent,
  EmptyState,
  Field,
  Input,
  OverflowTooltip,
  Pagination,
  RelativeTime,
  SearchableSelect,
  SearchInput,
  SegmentedControl,
  SegmentedControlItem,
  Skeleton,
  StatusIndicator,
  TableRowActions,
} from "../components/ui";
import { limits, type Policy } from "./billing";
import { pages } from "./console-navigation";
import type { Catalog } from "./routing-catalog";

const endpoint = "/model-routing/management";
type Base = { users: User[]; onExpired: () => void };
type Entry = { id: string; title: string; revision: number; members?: string[]; limits?: Policy };
type State = {
  Group: Entry[];
  Strategy: Entry[];
  settings: NonNullable<Catalog["console_settings"]>;
  revisions: Record<string, number>;
  debit: boolean;
};
type Editor = { kind: "group" | "policy" | "assign" | "delete" | "settings"; row?: Entry };
const names = {
  groups: "分组管理支持同一成员加入多个分组。分组用于批量设置额度，不授予权限。",
  policies: "保存可复用的限制，确认后一次性应用到分组成员。后续编辑不会自动覆盖个人额度。",
  settings: "设置管理员公告、默认统计周期及记录分页大小。",
};
const fields = Object.keys(limits) as (keyof typeof limits)[];
const summary = (p: Policy = {}) =>
  [
    ...fields.filter((k) => p[k] != null).map((k) => limits[k] + " " + p[k]),
    p.models?.length ? "允许 " + p.models.length + " 个模型" : "允许全部模型",
  ].join(" · ");

function useData<T>(path: string, onExpired: () => void, dependency: unknown) {
  const [version, update] = useState(0);
  const [data, setData] = useState<{ path: string; value?: T; error?: string }>();
  useEffect(() => {
    const c = new AbortController();
    const timer = window.setTimeout(
      () => {
        api<T>(path, { signal: c.signal })
          .then((value) => {
            if (!c.signal.aborted) setData({ path, value });
          })
          .catch((e) => {
            if (c.signal.aborted) return;
            if (e instanceof ApiError && e.status === 401) onExpired();
            else setData({ path, error: e instanceof Error ? e.message : "加载失败" });
          });
      },
      path.includes("?") ? 160 : 0,
    );
    return () => {
      window.clearTimeout(timer);
      c.abort();
    };
  }, [path, version, onExpired, dependency]);
  const refresh = () => {
    setData(undefined);
    update((v) => v + 1);
  };
  const current = data?.path === path ? data : null;
  return {
    data: current?.value,
    refresh,
    placeholder: current?.error ? (
      <Banner
        variant="danger"
        action={
          <Button size="sm" onClick={refresh}>
            重试
          </Button>
        }
      >
        {current.error}
      </Banner>
    ) : (
      <Skeleton className="h-36" label="正在读取数据" />
    ),
  };
}

function Options({
  items,
  value,
  change,
  label,
}: {
  items: { id: string; name: string }[];
  value: string[];
  change: (v: string[]) => void;
  label: string;
}) {
  const [q, setQ] = useState("");
  const shown = items.filter((i) => i.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex items-center justify-between text-sm">
        <span>
          {label} · 已选 {value.length}
        </span>
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" onClick={() => change([...new Set([...value, ...shown.map((i) => i.id)])])}>
            全选当前结果
          </Button>
          <Button size="sm" variant="ghost" onClick={() => change([])}>
            清空
          </Button>
        </div>
      </div>
      <SearchInput
        aria-label={"搜索" + label}
        placeholder={"搜索" + label}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <div className="grid max-h-48 gap-1 overflow-y-auto p-1">
        {shown.map((i) => (
          <label
            key={i.id}
            className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-ghost-hover"
          >
            <Checkbox
              checked={value.includes(i.id)}
              onCheckedChange={(yes) => change(yes ? [...value, i.id] : value.filter((id) => id !== i.id))}
            />
            <span className="min-w-0 [overflow-wrap:anywhere]">{i.name}</span>
          </label>
        ))}
        {!shown.length && <span className="text-sm text-secondary">无匹配项</span>}
      </div>
    </div>
  );
}

function EditorDialog({
  edit,
  state,
  users,
  catalog,
  close,
  done,
  onExpired,
}: Base & { edit: Editor; state: State; catalog: Catalog; close: () => void; done: () => void }) {
  const { kind, row } = edit;
  const [uuid] = useState(() => crypto.randomUUID());
  const [selected, setSelected] = useState(row?.members ?? row?.limits?.models ?? []);
  const [groupId, setGroup] = useState("");
  const [period, setPeriod] = useState(String(state.settings.period));
  const [size, setSize] = useState(String(state.settings.page_size));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState(false);
  const [pending, setPending] = useState<{ payload: string; operation: string }>();
  const group = state.Group.find((g) => g.id === groupId);
  const label =
    kind === "delete"
      ? "确认删除"
      : kind === "assign"
        ? "应用限额策略"
        : kind === "settings"
          ? "修改系统设置"
          : (row ? "编辑" : "新增") + (kind === "group" ? "分组" : "策略");
  const person = (id: string) => users.find((u) => u.id === id)?.email ?? "用户已移除";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const item = { id: row?.id ?? uuid, revision: row?.revision ?? 0 };
    const title = String(form.get("title") ?? "").trim();
    let body: object;
    if (kind === "assign") {
      if (!group?.members?.length) return setError("请选择包含成员的分组");
      if (!review) {
        setReview(true);
        return;
      }
      body = {
        ...item,
        group: group.id,
        group_revision: group.revision,
        revisions: Object.fromEntries(group.members.map((id) => [id, state.revisions[id] ?? 0])),
      };
    } else if (kind === "settings")
      body = {
        revision: state.settings.revision,
        notice: String(form.get("notice") ?? "").trim(),
        period: Number(period),
        page_size: Number(size),
      };
    else if (kind === "delete") body = { ...item, kind: row?.members ? "Group" : "Strategy" };
    else if (!title) return setError("请填写名称");
    else if (kind === "group") body = { ...item, title, members: selected };
    else {
      const values = fields.flatMap((k) => {
        const v = String(form.get(k) ?? "").trim();
        return v ? [[k, k.endsWith("cost") ? v : Number(v)]] : [];
      });
      if (!values.length && !selected.length) return setError("请至少设置一项限制");
      body = { ...item, title, limits: { ...Object.fromEntries(values), models: selected } };
    }
    const payload = JSON.stringify(body);
    const operation = pending?.payload === payload ? pending.operation : crypto.randomUUID();
    setPending({ payload, operation });
    setBusy(true);
    setError("");
    try {
      await api(endpoint, { method: "POST", body: JSON.stringify({ ...body, operation }) });
      done();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onExpired();
      else setError(e instanceof Error ? e.message : "保存失败，请重试");
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) close();
      }}
    >
      <DialogContent
        title={label}
        description={row?.title ?? pages[kind === "group" ? "groups" : kind === "settings" ? "settings" : "policies"].label}
        closeDisabled={busy}
      >
        <form className="grid min-w-0 gap-4 text-sm" onSubmit={submit}>
          {kind === "delete" ? (
            <Banner variant="warning">
              {row?.members ? "只移除分组，不删除账户。" : "删除后不再提供此策略。"} 已应用的个人额度保持不变。
            </Banner>
          ) : kind === "assign" ? (
            <>
              <ConsoleCard className="grid gap-2">
                <strong>{row?.title}</strong>
                <span>{summary(row?.limits)}</span>
                {row?.limits?.models?.map((id) => (
                  <span key={id}>{catalog.logical_models.find((m) => m.id === id)?.name ?? "已移除的模型"}</span>
                ))}
              </ConsoleCard>
              {!review && (
                <SearchableSelect
                  label="目标分组"
                  placeholder="选择目标分组"
                  options={state.Group.map((g) => ({ value: g.id, label: g.title + " · " + g.members?.length + " 人" }))}
                  value={groupId}
                  onValueChange={setGroup}
                />
              )}
              {group && (
                <div className="grid gap-2">
                  <strong>
                    {group.title} · {group.members?.length} 人
                  </strong>
                  <div className="max-h-40 overflow-auto text-secondary [overflow-wrap:anywhere]">
                    {group.members?.map(person).join("、")}
                  </div>
                </div>
              )}
              {!state.Group.length && <a href="#groups">请先创建用户分组</a>}
              {review && (
                <Banner variant="warning">
                  将替换这些成员的全部额度和允许模型，留空的项目将解除限制。余额和个人扣费开关保持不变。
                </Banner>
              )}
            </>
          ) : kind === "settings" ? (
            <>
              <Field label="管理员公告" hint="显示在管理页面顶部，留空可取消公告">
                <Input name="notice" maxLength={160} defaultValue={state.settings.notice} />
              </Field>
              <span>路由费用默认统计周期</span>
              <SegmentedControl aria-label="默认统计周期" value={period} onValueChange={setPeriod}>
                {[7, 30, 90].map((n) => (
                  <SegmentedControlItem value={String(n)} key={n}>
                    近 {n} 天
                  </SegmentedControlItem>
                ))}
              </SegmentedControl>
              <span>请求记录及操作日志每页条数</span>
              <SegmentedControl aria-label="每页条数" value={size} onValueChange={setSize}>
                {[10, 20, 50].map((n) => (
                  <SegmentedControlItem value={String(n)} key={n}>
                    {n} 条
                  </SegmentedControlItem>
                ))}
              </SegmentedControl>
            </>
          ) : (
            <>
              <Field label={kind === "group" ? "分组名称" : "策略名称"}>
                <Input name="title" maxLength={60} required defaultValue={row?.title} />
              </Field>
              {kind === "group" ? (
                <Options
                  label="成员"
                  value={selected}
                  change={setSelected}
                  items={users.map((u) => ({ id: u.id, name: u.email }))}
                />
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    {fields.map((k) => (
                      <Field key={k} label={limits[k]}>
                        <Input
                          name={k}
                          inputMode={k.endsWith("cost") ? "decimal" : "numeric"}
                          pattern={k.endsWith("cost") ? "(0|[1-9][0-9]{0,7})([.][0-9]{1,6})?" : "[1-9][0-9]{0,12}"}
                          defaultValue={row?.limits?.[k]}
                          placeholder="不限"
                        />
                      </Field>
                    ))}
                  </div>
                  <Options
                    label="允许模型"
                    value={selected}
                    change={setSelected}
                    items={catalog.logical_models.map((m) => ({ id: m.id, name: m.name }))}
                  />
                  <span className="text-xs text-secondary">不选模型则允许全部。编辑策略后需重新应用到分组。</span>
                </>
              )}
            </>
          )}
          {error && <Banner variant="danger">{error}</Banner>}
          <div className="flex justify-end gap-2">
            <Button type="button" disabled={busy} onClick={() => (review ? setReview(false) : close())}>
              {review ? "返回修改" : "取消"}
            </Button>
            <Button
              variant={kind === "delete" ? "danger" : "primary"}
              type="submit"
              loading={busy}
              disabled={kind === "assign" && !group?.members?.length}
            >
              {kind === "delete" ? "确认删除" : kind === "assign" ? (review ? "确认应用" : "下一步") : "保存"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ManagementPage({
  page,
  users,
  catalog,
  onExpired,
  refresh,
}: Base & { page: keyof typeof names; catalog: Catalog; refresh: () => void }) {
  const { data, placeholder, refresh: reload } = useData<State>(endpoint, onExpired, catalog);
  const [edit, setEdit] = useState<Editor>();
  const [success, setSuccess] = useState("");
  const [query, setQuery] = useState("");
  const groups = page === "groups",
    settings = page === "settings";
  const kind = groups ? "group" : "policy";
  const members = (row: Entry) =>
    row.members?.map((id) => users.find((u) => u.id === id)?.email ?? "用户已移除").join("、") ?? "";
  const rows =
    (groups ? data?.Group : data?.Strategy)?.filter((r) =>
      (r.title + " " + members(r)).toLowerCase().includes(query.trim().toLowerCase()),
    ) ?? [];
  const title = pages[page].label;
  function open(editor: Editor) {
    setSuccess("");
    setEdit(editor);
  }
  const add = (
    <Button variant="primary" leftIcon={<Plus size={16} />} onClick={() => open({ kind })}>
      {groups ? "新增分组" : "新增策略"}
    </Button>
  );
  return (
    <div className="grid min-w-0 gap-5">
      <ConsolePageHeader title={title} subtitle={names[page]}>
        {data &&
          (settings ? (
            <Button variant="primary" onClick={() => open({ kind: "settings" })}>
              修改设置
            </Button>
          ) : rows.length > 0 || query ? (
            add
          ) : null)}
      </ConsolePageHeader>
      {success && <Banner variant="success">{success}</Banner>}
      {!data ? (
        placeholder
      ) : settings ? (
        <div className="grid gap-4">
          <ConsoleCard className="grid gap-4 text-sm">
            {Object.entries({
              管理员公告: data.settings.notice || "未设置",
              路由费用默认周期: "近 " + data.settings.period + " 天",
              请求与日志分页: data.settings.page_size + " 条 / 页",
              全局扣费: data.debit ? "已开启" : "已关闭",
            }).map(([k, v]) => (
              <div key={k} className="flex items-start justify-between gap-4">
                <span className="shrink-0 text-secondary">{k}</span>
                <strong className="text-right font-medium [overflow-wrap:anywhere]">{v}</strong>
              </div>
            ))}
          </ConsoleCard>
          <span className="text-sm text-secondary">
            扣费开关由
            <a className="underline" href="#quotas">
              用户额度
            </a>
            单独管理。修改此页设置不会影响计费。
          </span>
        </div>
      ) : (
        <>
          {(rows.length > 0 || query) && (
            <div className="flex items-center justify-between gap-2">
              <SearchInput
                className="max-w-72"
                aria-label={"搜索" + title}
                placeholder={groups ? "搜索分组或邮箱" : "搜索策略名称"}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <span className="text-sm text-secondary">共 {rows.length} 条</span>
            </div>
          )}
          <ConsoleTable
            label={title}
            rows={rows}
            rowKey={(r) => r.id}
            empty={
              <EmptyState
                icon={groups ? <UsersRound size={23} /> : <SlidersHorizontal size={23} />}
                title={query ? "没有匹配结果" : groups ? "还没有用户分组" : "还没有限额策略"}
                description={
                  query ? "试试其他关键词。" : groups ? "将需要相同额度的用户放在一组。" : "先配置通用限制，再选择分组应用。"
                }
                action={!query ? add : <Button onClick={() => setQuery("")}>清空搜索</Button>}
              />
            }
            columns={[
              { label: groups ? "分组名称" : "策略名称", cell: (r) => <strong>{r.title}</strong> },
              ...(groups ? [{ label: "人数", cell: (r: Entry) => r.members?.length }] : []),
              {
                label: groups ? "成员" : "额度与模型",
                cell: (r) =>
                  groups ? (
                    <OverflowTooltip className="max-w-72">{members(r) || "暂无成员"}</OverflowTooltip>
                  ) : (
                    summary(r.limits)
                  ),
              },
            ]}
            actions={(r) => (
              <TableRowActions
                label={r.title}
                collapseAfter={groups ? 1 : 2}
                actions={[
                  { label: "编辑", onSelect: () => open({ kind, row: r }) },
                  ...(!groups ? [{ label: "应用到分组", onSelect: () => open({ kind: "assign", row: r }) }] : []),
                  { label: "删除", destructive: true, onSelect: () => open({ kind: "delete", row: r }) },
                ]}
              />
            )}
          />
          <a className="w-fit text-sm underline underline-offset-4" href={groups ? "#policies" : "#groups"}>
            {groups ? "前往限额策略" : "管理用户分组"}
          </a>
        </>
      )}
      {edit && data && (
        <EditorDialog
          edit={edit}
          state={data}
          users={users}
          catalog={catalog}
          onExpired={onExpired}
          close={() => setEdit(undefined)}
          done={() => {
            setSuccess(
              edit.kind === "assign" ? "额度已应用，余额和扣费开关未改变。" : edit.kind === "delete" ? "已删除" : "已保存",
            );
            setEdit(undefined);
            reload();
            if (settings) refresh();
          }}
        />
      )}
    </div>
  );
}

const actions: Record<string, string> = {
  Group: "保存用户分组",
  Strategy: "保存限额策略",
  Assign: "批量应用额度",
  Remove: "删除分组或策略",
  Settings: "修改系统设置",
  Switch: "更改扣费开关",
  Adjust: "调整余额",
  Policy: "修改用户额度",
  Price: "修改模型价格",
  Template: "修改价格库",
  Resolve: "处理待扣费用",
  sync_models: "同步模型",
  test_key_connection: "测试连接",
  test_logical_model: "测试模型",
  test_binding: "测试绑定",
  create_user: "新增用户",
  reset_password: "重置密码",
  change_role: "修改角色",
  disable_user: "停用账户",
  enable_user: "启用账户",
  create_provider: "新增供应商",
  update_provider: "更新供应商",
  delete_provider: "删除供应商",
  create_key: "新增密钥",
  update_key: "更新密钥",
  delete_key: "删除密钥",
  rotate_key: "轮换密钥",
  set_model_display: "设置模型展示",
  create_logical_model: "新增逻辑模型",
  update_model: "修改模型",
  delete_model: "删除模型",
  remove_model: "移除模型",
  create_binding: "新增绑定",
  update_binding: "更新绑定",
  delete_binding: "移除绑定",
  reap_reservations: "释放预留",
  reconcile_attempt: "核销请求",
};
const stateLabels: Record<string, string> = {
  unknown: "结果未知",
  completed: "已完成",
  not_sent: "未发送",
  handed_off: "已发送",
  reserved: "预留中",
  failed: "失败",
  rejected: "已拒绝",
};
type History = { rows: Record<string, string>[]; total: number; size: number; states?: string[] };
export function RecordPage({ page, users, onExpired }: Base & { page: "logs" | "requests" }) {
  const logs = page === "logs";
  const [n, setPage] = useState(1);
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState("");
  const search = logs
    ? (Object.keys(actions).find((k) => actions[k] === query.trim()) ??
      users.find((u) => u.email === query.trim())?.id ??
      query)
    : query;
  const params = new URLSearchParams({ page: String(n), q: search.trim(), [logs ? "operator" : "state"]: filter });
  const { data, refresh, placeholder } = useData<History>(endpoint + "/" + page + "?" + params, onExpired, users);
  const [detail, setDetail] = useState<Record<string, string>>();
  const [states, setStates] = useState<string[]>([]);
  useEffect(() => {
    if (data?.states) setStates(data.states);
  }, [data]);
  const person = (id: string) => users.find((u) => u.id === id)?.email ?? id;
  const options = logs
    ? users.map((u) => ({ label: u.email, value: u.id }))
    : states.map((value) => ({ value, label: stateLabels[value] ?? value }));
  const cell = (text: string, sub?: string) => (
    <div className="grid min-w-0 gap-1">
      <OverflowTooltip className="max-w-48">{text}</OverflowTooltip>
      {sub && (
        <small>
          <OverflowTooltip className="max-w-48">{sub}</OverflowTooltip>
        </small>
      )}
    </div>
  );
  const title = pages[page].label;
  return (
    <div className="grid min-w-0 gap-5">
      <ConsolePageHeader
        title={title}
        subtitle={
          logs
            ? "记录成功的管理操作。账户和模型变更从启用日志后开始记录，历史计费操作一并显示。"
            : "逐次查看路由尝试。同一请求发生重试时会产生多条记录。"
        }
      >
        <Button leftIcon={<RefreshCw size={15} />} onClick={refresh}>
          刷新记录
        </Button>
      </ConsolePageHeader>
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          className="w-full min-w-0 sm:max-w-80 sm:flex-1"
          aria-label={"搜索" + title}
          placeholder={logs ? "操作名称或对象" : "请求 ID、模型、密钥或供应商"}
          maxLength={100}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(1);
          }}
        />
        <div className="w-40 sm:w-52">
          <SearchableSelect
            label={logs ? "操作人" : "请求状态"}
            value={filter}
            options={[{ value: "", label: logs ? "全部操作人" : "全部状态" }, ...options]}
            onValueChange={(v) => {
              setFilter(v);
              setPage(1);
            }}
          />
        </div>
        {data && <span className="ml-auto text-sm text-secondary">{data.total} 条记录</span>}
      </div>
      {detail && (
        <Dialog
          open
          onOpenChange={(v) => {
            if (!v) setDetail(undefined);
          }}
        >
          <DialogContent title="请求记录详情" description={detail.model + " · " + detail.provider}>
            <div className="grid gap-3 text-sm">
              <Field label="请求 ID">
                <Input readOnly onFocus={(e) => e.target.select()} value={detail.request_id} />
              </Field>
              <Field label="尝试 ID">
                <Input readOnly onFocus={(e) => e.target.select()} value={detail.attempt_id} />
              </Field>
              <span>
                {new Date(detail.started_at).toLocaleString("zh-CN", { hour12: false })} ·{" "}
                {stateLabels[detail.state] ?? detail.state}
              </span>
              <Button
                onClick={() => {
                  setQuery(detail.request_id);
                  setFilter("");
                  setPage(1);
                  setDetail(undefined);
                }}
              >
                查看同一请求的所有尝试
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
      {!data ? (
        placeholder
      ) : (
        <>
          <ConsoleTable
            label={title}
            rows={data.rows}
            rowKey={(row) => row.attempt_id ?? String(data.rows.indexOf(row))}
            empty={query || filter ? "没有匹配的记录" : "暂无记录"}
            columns={
              logs
                ? [
                    { label: "操作", cell: (r) => <Badge>{actions[r.kind] ?? r.kind}</Badge> },
                    { label: "操作人", cell: (r) => person(r.operator) },
                    { label: "操作对象", cell: (r) => person(r.target) || "全局" },
                    {
                      label: "操作时间",
                      cell: (r) => (
                        <span title={r.created}>{new Date(r.created).toLocaleString("zh-CN", { hour12: false })}</span>
                      ),
                    },
                  ]
                : [
                    { label: "模型", cell: (r) => cell(r.model, r.upstream_model_id) },
                    { label: "密钥 / 供应商", cell: (r) => cell(r.key_name, r.provider) },
                    {
                      label: "状态",
                      cell: (r) => (
                        <div className="grid gap-1">
                          <StatusIndicator
                            status={r.state === "completed" ? "success" : r.state === "unknown" ? "warning" : "neutral"}
                          >
                            {stateLabels[r.state] ?? r.state}
                          </StatusIndicator>
                          {r.failure_code && <small>{r.failure_code}</small>}
                          {r.state === "unknown" && (
                            <a href="#unknown" className="text-xs underline">
                              前往待核销
                            </a>
                          )}
                        </div>
                      ),
                    },
                    {
                      label: "请求 / 尝试 ID",
                      cell: (r) => (
                        <Button variant="ghost" size="sm" onClick={() => setDetail(r)}>
                          查看标识
                        </Button>
                      ),
                    },
                    { label: "时间", cell: (r) => <RelativeTime value={r.started_at} /> },
                  ]
            }
          />
          {data.total > data.size && (
            <Pagination
              label={title + "分页"}
              page={n}
              totalPages={Math.ceil(data.total / data.size)}
              onPageChange={setPage}
            />
          )}
        </>
      )}
    </div>
  );
}
