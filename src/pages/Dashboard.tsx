import { useState, type ReactNode } from "react";
import { ArrowRight, ArrowUpRight, ArrowLeftRight, BookOpen, ChartColumn, KeyRound, Plus, Users } from "lucide-react";
import { coverageLabel } from "./platform-report";
import { money } from "../api";
import {
  Badge,
  BarChart,
  Button,
  ConsoleCard,
  ConsoleMetricCard,
  ConsoleSection,
  Dialog,
  DialogContent,
  DialogTrigger,
  InfoTip,
  OverflowTooltip,
  Skeleton,
  SkeletonGroup,
} from "../components/ui";
import { ConsoleArt } from "./ConsoleArt";
import { formatNumber, type ConsoleData } from "./console-data";
import type { Page } from "./console-navigation";
import type { Catalog } from "./routing-catalog";

type Navigate = (page: Page) => void;
type DashboardProps = {
  data: ConsoleData;
  name: string;
  days: number;
  refreshing: boolean;
  navigate: Navigate;
  addModel: () => void;
};

function greeting() {
  const hour = new Date().getHours();
  if (hour < 6 || hour >= 18) return "晚上好";
  if (hour < 11) return "上午好";
  return hour < 13 ? "中午好" : "下午好";
}

function Metric({ value, note, action }: { value: ReactNode; note: ReactNode; action?: ReactNode }) {
  return (
    <div className="mt-auto flex items-center justify-between gap-2">
      <div className="flex min-w-0 flex-col gap-1">
        <strong className="text-[22px] leading-7 font-medium tracking-tight tabular-nums [overflow-wrap:anywhere]">{value}</strong>
        <span className="min-w-0 text-[13px] leading-5 text-secondary">{note}</span>
      </div>
      {action}
    </div>
  );
}

function AccountOverview({ data, days, refreshing, navigate }: Pick<DashboardProps, "data" | "days" | "refreshing" | "navigate">) {
  const { usage, stats, models, catalog } = data;
  const published = catalog?.logical_models.filter((m) => m.published && m.enabled);
  const modelCount = published?.length ?? models.filter((m) => m.enabled).length;
  const unavailable = catalog === undefined || data.errors.some((error) => error.startsWith("模型："));
  const modelNote = unavailable ? (
    refreshing ? (
      "正在加载模型"
    ) : (
      "暂时无法读取模型"
    )
  ) : published?.length === 1 ? (
    <OverflowTooltip>{published[0].name}</OverflowTooltip>
  ) : catalog ? (
    `共 ${catalog.logical_models.length} 个逻辑模型`
  ) : (
    `共 ${models.length} 个模型配置`
  );
  const daily = usage?.days.slice(-7) ?? [];
  const chart = daily.some((item) => item.total_tokens > 0);
  const cost = money(usage?.total_cost ?? usage?.known_cost, usage?.currency);
  const usageNote =
    usage?.total_tokens == null
      ? "用量数据暂不可用"
      : usage.total_tokens === 0
      ? `过去 ${days} 天暂无已记录用量`
      : `过去 ${days} 天 · 当前账户`;
  return (
    <section aria-label="账户概览" className="grid min-w-0 grid-cols-1 gap-3 console-stats:grid-cols-3">
      <ConsoleMetricCard
        title={catalog === null ? "已启用模型" : "已发布模型"}
        info={
          <InfoTip label="关于模型数量的更多信息">
            {catalog === null ? "当前启用的模型配置。" : "统计已发布且已启用的逻辑模型。是否可用还取决于绑定、请求能力和密钥状态。"}
          </InfoTip>
        }
      >
        <Metric
          value={unavailable ? "—" : formatNumber(modelCount)}
          note={modelNote}
          action={
            !unavailable && (
              <Button size="sm" variant="primary" onClick={() => navigate("models")}>
                管理
              </Button>
            )
          }
        />
      </ConsoleMetricCard>
      <ConsoleMetricCard
        title={`近 ${days} 天预估费用`}
        info={<InfoTip label="关于预估费用的更多信息">仅根据当前账户已记录的用量估算。部分估算仅含可计价的用量，其余费用未知。</InfoTip>}
      >
        <Metric value={cost === "未知" ? <span className="text-secondary">未知</span> : cost} note={coverageLabel(usage) ?? "按配置价格估算，非供应商账单"} />
      </ConsoleMetricCard>
      <ConsoleMetricCard
        title="运行次数"
        info={<InfoTip label="关于运行次数的更多信息">当前账户累计记录的运行次数，包含运行中和已结束的任务。</InfoTip>}
      >
        <Metric
          value={formatNumber(stats?.total_runs)}
          note={
            stats?.active_runs == null
              ? "当前账户累计记录"
              : stats.active_runs === 0
              ? "当前没有运行中的任务"
              : `其中 ${stats.active_runs} 个运行中`
          }
          action={
            <Button size="sm" onClick={() => navigate("usage")}>
              查看记录
            </Button>
          }
        />
      </ConsoleMetricCard>
      <ConsoleMetricCard
        title="Token 用量"
        info={
          <InfoTip label="关于 Token 用量的更多信息">当前账户所选周期的已记录用量。图表显示最近七天，未上报的用量为未知。</InfoTip>
        }
        className="col-span-full"
      >
        <div className="mt-auto flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Metric
              value={formatNumber(usage?.total_tokens, true)}
              note={usageNote}
              action={
                !chart && (
                  <Button size="sm" onClick={() => navigate("usage")}>
                    查看用量详情
                  </Button>
                )
              }
            />
            {chart && (
              <button type="button" className="console-text-link mt-2" onClick={() => navigate("usage")}>
                查看用量详情 <ArrowRight size={14} />
              </button>
            )}
          </div>
          {chart && (
            <BarChart
              label="过去七天 Token 用量"
              className="w-full max-w-[460px] sm:flex-1"
              data={daily.map((item) => ({ label: item.date, shortLabel: item.date.slice(5), value: item.total_tokens }))}
              formatValue={(value) => formatNumber(value) + " tokens"}
            />
          )}
        </div>
      </ConsoleMetricCard>
    </section>
  );
}

