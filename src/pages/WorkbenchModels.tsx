import { useEffect, useState } from "react";
import { Box, RefreshCw } from "lucide-react";
import { api, ApiError } from "../api";
import {
  Badge,
  Banner,
  Button,
  ConsolePageHeader,
  ConsoleTable,
  InfoTip,
  SearchInput,
  Skeleton,
  SkeletonGroup,
} from "../components/ui";
import { cx } from "../components/ui/utils";
import { formatNumber } from "./console-data";

type ChatModel = { isDefault: boolean; index: number; name: string; title: string; context?: number; effort: string; levels: string[] };

// Match the workbench effort scale, including its three-level low/high/max contract.
function effortLabels(reasoning: unknown) {
  const fallback = { effort: "模型默认", levels: [] as string[] };
  if (!reasoning || typeof reasoning !== "object" || !("effort" in reasoning)) return fallback;
  if ("thinking" in reasoning && reasoning.thinking === "unsupported") return { ...fallback, effort: "不支持" };
  const effort = reasoning.effort;
  if (!effort || typeof effort !== "object" || !("values" in effort) || !Array.isArray(effort.values)) return fallback;
  const values = effort.values.filter((value): value is string => typeof value === "string" && value !== "none" && !!value);
  const threeLevels = values.join(",") === "low,high,max";
  const label = new Map([
    ["minimal", "最低"],
    ["low", "轻度"],
    ["medium", "中等"],
    ["high", threeLevels ? "中等" : "高"],
    ["max", threeLevels ? "高" : "最高"],
    ["xhigh", "极高"],
  ]);
  const levels = values.map((value) => label.get(value) ?? value);
  const index = "default" in effort && typeof effort.default === "string" ? values.indexOf(effort.default) : -1;
  return { effort: "default" in effort && effort.default === "none" ? "关闭" : levels[index] ?? fallback.effort, levels };
}

// Keep only display fields from this session's inference contract. Admin data is never merged into this list.
async function readChatModels(signal: AbortSignal): Promise<ChatModel[]> {
  const result = await api<{ models: unknown[]; default_model?: string | null }>("/desktop/v1/models", { signal, cache: "no-store" });
  if (!Array.isArray(result?.models)) throw new Error("Invalid model list");
  return result.models.map((row, index) => {
    if (!row || typeof row !== "object" || !("name" in row) || typeof row.name !== "string" || !row.name) {
      throw new Error("Invalid model entry");
    }
    const title = "display_name" in row && typeof row.display_name === "string" && row.display_name.trim();
    const limit = "context_window" in row && row.context_window;
    return {
      index,
      isDefault: row.name === result.default_model,
      name: row.name,
      title: title || row.name,
      context: typeof limit === "number" && Number.isSafeInteger(limit) && limit > 0 ? limit : undefined,
      ...effortLabels("reasoning" in row && row.reasoning),
    };
  });
}

const fills = [
  "bg-[var(--console-model-blue)]",
  "bg-[var(--console-model-orange)]",
  "bg-[var(--console-model-green)]",
  "bg-[var(--console-model-sand)]",
];

export function WorkbenchModels({ onExpired }: { onExpired: () => void }) {
  const [rows, setRows] = useState<ChatModel[]>();
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState("");
  const refresh = () => setReload((value) => value + 1);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setRows(undefined);
    setError("");
    void readChatModels(signal)
      .then((models) => {
        if (!signal.aborted) setRows(models);
      })
      .catch((failure) => {
        if (signal.aborted) return;
        if (failure instanceof ApiError && failure.status === 401) {
          onExpired();
          return;
        }
        setError(
          failure instanceof ApiError && failure.status === 403
            ? "当前账号无权查看聊天模型。请联系工作台管理员。"
            : "暂时无法读取工作台模型。请确认已连接到工作台使用的 Gateway。",
        );
      });
    return () => controller.abort();
  }, [reload, onExpired]);

  const term = query.trim().toLowerCase();
  const matches = rows?.filter((item) => (item.title + " " + item.name).toLowerCase().includes(term));
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <ConsolePageHeader title="我的模型" subtitle="当前账号在工作台中可用的聊天模型。模型和密钥由管理员配置。">
        <Button onClick={refresh} loading={!rows && !error} aria-label="刷新聊天模型" leftIcon={<RefreshCw size={15} />}>
          刷新
        </Button>
      </ConsolePageHeader>
      {error ? (
        <Banner
          variant="danger"
          action={
            <Button size="sm" onClick={refresh}>
              重试
            </Button>
          }
        >
          {error}
        </Banner>
      ) : rows && matches ? (
        <section aria-label="聊天模型目录">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="m-0 text-[15px] font-medium">聊天模型</h2>
              <Badge className="!px-1.5 !py-px tabular-nums">{matches.length}</Badge>
              <InfoTip label="关于聊天模型">列表由当前工作台返回。工作模式还会按工具支持和账号权限筛选模型。</InfoTip>
            </div>
            <SearchInput
              className="w-64 max-w-full max-sm:w-full"
              aria-label="搜索聊天模型"
              placeholder="搜索模型名称或标识"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <ConsoleTable
            label="聊天模型"
            rows={matches}
            rowKey={(item) => item.name}
            empty={
              rows.length ? (
                <>
                  <span>没有匹配的聊天模型</span>
                  <Button size="sm" onClick={() => setQuery("")}>
                    清除搜索
                  </Button>
                </>
              ) : (
                "当前账号暂无可用的聊天模型。"
              )
            }
            columns={[
              {
                label: "模型名称",
                cell: (item) => (
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={cx(
                        "grid size-8 shrink-0 place-items-center rounded-[9px] text-[#24211f]",
                        fills[item.index % fills.length],
                      )}
                    >
                      <Box size={16} strokeWidth={1.7} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong>{item.title}</strong>
                        {item.isDefault && <Badge variant="info">默认</Badge>}
                      </div>
                      {item.title !== item.name && <small>{item.name}</small>}
                    </div>
                  </div>
                ),
              },
              { label: "默认思考强度", cell: (item) => item.effort },
              { label: "可选强度", cell: (item) => item.levels.join(" · ") || "—" },
              {
                label: "上下文窗口（Token）",
                cell: (item) => <span className="tabular-nums">{item.context == null ? "未声明" : formatNumber(item.context)}</span>,
              },
            ]}
          />
          {rows.length > 0 && (
            <p className="mt-5 mb-0 text-[13px] leading-5 text-secondary">
              这里显示模型的默认值。聊天时，以输入框中选择的思考强度为准。
            </p>
          )}
        </section>
      ) : (
        <SkeletonGroup label="正在读取聊天模型" className="grid gap-3">
          <Skeleton className="!h-8 w-48" />
          <Skeleton className="!h-40 w-full" />
        </SkeletonGroup>
      )}
    </div>
  );
}
