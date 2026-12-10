// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ModelRoutingPage } from "./ModelRoutingPage";

class TestResizeObserver { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = TestResizeObserver;
Element.prototype.scrollIntoView = () => {};

const catalog = {
  providers: [{ id: "provider", name: "Local", configured: true, enabled: true, endpoint_profile: "local", key_count: 1, protocol: "openai-chat-completions", revision: 1 }],
  keys: [{ id: "key", name: "Primary", provider_id: "provider", masked_secret: "offlin...1234", enabled: true, revision: 2, binding_count: 1, active_attempts: 1, max_concurrency: 2 }],
  logical_models: [], bindings: [],
};
const response = (value: unknown, status = 200) => ({ ok: status < 400, status, json: async () => value });

afterEach(() => { cleanup(); vi.unstubAllGlobals(); document.cookie = "csrf_token=; Max-Age=0"; });

it("loads the live directory and rotates a key only after confirmation", async () => {
  document.cookie = "csrf_token=console-test";
  const fetchMock = vi.fn(async (path: string, _options?: RequestInit) => {
    if (path.endsWith("/catalog")) return response(catalog);
    if (path.endsWith("/endpoint-profiles")) return response({ profiles: [{ id: "local" }] });
    if (path.endsWith("/attempts")) return response({ attempts: [] });
    if (path.endsWith("/keys/key/rotate")) return response({ id: "key", revision: 3 });
    return response({}, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  const user = userEvent.setup();
  render(<ModelRoutingPage/>);
  expect(await screen.findByText("offlin...1234")).toBeTruthy();
  expect(screen.getByText("1 / 2 并发")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "更换密钥" }));
  const dialog = screen.getByRole("dialog");
  const field = within(dialog).getByLabelText(/API Key/) as HTMLInputElement;
  expect(field.value).toBe("");
  expect(field.type).toBe("password");
  await user.type(field, "offline-new-secret");
  await user.click(within(dialog).getByRole("button", { name: "确认" }));
  const call = fetchMock.mock.calls.find(([path]) => path.endsWith("/rotate"));
  expect(call?.[1]?.method).toBe("POST");
  expect((call?.[1]?.headers as Headers).get("X-CSRF-Token")).toBe("console-test");
  expect(JSON.parse(String(call?.[1]?.body))).toEqual({ revision: 2, secret: "offline-new-secret" });
});

it("shows extension unavailability instead of an empty successful directory", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => response({}, 404)));
  render(<ModelRoutingPage/>);
  expect((await screen.findByRole("alert")).textContent).toContain("未启用模型路由扩展");
  expect(screen.queryByRole("button", { name: "新增供应商" })).toBeNull();
});

it("loads the migration preview from Gateway and shows blocking conflicts before exporting", async () => {
  const fetchMock = vi.fn(async (path: string, _options?: RequestInit) => {
    if (path.endsWith("/catalog")) return response(catalog);
    if (path.endsWith("/endpoint-profiles")) return response({ profiles: [] });
    if (path.endsWith("/attempts")) return response({ attempts: [] });
    if (path.endsWith("/migration/preview")) return response({ fingerprint: "a".repeat(64), batches: [], records: [{ name: "yaml-model", revision: "source-rev", display_name: "Legacy model", provider: "openai-compatible", upstream_model_id: "fixture-model", has_credential: true, blocker: "yaml_name_conflict", providers: [] }] });
    return response({}, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  const user = userEvent.setup();
  render(<ModelRoutingPage/>);
  const tab = await screen.findByRole("tab", { name: "旧模型迁移" });
  expect(fetchMock.mock.calls.some(([path]) => path.endsWith("/migration/preview"))).toBe(false);
  await user.click(tab);
  expect(await screen.findByText("同名 YAML 配置优先")).toBeTruthy();
  expect((screen.getByRole("button", { name: /导出计划/ }) as HTMLButtonElement).disabled).toBe(true);
  expect(fetchMock.mock.calls.every(([, options]) => options?.method === "GET")).toBe(true);
});