function BindingOverview({ catalog, navigate }: { catalog: Catalog; navigate: Navigate }) {
  const [open, setOpen] = useState(false);
  const keys = new Map(catalog.keys.map((k) => [k.id, k]));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button type="button" className="console-text-link">
          查看绑定关系
        </button>
      </DialogTrigger>
      <DialogContent
        title="模型绑定关系"
        description="按逻辑模型查看上游模型和密钥。实际选择还取决于请求能力和可用并发。"
        className="!w-[min(760px,calc(100vw-32px))]"
      >
        {!catalog.logical_models.length && <p className="my-6 text-secondary">尚未创建逻辑模型。</p>}
        {open &&
          catalog.logical_models.map((model) => {
            const bindings = catalog.bindings.filter((b) => b.logical_model_id === model.id);
            return (
              <section key={model.id} className="mt-5 border-0 border-t border-solid border-border-default pt-4">
                <h3 className="m-0 flex flex-wrap items-center gap-2 text-sm font-medium [overflow-wrap:anywhere]">
                  {model.name}
                  <Badge>{!model.enabled ? "已停用" : model.published ? "已发布" : "未发布"}</Badge>
                </h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {!bindings.length && <span className="text-secondary">暂无绑定</span>}
                  {bindings.map((b) => (
                    <div key={b.id} className="min-w-0 rounded-xl bg-secondary-fill p-3">
                      <div className="flex flex-wrap items-center gap-2 font-medium [overflow-wrap:anywhere]">
                        {keys.get(b.key_id)?.name ?? "未知 Key"}
                        {model.default_binding_id === b.id && <Badge variant="info">默认</Badge>}
                        {!b.enabled && <Badge>已停用</Badge>}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-secondary [overflow-wrap:anywhere]">
                        {b.display_name !== b.upstream_model_id && (
                          <>
                            <span>{b.display_name}</span>
                            <ArrowRight size={13} aria-hidden="true" />
                          </>
                        )}
                        <span>{b.upstream_model_id}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        <div className="mt-5 flex justify-end">
          <Button
            variant="primary"
            onClick={() => {
              setOpen(false);
              navigate("models");
            }}
          >
            管理模型与绑定
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const tileGrid = "grid grid-cols-1 gap-3 sm:grid-cols-2 console-grid:grid-cols-4";

type Tile = { name: string; labels: string[]; page: Page };
function Tiles({ items, navigate }: { items: Tile[]; navigate: Navigate }) {
  return (
    <div className={tileGrid}>
      {items.map(({ name, labels, page }, index) => (
        <ConsoleCard asChild key={index} className="overflow-hidden !p-0">
          <button
            type="button"
            className="flex items-center gap-3 max-sm:!p-3 sm:flex-col sm:items-stretch sm:gap-0"
            onClick={() => navigate(page)}
          >
            <ConsoleArt index={index} />
            <span className="flex min-w-0 flex-1 flex-col justify-center gap-2 sm:px-4 sm:pt-3 sm:pb-4">
              <span className="flex items-center justify-between gap-2">
                <strong className="truncate text-sm leading-5 font-medium">{name}</strong>
                <ArrowRight
                  size={15}
                  aria-hidden="true"
                  className="shrink-0 text-secondary transition-opacity duration-150 group-focus-visible/console-card:opacity-100 group-hover/console-card:opacity-100 motion-reduce:transition-none sm:opacity-0"
                />
              </span>
              <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                {labels.map((label) => (
                  <Badge key={label} className="min-w-0 max-w-full !px-1.5">
                    <span className="truncate">{label}</span>
                  </Badge>
                ))}
              </span>
            </span>
          </button>
        </ConsoleCard>
      ))}
    </div>
  );
}

function RoutingTiles({ catalog, navigate }: { catalog: Catalog; navigate: Navigate }) {
  const { keys, providers, logical_models, bindings } = catalog;
  const sum = (field: "active_attempts" | "max_concurrency" | "unknown_attempts") =>
    keys.every((k) => Number.isFinite(k[field])) ? keys.reduce((n, key) => n + key[field], 0) : undefined;
  const active = sum("active_attempts");
  const max = sum("max_concurrency");
  const unknown = sum("unknown_attempts");
  return (
    <ConsoleSection title="模型与路由" action={<BindingOverview catalog={catalog} navigate={navigate} />}>
      <Tiles
        navigate={navigate}
        items={[
          { name: "模型与绑定", page: "models", labels: [`${logical_models.length} 个模型`, `${bindings.length} 个绑定`] },
          { name: "API 密钥", page: "keys", labels: [`${providers.length} 家供应商`, `${keys.length} 个 Key`] },
          { name: "路由状态", page: "status", labels: [`并发占用 ${formatNumber(active)} / ${formatNumber(max)}`] },
          {
            name: "待核销",
            page: "unknown",
            labels: [unknown === 0 ? "暂无待处理" : unknown == null ? "查看未知请求" : `${unknown} 条结果未知`],
          },
        ]}
      />
    </ConsoleSection>
  );
}

function Resources({ navigate, routed }: { navigate: Navigate; routed: boolean }) {
  const links: ReadonlyArray<{ icon: typeof ChartColumn; title: string; description: string; target: Page | "docs" }> = [
    { icon: ChartColumn, title: "用量与成本", description: "查看个人和全平台的 Token 消耗与预估费用。", target: "usage" },
    { icon: Users, title: "用户管理", description: "管理成员账户、角色和登录状态。", target: "users" },
    routed
      ? { icon: ArrowLeftRight, title: "模型迁移", description: "预览旧模型、导出迁移计划或检查回滚条件。", target: "migration" }
      : { icon: KeyRound, title: "模型与密钥", description: "管理供应商、模型 ID 和 API Key。", target: "models" },
    { icon: BookOpen, title: "上游文档", description: "查看上游项目的部署、模型配置和使用指南。", target: "docs" },
  ] as const;
  return (
    <ConsoleSection title="资源">
      <div className={tileGrid}>
        {links.map(({ icon: Icon, title, description, target }) => {
          const content = (
            <>
              <span className="flex items-center gap-2 text-sm leading-5 font-medium">
                <Icon size={17} strokeWidth={1.7} aria-hidden="true" />
                {title}
                {target === "docs" && <ArrowUpRight size={14} aria-hidden="true" className="ml-auto text-secondary" />}
              </span>
              <span className="mt-2 block text-[13px] leading-[19px] text-secondary">{description}</span>
            </>
          );
          return (
            <ConsoleCard asChild key={title} className="flex flex-col">
              {target === "docs" ? (
                <a href="https://github.com/bytedance/deer-flow" target="_blank" rel="noreferrer">
                  {content}
                </a>
              ) : (
                <button type="button" onClick={() => navigate(target)}>
                  {content}
                </button>
              )}
            </ConsoleCard>
          );
        })}
      </div>
    </ConsoleSection>
  );
}

export function Dashboard({ data, days, name, refreshing, navigate, addModel }: DashboardProps) {
  const { catalog, models } = data;
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="-mb-2 flex flex-wrap items-center justify-between gap-3 px-1">
        <h1 className="m-0 min-w-0 truncate text-[22px] leading-7 font-medium tracking-tight">
          {greeting()}，<span className="font-serif">{name}</span>
        </h1>
        <div className="flex items-center gap-2">
          {catalog && (
            <Button leftIcon={<KeyRound size={16} />} onClick={() => navigate("keys")}>
              管理密钥
            </Button>
          )}
          {catalog !== undefined && (
            <Button variant="primary" leftIcon={<Plus size={16} />} onClick={addModel}>
              添加模型
            </Button>
          )}
        </div>
      </div>
      <AccountOverview data={data} days={days} refreshing={refreshing} navigate={navigate} />
      {catalog ? (
        <RoutingTiles catalog={catalog} navigate={navigate} />
      ) : catalog === null ? (
        <ConsoleSection
          title="模型"
          action={
            <button type="button" className="console-text-link" onClick={() => navigate("models")}>
              管理模型
            </button>
          }
        >
          {models.length ? (
            <Tiles
              navigate={navigate}
              items={models
                .slice(0, 4)
                .map((m) => ({ name: m.display_name || m.name, page: "models", labels: [m.enabled ? "已启用" : "已停用", m.model] }))}
            />
          ) : (
            <ConsoleCard className="flex min-h-32 flex-col items-center justify-center gap-2 text-sm text-secondary">
              {data.errors.some((e) => e.startsWith("模型：")) ? "模型数据暂不可用" : "还没有模型配置"}
            </ConsoleCard>
          )}
        </ConsoleSection>
      ) : (
        refreshing && (
          <SkeletonGroup label="正在加载模型" className={tileGrid}>
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="!h-[72px] w-full sm:!h-40" />
            ))}
          </SkeletonGroup>
        )
      )}
      {catalog !== undefined && <Resources navigate={navigate} routed={!!catalog} />}
    </div>
  );
}
