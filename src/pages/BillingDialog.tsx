import { useState, type FormEvent } from "react";
import { api, ApiError } from "../api";
import { MultiplierInput, UnitPreview } from "./PriceLibrary";
import { SearchableSelect, Banner, Button, Checkbox, Dialog, DialogContent, Field, Input, Switch } from "../components/ui";
import { endpoint, limits, pairs, rateLabels, yuan, type Edit, type Rates } from "./billing";
import type { Catalog } from "./routing-catalog";

export function BillingDialog({
  edit,
  catalog,
  close,
  saved,
  onExpired,
}: {
  edit: Edit;
  catalog: Catalog;
  close: () => void;
  saved: () => void;
  onExpired: () => void;
}) {
  const [selected, setSelected] = useState("");
  const template = edit.kind === "price" ? edit.library.find((t) => t.id === selected) : undefined;
  const pricing = edit.kind === "price" || edit.kind === "template";
  const [draft, setDraft] = useState<Partial<Rates>>({});
  const [factor, setFactor] = useState(edit.kind === "price" ? edit.multiplier : "1");
  const tariff = pricing ? (template ?? edit.current) : undefined;
  const values = { ...tariff?.rates, ...draft };
  const edited = pairs(rateLabels).some(([k]) => values[k] !== tariff?.rates[k]);
  const policy = edit.kind === "policy" ? edit.account?.policy : undefined;
  const [models, setModels] = useState(policy?.models ?? []);
  const [debit, setDebit] = useState(!!policy?.debit);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState<{ payload: object; lines: string[] } | null>(() =>
    edit.kind === "switch"
      ? {
          payload: { enabled: edit.enabled, revision: edit.revision, operation: crypto.randomUUID() },
          lines: [
            edit.enabled
              ? "全局开启后，仅个人扣费已开启的账户会按绑定价格从余额扣款。未定价、余额不足或有待处理费用时，将拦截新调用。"
              : "关闭后暂停自动扣款和手动补扣，继续统计用量和执行额度限制。",
            "已开启个人扣费的账户数为 " + edit.count + "。历史调用不会自动补扣。",
          ],
        }
      : null,
  );
  const title =
    edit.kind === "switch"
      ? (edit.enabled ? "开启" : "关闭") + "全局扣费"
      : edit.kind === "template"
        ? edit.reset
          ? "恢复官方价"
          : "修改默认价"
        : edit.kind === "price"
          ? edit.current
            ? "修改价格"
            : "设置价格"
          : edit.kind === "policy"
            ? "编辑额度"
            : edit.kind === "adjust"
              ? "调整余额"
              : edit.action === "collect"
                ? "补扣余额"
                : "豁免费用";
  const target =
    "user" in edit
      ? edit.user.email + " · 余额 " + yuan(edit.account?.balance ?? "0")
      : "name" in edit
        ? edit.name
        : undefined;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    if (review) {
      setPending(true);
      try {
        await api(endpoint + "/" + edit.kind, { method: "POST", body: JSON.stringify(review.payload) });
        saved();
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) onExpired();
        else
          setError(
            e instanceof ApiError
              ? e.status === 422
                ? "参数无效，请核对金额、额度及精度。"
                : e.message
              : "未收到确认，请重试同一笔操作。",
          );
      } finally {
        setPending(false);
      }
      return;
    }
    const data = new FormData(event.currentTarget);
    const read = (k: string) => String(data.get(k) ?? "").trim();
    const payload: Record<string, unknown> = { operation: crypto.randomUUID() };
    const lines: string[] = [];
    if (edit.kind === "template") {
      const rates = edit.reset ? edit.current.rates : Object.fromEntries(pairs(rateLabels).map(([key]) => [key, read(key)]));
      Object.assign(payload, rates, { model: edit.current.id, reset: edit.reset, revision: edit.current.revision });
      lines.push(
        edit.reset ? "恢复为价格库的官方原价和分档规则。" : "新绑定使用自定义固定价，替代官方分档。",
        "已接入绑定与历史账单不变。",
      );
      if (!edit.reset) for (const [key, label] of pairs(rateLabels)) lines.push(label + " " + yuan(read(key)));
    } else if (edit.kind === "price") {
      const manual = edited;
      if (!manual && template) Object.assign(payload, { template: template.id, template_revision: template.revision });
      if (manual) payload.flat = true;
      Object.assign(payload, {
        multiplier: read("multiplier"),
        binding_id: edit.binding.id,
        binding_revision: edit.binding.revision,
        revision: edit.revision,
      });
      for (const [key] of pairs(rateLabels)) {
        payload[key] = read(key);
      }
      lines.push("实际倍率 " + read("multiplier") + "× · 仅影响新调用");
      if (manual) lines.push("手动价格为固定单价，不套用时段或长上下文分档。");
      else if (tariff?.rule?.alternate) lines.push("保留当前分档规则。");
    } else if (edit.kind === "policy") {
      Object.assign(payload, { user_id: edit.user.id, revision: edit.account?.policy_revision ?? 0, debit, models });
      for (const [key, label] of pairs(limits)) {
        const value = read(key);
        if (value && Number(value) <= 0) return setError(label + "必须大于零");
        if (value) payload[key] = key.endsWith("cost") ? value : Number(value);
        lines.push(label + " " + (value || "不限"));
      }
      lines.push(
        "允许模型 " + (models.map((id) => catalog.logical_models.find((m) => m.id === id)?.name ?? id).join("、") || "全部"),
        "个人扣费" + (debit ? "开启" : "关闭"),
      );
    } else if (edit.kind === "adjust" || edit.kind === "resolve") {
      const reason = read("reason");
      if (!reason) return setError("请填写操作原因");
      payload.reason = reason;
      if (edit.kind === "adjust") {
        const amount = read("amount");
        if (!Number(amount)) return setError("调整金额不能为零");
        Object.assign(payload, { user_id: edit.user.id, revision: edit.account?.revision ?? 0, amount });
        lines.push((amount.startsWith("-") ? "减少 " : "增加 ") + yuan(amount.replace(/^-/, "")));
      } else {
        Object.assign(payload, { attempt_id: edit.attempt.attempt_id, action: edit.action });
        lines.push(title + " " + yuan(edit.attempt.cost), "调用 " + edit.attempt.attempt_id);
      }
      lines.push("原因 " + reason);
    }
    setReview({ payload, lines });
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) close();
      }}
    >
      <DialogContent
        title={review && pricing ? "确认" + title : title}
        description={target}
        closeDisabled={pending}
        className="[overflow-wrap:anywhere]"
      >
        <form onSubmit={submit} className="mt-4 flex min-w-0 flex-col gap-4 text-sm">
          {review ? (
            <div className="grid gap-3">
              {edit.kind === "price" && (
                <UnitPreview rates={values} factor={factor} rule={edited ? undefined : tariff?.rule} />
              )}
              {review.lines.map((line) => (
                <div key={line}>{line}</div>
              ))}
            </div>
          ) : (
            <>
              {edit.kind === "template" && edit.reset && (
                <div>确认移除 {edit.current.model} 的自定义默认价，恢复官方价和分档规则？</div>
              )}
              {(edit.kind === "price" || (edit.kind === "template" && !edit.reset)) && (
                <>
                  {edit.kind === "price" && edit.library.length > 0 && (
                    <Field label="价格来源">
                      <SearchableSelect
                        label="从标准价格库选择"
                        searchPlaceholder="搜索模型或厂商"
                        options={[
                          {
                            value: "",
                            label: edit.current
                              ? (edit.current.reference?.vendor ?? "手动设置") + " · 当前绑定价格"
                              : "手动输入或从价格库选择",
                          },
                          ...edit.library.map((t) => ({
                            value: t.id,
                            label: t.vendor + " · " + t.model,
                            description: t.customized ? "自定义默认价" : t.note || t.currency,
                          })),
                        ]}
                        value={selected}
                        onValueChange={(v) => {
                          setSelected(v);
                          setDraft({});
                        }}
                      />
                    </Field>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[13px]">
                    <strong className="font-medium">
                      {tariff?.rule?.schedule && !edited ? "高峰标准单价" : "标准单价"}
                    </strong>
                    <span className="text-xs text-secondary">元 / 百万 Token · 最多 6 位小数</span>
                  </div>
                  <div key={selected} className="-mt-1 grid grid-cols-2 gap-3">
                    {pairs(rateLabels).map(([key, label]) => (
                      <Field label={label} key={key}>
                        <Input
                          required
                          name={key}
                          placeholder="0.00"
                          className="tabular-nums"
                          inputMode="decimal"
                          pattern="(0|[1-9][0-9]{0,4})([.][0-9]{1,6})?"
                          value={values[key] ?? ""}
                          onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                        />
                      </Field>
                    ))}
                  </div>
                </>
              )}
              {edit.kind === "template" && !edit.reset && (
                <small className="text-secondary">设为固定单价，仅供新绑定使用。</small>
              )}
              {edit.kind === "price" && (
                <>
                  <MultiplierInput value={factor} change={setFactor} />
                  <UnitPreview rates={values} factor={factor} rule={edited ? undefined : tariff?.rule} />
                  <small className="text-xs leading-5 text-secondary">
                    {edited ? "修改单价后按固定价计算，不再分档。" : "仅调整倍率会保留当前价格规则。"} 仅影响新调用。
                  </small>
                </>
              )}
              {edit.kind === "policy" && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    {pairs(limits).map(([key, label]) => (
                      <Field label={label} key={key}>
                        <Input
                          name={key}
                          placeholder="不限"
                          inputMode={key.endsWith("cost") ? "decimal" : "numeric"}
                          pattern={
                            key.endsWith("cost")
                              ? "(0|[1-9][0-9]{0,7})([.][0-9]{1,6})?"
                              : key === "concurrency"
                                ? "([1-9][0-9]{0,3}|10000)"
                                : "([1-9][0-9]{0,11}|1000000000000)"
                          }
                          defaultValue={policy?.[key]}
                        />
                      </Field>
                    ))}
                  </div>
                  <div>
                    允许模型 <span className="text-secondary">不选则允许全部，含新增模型</span>
                  </div>
                  <div className="grid max-h-40 gap-2 overflow-auto p-1">
                    {Array.from(new Set([...catalog.logical_models.map((m) => m.id), ...models])).map((id) => (
                      <label key={id} className="flex items-center gap-2">
                        <Checkbox
                          checked={models.includes(id)}
                          onCheckedChange={(v) => setModels(v ? [...models, id] : models.filter((m) => m !== id))}
                        />
                        {catalog.logical_models.find((m) => m.id === id)?.name ?? "已移除 · " + id}
                      </label>
                    ))}
                  </div>
                  <label className="flex items-center gap-2">
                    <Switch checked={debit} onCheckedChange={setDebit} />
                    个人扣费
                  </label>
                  <span className="text-secondary">
                    仅在全局扣费开启时生效。费用上限精确到 6 位小数，留空会取消相应限制。
                  </span>
                </>
              )}
              {edit.kind === "adjust" && (
                <Field label="调整金额（元）" hint="正数增加余额，负数减少余额，最多 10 位小数。">
                  <Input required name="amount" pattern="-?(0|[1-9][0-9]{0,7})([.][0-9]{1,10})?" />
                </Field>
              )}
              {edit.kind === "resolve" && (
                <div>
                  {title} {yuan(edit.attempt.cost)}
                </div>
              )}
              {(edit.kind === "adjust" || edit.kind === "resolve") && (
                <Field label="操作原因">
                  <Input required name="reason" maxLength={120} />
                </Field>
              )}
            </>
          )}
          {error && <Banner variant="danger">{error}</Banner>}
          <div className="flex justify-end gap-2">
            {pricing && review && !error && (
              <Button variant="ghost" className="mr-auto" disabled={pending} onClick={() => setReview(null)}>
                返回修改
              </Button>
            )}
            <Button variant="secondary" disabled={pending} onClick={close}>
              取消
            </Button>
            <Button variant="primary" loading={pending} type="submit">
              {review ? "确认提交" : "下一步"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
