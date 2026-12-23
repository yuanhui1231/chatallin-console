import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api";
import { Button, Checkbox } from "../components/ui";
import { keyProtocol, type Catalog, type InferenceProfile } from "./routing-catalog";
import { modelCapabilities, otherModality, type Capability } from "./model-capabilities";

const checks = {
  streaming: "流式", tools: "工具与并行调用", single: "单个工具调用", image: "内嵌图片",
  json_mode: "JSON 模式", json_schema: "原生 JSON Schema", web_search: "原生联网搜索",
};
type Check = keyof typeof checks;
type Outcome = { at: number; code: string; passed: Capability[] };
type Results = Partial<Record<Check, Outcome>>;
type Target = { id: string; profile?: InferenceProfile };
type Plan = { scope: string; id: string; profile?: string; steps: Check[] };
const errors: Record<string, string> = {
  auth: "密钥认证失败", denied: "上游拒绝访问", missing: "模型或接口不存在", limited: "上游限流",
  quota: "上游额度不足", rejected: "请求被拒绝", not_stream: "未返回流式数据", upstream: "上游异常",
  network: "连接失败", timeout: "请求超时", invalid: "响应异常或不完整", mismatch: "返回内容不符合要求",
  busy: "密钥繁忙或已变更，请刷新后重试", failed: "检测请求失败",
};
const stopCodes = new Set(["auth", "quota", "limited", "busy", "failed", "network", "timeout"]);

function summarize(results: Results, applied: boolean, generation: number) {
  const rows = Object.values(results);
  const passed = Array.from(new Set(rows.flatMap((r) => r.passed)));
  const tested: Capability[] = [];
  const problems = new Set<string>();
  for (const name of Object.keys(results) as Check[]) {
    const r = results[name]!;
    if (name === "tools") tested.push("tools", "parallel_tools");
    else if (name !== "single") tested.push(name);
    if (name === "json_schema" || name === "json_mode") tested.push("structured_streaming");
    if (r.code !== "ok" && !(name === "tools" && passed.includes("tools"))) problems.add(errors[r.code] ?? "未通过");
  }
  const verified = passed.includes("streaming");
  return { passed, tested: Array.from(new Set(tested)), at: Math.max(0, ...rows.map((r) => r.at)),
    problem: [...problems].join("、"), apply: applied && verified, generation };
}
export type ProbeReport = ReturnType<typeof summarize>;

