import { expect, it } from "vitest";
import { modelCapabilities, recommendedAdvanced } from "./model-capabilities";
import { modelProtocol } from "./model-protocol";
import type { Catalog } from "./routing-catalog";

const empty: Catalog = { keys: [], providers: [], logical_models: [], bindings: [] };
const all = ["streaming", "tools", "image"];

it.each([
  ["gpt-5.5-2026-04-23", all],
  ["gpt-5.4-mini", all],
  ["anthropic/claude-sonnet-4-5-20250929", all],
  ["models/gemini-2.5-flash", all],
  ["deepseek-flash", all],
  ["deepseek-chat", ["streaming", "tools"]],
  ["o3-mini", ["streaming", "tools"]],
  ["gpt-5.5-pro", ["tools", "image"]],
  ["gpt-6.3-astra-custom", ["streaming"]],
  ["vendor/gpt-5.5-unrelated", ["streaming"]],
  ["text-embedding-3-large", []],
  ["gpt-image-1", []],
] as const)("recommends only the configured capabilities of %s", (id, expected) => {
  expect(modelCapabilities(empty, "key", id).defaults).toEqual(expected);
});

it.each(["gpt-6.3-astra", "gpt-6.2-sol", "gpt-6.1-terra", "gpt-6-luna"])("recommends tools for %s on Responses", (id) => {
  const profile = { id: "builtin-responses", protocol: "openai-responses", supports_vision: true, max_tokens: null, context_window: null };
  expect(modelCapabilities(empty, "key", id, profile)).toMatchObject({ defaults: all, unknown: false });
  expect(modelCapabilities(empty, "key", id, { ...profile, supports_vision: false }).defaults).toEqual(["streaming", "tools"]);
  expect(modelCapabilities(empty, "key", id).defaults).toEqual(["streaming", "image"]);
});

it("uses declarations from the same endpoint only, and clamps them to the active wire protocol", () => {
  const data = {
    keys: ["a", "b"].map((id) => ({ id, provider_id: "vendor", endpoint_profile: null })),
    providers: [{ id: "vendor", protocol: "native" }],
    provider_protocols: [{ id: "native", supports_vision: false, supports_tools: true }],
    logical_models: [{ id: "logical" }],
    bindings: [{
      key_id: "b", logical_model_id: "logical", upstream_model_id: "private-alias",
      enabled: true, validation_state: "verified", capabilities: [...all, "json_mode"],
    }],
  } as Catalog;
  expect(modelCapabilities(data, "a", "private-alias").defaults).toEqual(["streaming", "tools"]);
  data.keys[1].endpoint_profile = "elsewhere";
  expect(modelCapabilities(data, "a", "private-alias").defaults).toEqual(["streaming"]);
  data.provider_protocols![0].supports_tools = false;
  expect(modelCapabilities(data, "a", "gpt-5.5").defaults).toEqual(["streaming"]);
});

const responses = { id: "builtin-responses", protocol: "openai-responses", supports_vision: true, max_tokens: null, context_window: null };
const full = ["parallel_tools", "json_mode", "json_schema", "structured_streaming"];
function direct(base_url = "https://api.openai.com/v1/", protocol = "openai-compatible") {
  return {
    ...empty, responses_output_options: true, keys: [{ id: "key", provider_id: "vendor" }],
    providers: [{ id: "vendor", protocol, base_url }],
  } as Catalog;
}

it.each(["gpt-4.1", "gpt-4.1-mini-2025-04-14", "gpt-4o", "gpt-4o-mini", "gpt-4o-2024-08-06"])("recommends all advanced options on official %s", (id) => {
  expect(recommendedAdvanced(direct(), "key", id, responses)).toEqual(full);
  expect(recommendedAdvanced(direct(), "key", id)).toEqual(full);
});

it.each([
  ["gpt-4o-2024-05-13", ["parallel_tools", "json_mode"]],
  ["gpt-4.1-nano-2025-04-14", full.slice(1)],
  ["gpt-5.5", ["parallel_tools", "json_schema", "structured_streaming"]],
  ["gpt-6.1-sol", ["parallel_tools", "json_schema", "structured_streaming"]],
  ["o3-mini", ["json_schema", "structured_streaming"]],
  ["gpt-4o-audio-preview", []], ["vendor/gpt-4o", []], ["anthropic/gpt-4o", []], ["gpt-4.1-custom", []],
])("respects the exclusions for %s", (id, expected) => {
  expect(recommendedAdvanced(direct(), "key", id, responses)).toEqual(expected);
});

it("limits automatic flags to compatible protocols and direct endpoints", () => {
  for (const url of ["https://api.openai.com.proxy.test/v1", "http://api.openai.com/v1", "https://api.openai.com/proxy", "bad url"]) {
    expect(recommendedAdvanced(direct(url), "key", "gpt-4o", responses)).toEqual([]);
  }
  const data = direct();
  expect(recommendedAdvanced(data, "key", "gpt-4o", { ...responses, protocol: "deepseek-chat" })).toEqual([]);
  expect(recommendedAdvanced({ ...data, responses_output_options: false }, "key", "gpt-4o", responses)).toEqual([]);
  data.keys[0].endpoint_profile = "custom";
  expect(recommendedAdvanced(data, "key", "gpt-4o", responses)).toEqual([]);
});

