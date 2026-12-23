import { CacheCell, CacheUsage, ExpenseCell } from "./CacheUsage";
import { useState } from "react";
import { PlatformUsagePage } from "./PlatformUsagePage";
import { coverageLabel } from "./platform-report";
import { Summary } from "./Summary";
import { ChartColumn } from "lucide-react";
import { money, type Run, type Usage, type User } from "../api";
import {
  ConsoleTable,
  BarChart,
  ConsoleCard,
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
  ConsolePageHeader,
  ConsoleSection,
  OverflowTooltip,
  RelativeTime,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui";
import { formatNumber } from "./console-data";

const runLabels: Record<string, string> = {
  pending: "等待中",
  running: "运行中",
  success: "已完成",
  completed: "已完成",
  error: "出错",
  failed: "失败",
  interrupted: "已中断",
  cancelled: "已取消",
  timeout: "已超时",
};

export function UsagePage({
  usage,
  runs,
  days,
  setDays,
  users,
  onExpired,
  initialUser,
  focus,
  routed,
}: {
  routed?: boolean;
  focus?:"user-usage"|"model-usage";
  initialUser: string;
  users: User[];
  onExpired: () => void;
  usage: Usage | null;
  runs: Run[];
  days: number;
  setDays: (days: number) => void;
}) {
  const [scope, setScope] = useState(initialUser ? "platform" : "personal");
  const [selectedUser, setSelectedUser] = useState(initialUser);
  if(focus) return <div className="flex min-w-0 flex-col gap-5">
    <ConsolePageHeader title={focus==="user-usage"?"用户用量":"模型用量"} subtitle="按运行创建日期汇总，支持按账户和日期筛选。"/>
    <PlatformUsagePage focus={focus} scope={selectedUser} setScope={setSelectedUser} users={users} onExpired={onExpired}/>
  </div>;
  const recent = usage?.days.slice(-7) ?? [];
  const hasData = recent.some((day) => day.input_tokens > 0 || day.output_tokens > 0);
  const noActivity = recent.length > 0 && recent.every((day) => day.input_tokens === 0 && day.output_tokens === 0);
  return (
    <Tabs value={scope} onValueChange={setScope} className="flex min-w-0 flex-col gap-5">
      <ConsolePageHeader
        title="支出与用量"
        subtitle={
          scope === "personal"
            ? "仅统计当前账户。费用按当前配置逐次估算，未上报的用量和费用为未知。"
            : "按运行创建日期汇总 Gateway 已记录的用量。费用按当前配置逐次估算。"
        }
      >
        {scope === "personal" && (
          <Select value={String(days)} onValueChange={(value) => setDays(Number(value))}>
            <SelectTrigger aria-label="统计周期" className="!w-auto min-w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[7, 30, 90].map((period) => (
                <SelectItem value={String(period)} key={period}>
                  过去 {period} 天
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </ConsolePageHeader>
      <TabsList aria-label="用量范围" className="!gap-5">
        <TabsTrigger className="!text-sm" value="personal">
          当前账户
        </TabsTrigger>
        <TabsTrigger className="!text-sm" value="platform">
          全平台
        </TabsTrigger>
      </TabsList>
      <TabsContent value="platform" className="!pt-0 !text-foreground">
        {routed && (
          <p className="mt-0 mb-4 text-sm text-secondary">
            查看 Chat 和 Work 的逐次调用、密钥用量与扣费，请前往
            <a href="#billing" className="text-foreground underline underline-offset-4">成本与额度</a>。两处记录可能重叠，请勿相加。
          </p>
        )}
        <PlatformUsagePage scope={selectedUser} setScope={setSelectedUser} users={users} onExpired={onExpired} />
      </TabsContent>
      <TabsContent value="personal" className="!pt-0 !text-foreground">
        <div className="flex min-w-0 flex-col gap-6">
          <section aria-label="本账户用量" className="grid gap-3 sm:grid-cols-3">
            <Summary
              title="总 Token"
              value={formatNumber(usage?.total_tokens)}
              note="统计周期内本账户已记录的 Token 总量。"
            />
            <Summary
              title="预估费用"
              value={money(usage?.total_cost ?? usage?.known_cost, usage?.currency)}
              detail={coverageLabel(usage)}
              note="按当前单价、实际倍率和调用时间逐次估算。缺少逐次明细的历史记录按运行创建时间及模型汇总估算。缺失部分费用未知，不代表供应商账单。"
            />
            <Summary title="运行次数" value={formatNumber(usage?.total_runs)} note="统计周期内本账户已记录的运行次数。" />
            <CacheUsage report={usage} />
            <ConsoleCard className="col-span-full">
              <h2 className="m-0 flex items-center gap-2 text-sm font-medium">
                <ChartColumn size={16} aria-hidden="true" />
                输入与输出 Token
                <span className="ml-auto text-[13px] font-normal text-secondary">最近 7 天</span>
              </h2>
              {hasData ? (
                <BarChart
                  className="mt-4"
                  label="每日输入与输出 Token"
                  series={[
                    { key: "input", label: "输入" },
                    { key: "output", label: "输出" },
                  ]}
                  data={recent.map((day) => ({
                    label: day.date,
                    shortLabel: day.date.slice(5),
                    values: { input: day.input_tokens, output: day.output_tokens },
                  }))}
                  emptyMessage="暂无分项用量数据"
                />
              ) : (
                <p className="mt-7 mb-0 text-[13px] text-secondary">
                  {noActivity ? "过去 7 天没有已记录的输入或输出 Token" : "暂无分项用量数据"}
                </p>
              )}
            </ConsoleCard>
          </section>
          <ConsoleSection title="按模型统计">
            <ConsoleTable
              label="按模型统计"
              rows={Object.entries(usage?.by_model ?? {})}
              rowKey={([name]) => name}
              empty={usage ? "暂无模型用量数据" : "用量数据暂不可用"}
              columns={[
                { label: "模型", cell: ([name]) => <strong>{name}</strong> },
                { label: "输入 Token", cell: ([, item]) => formatNumber(item.input_tokens) },
                { label: "缓存命中", cell: ([, item]) => <CacheCell row={item} /> },
                { label: "总 Token", cell: ([, item]) => formatNumber(item.tokens) },
                { label: "运行次数", cell: ([, item]) => formatNumber(item.runs) },
                { label: "预估费用", cell: ([, item]) => <ExpenseCell row={item} currency={usage?.currency} /> },
              ]}
            />
          </ConsoleSection>
          <ConsoleSection
            title="最近运行"
            action={<span className="text-right text-xs text-secondary">最近 10 条 · 不受周期筛选影响</span>}
          >
            <ConsoleTable
              label="最近运行"
              rows={runs}
              rowKey={(row) => row.run_id}
              empty="暂无运行记录"
              columns={[
                {
                  label: "任务",
                  cell: (row) => (
                    <>
                      <strong>
                        <OverflowTooltip className="max-w-56">{row.thread_title || "未命名任务"}</OverflowTooltip>
                      </strong>
                      <small>{row.run_id.slice(0, 12)}</small>
                    </>
                  ),
                },
                { label: "模型", cell: (row) => row.model_name || "—" },
                { label: "状态", cell: (row) => runLabels[row.status] ?? row.status },
                { label: "时间", cell: (row) => <RelativeTime value={row.created_at} fallback="—" /> },
                { label: "Token", cell: (row) => formatNumber(row.total_tokens) },
                { label: "预估费用", cell: (row) => <ExpenseCell row={row} currency={usage?.currency} /> },
              ]}
            />
          </ConsoleSection>
        </div>
      </TabsContent>
    </Tabs>
  );
}