export function useCapabilityProbes(data: Catalog, keyId: string, targets: Target[], editing: boolean, paused = false) {
  const key = data.keys.find((k) => k.id === keyId);
  const revision = key?.revision;
  const supported = !!(data.capability_probes && key);
  const [auto, setAuto] = useState(!editing);
  const [online, setOnline] = useState(false);
  const [run, setRun] = useState({ version: 0, selection: "" });
  const [progress, setProgress] = useState("");
  const [reports, setReports] = useState(new Map<string, ProbeReport>());
  const partial = useRef(new Map<string, { id: string; results: Results }>());
  const scopeFor = (id: string, profile?: InferenceProfile) => JSON.stringify([keyId, revision, id.trim(), profile?.id]);
  const wire = keyProtocol(data, keyId);
  const plans: Plan[] = [];
  let canSearch = false;
  if (supported) for (const { id, profile } of targets) {
    if (!id.trim() || otherModality(id)) continue;
    const { allowed } = modelCapabilities(data, keyId, id, profile);
    const steps: Check[] = ["streaming"];
    if (allowed.includes("tools")) steps.push("tools", "single");
    if (allowed.includes("image")) steps.push("image");
    if (wire?.uses_profiles !== false) steps.push("json_mode", "json_schema");
    if (allowed.includes("web_search")) {
      canSearch = true;
      if (online) steps.push("web_search");
    }
    plans.push({ id: id.trim(), scope: scopeFor(id, profile), profile: profile?.id, steps });
  }
  // A one-off retest must never follow the user to another model or Key.
  const selection = JSON.stringify(plans);
  const live = auto || run.selection === selection;
  const pending = live && plans.some((plan) => !reports.has(plan.scope));
  const [halted, setHalted] = useState("");
  const blocked = halted === selection;
  const version = run.version;
  useEffect(() => {
    const queue: Plan[] = JSON.parse(selection);
    if (!queue.length || paused || blocked || (!live && !editing)) return;
    const controller = new AbortController();
    const { signal } = controller;
    const save = (scope: string, results: Results, apply: boolean) => {
      if (!signal.aborted) setReports((prev) => new Map(prev).set(scope, summarize(results, apply, version)));
    };
    const timer = window.setTimeout(async () => {
      for (const [index, plan] of queue.entries()) {
        if (signal.aborted || reports.has(plan.scope)) continue;
        const session = partial.current.get(plan.scope) ?? {
          id: Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join(""),
          results: {} as Results,
        };
        const request = <T,>(check: string) => api<T>("/model-routing/keys/" + encodeURIComponent(keyId) + "/capabilities", {
          method: "POST", signal, body: JSON.stringify({ revision, upstream_model_id: plan.id, inference_profile: plan.profile, check, run_id: live ? session.id : undefined }),
        });
        if (!live) {
          try { save(plan.scope, (await request<{ results: Results }>("history")).results, false); }
          catch { save(plan.scope, { streaming: { passed: [], at: 0, code: "failed" } }, false); }
          continue;
        }
        const { results } = session;
        partial.current.set(plan.scope, session);
        for (const step of plan.steps) {
          if (signal.aborted) return;
          if (step === "single" && results.tools?.passed.includes("tools")) continue;
          if (results[step]) continue;
          setProgress(`实测 ${index + 1}/${queue.length} · ${plan.id} · ${checks[step]}`);
          let outcome: Outcome;
          try { outcome = await request<Outcome>(step); }
          catch (e) { outcome = { at: 0, passed: [], code: e instanceof ApiError && e.status === 409 ? "busy" : "failed" }; }
          if (signal.aborted) return;
          results[step] = outcome;
          if (stopCodes.has(outcome.code)) {
            save(plan.scope, results, false);
            setHalted(selection);
            setProgress("");
            return;
          }
          if (step === "streaming" && !outcome.passed.includes("streaming")) break;
        }
        save(plan.scope, results, true);
      }
      if (!signal.aborted) setProgress("");
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
    // Reports are outputs. Restarting on intermediate results would repeat paid requests.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyId, revision, selection, paused, live, editing, version, blocked]);

  function start() {
    partial.current.clear();
    setReports(new Map());
    setHalted("");
    setRun({ version: version + 1, selection });
  }
  function stop() {
    setAuto(false);
    setRun({ version, selection: "" });
    setProgress("");
  }
  const testing = pending && !blocked;
  const total = plans.reduce((sum, plan) => sum + plan.steps.length, 0);
  const controls = supported && (
    <div className="grid min-w-0 gap-1.5 text-xs text-secondary">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {!editing && <label className="inline-flex items-center gap-2 text-[13px]">
          <Checkbox checked={auto} onCheckedChange={(value) => value ? setAuto(true) : stop()} />选好模型后自动实测
        </label>}
        {canSearch && <label className="inline-flex items-center gap-2">
          <Checkbox disabled={testing} checked={online} onCheckedChange={(value) => setOnline(value === true)} />含原生联网搜索
        </label>}
        {plans.length > 0 && <Button type="button" size="xs" variant="ghost" className="ml-auto" onClick={testing ? stop : start}>
          {testing ? "停止实测" : editing || reports.size ? "重新实测并应用" : "实测并应用"}
        </Button>}
      </div>
      <span>{plans.length > 1 ? "整批" : "每个模型"}最多 {total || 6} 次短请求，可能产生费用。仅发送测试样例，{online && canSearch ? "含联网搜索，可能另收费。" : "不测试原生联网搜索。"}</span>
      {testing && <span role="status" className="break-all">{paused ? "完成选择后开始实测" : progress || "准备实测…"}</span>}
      {blocked && <span role="status" className="text-warning">实测已中止，未完成的模型保留原设置或推荐值。</span>}
      {!plans.length && targets.some((t) => t.id.trim()) && <span>可能是非聊天模型，已跳过实测。</span>}
    </div>
  );
  return { controls, pending: testing, get: (id: string, profile?: InferenceProfile) => reports.get(scopeFor(id, profile)) };
}
