import { useEffect, useState } from "react";
import { ExternalLink, History, Library, Layers3, Pencil, SlidersHorizontal, Tags } from "lucide-react";
import { api } from "../api";
import {
  Button,
  ConsoleTable,
  NumberInput,
  Field,
  SearchInput,
  SearchableSelect,
  Pagination,
  SegmentedControl,
  SegmentedControlItem,
  Badge,
  InfoTip,
  EmptyState,
  OverflowTooltip,
  TableRowActions,
  ButtonGroup,
  RelativeTime,
} from "../components/ui";
import {
  endpoint,
  pairs,
  rateLabels,
  type Edit,
  type Library as Book,
  type Rates,
  type Rule,
  type Tariff,
  type Report,
  type Price,
} from "./billing";
import type { Catalog, Binding } from "./routing-catalog";

export function ruleText(rule: Rule) {
  if (rule.threshold) return "超过 " + rule.threshold.toLocaleString("zh-CN") + " 输入 Token";
  if (rule.schedule) return "空闲时段";
  return "";
}

// Decimal strings are multiplied exactly, including for very small cache prices.
export function scaled(value: string, factor: string) {
  const parse = (s: string) =>
    /^[0-9]{1,5}([.][0-9]{0,6})?$/.test(s) ? BigInt(s.split(".")[0] + (s.split(".")[1] ?? "").padEnd(6, "0")) : null;
  const a = parse(value),
    b = parse(factor);
  if (a === null || b === null) return "—";
  const raw = (a * b).toString().padStart(13, "0");
  return (raw.slice(0, -12) + "." + raw.slice(-12)).replace(/\.?0+$/, "");
}
type RateGridProps = { rates: Partial<Rates>; factor: string; rule?: Rule };

function RateGrid({ rates, factor, rule }: RateGridProps) {
  const columns = pairs(rateLabels);
  return (
    <div className="grid grid-cols-[auto_repeat(4,minmax(0,1fr))] items-start gap-x-1 gap-y-1.5 text-right text-[13px] tabular-nums [overflow-wrap:anywhere]">
      <span />
      {columns.map(([k, v]) => (
        <span className="whitespace-nowrap text-xs text-secondary" key={k}>
          {v}
        </span>
      ))}
      <span className="text-left text-xs text-secondary">{rule?.schedule ? "高峰" : rule?.threshold ? "基础" : "单价"}</span>
      {columns.map(([k]) => (
        <span key={k}>{scaled(rates[k] ?? "", factor)}</span>
      ))}
      {rule?.alternate && (
        <>
          <span className="text-left text-xs text-secondary">{rule.schedule ? "空闲" : "长文本"}</span>
          {columns.map(([k]) => (
            <span key={k}>{scaled(rule.alternate![k], factor)}</span>
          ))}
        </>
      )}
    </div>
  );
}
export function UnitPreview(props: RateGridProps) {
  return (
    <div className="grid min-w-0 gap-2 rounded-xl bg-field px-3 py-3 text-[13px] tabular-nums">
      <div className="flex items-center justify-between">
        <strong className="font-medium">实际单价</strong>
        <span className="text-xs text-secondary">元 / 百万 Token</span>
      </div>
      <RateGrid {...props} />
    </div>
  );
}
export function MultiplierInput({ value, change }: { value: string; change: (v: string) => void }) {
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Field className="min-w-28 flex-1" label="实际倍率">
        <NumberInput
          name="multiplier"
          required
          min="0"
          max="999.999999"
          step="any"
          inputMode="decimal"
          value={value}
          onChange={(event) => change(event.target.value)}
        />
      </Field>
      <ButtonGroup label="常用倍率">
        {["0.5", "0.8", "1"].map((m) => (
          <Button key={m} size="sm" aria-pressed={value === m} onClick={() => change(m)}>
            {m}×
          </Button>
        ))}
      </ButtonGroup>
    </div>
  );
}

