import { directDeepSeekResponses, matchingBinding, openCodeSavant } from "./model-protocol";
import { keyProtocol, type Catalog, type InferenceProfile } from "./routing-catalog";

const standardCapabilities = ["streaming", "tools", "image"] as const;
export const basicCapabilities = [...standardCapabilities, "web_search"] as const;
export const advancedCapabilities = ["parallel_tools", "json_mode", "json_schema", "structured_streaming"] as const;
export type Capability = typeof basicCapabilities[number] | typeof advancedCapabilities[number];

// A catalog can include audio, embedding and image endpoints. Keep these out
// of bulk selection by default, without hiding an operator's custom aliases.
export function otherModality(id: string) {
  return /(?:^|[-/_.])(embeddings?|rerank(?:er)?|moderation|whisper|tts|transcribe|realtime|audio|image|dall-e|sora|video)(?:[-/_.]|$)/i.test(id)
    || /^gpt-3\.5-turbo-instruct(?:-|$)/i.test(id);
}

// Local suggestions for the creation form only. Match explicit model IDs
// and their dated snapshots, never arbitrary prefixes or future versions.
// https://developers.openai.com/api/docs/models/
const gpt4Structured = new Set(["gpt-4o", "gpt-4o-mini", "gpt-4.1", "gpt-4.1-mini", "gpt-4.1-nano"]);
const gpt5Structured = new Set([
  "gpt-5", "gpt-5-mini", "gpt-5-nano", "gpt-5-pro", "gpt-5.1", "gpt-5.2",
  "gpt-5.4", "gpt-5.4-mini", "gpt-5.4-nano", "gpt-5.5", "gpt-5.6", "gpt-5.6-sol", "gpt-5.6-terra", "gpt-5.6-luna",
  "gpt-5-codex", "gpt-5.1-codex", "gpt-5.1-codex-max", "gpt-5.1-codex-mini", "gpt-5.2-codex", "gpt-5.3-codex",
]);
const gemini = new Set([
  "gemini-2.5-flash", "gemini-2.5-pro", "gemini-3-pro-preview", "gemini-3-flash-preview",
  "gemini-3.1-pro-preview", "gemini-3.1-flash-lite", "gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-3.6-flash",
]);
const qwenStructured = new Set(["qwen4-max", "qwen3.7-plus", "qwen3.7-max", "qwen3.7-flash", "qwen3.8-max", "qwen3.8-flash"]);
const multimodal = new Set([
  ...gpt4Structured, ...gpt5Structured, ...gemini, "qwen4-max", "gpt-4-turbo", "gpt-5.2-pro", "gpt-5.4-pro",
  "gpt-5-chat-latest", "gpt-5.1-chat-latest", "gpt-5.2-chat-latest", "gpt-5.3-chat-latest",
  "o1", "o3", "o4-mini",
  // https://api-docs.deepseek.com/guides/vision/
  "deepseek-flash", "deepseek-v4-flash-vision-exp", "deepseek-v4.1-flash",
]);

// Recommend tools on Responses. Terra requires it and Luna has restrictions
// on function calling in Chat Completions.
const gpt6 = new Set(["gpt-6-astra", "gpt-6-sol", "gpt-6.1-sol", "gpt-6.3-astra", "gpt-6.2-astra", "gpt-6.2-sol", "gpt-6.1-terra", "gpt-6-luna"]);

