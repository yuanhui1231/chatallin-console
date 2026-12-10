import { afterEach, describe, expect, it, vi } from "vitest";
import { api, modelPayload, money, type Model } from "./api";

const model: Model = { name: "custom-1", display_name: "Original", model: "example", provider: "openai-compatible", base_url: "https://api.example.com/v1", source: "managed", enabled: true, revision: "r1", has_api_key: true, supports_audio: true, supports_vision: false, reasoning: { thinking: "unsupported" }, context_window: 32000, max_tokens: 2048 };
const draft = { provider: "openai-compatible", model: "example", display_name: "New name", base_url: "https://api.example.com/v1", api_key: "", enabled: true };

describe("managed models", () => {
  it("retains hidden settings and omits a blank key on edits", () => {
    const payload = modelPayload(model, draft);
    expect(payload.sameConnection).toBe(true);
    expect(payload.expected_revision).toBe("r1");
    expect(payload.config).toMatchObject({ name: "custom-1", supports_audio: true, supports_vision: false, reasoning: { thinking: "unsupported" }, context_window: 32000, max_tokens: 2048 });
    expect(payload.config).not.toHaveProperty("api_key");
    expect(payload.config).not.toHaveProperty("pricing");
  });
  it("does not treat a changed endpoint as the same credential connection", () => {
    expect(modelPayload(model, { ...draft, base_url: "https://other.example/v1" }).sameConnection).toBe(false);
    const preset = modelPayload(model, { ...draft, provider: "openai", api_key: "key" });
    expect(preset.sameConnection).toBe(false);
    expect(preset.config).not.toHaveProperty("base_url");
    expect(preset.config).toHaveProperty("api_key", "key");
  });
  it("never presents unknown costs as zero", () => { expect(money(null, "USD")).toBe("未知"); expect(money(0, null)).toBe("未知"); });
});

describe("gateway requests", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it("keeps form encoding on login and attaches the CSRF token", async () => {
    vi.stubGlobal("document", { cookie: "csrf_token=token%2Bvalue" });
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) });
    vi.stubGlobal("fetch", fetch);
    await api("/v1/auth/login/local", { method: "POST", body: new URLSearchParams({ username: "user", password: "password" }) });
    const options = fetch.mock.calls[0][1];
    expect(options.headers.get("Content-Type")).toBeNull();
    expect(options.headers.get("X-CSRF-Token")).toBe("token+value");
    expect(options.credentials).toBe("include");
  });
});
