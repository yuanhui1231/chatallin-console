import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button, Checkbox } from "../components/ui";
import { advancedCapabilities, modelCapabilities, recommendedAdvanced, type Capability } from "./model-capabilities";
import type { ProbeReport } from "./CapabilityProbe";
import type { useEffortSelection } from "./ModelEffort";
import { keyProtocol, type Catalog, type Binding, type InferenceProfile } from "./routing-catalog";

const labels = {
  parallel_tools: "并行工具", json_mode: "JSON 模式", json_schema: "原生 JSON Schema", structured_streaming: "结构化流式",
  streaming: "流式", tools: "工具调用", image: "内嵌图片", web_search: "模型原生联网搜索",
};

export function useCapabilitySelection(data: Catalog, keyId: string, binding?: Binding) {
  const [edits, setEdits] = useState(new Map<string, Capability[]>());
  return (id: string, profile?: InferenceProfile, report?: ProbeReport) => {
    const key = JSON.stringify([keyId, id.trim(), profile?.id, report?.apply ? report.generation : null]);
    const { allowed, defaults, reason, unknown } = modelCapabilities(data, keyId, id, profile);
    const wire = keyProtocol(data, keyId);
    const advanced = advancedCapabilities.filter((flag) => flag === "parallel_tools" ? allowed.includes("tools") : wire?.uses_profiles !== false);
    const available = [...allowed, ...advanced];
    const manual = edits.get(key);
    const original = binding && id.trim() === binding.upstream_model_id ? binding.capabilities : undefined;
    const measured = report?.passed.includes("streaming")
      ? available.filter((f) => report.passed.includes(f) ||
        (!report.tested.includes(f) && original?.includes(f) &&
          (f !== "web_search" || (report.tested.includes("tools") ? report.passed.includes("tools") : original.includes("tools")))))
      : undefined;
    const applied = report?.apply ? measured : undefined;
    const initial = manual ?? applied ?? original;
    const recommendations = recommendedAdvanced(data, keyId, id, profile);
    const eligible = (f: Capability, base: readonly Capability[]) =>
      recommendations.includes(f) && (f !== "parallel_tools" || base.includes("tools")) && (f !== "structured_streaming" || base.includes("streaming"));
    const flags = initial ? available.filter((f) => initial.includes(f)) : [...defaults, ...advanced.filter((f) => eligible(f, defaults))];
    const missing = advanced.filter((f) => !report?.tested.includes(f) && eligible(f, flags) && !flags.includes(f));
    function update(value?: Capability[]) {
      setEdits((current) => {
        const next = new Map(current);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      });
    }
    return { flags, report, measured, original, allowed, available, advanced, missing, reason: applied ? "已按实测勾选" : original ? "已保存的能力" : reason, editing: !!original, unknown, manual: !!manual, update };
  };
}

type Selection = ReturnType<ReturnType<typeof useCapabilitySelection>>;

export function CapabilityHint({ tools, image, search }: { tools: boolean; image: boolean; search?: boolean }) {
  return (
    <span className="text-xs leading-5 text-secondary">
      {tools
        ? "开启流式就能在聊天里写代码、分析报错。要在工作模式下读写文件、运行命令，还需开启工具调用。"
        : "此协议仅支持聊天，请保持流式输出。"}
      {image && "内嵌图片可让模型看懂截图。"}
      {search && <span className="block">原生联网搜索需要上游支持，并同时开启流式和工具调用。</span>}
    </span>
  );
}