function normalizedId(model: string) {
  return model.trim().toLowerCase()
    .replace(/^(?:openai|anthropic|google|models|deepseek)\//, "")
    .replace(/-(?:20\d\d-\d\d-\d\d|20\d{6})$/, "");
}

function suggestedFlags(id: string): readonly Capability[] | undefined {
  if (gpt6.has(id)) return standardCapabilities;
  // https://platform.claude.com/docs/en/models/overview
  if (multimodal.has(id) || /^claude-(?:3(?:-[57])?-(?:opus|sonnet|haiku)|(?:opus|sonnet|haiku|fable)-[45](?:-\d)?)(?:-latest)?$/.test(id)) {
    return standardCapabilities;
  }
  if (id === "o3-pro" || id === "gpt-5.5-pro") return ["tools", "image"];
  if (qwenStructured.has(id) || id === "o3-mini" || /^deepseek-(?:chat|reasoner|v4-(?:flash|pro)|v4\.1-pro)$/.test(id)) return ["streaming", "tools"];
  if (id === "o1-mini" || id === "gpt-4") return ["streaming"];
}

export function modelCapabilities(data: Catalog, keyId: string, model: string, profile?: InferenceProfile) {
  const wire = keyProtocol(data, keyId);
  const allowed = basicCapabilities.filter((flag) => {
    if (flag === "web_search") return profile?.protocol === "openai-responses" && wire?.uses_profiles !== false && wire?.supports_tools !== false;
    if (flag === "tools") return wire?.supports_tools !== false;
    if (flag === "image") return wire?.supports_vision !== false && profile?.supports_vision !== false;
    return true;
  });
  const peer = matchingBinding(data, keyId, model);
  const previous = peer && (peer.logical.inference_profile ?? undefined) === profile?.id ? peer.binding.capabilities : undefined;
  const id = normalizedId(model);
  const preferResponses = !previous && gpt6.has(id) && (profile?.protocol ?? wire?.id) !== "openai-responses";
  const key = data.keys.find((item) => item.id === keyId);
  const provider = data.providers.find((item) => item.id === key?.provider_id);
  const savant = key && openCodeSavant(key, provider, model.trim().toLowerCase()) && profile?.protocol === "openai-responses";
  const suggested = previous ?? (savant ? ["streaming", "tools"] : suggestedFlags(id));
  const other = otherModality(model);
  const flags = suggested ?? (other ? [] : ["streaming"]);
  const reason = previous ? "沿用同供应商的同名模型配置"
    : preferResponses && allowed.includes("tools") ? "建议选择 Responses 以使用工具调用"
    : suggested ? "按型号和协议推荐"
    : other ? "可能不是聊天模型，未自动开启能力"
    : model.trim() ? "暂无此型号的能力资料，默认仅开启流式" : "选定模型后自动匹配";
  const defaults = allowed.filter((flag) => flag !== "web_search" && flags.includes(flag) && !(preferResponses && flag === "tools"));
  return { allowed, defaults, reason, unknown: !suggested };
}

// A proxy may accept the request while silently ignoring its output format.
// Only recommend tested combinations, never infer them from a display name.
export function recommendedAdvanced(data: Catalog, keyId: string, model: string, profile?: InferenceProfile): readonly Capability[] {
  const key = data.keys.find((item) => item.id === keyId);
  const provider = data.providers.find((item) => item.id === key?.provider_id);
  if (!key || !provider) return [];
  const raw = model.toLowerCase().trim();
  const protocol = profile?.protocol ?? "openai-chat-completions";
  const chat = protocol === "openai-chat-completions";
  const responses = protocol === "openai-responses" && data.responses_output_options;
  if (responses && openCodeSavant(key, provider, raw)) return advancedCapabilities;
  const endpoint = key.endpoint_profile ?? provider.endpoint_profile;
  if (raw === "deepseek-v4.1-flash" && provider.protocol === "openai-compatible" && !provider.base_url
      && (protocol === "deepseek-chat" || responses)) {
    if (endpoint === "opencode-ai") return advancedCapabilities;
    if (endpoint === "api-kakouai-top") return ["parallel_tools"];
  }
  if (!provider.base_url || endpoint) return [];
  let url: URL;
  try { url = new URL(provider.base_url); } catch { return []; }
  if (url.protocol !== "https:" || url.port || url.search || url.hash) return [];
  const host = url.hostname;
  const path = url.pathname.replace(/\/$/, "");
  const id = normalizedId(raw);
  if (responses && directDeepSeekResponses(key, provider, raw)) return advancedCapabilities;

  if (provider.protocol === "anthropic" && host === "api.anthropic.com" && path === "/v1" && !profile
      && /^(?:anthropic\/)?claude-/.test(raw) && /^claude-(?:3-[57]-(?:sonnet|haiku)|(?:opus|sonnet|haiku|fable)-[45](?:-[0-6])?)(?:-latest)?$/.test(id)) {
    return ["parallel_tools"];
  }
  if (provider.protocol === "gemini" && host === "generativelanguage.googleapis.com" && /^\/v1(?:beta)?$/.test(path)
      && !profile && /^(?:models\/)?gemini-/.test(raw) && gemini.has(id)) return ["parallel_tools"];

  if (provider.protocol !== "openai-compatible" && provider.protocol !== "openai-chat-completions") return [];
  if (host === "api.openai.com" && (path === "/v1" || !path) && /^(?:openai\/)?(?:gpt-|o\d)/.test(raw)) {
    if (!chat && !responses) return [];
    // https://developers.openai.com/api/docs/guides/structured-outputs
    // https://developers.openai.com/api/docs/guides/function-calling#parallel-function-calling
    if ((id === "gpt-4-turbo" && chat) || (id === "gpt-4o" && /-2024-?05-?13$/.test(raw))) return ["parallel_tools", "json_mode"];
    // The nano snapshot may issue duplicate calls when parallelism is enabled.
    if (id === "gpt-4.1-nano") return ["json_mode", "json_schema", "structured_streaming"];
    if (gpt4Structured.has(id)) return advancedCapabilities;
    if (responses && (gpt5Structured.has(id) || gpt6.has(id))) return ["parallel_tools", "json_schema", "structured_streaming"];
    if (responses && (id === "gpt-5.2-pro" || id === "gpt-5.4-pro")) return ["parallel_tools"];
    if (responses && ["o1", "o3", "o3-mini", "o4-mini"].includes(id)) return ["json_schema", "structured_streaming"];
  }
  // https://help.aliyun.com/zh/model-studio/qwen-structured-output
  if (chat && path === "/compatible-mode/v1" && qwenStructured.has(id) && raw.startsWith("qwen")
      && /^(?:dashscope(?:-intl|-us)?|[a-z0-9-]+\.cn-beijing\.maas)\.aliyuncs\.com$/.test(host)) {
    return advancedCapabilities;
  }
  // https://api-docs.deepseek.com/api/create-chat-completion/
  if (host === "api.deepseek.com" && (!path || path === "/v1") && (chat || protocol === "deepseek-chat")
      && /^(?:deepseek\/)?deepseek-/.test(raw) && /^deepseek-(?:chat|reasoner|flash|v4-(?:flash|pro)|v4\.1-(?:flash|pro))$/.test(id)) {
    return ["json_mode", "structured_streaming"];
  }
  return [];
}
