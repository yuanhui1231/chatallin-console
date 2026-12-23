import { useEffect, useState } from "react";
import { api, ApiError, type User } from "../api";
import {
  Banner,
  EmptyState,
  Meter,
  Badge,
  Button,
  SegmentedControl,
  SegmentedControlItem,
  StatusIndicator,
  SkeletonGroup,
  Skeleton,
  TableRowActions,
  ConsolePageHeader,
  ConsoleSection,
  ConsoleTable,
  Pagination,
  SearchableSelect,
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
  BarChart,
  ConsoleCard,
} from "../components/ui";
import { Summary } from "./Summary";
import { PriceLibrary } from "./PriceLibrary";
import { BillingDialog } from "./BillingDialog";
import { endpoint, showTime, statuses, yuan, type Edit, type Report } from "./billing";
import { formatNumber } from "./console-data";
import type { Catalog } from "./routing-catalog";

const tabs = ["路由成本", "模型价格", "账户额度", "调用明细", "余额流水"];
const button = (label: string, click: () => void, disabled = false) => (
  <Button size="sm" variant="secondary" onClick={click} disabled={disabled}>
    {label}
  </Button>
);
const twoLines = (title: string, detail: string) => (
  <div className="grid min-w-0 gap-1">
    <strong>{title}</strong>
    <small className="text-secondary">{detail}</small>
  </div>
);

function Breakdown({
  report: r,
  catalog,
  person,
  details,
  prices,
}: {
  report: Report;
  catalog: Catalog;
  details: () => void;
  prices: () => void;
  person: (id: string | null) => string;
}) {
  const [group, setGroup] = useState("密钥");
  const groups = {
    密钥: r.keys.map((row) => ({
      ...row,
      id: row.key_id,
      name: catalog.keys.find((k) => k.id === row.key_id)?.name ?? row.key_id,
    })),
    供应商: r.providers.map((row) => ({
      ...row,
      id: row.provider_id,
      name: catalog.providers.find((p) => p.id === row.provider_id)?.name ?? row.provider_id,
    })),
    模型: r.models.map((row) => ({
      ...row,
      id: row.logical_model_id,
      name: catalog.logical_models.find((m) => m.id === row.logical_model_id)?.name ?? row.logical_model_id,
    })),
    用户: r.users.map((row) => ({ ...row, id: row.user_id ?? "-", name: person(row.user_id) })),
    日期: r.days.map((row) => ({ ...row, id: row.date, name: row.date })),
  };
  const points = r.days.map((d) => ({
    label: d.date,
    shortLabel: d.date.slice(5),
    values: { standard: Number(d.standard ?? d.known), known: Number(d.known), charged: Number(d.charged) },
  }));
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <section aria-label="成本概览" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Summary
          title="标准成本"
          value={yuan(r.summary.standard ?? r.summary.known)}
          note="按发送时的标准单价和上游回执计算，仅统计已知成本。"
        />
        <Summary
          title="实际成本"
          value={yuan(r.summary.known)}
          note="逐次用标准成本乘实际倍率后汇总，费用额度与余额扣费均按此金额计算。"
        />
        <Summary
          title="已扣余额"
          value={yuan(r.summary.charged)}
          note="所选期间发出的调用中，已成功从账户收取的金额，含补扣。"
        />
        <Summary title="已记录 Token" value={formatNumber(r.summary.tokens)} note="输入和输出之和，缓存已包含在输入内。" />
      </section>
      {r.summary.unknown > 0 && (
        <Banner variant="warning">
          有 {r.summary.unknown} 次调用费用未知，未计入已知成本，也不会自动扣款。
          {button("查看明细", details)}
        </Banner>
      )}
      {points.length > 0 && Number(r.summary.standard ?? r.summary.known) > 0 && (
        <ConsoleCard>
          <h2 className="mt-0 text-sm font-medium">每日费用（元） · 仅显示有调用的日期</h2>
          <div className="overflow-x-auto">
            <div style={{ minWidth: points.length * 45 }}>
              <BarChart
                label="每日费用"
                formatValue={(value) => "¥" + value.toLocaleString("zh-CN", { maximumFractionDigits: 10 })}
                series={[
                  { key: "standard", label: "标准成本" },
                  { key: "known", label: "实际成本" },
                  { key: "charged", label: "已扣余额" },
                ]}
                data={points}
              />
            </div>
          </div>
        </ConsoleCard>
      )}
      <ConsoleSection
        title={"用量与成本 · " + formatNumber(r.summary.calls) + " 次调用"}
        action={
          <div className="w-36">
            <SearchableSelect
              label="汇总维度"
              value={group}
              onValueChange={setGroup}
              options={Object.keys(groups).map((value) => ({ value, label: "按" + value }))}
            />
          </div>
        }
      >
        <ConsoleTable
          label="用量与成本"
          rows={groups[group as keyof typeof groups].map((x) => ({ ...x }))}
          rowKey={(row) => row.id}
          empty={
            <EmptyState
              title="所选范围内暂无路由调用"
              description="模型发出请求后，这里会显示用量、标准成本和实际成本。"
              action={<Button onClick={prices}>查看模型价格</Button>}
            />
          }
          columns={[
            { label: group, cell: (row) => <strong>{row.name}</strong> },
            { label: "调用", cell: (row) => row.calls },
            { label: "输入 / 输出", cell: (row) => formatNumber(row.input) + " / " + formatNumber(row.output) },
            { label: "总 Token", cell: (row) => formatNumber(row.tokens) },
            { label: "费用未知", cell: (row) => row.unknown + " 次" },
            { label: "标准成本", cell: (row) => yuan(row.standard ?? row.known) },
            { label: "实际成本", cell: (row) => yuan(row.known) },
            { label: "已扣余额", cell: (row) => yuan(row.charged) },
          ]}
        />
      </ConsoleSection>
    </div>
  );
}