export function NewModelPricing({
  data,
  keyId,
  modelId,
  upstream = "",
}: {
  data: Catalog;
  keyId?: string;
  modelId?: string;
  upstream?: string;
}) {
  const [book, setBook] = useState<Book>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!data.pricing_available) return;
    let active = true;
    api<Book>(endpoint + "/library")
      .then((r) => {
        if (active) setBook(r);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [data.pricing_available]);
  const provider = data.providers.find((p) => p.id === data.keys.find((k) => k.id === keyId)?.provider_id);
  const id = upstream.trim().toLowerCase();
  const go = provider?.endpoint_profile === "opencode-ai" || provider?.name.trim().toLowerCase() === "opencode go";
  const card = (go && book?.library.find((t) => t.id === "go:" + id)) || book?.library.find((t) => t.id === id);
  const factor = modelId ? (book?.multipliers[modelId] ?? "1") : "1";
  const [draft, setDraft] = useState<{ model?: string; value: string }>();
  const value = draft && draft.model === modelId ? draft.value : factor;
  return (
    <div className="grid min-w-0 gap-3">
      <MultiplierInput value={value} change={(v) => setDraft({ model: modelId, value: v })} />
      {data.pricing_available &&
        (card ? (
          <div className="grid gap-2">
            <span className="flex items-center gap-2 text-xs text-secondary">
              <Badge variant="success">已匹配</Badge>
              {card.vendor} · {card.customized ? "自定义默认价" : "标准价"} × {value || "—"}
            </span>
            <UnitPreview rates={card.rates} factor={value} rule={card.rule} />
          </div>
        ) : (
          <div className="text-xs text-secondary">
            {failed
              ? "暂时无法预览价格。"
              : !id
                ? "绑定时按上游模型 ID 匹配标准价。"
                : !book
                  ? "正在匹配标准价…"
                  : "未匹配标准价，请在「模型价格」中手动设置。"}
          </div>
        ))}
    </div>
  );
}

type Row = {
  id: string;
  name: string;
  detail: string;
  reference?: Tariff;
  rates?: Rates;
  rule?: Rule;
  multiplier: string;
  binding?: Binding;
  price?: Price;
  revision: number;
  operator?: string;
};
function ModelCell({ row }: { row: Row }) {
  return (
    <div className="grid min-w-0 gap-1 py-1">
      <OverflowTooltip className="max-w-52 font-medium">{row.name}</OverflowTooltip>
      <OverflowTooltip className="max-w-52 text-xs text-secondary">{row.detail}</OverflowTooltip>
      {row.operator && row.price && (
        <span className="text-xs text-secondary">
          <RelativeTime value={row.price.created} /> · {row.operator}
        </span>
      )}
    </div>
  );
}
function priceSource(row: Row) {
  const t = row.reference;
  if (!t) return row.rates ? <Badge variant="neutral">手动设置</Badge> : <Badge variant="warning">未定价</Badge>;
  return (
    <div className="grid gap-1">
      <a
        href={t.source}
        className="inline-flex items-center gap-1 text-[13px] text-secondary hover:text-foreground hover:underline"
        target="_blank"
        rel="noreferrer"
      >
        {t.vendor}
        <ExternalLink size={12} aria-hidden />
      </a>
      {t.customized && <small className="text-secondary">自定义默认价</small>}
    </div>
  );
}

