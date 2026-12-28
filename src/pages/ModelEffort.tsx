import { useState } from "react";
import { Checkbox } from "../components/ui";
import { Choice } from "./RoutingFields";
import type { Catalog, Model } from "./routing-catalog";

export function effortOptions(data: Catalog, profile: string | undefined, ids: string[], work = false) {
  if (!profile) return;
  if (profile !== "builtin-responses") return data.profile_efforts?.[profile];
  const presets = work ? data.work_effort_presets ?? data.effort_presets : data.effort_presets;
  if (!presets || !ids.length) return;
  const sets = ids.map((raw) => {
    const id = raw.trim().toLowerCase().replace(/^openai\//, "").replace(/-(?:20\d\d-\d\d-\d\d|20\d{6})$/, "");
    return Object.hasOwn(presets, id) ? presets[id] : [];
  });
  const values = sets[0].filter((value) => sets.every((options) => options.includes(value)));
  if (values.length) return { values, default: values.includes("medium") ? "medium" : null };
}

function label(value: string, levels: string[]) {
  const short = levels.join(",") === "low,high,max";
  const labels: Record<string, string> = {
    none: "关闭", minimal: "最低", low: "轻度", medium: "中等",
    high: short ? "中等" : "高", xhigh: "极高", max: short ? "高" : "最高",
  };
  return labels[value] ?? value;
}

export function useEffortSelection(data: Catalog) {
  const [edits, setEdits] = useState(new Map<string, string>());
  const [ultraEdits, setUltra] = useState(new Map<string, boolean>());
  return (key: string, profile: string | undefined, ids: string[], model?: Model, work?: { streamingTools: boolean; ids?: string[] }) => {
    const options = effortOptions(data, profile, ids);
    const cacheKey = JSON.stringify([key, profile, ids]);
    const saved = model?.default_effort ?? "auto";
    const selected = edits.get(cacheKey) ?? saved;
    const value = options?.values.includes(selected) ? selected : "auto";
    const current = value === "auto" ? options?.default : value;
    const summary = options ? label(current ?? "模型默认", options.values) : undefined;
    const changed = options && value !== saved ? value : undefined;
    // Bindings share the logical model policy. Only edit it from the model
    // form, including each independent row in a batch of new models.
    const configurable = data.ultra_configurable === true && work !== undefined;
    const compatible = work?.streamingTools && profile && (data.profile_efforts?.[profile]?.ultra_compatible
      ?? effortOptions(data, profile, work.ids ?? ids, true)?.values.some((level) => !["none", "ultra", "persistent"].includes(level)));
    const savedUltra = model?.ultra_enabled === true;
    const enabled = configurable && (compatible || savedUltra) && (ultraEdits.get(cacheKey) ?? savedUltra);
    const ultra = configurable && enabled !== savedUltra ? Boolean(enabled) : undefined;
    const control = options ? (
      <div className="grid gap-1">
        <Choice key={cacheKey} name={"effort-" + cacheKey} label="默认思考强度" value={value}
          onValueChange={(next) => setEdits((old) => new Map(old).set(cacheKey, next))}
          options={[
            { id: "auto", name: options.default ? "自动 · " + label(options.default, options.values) : "模型默认" },
            ...options.values.map((id) => ({ id, name: label(id, options.values) })),
          ]}
        />
        <span className="text-xs leading-5 text-secondary">
          {model && "同一逻辑模型的所有绑定共用此设置。"}工作台可临时调整，强度越高通常耗时越长。
        </span>
        {model && changed && <input type="hidden" name="default_effort" value={changed} />}
      </div>
    ) : profile === "builtin-responses" && (data.effort_presets || data.work_effort_presets) && ids.some(Boolean) ? (
      <span className="text-xs text-secondary">
        {configurable && compatible
          ? "普通 Chat 使用上游默认设置。启用 Ultra 后，桌面端和网页 Work 可选择推理强度。"
          : "暂未确认可选的思考强度，使用上游默认设置。"}
      </span>
    ) : null;
    const policy = configurable && (
      <div className="grid gap-1">
        <label className="inline-flex items-center gap-2 text-[13px]">
          <Checkbox disabled={!compatible && !savedUltra} checked={Boolean(enabled)}
            onCheckedChange={(next) => setUltra((old) => new Map(old).set(cacheKey, next === true))} />
          启用 Ultra
        </label>
        <span className="text-xs leading-5 text-secondary">
          {compatible
            ? "允许桌面端和网页 Work 按需委派子任务，可能增加用量。普通 Chat 不受影响。"
            : "需要可用的思考强度，以及同时支持流式和工具调用的绑定。"}
        </span>
        {model && ultra !== undefined && <input type="hidden" name="ultra_enabled" value={String(ultra)} />}
      </div>
    );
    return { control: <>{control}{policy}</>, summary, changed, ultra };
  };
}

export function LogicalModelEffort({ data, model }: { data: Catalog; model: Model }) {
  const select = useEffortSelection(data);
  const bindings = data.bindings.filter((b) => b.logical_model_id === model.id);
  const providers = new Set(data.providers.filter((p) => p.enabled).map((p) => p.id));
  const keys = new Set(data.keys.filter((k) => k.enabled && providers.has(k.provider_id)).map((k) => k.id));
  const active = bindings.filter((b) => b.enabled && keys.has(b.key_id));
  const targets = active.length ? active : bindings;
  return select(model.id, model.inference_profile ?? undefined, bindings.map((b) => b.upstream_model_id), model, {
    ids: targets.map((b) => b.upstream_model_id),
    streamingTools: targets.some((b) => b.capabilities.includes("streaming") && b.capabilities.includes("tools")),
  }).control;
}
