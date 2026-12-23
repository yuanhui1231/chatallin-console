import { CacheCell, CacheUsage, ExpenseCell } from "./CacheUsage";
import { useEffect, useMemo, useState } from "react";
import { ChartColumn, Download } from "lucide-react";
import { api, ApiError, money, type User } from "../api";
import {
  Banner,
  BarChart,
  Button,
  ButtonGroup,
  ConsoleCard,
  ConsoleSection,
  ConsoleTable,
  DateRangeFilter,
  Pagination,
  SearchableSelect,
  Skeleton,
  SkeletonGroup,
} from "../components/ui";
import { formatDate } from "../components/ui/date-utils";
import { Summary } from "./Summary";
import { formatNumber } from "./console-data";
import { coverageLabel, modelRanking, periodRange, reportCsv, userDirectory, type PlatformReport } from "./platform-report";

function download(report: PlatformReport, names: Map<string, string>, scope: string) {
  const csv = reportCsv(report, names, scope);
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "usage-" + report.days[0].date + "-" + report.days.at(-1)!.date + ".csv";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Trends({ report }: { report: PlatformReport }) {
  const { days } = report;
  // Group long windows into at most 14 consecutive intervals, preserving every day.
  const step = Math.ceil(days.length / 14) || 1;
  const points = [];
  for (let i = 0; i < days.length; i += step) {
    const group = days.slice(i, i + step);
    const first = group[0].date;
    const last = group.at(-1)!.date;
    points.push({
      label: first === last ? first : first + " 至 " + last,
      shortLabel: first.slice(5),
      values: {
        input: group.reduce((sum, d) => sum + d.input_tokens, 0),
        output: group.reduce((sum, d) => sum + d.output_tokens, 0),
      },
    });
  }
  return (
    <ConsoleCard>
      <h2 className="m-0 mb-4 flex flex-wrap items-center gap-2 text-sm font-medium">
        <ChartColumn size={16} aria-hidden="true" />
        输入与输出 Token
        <span className="ml-auto text-[13px] font-normal text-secondary">
          {step === 1 ? "按日统计" : "每 " + step + " 天汇总 · 标注起始日"}
        </span>
      </h2>
      {report.total_tokens > 0 ? (
        <div className="overflow-x-auto">
          <div style={{ minWidth: points.length * 41 }}>
            <BarChart
              label="用量趋势"
              className="pb-1"
              stacked
              series={[
                { key: "input", label: "输入" },
                { key: "output", label: "输出" },
              ]}
              data={points}
            />
          </div>
        </div>
      ) : (
        <p className="mb-0 text-sm text-secondary">所选日期内没有已记录的 Token</p>
      )}
    </ConsoleCard>
  );
}

function Rankings({
  report,
  names,
  scope,
  select,
  focus,
}: {
  focus?:string;
  report: PlatformReport;
  names: Map<string, string>;
  scope: string;
  select: (id: string) => void;
}) {
  const [userPage, setUserPage] = useState(1);
  const [modelPage, setModelPage] = useState(1);
  const count = 10;
  const models = modelRanking(report);
  const users = report.by_user;
  const userTitle = scope ? "用户用量" : "用户排行";
  return (
    <>
      {focus!=="model-usage" && <ConsoleSection
        title={userTitle}
        action={
          <span className="text-xs text-secondary [overflow-wrap:anywhere]">
            {scope ? names.get(scope) ?? scope : "按已记录 Token 降序"}
          </span>
        }
      >
        <ConsoleTable
          label={userTitle}
          empty="所选日期内暂无运行记录"
          rows={users.slice((userPage - 1) * count, userPage * count)}
          rowKey={(u) => JSON.stringify(u.user_id)}
          columns={[
            { label: "用户", cell: (u) => <strong>{u.user_id ? names.get(u.user_id) ?? u.user_id : "未归属"}</strong> },
            { label: "输入 Token", cell: (u) => formatNumber(u.input_tokens) },
            { label: "缓存命中", cell: (u) => <CacheCell row={u} /> },
            { label: "输出 Token", cell: (u) => formatNumber(u.output_tokens) },
            { label: "总 Token", cell: (u) => <strong>{formatNumber(u.tokens)}</strong> },
            { label: "运行次数", cell: (u) => formatNumber(u.runs) },
            { label: "模型调用", cell: (u) => formatNumber(u.calls) },
            { label: "预估费用", cell: (u) => <ExpenseCell row={u} currency={report.currency} /> },
          ]}
          actions={
            scope
              ? undefined
              : (u) =>
                  u.user_id && (
                    <Button size="sm" onClick={() => select(u.user_id!)}>
                      查看用量
                    </Button>
                  )
          }
        />
        {users.length > count && (
          <Pagination
            label="用户排行分页"
            page={userPage}
            totalPages={Math.ceil(users.length / count)}
            onPageChange={setUserPage}
          />
        )}
      </ConsoleSection>}
      {focus!=="user-usage" && <ConsoleSection title="模型排行" action={<span className="text-xs text-secondary">一次运行可能使用多个模型</span>}>
        <ConsoleTable
          label="模型排行"
          empty="暂无模型用量数据"
          rows={models.slice((modelPage - 1) * count, modelPage * count)}
          rowKey={([name]) => name}
          columns={[
            { label: "模型", cell: ([name]) => <strong>{name}</strong> },
            { label: "输入 Token", cell: ([, m]) => formatNumber(m.input_tokens) },
            { label: "缓存命中", cell: ([, m]) => <CacheCell row={m} /> },
            { label: "输出 Token", cell: ([, m]) => formatNumber(m.output_tokens) },
            { label: "总 Token", cell: ([, m]) => <strong>{formatNumber(m.tokens)}</strong> },
            { label: "运行次数", cell: ([, m]) => formatNumber(m.runs) },
            { label: "预估费用", cell: ([, m]) => <ExpenseCell row={m} currency={report.currency} /> },
          ]}
        />
        {models.length > count && (
          <Pagination
            label="模型排行分页"
            page={modelPage}
            totalPages={Math.ceil(models.length / count)}
            onPageChange={setModelPage}
          />
        )}
      </ConsoleSection>}
    </>
  );
}

export function PlatformUsagePage({
  users,
  onExpired,
  scope,
  setScope,
  focus,
}: {
  focus?:string;
  users: User[];
  onExpired: () => void;
  scope: string;
  setScope: (id: string) => void;
}) {
  const [range, setRange] = useState(() => periodRange("近七天"));
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ path: string; report?: PlatformReport; error?: string }>();
  const names = useMemo(() => userDirectory(users), [users]);
  const params = new URLSearchParams({
    start: range.from,
    end: range.to,
    tz_offset_minutes: String(-new Date().getTimezoneOffset()),
  });
  if (scope) params.set("user_id", scope);
  const path = "/console/admin/usage?" + params;
  const report = result?.path === path ? result.report : undefined;
  const error = result?.path === path ? result.error : undefined;
  const today = formatDate(new Date());
  useEffect(() => {
    const controller = new AbortController();
    setResult(undefined);
    api<PlatformReport>(path, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ path, report: data });
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        if (e instanceof ApiError && e.status === 401) return onExpired();
        const error =
          e instanceof ApiError && e.status === 403
            ? "当前账户无权查看全平台用量。"
            : e instanceof ApiError && e.status === 404
            ? "当前 Gateway 尚未提供全平台用量接口。"
            : e instanceof ApiError && e.status === 422
            ? "请选择不超过 366 天且不晚于今天的日期范围。"
            : "无法加载全平台用量，请稍后重试。";
        setResult({ path, error });
      });
    return () => controller.abort();
  }, [path, revision, users, onExpired]);
  const options = [
    { value: "", label: "全部用户" },
    ...users.map((u) => ({ value: u.id, label: u.email, description: u.id })),
  ];
  if (scope && !names.has(scope)) options.push({ value: scope, label: scope });
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <ButtonGroup label="快捷日期">
          {(["今日", "本周", "本月"] as const).map((period) => {
            const next = periodRange(period);
            return (
              <Button
                key={period}
                aria-pressed={range.from === next.from && range.to === next.to}
                onClick={() => setRange(next)}
              >
                {period}
              </Button>
            );
          })}
        </ButtonGroup>
        <DateRangeFilter
          label="日期"
          value={range}
          max={today}
          allowAllTime={false}
          onValueChange={(v) => {
            if (v) setRange(v);
          }}
        />
        <div className="w-full sm:w-52">
          <SearchableSelect
            label="统计用户"
            value={scope}
            onValueChange={setScope}
            options={options}
            searchPlaceholder="搜索邮箱或用户 ID"
          />
        </div>
        {scope && (
          <Button variant="ghost" onClick={() => setScope("")}>
            返回全平台
          </Button>
        )}
        <Button
          className="sm:ml-auto"
          leftIcon={<Download size={15} />}
          disabled={!report?.days.length}
          onClick={() => report && download(report, names, scope)}
        >
          导出 CSV
        </Button>
      </div>
      {error ? (
        <Banner
          variant="danger"
          action={
            <Button size="sm" onClick={() => setRevision((v) => v + 1)}>
              重试
            </Button>
          }
        >
          {error}
        </Banner>
      ) : !report ? (
        <SkeletonGroup label="正在加载用量" className="grid gap-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-56" />
        </SkeletonGroup>
      ) : (
        <>
          {(report.incomplete_runs > 0 || (report.priced_tokens != null && report.total_tokens > report.priced_tokens)) && (
            <Banner variant="warning">
              {report.incomplete_runs > 0 && `有 ${report.incomplete_runs} 次运行用量上报不完整。未上报的用量不计入估算。`}
              {report.priced_tokens != null && report.total_tokens > report.priced_tokens &&
                `已记录的 Token 中，${formatNumber(report.total_tokens - report.priced_tokens)} 个因缺少价格或计费明细未计入。`}
            </Banner>
          )}
          <section aria-label={scope ? "用户用量概览" : "全平台用量概览"} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Summary title="总 Token" value={formatNumber(report.total_tokens)} note="统计区间内已记录的输入和输出用量。" />
            <Summary
              title="预估费用"
              value={money(report.total_cost ?? report.known_cost, report.currency)}
              detail={coverageLabel(report)}
              note="按当前单价、实际倍率和调用时间逐次估算。缺少逐次明细的历史记录按运行创建时间及模型汇总估算。覆盖率按已记录的 Token 计算，未计入部分费用未知。"
            />
            <Summary
              title="运行次数"
              value={formatNumber(report.total_runs)}
              note="按运行创建时间统计，包含进行中和已结束的运行。"
            />
            <Summary
              title="模型调用次数"
              value={formatNumber(report.total_calls)}
              note="已记录的模型调用次数。一次运行可能发起多次调用。"
            />
            <CacheUsage report={report} />
          </section>
          {!focus && <Trends report={report} />}
          <Rankings focus={focus} key={path} report={report} names={names} scope={scope} select={setScope} />
          {focus && <Trends report={report} />}
        </>
      )}
    </div>
  );
}
