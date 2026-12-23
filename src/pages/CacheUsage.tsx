import { money, type CostCoverage, type Usage } from "../api";
import { ConsoleCard, InfoTip, Meter } from "../components/ui";
import { formatNumber } from "./console-data";
import { cacheRate, estimateLabel, knownReads } from "./platform-report";

const percent = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 2 });

export function CacheUsage({ report }: { report?: Usage | null }) {
  const inputs = report?.total_input_tokens ?? report?.days.reduce((n, day) => n + day.input_tokens, 0) ?? 0;
  if (!inputs && !report?.total_tokens) return null;
  const hits = knownReads(report);
  const rate = cacheRate(report, inputs);
  const partial = !!report?.cache_unknown_calls;
  return (
    <ConsoleCard role="group" aria-label="输入缓存" className="col-span-full grid grid-cols-2 gap-4 sm:grid-cols-3">
      <div className="flex min-w-0 items-center gap-3 max-sm:col-span-full">
        {rate != null && <Meter label="缓存命中率" value={rate} max={1} compact tone="success" shape="ring" />}
        <div>
          <h3 className="m-0 flex items-center gap-1 text-sm font-normal text-secondary">
            缓存命中率
            <InfoTip label="关于缓存命中率">
              已确认命中的 Token 除以已记录的输入 Token。缺少缓存明细时，实际命中率可能更高。
            </InfoTip>
          </h3>
          <strong className="text-xl font-medium tabular-nums">{rate == null ? "未知" : percent.format(rate)}</strong>
          {partial && rate != null && <span className="ml-2 text-xs text-secondary">已确认</span>}
        </div>
      </div>
      <div className="min-w-0">
        <h3 className="m-0 flex items-center gap-1 text-sm font-normal text-secondary">
          缓存命中量
          <InfoTip label="关于缓存命中量">已包含在输入 Token 中。只统计上游明确报告的缓存读取量。</InfoTip>
        </h3>
        <strong className="text-xl font-medium tabular-nums [overflow-wrap:anywhere]">
          {hits == null ? "未知" : formatNumber(hits)}
        </strong>
        <div className="text-xs text-secondary">共 {formatNumber(inputs)} 输入 Token</div>
      </div>
      <div className="min-w-0">
        <h3 className="m-0 flex items-center gap-1 text-sm font-normal text-secondary">
          缓存节省费用
          <InfoTip label="关于缓存节省费用">
            逐次计算命中量乘以普通输入和缓存读取的单价差，包含实际倍率。预估费用已享受此折扣，无需再次扣减。
          </InfoTip>
        </h3>
        <strong className="text-xl font-medium tabular-nums [overflow-wrap:anywhere]">
          {money(report?.cache_savings, report?.currency)}
        </strong>
        <div className="text-xs text-secondary">
          {partial || report?.unpriced_cache_tokens ? "仅含可估算部分" : "按缓存读取折扣估算"}
        </div>
      </div>
    </ConsoleCard>
  );
}

export function CacheCell({ row }: { row: CostCoverage & { input_tokens: number } }) {
  const rate = cacheRate(row, row.input_tokens);
  const hits = knownReads(row);
  return (
    <div className="grid tabular-nums">
      {hits == null ? "未知" : formatNumber(hits)}
      {rate != null && <small className="text-secondary">{percent.format(rate)}</small>}
    </div>
  );
}

export function ExpenseCell({ row, currency }: { row: CostCoverage & { cost: number | null }; currency?: string | null }) {
  return (
    <div className="grid tabular-nums">
      {estimateLabel(row, currency)}
      {row.cache_savings != null && <small className="text-secondary">节省 {money(row.cache_savings, currency)}</small>}
    </div>
  );
}
