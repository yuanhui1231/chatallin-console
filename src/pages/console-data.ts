import { api, ApiError, type Model, type Provider, type Run, type Stats, type Usage, type User } from "../api";
import { dashboardCatalog, type Catalog } from "./routing-catalog";

export type ConsoleData = {
  stats: Stats | null;
  usage: Usage | null;
  models: Model[];
  providers: Provider[];
  runs: Run[];
  users: User[];
  catalog: Catalog | null | undefined;
  errors: string[];
};

export const emptyData = (): ConsoleData => ({
  stats: null,
  usage: null,
  models: [],
  providers: [],
  runs: [],
  users: [],
  catalog: undefined,
  errors: [],
});

export async function loadConsole(days: number, showLegacy: boolean): Promise<ConsoleData> {
  const usagePath = `/console/usage?days=${days}&tz_offset_minutes=${-new Date().getTimezoneOffset()}`;
  const catalogRequest = dashboardCatalog();
  const readManaged = async <T>(path: string) => {
    if (showLegacy || (await catalogRequest) === null) return api<T>(path);
    return null;
  };
  const results = await Promise.allSettled([
    api<Stats>("/console/stats"),
    api<Usage>(usagePath),
    api<{ runs: Run[] }>("/console/runs?limit=10"),
    api<User[]>("/v1/admin/users"),
    catalogRequest,
    readManaged<{ models: Model[] }>("/managed-models"),
    readManaged<{ providers: Provider[] }>("/managed-models/providers"),
  ] as const);
  const labels = ["概览", "用量", "运行", "用户", "路由目录", "模型", "供应商"];
  const errors = results.flatMap((item, i) => {
    if (item.status === "fulfilled") return [];
    if (item.reason instanceof ApiError && item.reason.status === 401) throw item.reason;
    // Managed reads depend on the directory probe. Report its error only once.
    if (i > 4 && !showLegacy && results[4].status === "rejected") return [];
    return [labels[i] + "：" + (item.reason instanceof Error ? item.reason.message : "加载失败")];
  });
  const value = <T>(result: PromiseSettledResult<T>) => (result.status === "fulfilled" ? result.value : undefined);
  const [stats, usage, runs, users, catalog, models, providers] = results;
  return {
    stats: value(stats) ?? null,
    usage: value(usage) ?? null,
    runs: value(runs)?.runs ?? [],
    users: value(users) ?? [],
    catalog: value(catalog),
    models: value(models)?.models ?? [],
    providers: value(providers)?.providers ?? [],
    errors,
  };
}

export function formatNumber(value: number | null | undefined, compact = false) {
  return value == null
    ? "—"
    : new Intl.NumberFormat("zh-CN", {
        notation: compact && value >= 10000 ? "compact" : "standard",
        maximumFractionDigits: 1,
      }).format(value);
}