export function PriceLibrary({
  report,
  catalog,
  edit,
  person,
}: {
  report: Report;
  catalog: Catalog;
  edit: (e: Edit) => void;
  person: (id: string) => string;
}) {
  const library = report.library ?? [];
  const [view, setView] = useState("bindings");
  const [query, setQuery] = useState("");
  const [vendor, setVendor] = useState("");
  const [page, setPage] = useState(1);
  const [mode, setMode] = useState("standard");
  const book = view === "book",
    history = view === "history";
  const original = book && mode === "original";
  const actual = !book && mode === "actual";
  const logical = (id: string) => catalog.logical_models.find((m) => m.id === id)?.name ?? id;
  const rows: Row[] = book
    ? library.map((t) => ({
        id: t.id,
        name: t.model,
        detail: t.note || (t.customized ? "自定义默认价" : "官方标准价"),
        reference: t,
        rates: original ? t.original : t.rates,
        rule: original ? { ...(t.official_rule ?? t.rule), alternate: (t.official_rule ?? t.rule).original } : t.rule,
        multiplier: "1",
        revision: t.revision,
      }))
    : history
      ? report.prices.map((p) => ({
          id: p.binding_id + p.revision,
          name: logical(p.logical_model_id),
          detail: p.upstream_model_id + " · v" + p.revision,
          reference: p.reference,
          rates: p.rates,
          rule: p.rule,
          multiplier: p.multiplier ?? "1",
          price: p,
          revision: p.revision,
          operator: p.operator === "system" ? "自动匹配" : person(p.operator),
        }))
      : catalog.bindings.map((b) => {
          const last = report.prices.find((p) => p.binding_id === b.id);
          const price =
            last?.upstream_model_id === b.upstream_model_id && last.logical_model_id === b.logical_model_id
              ? last
              : undefined;
          const key = catalog.keys.find((k) => k.id === b.key_id);
          return {
            id: b.id,
            binding: b,
            price,
            name: logical(b.logical_model_id),
            detail: b.upstream_model_id + " · " + (key?.name ?? b.key_id),
            rates: price?.rates,
            rule: price?.rule,
            reference: price?.reference,
            multiplier: price?.multiplier ?? report.multipliers?.[b.id] ?? "1",
            revision: last?.revision ?? 0,
          };
        });
  const vendors = Array.from(new Set(rows.map((t) => t.reference?.vendor ?? (t.rates ? "手动设置" : "未定价"))));
  const filtered = rows.filter(
    (t) =>
      (!vendor || (t.reference?.vendor ?? (t.rates ? "手动设置" : "未定价")) === vendor) &&
      [t.name, t.detail, t.reference?.vendor, t.operator].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
  );
  const count = Math.ceil(filtered.length / 10),
    current = Math.min(page, count) || 1;
  const fx = library.find((t) => t.fx);
  const label = book ? "标准价格库" : history ? "价格历史" : "绑定价格";
  const choices = [
    { id: "bindings", label: "已接入", icon: Layers3 },
    { id: "book", label: "标准价格库", icon: Library },
    { id: "history", label: "价格历史", icon: History },
  ];
  function open(t: Tariff, reset = false) {
    edit({ kind: "template", name: t.vendor + " · " + t.model, current: t, reset });
  }
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          aria-label="价格视图"
          value={view}
          onValueChange={(v) => {
            setView(v);
            setPage(1);
            setVendor("");
            setQuery("");
            setMode("standard");
          }}
        >
          {choices.map(({ id, label, icon: Icon }) => (
            <SegmentedControlItem key={id} value={id} className="gap-1.5 max-sm:!px-2">
              <Icon size={15} aria-hidden className="max-sm:hidden" />
              {label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
        <ButtonGroup label="价格口径" joined>
          <Button aria-pressed={mode === "standard"} onClick={() => setMode("standard")}>
            {book ? "人民币" : "标准单价"}
          </Button>
          <Button aria-pressed={actual || original} onClick={() => setMode(book ? "original" : "actual")}>
            {book ? "官方原币" : "实际单价"}
          </Button>
        </ButtonGroup>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          aria-label="搜索标准价"
          className="min-w-0 flex-1 sm:max-w-72"
          placeholder={book ? "搜索厂商或模型 ID" : "搜索模型或密钥"}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(1);
          }}
        />
        <div className="w-32 sm:w-40">
          <SearchableSelect
            label="价格来源"
            value={vendor}
            options={[{ label: "全部来源", value: "" }, ...vendors.map((value) => ({ label: value, value }))]}
            onValueChange={(v) => {
              setVendor(v);
              setPage(1);
            }}
          />
        </div>
        <span className="ml-auto flex items-center gap-1 text-xs text-secondary">
          {book ? vendors.length + " 家 · " : ""}
          {filtered.length} 条 · {original ? "原币" : "元"} / 百万 Token
          <InfoTip label="关于分档和倍率">
            {book
              ? "选择官方原币可查看来源报价。修改默认价仅对新绑定生效。"
              : "实际单价等于标准单价乘以倍率。高峰为北京时间周一至周五 9–12 时和 14–18 时，DeepSeek 国内价另排除节假日。"}
          </InfoTip>
        </span>
      </div>
      <ConsoleTable
        label={label}
        rows={filtered.slice((current - 1) * 10, current * 10)}
        rowKey={(r) => r.id}
        empty={
          <EmptyState
            icon={<Tags size={22} />}
            title={query || vendor ? "没有匹配的价格" : "暂无" + label}
            description={query || vendor ? "换个关键词或清空筛选条件。" : "添加模型绑定后可在这里查看。"}
            action={
              query || vendor ? (
                <Button
                  size="sm"
                  onClick={() => {
                    setQuery("");
                    setVendor("");
                    setPage(1);
                  }}
                >
                  清空筛选
                </Button>
              ) : undefined
            }
          />
        }
        mobileDetails={(row) => (
          <div className="grid gap-3 pb-1">
            <div className="flex items-center justify-between gap-2 text-xs text-secondary">
              {priceSource(row)}
              <span>{book ? (original ? row.reference?.currency : "CNY") : "实际倍率 " + row.multiplier + "×"}</span>
            </div>
            {row.rates && <RateGrid rates={row.rates} rule={row.rule} factor={actual ? row.multiplier : "1"} />}
            {row.rule?.threshold && (
              <small className="text-secondary">长文本按输入超过 {row.rule.threshold.toLocaleString()} Token 计算</small>
            )}
          </div>
        )}
        columns={[
          { label: book ? "上游模型" : "模型 / 绑定", cell: (row) => <ModelCell row={row} /> },
          { label: "价格来源", cell: priceSource },
          {
            label: "计价档位",
            cell: (row) =>
              row.rule?.alternate ? (
                <div className="grid gap-1 text-[13px] text-secondary">
                  <span>{row.rule.schedule ? "高峰" : "≤ " + row.rule.threshold?.toLocaleString()}</span>
                  <small>{row.rule.schedule ? "空闲" : "> " + row.rule.threshold?.toLocaleString()}</small>
                </div>
              ) : (
                <span className="text-secondary">{row.rates ? "固定" : "—"}</span>
              ),
          },
          ...pairs(rateLabels).map(([key, label]) => ({
            label,
            headerClassName: "!text-right",
            cell: (row: Row) => {
              const amount = (rates: Rates) =>
                (original ? (row.reference?.currency === "USD" ? "$" : "¥") : "") +
                scaled(rates[key], actual ? row.multiplier : "1");
              return (
                <div className="grid gap-1 tabular-nums text-right">
                  <span>{row.rates ? amount(row.rates) : "—"}</span>
                  {row.rule?.alternate && <small className="text-secondary">{amount(row.rule.alternate)}</small>}
                </div>
              );
            },
          })),
          ...(book
            ? []
            : [
                {
                  label: "实际倍率",
                  cell: (row: Row) => (
                    <Badge variant={Number(row.multiplier) === 1 ? "neutral" : "info"}>{row.multiplier}×</Badge>
                  ),
                },
              ]),
        ]}
        actions={
          history
            ? undefined
            : (row) => {
                if (book && row.reference) {
                  const t = row.reference;
                  return (
                    <TableRowActions
                      label={t.model}
                      collapseAfter={1}
                      actions={[
                        { label: "改默认价", onSelect: () => open(t) },
                        ...(t.customized ? [{ label: "恢复官方价", onSelect: () => open(t, true) }] : []),
                      ]}
                    />
                  );
                }
                const binding = row.binding!;
                return (
                  <Button
                    leftIcon={row.price ? <Pencil size={13} /> : <SlidersHorizontal size={14} />}
                    variant={row.price ? "secondary" : "primary"}
                    size="sm"
                    onClick={() =>
                      edit({
                        kind: "price",
                        binding,
                        current: row.price,
                        name: row.name + " · " + row.detail,
                        library,
                        multiplier: row.multiplier,
                        revision: row.revision,
                      })
                    }
                  >
                    {row.price ? "修改价格" : "设置价格"}
                  </Button>
                );
              }
        }
      />
      {count > 1 && <Pagination label="价格分页" page={current} totalPages={count} onPageChange={setPage} />}
      {book && fx && (
        <div className="text-xs leading-5 text-secondary">
          核对日期 {fx.checked} · 美元按{" "}
          <a href={fx.fx_source} target="_blank" rel="noreferrer" className="text-inherit underline">
            {fx.fx_date} 中间价 {fx.fx}
          </a>{" "}
          换算。修改默认价只影响后续绑定。
        </div>
      )}
    </div>
  );
}