it("distinguishes compatible Chat from native provider protocols", () => {
  const ali = direct("https://dashscope.aliyuncs.com/compatible-mode/v1");
  for (const id of ["qwen4-max", "qwen3.8-flash", "qwen3.7-plus", "qwen3.7-max"]) {
    expect(recommendedAdvanced(ali, "key", id)).toEqual(full);
    expect(modelCapabilities(ali, "key", id).defaults).toEqual(expect.arrayContaining(["streaming", "tools"]));
  }
  expect(recommendedAdvanced(ali, "key", "qwen3.6-max")).toEqual([]);
  expect(recommendedAdvanced(ali, "key", "qwen4-max", responses)).toEqual([]);
  expect(recommendedAdvanced(direct("https://dashscope.aliyuncs.com/api/v1", "dashscope"), "key", "qwen4-max")).toEqual([]);
  expect(recommendedAdvanced(direct("https://api.anthropic.com/v1", "anthropic"), "key", "claude-sonnet-4-5")).toEqual(["parallel_tools"]);
  expect(recommendedAdvanced(direct("https://generativelanguage.googleapis.com/v1beta", "gemini"), "key", "models/gemini-2.5-pro")).toEqual(["parallel_tools"]);
  expect(recommendedAdvanced(direct("https://api.deepseek.com"), "key", "deepseek-v4-pro", { ...responses, protocol: "deepseek-chat" })).toEqual(["json_mode", "structured_streaming"]);
});

it("selects DeepSeek Responses only for supported direct models and keeps manual or verified protocols", () => {
  const data = direct("https://api.deepseek.com/v1/");
  const chat = { ...responses, id: "deepseek-chat", protocol: "deepseek-chat", supports_vision: false };
  data.inference_profiles = [chat, responses];
  const selected = (model = "deepseek-flash") => modelProtocol(data, "key", model).profile;
  for (const id of ["deepseek-flash", "deepseek-v4-pro"]) {
    expect(selected(id)).toEqual(responses);
    expect(recommendedAdvanced(data, "key", id, selected(id))).toEqual(full);
    expect(modelCapabilities(data, "key", id, selected(id)).defaults.includes("image")).toBe(id === "deepseek-flash");
  }
  expect(modelProtocol(data, "key", "deepseek-flash", chat.id).profile).toEqual(chat);
  expect(selected("deepseek-v4-pro-custom")).toEqual(chat);
  expect(selected("deepseek-chat")).toEqual(chat);
  data.providers[0].base_url = "https://api.deepseek.com.proxy.example/v1";
  expect(selected("deepseek-v4-pro")).toEqual(chat);
  expect(recommendedAdvanced(data, "key", "deepseek-v4-pro", responses)).toEqual([]);
  data.providers[0].base_url = "https://api.deepseek.com";
  data.keys[0].endpoint_profile = "custom";
  expect(selected()).toEqual(chat);
  data.keys[0].endpoint_profile = null;
  data.responses_output_options = false;
  expect(selected()).toEqual(chat);
  data.responses_output_options = true;
  data.inference_profiles = [chat];
  expect(selected()).toEqual(chat);
  data.inference_profiles = [chat, responses];
  data.logical_models = [{ id: "saved", name: "existing", enabled: true, revision: 1, published: true, inference_profile: chat.id }];
  data.bindings = [{ key_id: "key", logical_model_id: "saved", upstream_model_id: "deepseek-flash", enabled: true, validation_state: "verified" }] as Catalog["bindings"];
  expect(selected()).toEqual(chat);
});

it("scopes tested DeepSeek Flash recommendations to the effective third-party endpoint and protocol", () => {
  const data = direct();
  const provider = data.providers[0];
  provider.base_url = null;
  provider.endpoint_profile = "opencode-ai";
  provider.name = "OpenCode Go";
  const flash = "deepseek-v4.1-flash";
  const chat = { ...responses, id: "deepseek-chat", protocol: "deepseek-chat" };
  data.inference_profiles = [chat, responses];
  expect(modelProtocol(data, "key", flash).profile).toBe(chat);
  for (const profile of [chat, responses]) {
    data.keys[0].endpoint_profile = null;
    expect(recommendedAdvanced(data, "key", flash, profile)).toEqual(full);
    for (const id of ["deepseek-v4-pro", "deepseek-v4.1-flash-fast", "deepseek-flash"]) {
      expect(recommendedAdvanced(data, "key", id, profile)).toEqual([]);
    }
    data.keys[0].endpoint_profile = "api-kakouai-top";
    expect(recommendedAdvanced(data, "key", flash, profile)).toEqual(["parallel_tools"]);
    data.keys[0].endpoint_profile = "untested";
    expect(recommendedAdvanced(data, "key", flash, profile)).toEqual([]);
  }
  data.keys[0].endpoint_profile = null;
  expect(recommendedAdvanced(data, "key", flash)).toEqual([]);
  expect(recommendedAdvanced({ ...data, responses_output_options: false }, "key", flash, responses)).toEqual([]);
  provider.base_url = "https://proxy.example/v1";
  expect(recommendedAdvanced(data, "key", flash, chat)).toEqual([]);
});

it("offers the tested Savant settings only on the OpenCode Go Responses endpoint", () => {
  const data = direct();
  data.providers[0].base_url = null;
  data.providers[0].endpoint_profile = "opencode-ai";
  const id = "subq-savant-1.4-free";
  const configured = { ...responses, id: "openai-responses", supports_vision: false };
  data.inference_profiles = [configured, responses];
  const { profile } = modelProtocol(data, "key", id);
  expect(profile).toBe(configured);
  expect(modelCapabilities(data, "key", id, profile).defaults).toEqual(["streaming", "tools"]);
  expect(recommendedAdvanced(data, "key", id, profile)).toEqual(full);
  expect(recommendedAdvanced(data, "key", id)).toEqual([]);
  data.keys[0].endpoint_profile = "untested";
  expect(modelProtocol(data, "key", id).profile).toBeUndefined();
  expect(recommendedAdvanced(data, "key", id, profile)).toEqual([]);
  expect(modelCapabilities(data, "key", id, profile).defaults).toEqual(["streaming"]);
});
