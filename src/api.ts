export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (typeof init.body === "string" && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (!["GET", "HEAD", "OPTIONS"].includes((init.method || "GET").toUpperCase())) {
    const token = document.cookie.split(";").map((item) => item.trim()).find((item) => item.startsWith("csrf_token="))?.slice(11);
    if (token) headers.set("X-CSRF-Token", decodeURIComponent(token));
  }
  const response = await fetch(`/api${path}`, { ...init, headers, credentials: "include" });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail = body?.detail;
    throw new ApiError(response.status, typeof detail === "string" ? detail : detail?.message || `请求失败（${response.status}）`);
  }
  return response.json() as Promise<T>;
}

export interface User { id: string; email: string; system_role: string; disabled?: boolean; oauth_provider?: string | null; needs_setup?: boolean; created_at?: string | null }
export interface Provider { id: string; display_name: string; custom_endpoint: boolean; requires_api_key: boolean }
export interface Model {
  name: string; display_name: string; model: string; source: "config" | "managed"; enabled: boolean;
  provider?: string; base_url?: string | null; has_api_key?: boolean; revision?: string; conflict?: boolean;
  supports_vision?: boolean | null; supports_audio?: boolean | null; reasoning?: unknown; context_window?: number | null;
  max_tokens?: number | null; pricing?: unknown;
}
export interface Stats { total_runs: number; active_runs: number; failed_runs: number; total_threads: number; total_tokens: number; total_cost: number | null; currency: string | null }
export interface CostCoverage {
  known_cost?: number | null;
  priced_tokens?: number;
  priced_calls?: number;
  unpriced_calls?: number;
  cache_read_tokens?: number;
  cache_read_calls?: number;
  cache_unknown_calls?: number;
  cache_savings?: number | null;
  unpriced_cache_tokens?: number;
}
export interface Day extends CostCoverage { date: string; total_tokens: number; input_tokens: number; output_tokens: number; runs: number; cost: number | null }
export interface Usage extends CostCoverage { total_input_tokens?: number; days: Day[]; by_model: Record<string, CostCoverage & { tokens: number; input_tokens: number; cache_read_tokens: number; runs: number; cost: number | null }>; total_tokens: number; total_runs: number; total_cost: number | null; currency: string | null }
export interface Run extends CostCoverage { run_id: string; thread_title: string | null; model_name: string | null; status: string; created_at: string | null; total_tokens: number; cost: number | null; cost_basis: string }

export function modelPayload(model: Model | undefined, draft: { provider: string; model: string; display_name: string; api_key: string; base_url: string; enabled: boolean }) {
  const sameConnection = model?.provider === draft.provider && (draft.provider !== "openai-compatible" || model.base_url === draft.base_url);
  const config = {
    name: model?.name || "", provider: draft.provider, model: draft.model.trim(), display_name: draft.display_name.trim(), enabled: draft.enabled,
    ...(draft.provider === "openai-compatible" ? { base_url: draft.base_url.trim() } : {}),
    ...(draft.api_key ? { api_key: draft.api_key } : {}),
    ...(model ? { supports_vision: model.supports_vision ?? null, supports_audio: model.supports_audio ?? null, reasoning: model.reasoning ?? null, context_window: model.context_window ?? null, max_tokens: model.max_tokens ?? null } : {}),
  };
  return { config, expected_revision: model?.revision ?? null, sameConnection };
}

export function money(value: number | null | undefined, currency: string | null | undefined) {
  if (value == null || !currency) return "未知";
  try { return new Intl.NumberFormat("zh-CN", { style: "currency", currency, maximumFractionDigits: value > 0 && value < 0.0001 ? 10 : 4 }).format(value); } catch { return `${value} ${currency}`; }
}
