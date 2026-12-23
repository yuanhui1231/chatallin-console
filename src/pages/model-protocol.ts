import { keyProtocol, protocolName, type Catalog, type Key, type Provider } from "./routing-catalog";

export const AUTO = "__auto";
export const CHAT = "__portable";

export function openCodeSavant(key: Key, provider: Provider | undefined, id: string) {
  return id === "subq-savant-1.4-free" && provider?.protocol === "openai-compatible" && !provider.base_url
    && (key.endpoint_profile ?? provider.endpoint_profile) === "opencode-ai";
}

// https://api-docs.deepseek.com/zh-cn/guides/responses_api/
export function directDeepSeekResponses(key: Key | undefined, provider: Provider | undefined, id: string) {
  return !!key && !key.endpoint_profile && !!provider && !provider.endpoint_profile
    && (provider.protocol === "openai-compatible" || provider.protocol === "openai-chat-completions")
    && /^https:\/\/api\.deepseek\.com(?:\/v1)?\/?$/i.test(provider.base_url ?? "")
    && (id === "deepseek-flash" || id === "deepseek-v4-pro");
}

// A successful binding test establishes connectivity. Its capability flags
// are the operator's declarations, not results of individual feature probes.
export function matchingBinding(data: Catalog, keyId: string, model: string) {
  const key = data.keys.find((row) => row.id === keyId);
  if (!key || !model.trim()) return;
  const peers = new Set(data.keys.filter((k) => k.provider_id === key.provider_id && k.endpoint_profile === key.endpoint_profile).map((k) => k.id));
  const binding = data.bindings.find((b) => peers.has(b.key_id) && b.enabled && b.validation_state === "verified" && b.upstream_model_id === model.trim());
  const logical = binding && data.logical_models.find((m) => m.id === binding.logical_model_id);
  if (binding && logical) return { binding, logical };
}

// Discovery returns identifiers, not protocol guarantees. Never select a
// profile the gateway did not advertise, or assume a proxy supports Responses.
export function modelProtocol(data: Catalog, keyId: string, model: string, override = AUTO) {
  const wire = keyProtocol(data, keyId);
  const profiles = data.inference_profiles ?? [];
  const key = data.keys.find((k) => k.id === keyId);
  const provider = data.providers.find((p) => p.id === key?.provider_id);
  let host = "";
  if (provider?.base_url) {
    try { host = new URL(provider.base_url).hostname; } catch { /* Unrecognized endpoint. */ }
  }
  const result = (id: string, reason: string) => {
    const profile = profiles.find((p) => p.id === id);
    return { profile, label: protocolName(profile?.protocol), reason };
  };
  if (wire?.uses_profiles === false) return { profile: undefined, label: wire.name, reason: "跟随密钥" };
  if (override !== AUTO) return result(override, "手动指定");
  if (!key || !model.trim()) return result(CHAT, "选择模型后自动匹配");

  const known = matchingBinding(data, keyId, model)?.logical;
  if (known && (!known.inference_profile || profiles.some((p) => p.id === known.inference_profile))) {
    return result(known.inference_profile ?? CHAT, "同供应商已有验证记录");
  }

  const id = model.trim().toLowerCase();
  if (openCodeSavant(key, provider, id)) {
    const profile = profiles.find((p) => p.id === "openai-responses" && p.protocol === "openai-responses");
    if (profile) return result(profile.id, "按 OpenCode Go 已验证的接口推荐");
  }
  if (data.responses_output_options && directDeepSeekResponses(key, provider, id)) {
    const profile = profiles.find((p) => p.id === "builtin-responses" && p.protocol === "openai-responses");
    if (profile) return result(profile.id, "DeepSeek 官方 Responses 支持四项高级能力");
  }
  if (host === "api.openai.com" && /^(?:gpt-(?:4o|4\.1|[5-9]\d*|\d{2,})|o[134]|codex)(?:[.-]|$)/.test(id) && !/(?:audio|realtime|transcribe|tts|image|chat-latest)/.test(id)) {
    const profile = profiles.find((p) => p.id === "builtin-responses" && p.protocol === "openai-responses");
    if (profile) return result(profile.id, "按 OpenAI 地址和模型 ID 推荐");
  }
  if (host === "api.deepseek.com" || /(?:^|\/)deepseek-(?:chat|reasoner|v\d|r\d)/.test(id)) {
    const profile = profiles.find((p) => p.id === "deepseek-chat" && p.protocol === "deepseek-chat");
    if (profile) return result(profile.id, "按 DeepSeek 模型推荐");
  }
  return result(CHAT, "未找到专用配置，使用兼容协议");
}