export function ModelCapabilities({ selection, batchId, named, effort, testing }: {
  testing?: boolean;
  selection: Selection; batchId?: string; named?: boolean; effort: ReturnType<ReturnType<typeof useEffortSelection>>;
}) {
  const { allowed, advanced, available, flags, manual, reason, update } = selection;
  const { report, measured, original } = selection;
  const unconfirmed = report?.tested.filter((flag) => !report.passed.includes(flag));
  const skipped = report && available.filter((flag) => !report.tested.includes(flag));
  const differs = (list: readonly string[]) => available.some((f) => flags.includes(f) !== list.includes(f));
  const streaming = flags.includes("streaming");
  const selectedCount = advanced.filter((flag) => flags.includes(flag)).length;
  const controls = (
    <div className="grid min-w-0 gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-secondary">
        <span className="mr-auto">{manual ? "已手动调整" : reason}</span>
        {manual && !measured && <Button disabled={testing} size="xs" variant="ghost" onClick={() => update()}>{selection.editing ? "还原已保存设置" : "恢复自动匹配"}</Button>}
        {measured && differs(measured) && <Button disabled={testing} size="xs" variant="ghost" onClick={() => update(measured)}>应用实测结果</Button>}
        {measured && original && differs(original) && <Button disabled={testing} size="xs" variant="ghost" onClick={() => update(available.filter((f) => original.includes(f)))}>还原已保存设置</Button>}
      </div>
      {report && (
        <div className="text-xs leading-5 text-secondary">
          {report.at > 0 ? <>
            <div>上次实测 {new Date(report.at * 1000).toLocaleString("zh-CN")}</div>
            {report.passed.length > 0 && <div>已通过 · {report.passed.map((f) => labels[f]).join("、")}</div>}
            {!!unconfirmed?.length && <div>未确认 · {unconfirmed.map((f) => labels[f]).join("、")}</div>}
            {!!skipped?.length && <div>未测试 · {skipped.map((f) => labels[f]).join("、")}</div>}
          </> : !report.problem && <span>暂无实测记录</span>}
          {report.problem && <div className="text-warning">{report.problem}{!report.apply && "，未自动更改"}</div>}
        </div>
      )}
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {allowed.map((flag) => (
          <label key={flag} className="inline-flex items-center gap-2 text-[13px]">
            <Checkbox disabled={testing} name={named ? flag : undefined} checked={flags.includes(flag)}
              onCheckedChange={(checked) => update(available.filter((f) => {
                if (flag === "tools" && !checked && f === "parallel_tools") return false;
                if (flag === "streaming" && !checked && f === "structured_streaming") return false;
                if (flag === "web_search" && checked && (f === "tools" || f === "streaming")) return true;
                if ((flag === "tools" || flag === "streaming") && !checked && f === "web_search") return false;
                return f === flag ? checked === true : flags.includes(f);
              }))} />
            {labels[flag]}
          </label>
        ))}
      </div>
      <CapabilityHint tools={allowed.includes("tools")} image={allowed.includes("image")} search={allowed.includes("web_search")} />
      {effort.control}
      {advanced.length > 0 && (
        <details className="min-w-0 text-xs">
          <summary className="cursor-pointer py-1 text-secondary">
            高级能力{selectedCount > 0 && (" · 已开 " + selectedCount + " 项")}
          </summary>
          {selection.missing.length > 0 && (
            <div className="flex items-center gap-2 text-secondary">
              <span className="mr-auto">推荐开启{selection.missing.map((flag) => labels[flag]).join("、")}</span>
              <Button disabled={testing} size="xs" variant="ghost" onClick={() => update([...flags, ...selection.missing])}>应用推荐</Button>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 py-2">
            {advanced.map((flag) => (
              <label key={flag} className="flex items-center gap-2 text-[13px]">
                <Checkbox disabled={testing} name={named ? flag : undefined} checked={flags.includes(flag)}
                  onCheckedChange={(checked) => update(available.filter((f) => {
                    if (flag === "parallel_tools" && checked && f === "tools") return true;
                    if (flag === "structured_streaming" && checked && f === "streaming") return true;
                    return f === flag ? checked === true : flags.includes(f);
                  }))} />
                {labels[flag]}
              </label>
            ))}
          </div>
          <p className="m-0 leading-5 text-secondary">
            并行工具允许一次请求多个函数。
            {advanced.includes("json_mode") && "JSON 模式只要求有效 JSON。原生 JSON Schema 还能约束字段，搭配结构化流式可逐步返回。仅在应用请求时生效。"}
          </p>
        </details>
      )}
      {!streaming && <span className="text-xs text-warning">未开启流式，工作台无法使用此绑定聊天。</span>}
    </div>
  );
  if (!batchId) return controls;
  return (
    <details className="group min-w-0">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-1 py-1 text-xs text-secondary">
        <span className="sr-only">{batchId} 的能力</span>
        <span className={!streaming ? "text-warning" : ""}>
          {!streaming ? "未开流式" : manual ? "手动" : report?.apply ? "实测通过 " + report.passed.length + " 项" : report?.problem ? "实测未完成" : selection.unknown ? "能力待确认" : "自动"}
        </span>
        {allowed.some((flag) => flags.includes(flag)) && <span>· {allowed.filter((flag) => flags.includes(flag)).map((flag) => labels[flag]).join(" · ")}</span>}
        {selectedCount > 0 && <span>· 高级 {selectedCount}/{advanced.length}</span>}
        {effort.summary && <span>· 思考 {effort.summary}</span>}
        {effort.ultra && <span>· Ultra</span>}
        <ChevronDown size={13} className="group-open:rotate-180" aria-hidden />
      </summary>
      <div className="rounded-lg bg-secondary-fill p-2">{controls}</div>
    </details>
  );
}