export function BillingPage({ catalog, users, onExpired, focus="billing" }: { focus?:"billing"|"key-usage"|"prices"|"quotas"|"expenses"; catalog: Catalog; users: User[]; onExpired: () => void }) {
  const heading = {"billing":"成本与额度","key-usage":"密钥用量",prices:"模型价格",quotas:"用户额度",expenses:"消费明细"}[focus];
  const visibleTabs = focus==="billing"?tabs:focus==="expenses"?tabs.slice(3):focus==="quotas"?[tabs[2],tabs[4]]:focus==="prices"?[tabs[1]]:[tabs[0],tabs[3],tabs[1]];
  const [tab, setTab] = useState(visibleTabs[0]);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [page, setPage] = useState(1);
  const [accountPage, setAccountPage] = useState(1);
  const accountPages = Math.ceil(users.length / 10);
  const currentPage = Math.max(1, Math.min(accountPages, accountPage));
  const [scope, setScope] = useState("");
  const [days, setDays] = useState(catalog.console_settings?.period ?? 30);
  const [unpaid, setUnpaid] = useState(false);
  const [version, setVersion] = useState(0);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ query: string; data: Report }>();
  const history = tab === "余额流水",
    pricing = tab === "模型价格",
    accounts = tab === "账户额度",
    attempts = tab === "调用明细";
  const pendingOnly = attempts && unpaid;
  const query =
    endpoint +
    "?days=" +
    days +
    "&page=" +
    page +
    (scope && !pricing ? "&user_id=" + encodeURIComponent(scope) : "") +
    (pendingOnly ? "&unpaid=true" : "");
  const r = result?.query === query ? result.data : undefined;
  useEffect(() => {
    let active = true;
    setError("");
    api<Report>(query)
      .then((data) => {
        if (active) setResult({ query, data });
      })
      .catch((e) => {
        if (!active) return;
        if (e instanceof ApiError && e.status === 401) onExpired();
        else setError(e instanceof Error ? e.message : "无法读取费用");
      });
    return () => {
      active = false;
    };
  }, [query, version, catalog, onExpired]);
  useEffect(() => {
    if (!success) return;
    const timer = window.setTimeout(() => setSuccess(""), 3000);
    return () => window.clearTimeout(timer);
  }, [success, version]);
  function select(next: string) {
    setPage(1);
    setScope(next);
  }
  function change(next: string) {
    setPage(1);
    setSuccess("");
    setTab(next);
  }
  const person = (id: string | null) => (id ? (users.find((u) => u.id === id)?.email ?? id) : "未归属");
  const model = (id: string) => catalog.logical_models.find((m) => m.id === id)?.name ?? id;
  const keyName = (id: string) => catalog.keys.find((k) => k.id === id)?.name ?? id;
  function pager(more: boolean) {
    return (
      (more || page > 1) && (
        <div className="flex items-center justify-end gap-3 pt-4 text-sm">
          {button("上一页", () => setPage(page - 1), page === 1)}第 {page} 页
          {button("下一页", () => setPage(page + 1), !more)}
        </div>
      )
    );
  }
  return (
    <Tabs value={tab} onValueChange={change} className="flex min-w-0 flex-col gap-5">
      <ConsolePageHeader title={heading} subtitle="按北京时间统计 Chat 与 Work 的路由调用，费用以人民币结算。">
        {r && (
          <div className="flex items-center gap-3">
            <StatusIndicator status={r.enabled ? "success" : "neutral"}>
              全局扣费{r.enabled ? "已开启" : "已关闭"}
            </StatusIndicator>
            {(focus==="billing"||focus==="quotas") && <Button
              variant="secondary"
              onClick={() =>
                setEdit({
                  kind: "switch",
                  enabled: !r.enabled,
                  revision: r.revision,
                  count: Object.values(r.accounts).filter((a) => a.policy.debit).length,
                })
              }
            >
              {r.enabled ? "关闭扣费" : "开启扣费"}
            </Button>}
          </div>
        )}
      </ConsolePageHeader>
      {visibleTabs.length>1 && <TabsList aria-label="费用管理" className="!gap-2 sm:!gap-5 overflow-x-auto">
        {visibleTabs.map((t) => (
          <TabsTrigger key={t} value={t} className="shrink-0 !px-0 !text-[13px] sm:!px-1 sm:!text-sm">
            {t}
          </TabsTrigger>
        ))}
      </TabsList>}
      {!pricing && (
        <div className="flex flex-wrap items-center gap-2">
          {!accounts && !history && !pendingOnly && (
            <SegmentedControl
              aria-label="统计区间"
              value={String(days)}
              onValueChange={(value) => {
                setDays(Number(value));
                setPage(1);
              }}
            >
              {[7, 30, 90].map((n) => (
                <SegmentedControlItem key={n} value={String(n)}>
                  近 {n} 天
                </SegmentedControlItem>
              ))}
            </SegmentedControl>
          )}
          <div className="w-full sm:w-56">
            <SearchableSelect
              label="费用账户"
              value={scope}
              onValueChange={select}
              options={[
                { value: "", label: "全部用户" },
                ...users.map((u) => ({ value: u.id, label: u.email, description: u.id })),
              ]}
              searchPlaceholder="搜索邮箱或用户 ID"
            />
          </div>
          {attempts && (
            <Button
              variant="secondary"
              aria-pressed={unpaid}
              onClick={() => {
                setUnpaid(!unpaid);
                setPage(1);
              }}
            >
              {unpaid ? "返回全部调用" : "仅看待处理（全部日期）"}
            </Button>
          )}
        </div>
      )}
      {success && <Banner variant="success">{success}</Banner>}
      {error ? (
        <Banner variant="danger" action={button("重试", () => setVersion(version + 1))}>
          {error}
        </Banner>
      ) : !r ? (
        <SkeletonGroup label="正在读取费用">
          <div className="grid gap-3">
            <Skeleton className="h-8 w-56" />
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
        </SkeletonGroup>
      ) : (
        <TabsContent value={tab} className="min-w-0 !pt-0 !text-foreground">
          {pricing ? (
            <PriceLibrary report={r} catalog={catalog} edit={setEdit} person={person} />
          ) : accounts ? (
            <div className="grid min-w-0 gap-4">
              <p className="m-0 text-sm text-secondary">
                点击账户查看今日、本月已用额度。费用额度按实际成本统计。按已结算用量拦截后续调用，在途请求可能超出上限。扣费须同时开启全局和个人开关。
              </p>
              <ConsoleTable
                label="账户额度"
                rows={scope ? users.filter((u) => u.id === scope) : users.slice((currentPage - 1) * 10, currentPage * 10)}
                rowKey={(u) => u.id}
                empty="暂无可管理账户"
                columns={[
                  {
                    label: "账户 / 个人扣费",
                    cell: (u) => (
                      <div className="grid gap-1">
                        <Button
                          size="sm"
                          className="!h-auto !justify-start !whitespace-normal !p-0 text-left [overflow-wrap:anywhere]"
                          variant="ghost"
                          onClick={() => select(scope ? "" : u.id)}
                        >
                          {u.email}
                        </Button>
                        <StatusIndicator status={r.accounts[u.id]?.policy.debit ? "success" : "neutral"}>
                          {r.accounts[u.id]?.policy.debit ? "个人扣费已开启" : "个人扣费关闭"}
                        </StatusIndicator>
                      </div>
                    ),
                  },
                  { label: "余额", cell: (u) => yuan(r.accounts[u.id]?.balance ?? "0") },
                  ...(["tokens", "cost"] as const).map((metric) => ({
                    label: metric === "tokens" ? "Token 额度" : "费用额度（元）",
                    cell: (u: User) => {
                      const amount = (period: "day" | "month") => {
                        const k = `${period}_${metric}` as const;
                        const limit = r.accounts[u.id]?.policy[k];
                        const used = scope ? r.current?.[k] : undefined;
                        const label = period === "day" ? "今日" : "本月";
                        return (
                          <div className="grid gap-1 text-[13px] tabular-nums">
                            <span>
                              {label} {used != null ? used + " / " : ""}
                              {limit ?? "不限"}
                            </span>
                            {limit != null && used != null && (
                              <Meter
                                label={label + (metric === "cost" ? "费用" : "Token")}
                                compact
                                value={Number(used)}
                                max={Number(limit)}
                              />
                            )}
                          </div>
                        );
                      };
                      return (
                        <div className="grid gap-1.5">
                          {amount("day")}
                          {amount("month")}
                        </div>
                      );
                    },
                  })),
                  {
                    label: "并发 / 模型",
                    cell: (u) =>
                      twoLines(
                        String(r.accounts[u.id]?.policy.concurrency ?? "不限"),
                        r.accounts[u.id]?.policy.models?.map(model).join("、") || "全部模型",
                      ),
                  },
                ]}
                actions={(user) => (
                  <TableRowActions
                    label={user.email}
                    actions={[
                      { label: "编辑额度", onSelect: () => setEdit({ kind: "policy", user, account: r.accounts[user.id] }) },
                      { label: "调整余额", onSelect: () => setEdit({ kind: "adjust", user, account: r.accounts[user.id] }) },
                    ]}
                  />
                )}
              />
              {!scope && accountPages > 1 && (
                <Pagination
                  label="额度账户分页"
                  page={currentPage}
                  totalPages={accountPages}
                  onPageChange={setAccountPage}
                />
              )}
            </div>
          ) : history ? (
            <>
              <ConsoleTable
                label="余额流水"
                rows={r.ledger}
                rowKey={(row) => String(row.id)}
                empty="暂无余额变动"
                columns={[
                  { label: "时间 / 流水号", cell: (l) => twoLines(showTime(l.created), "#" + l.id) },
                  { label: "账户", cell: (l) => person(l.user_id) },
                  { label: "变动", cell: (l) => yuan(l.delta) },
                  { label: "变动后余额", cell: (l) => yuan(l.balance) },
                  { label: "原因 / 调用", cell: (l) => twoLines(l.reason, l.attempt_id ?? "手动调账") },
                  { label: "操作人", cell: (l) => (l.operator ? person(l.operator) : "系统") },
                ]}
              />
              {pager(r.ledger_more)}
            </>
          ) : attempts ? (
            <>
              <ConsoleTable
                label="调用明细"
                rows={r.attempts}
                rowKey={(a) => a.attempt_id}
                empty={unpaid ? "没有待处理的费用" : "暂无调用记录"}
                columns={[
                  { label: "时间 / 调用", cell: (a) => twoLines(showTime(a.created), a.attempt_id) },
                  { label: "账户 / 密钥", cell: (a) => twoLines(person(a.user_id), keyName(a.key_id)) },
                  { label: "模型 / 上游", cell: (a) => twoLines(model(a.logical_model_id), a.upstream_model_id) },
                  {
                    label: "输入 / 输出",
                    cell: (a) =>
                      twoLines(
                        (a.input ?? "—") + " / " + (a.output ?? "—"),
                        "缓存读写 " + (a.cache_read ?? "—") + " / " + (a.cache_write ?? "—"),
                      ),
                  },
                  {
                    label: "标准 / 实际成本",
                    cell: (a) =>
                      twoLines(
                        yuan(a.standard_cost ?? a.cost) + " / " + yuan(a.cost),
                        a.price_revision
                          ? (a.band ?? "标准") + " · " + (a.multiplier ?? "1") + "× · v" + a.price_revision
                          : "—",
                      ),
                  },
                  {
                    label: "结算",
                    cell: (a) => (
                      <Badge
                        variant={
                          a.status === "charged"
                            ? "success"
                            : a.status === "measured"
                              ? "info"
                              : a.status === "unpaid"
                                ? "danger"
                                : a.status === "waived"
                                  ? "neutral"
                                  : "warning"
                        }
                      >
                        {statuses[a.status]}
                      </Badge>
                    ),
                  },
                ]}
                actions={(a) =>
                  a.status === "unpaid" && (
                    <div className="flex gap-1">
                      {(["collect", "waive"] as const).map((action) => (
                        <Button
                          key={action}
                          size="sm"
                          variant="secondary"
                          disabled={
                            action === "collect" && (!r.enabled || !a.user_id || !r.accounts[a.user_id]?.policy.debit)
                          }
                          onClick={() => setEdit({ kind: "resolve", attempt: a, name: person(a.user_id), action })}
                        >
                          {action === "collect" ? "补扣" : "豁免"}
                        </Button>
                      ))}
                    </div>
                  )
                }
              />
              {pager(r.more)}
            </>
          ) : (
            <Breakdown
              report={r}
              catalog={catalog}
              person={person}
              prices={() => change("模型价格")}
              details={() => {
                setUnpaid(false);
                change("调用明细");
              }}
            />
          )}
        </TabsContent>
      )}
      {edit && (
        <BillingDialog
          edit={edit}
          catalog={catalog}
          onExpired={onExpired}
          close={() => setEdit(null)}
          saved={() => {
            setEdit(null);
            setSuccess("操作已保存");
            if (!pricing) setResult(undefined);
            setVersion((v) => v + 1);
          }}
        />
      )}
    </Tabs>
  );
}
