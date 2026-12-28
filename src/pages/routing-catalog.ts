import { api, ApiError } from "../api";

type RecordBase = { id: string; revision: number; enabled: boolean };
export type ProviderProtocol = {
  id: string;
  name: string;
  discovery: boolean;
  uses_profiles: boolean;
  supports_vision: boolean;
  supports_output_limit?: boolean;
  supports_tools?: boolean;
  hint: string;
  secret_label: string;
  operator_only: boolean;
  operation_paths?: string[];
};
export type ProviderPreset = { name: string; protocol: string; base_url: string; description?: string };

export type Provider = RecordBase & {
  name: string;
  protocol: string;
  key_count: number;
  base_url?: string | null;
  endpoint_profile: string | null;
  configured: boolean;
};
export type Key = RecordBase & {
  provider_id: string;
  name: string;
  masked_secret: string;
  credential_rejected?: boolean;
  endpoint_profile: string | null;
  max_concurrency: number;
  active_attempts: number;
  unknown_attempts: number;
  binding_count: number;
  priority: number;
  weight: number;
  quota_group_id: string | null;
  cooldown_until_epoch: number | null;
  created_at: string | null;
  last_used_at: string | null;
};
export type Model = RecordBase & {
  name: string;
  published: boolean;
  legacy_name?: string | null;
  public_name?: string | null;
  protocol?: string;
  inference_profile?: string | null;
  default_effort?: string;
  ultra_enabled?: boolean;
  default_binding_id?: string | null;
};
export type InferenceProfile = { id: string; protocol: string; context_window: number | null; max_tokens: number | null; supports_vision: boolean };

export function modelId(row: Model) {
  return row.public_name || row.legacy_name || `routing:${row.id}`;
}

const protocolLabels: Record<string, string> = {
  "openai-chat-completions": "Chat Completions",
  "deepseek-chat": "DeepSeek Chat",
  "openai-responses": "Responses",
  "openai-compatible": "OpenAI 兼容",
  "per-binding": "按绑定选择",
};
export function protocolName(protocol = "openai-chat-completions", data?: Catalog) {
  return data?.provider_protocols?.find((entry) => entry.id === protocol)?.name ?? protocolLabels[protocol] ?? protocol;
}

export function keyProtocol(data: Catalog, keyId?: string) {
  const providerId = data.keys.find((k) => k.id === keyId)?.provider_id;
  const protocol = data.providers.find((p) => p.id === providerId)?.protocol;
  return data.provider_protocols?.find((p) => p.id === protocol);
}

export function requiresRouting() {
  return document.querySelector<HTMLMetaElement>('meta[name="chatallin-model-source"]')?.content === "routing";
}
export type ContextBudget = { window_tokens: number; overhead_tokens: number };
export type Binding = RecordBase & {
  protocol?: string;
  key_id: string;
  logical_model_id: string;
  upstream_model_id: string;
  display_name: string;
  validation_state: string;
  capabilities: string[];
  output_ceiling?: number | null;
  context_budget?: ContextBudget | null;
  priority?: number;
  weight?: number;
  parameters: { temperature?: number; max_tokens?: number };
};
export type ModelDisplay = { revision: string; default_model_id: string | null };
export type DisplayDraft = ModelDisplay & { model_ids: string[] };

export type Catalog = {
  pricing_available?: boolean;
  console_settings?: { period:number; page_size:number; notice:string; revision:number };
  model_display?: ModelDisplay;
  provider_protocols?: ProviderProtocol[];
  provider_presets?: ProviderPreset[];
  providers: Provider[];
  keys: Key[];
  logical_models: Model[];
  bindings: Binding[];
  inference_profiles?: InferenceProfile[];
  capability_probes?: boolean;
  responses_output_options?: boolean;
  ultra_configurable?: boolean;
  effort_presets?: Record<string, string[]>;
  work_effort_presets?: Record<string, string[]>;
  profile_efforts?: Record<string, { values: string[]; default: string | null; ultra_compatible?: boolean }>;
};

// Only an absent extension selects the standalone managed-models interface.
// Permission, transport and server errors must not look like an empty directory.
export async function dashboardCatalog(): Promise<Catalog | null> {
  try {
    const data = await api<Catalog>("/model-routing/catalog", { cache: "no-store" });
    if (![data?.providers, data?.keys, data?.logical_models, data?.bindings].every(Array.isArray)) {
      throw new Error("路由目录格式异常");
    }
    return data;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      if (requiresRouting()) throw new Error("无法读取统一模型目录，请检查 Gateway 的模型路由扩展。");
      return null;
    }
    throw error;
  }
}

// Busy slots and cooldowns don't change which models belong in the
// workbench. Gateway still checks permissions and Work capabilities per user.
export function displayCandidates(data: Catalog) {
  const providers = new Map(data.providers.map((row) => [row.id, row]));
  const enabledKeys = new Set(data.keys.filter((key) => {
    const provider = providers.get(key.provider_id);
    return key.enabled && provider?.enabled && (key.endpoint_profile || provider.configured);
  }).map((key) => key.id));
  const budgeted = new Set(data.bindings.filter((row) => row.context_budget).map((row) => row.logical_model_id));
  const streaming = new Set(data.bindings.filter((row) =>
    row.enabled && enabledKeys.has(row.key_id) && row.capabilities.includes("streaming")
      && (!budgeted.has(row.logical_model_id) || row.context_budget),
  ).map((row) => row.logical_model_id));
  return new Set(data.logical_models.filter((row) => row.enabled && row.published && streaming.has(row.id)).map((row) => row.id));
}

export function readyKeys(data: Catalog, id: string) {
  const bindings = data.bindings.filter((row) => row.logical_model_id === id);
  const needsBudget = bindings.some((row) => row.context_budget != null);
  const ids = new Set(
    bindings
      .filter((row) => row.enabled && row.validation_state !== "access_denied" && (!needsBudget || row.context_budget != null))
      .map((row) => row.key_id),
  );
  return data.keys.filter(
    (key) =>
      ids.has(key.id) &&
      key.enabled &&
      !key.credential_rejected &&
      data.providers.some((p) => p.id === key.provider_id && p.enabled) &&
      key.active_attempts < key.max_concurrency &&
      (key.cooldown_until_epoch ?? 0) * 1000 <= Date.now(),
  );
}
