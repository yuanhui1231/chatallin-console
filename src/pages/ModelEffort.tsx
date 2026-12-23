import { useState } from "react";
import { Choice } from "./RoutingFields";
import type { Catalog, Model } from "./routing-catalog";

export function effortOptions(data: Catalog, profile: string | undefined, ids: string[]) {
  if (!profile) return;
  if (profile !== "builtin-responses") return data.profile_efforts?.[profile];
  const presets = data.effort_presets;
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
  return (key: string, profile: string | undefined, ids: string[], model?: Model) => {
    const options = effortOptions(data, profile, ids);
    const cacheKey = JSON.stringify([key, profile, ids]);
    const saved = model?.default_effort ?? "auto";
    const selected = edits.get(cacheKey) ?? saved;
    const value = options?.values.includes(selected) ? selected : "auto";
    const current = value === "auto" ? options?.default : value;
    const summary = options ? label(current ?? "模型默认", options.values) : undefined;
    const changed = options && value !== saved ? value : undefined;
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
    ) : profile === "builtin-responses" && data.effort_presets && ids.some(Boolean) ? (
      <span className="text-xs text-secondary">暂未确认可选的思考强度，使用上游默认设置。</span>
    ) : null;
    return { control, summary, changed };
  };
}

export function LogicalModelEffort({ data, model }: { data: Catalog; model: Model }) {
  const select = useEffortSelection(data);
  const ids = data.bindings.filter((b) => b.logical_model_id === model.id).map((b) => b.upstream_model_id);
  return select(model.id, model.inference_profile ?? undefined, ids, model).control;
}
