import { money, type CostCoverage, type Usage, type User } from "../api";
import { formatDate } from "../components/ui/date-utils";

export type UserUsage = CostCoverage & {
  user_id: string | null;
  tokens: number;
  input_tokens: number;
  output_tokens: number;
  calls: number;
  runs: number;
  cost: number | null;
  incomplete_runs: number;
};
export type PlatformReport = Omit<Usage, "by_model"> & {
  by_model: Record<string, Usage["by_model"][string] & { output_tokens: number }>;
  by_user: UserUsage[];
  total_calls: number;
  incomplete_runs: number;
};

export function knownReads(row?: CostCoverage | null) {
  if (row?.cache_read_tokens == null || (!row.cache_read_tokens && row.cache_read_calls === 0)) return null;
  return row.cache_read_tokens;
}

export function cacheRate(row: CostCoverage | null | undefined, inputs: number) {
  const hits = knownReads(row);
  return hits == null || inputs <= 0 ? null : hits / inputs;
}

function cacheColumns(row: CostCoverage & { input_tokens: number }) {
  const rate = cacheRate(row, row.input_tokens);
  return [
    knownReads(row),
    rate == null ? null : Number((rate * 100).toFixed(4)),
    row.cache_savings ?? null,
    row.cache_unknown_calls ?? "",
    row.priced_calls ?? "",
  ];
}

export function estimateLabel(row: CostCoverage & { cost: number | null }, currency?: string | null) {
  return row.cost == null && row.known_cost != null
    ? money(row.known_cost, currency) + "（部分）"
    : money(row.cost, currency);
}

export function coverageLabel(usage?: Usage | null) {
  if (usage?.total_cost != null || usage?.known_cost == null) return undefined;
  const priced = usage.priced_tokens ?? 0;
  if (!usage.total_tokens || priced >= usage.total_tokens) return "部分估算 · 仅含已完整上报的用量";
  const percent = (Math.min(9999, Math.round((priced / usage.total_tokens) * 10000)) / 100).toLocaleString("zh-CN");
  return "部分估算 · 覆盖 " + percent + "%";
}

export function periodRange(period: "今日" | "本周" | "本月" | "近七天", today = new Date()) {
  const start = new Date(today);
  if (period === "本月") start.setDate(1);
  if (period === "本周") start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  if (period === "近七天") start.setDate(start.getDate() - 6);
  return { from: formatDate(start), to: formatDate(today) };
}

export function modelRanking(report: PlatformReport) {
  return Object.entries(report.by_model).sort(([a, x], [b, y]) => y.tokens - x.tokens || a.localeCompare(b));
}

export function userDirectory(users: User[]) {
  return new Map(users.map((u) => [u.id, u.email]));
}

function csvField(value: string | number | null) {
  if (value === null) return "未知";
  if (typeof value === "number") return String(value);
  // Keep user-provided names literal when opening the file in spreadsheet apps.
  const escaped = /^\s*[=+@-]|^[\r\n\t]/.test(value) ? "'" + value : value;
  return '"' + escaped.replaceAll('"', '""') + '"';
}

export function reportCsv(report: PlatformReport, names: Map<string, string>, scope: string) {
  const rows: (string | number | null)[][] = [
    [
      "开始日期",
      "结束日期",
      "范围（用户 ID）",
      "统计维度",
      "标识",
      "邮箱",
      "输入 Token",
      "输出 Token",
      "总 Token",
      "运行次数",
      "模型调用次数",
      "预估费用",
      "币种",
      "上报不完整的运行次数",
      "已知部分预估费用",
      "已估算 Token",
      "缓存命中量",
      "缓存命中率（%）",
      "已知缓存节省费用",
      "缓存信息缺失次数",
      "已估算调用数",
    ],
  ];
  const prefix = [report.days[0]?.date ?? "", report.days.at(-1)?.date ?? "", scope || "全平台"];
  for (const u of report.by_user)
    rows.push([
      ...prefix,
      "用户",
      u.user_id ?? "未归属",
      u.user_id ? (names.get(u.user_id) ?? "") : "",
      u.input_tokens,
      u.output_tokens,
      u.tokens,
      u.runs,
      u.calls,
      u.cost,
      report.currency,
      u.incomplete_runs,
      u.known_cost ?? u.cost,
      u.priced_tokens ?? "",
      ...cacheColumns(u),
    ]);
  for (const [model, m] of modelRanking(report))
    rows.push([
      ...prefix,
      "模型",
      model,
      "",
      m.input_tokens,
      m.output_tokens,
      m.tokens,
      m.runs,
      "",
      m.cost,
      report.currency,
      "",
      m.known_cost ?? m.cost,
      m.priced_tokens ?? "",
      ...cacheColumns(m),
    ]);
  for (const d of report.days)
    rows.push([
      ...prefix,
      "日期",
      d.date,
      "",
      d.input_tokens,
      d.output_tokens,
      d.total_tokens,
      d.runs,
      "",
      d.cost,
      report.currency,
      "",
      d.known_cost ?? d.cost,
      d.priced_tokens ?? "",
      ...cacheColumns(d),
    ]);
  return "\uFEFF" + rows.map((row) => row.map(csvField).join(",")).join("\r\n");
}
