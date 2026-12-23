// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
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

it("paginates older unknown attempts separately and reconciles only with terminal evidence", async () => {
  const first = { attempt_id: "a".repeat(32), request_id: "old-request", key_id: "key", logical_model_id: "old-model", upstream_model_id: "example", started_at: "2026-01-01T00:00:00Z", failure_code: "cancelled", failure_scope: null };
  const last = { ...first, attempt_id: "b".repeat(32), request_id: "later-request", failure_code: "provider_unavailable", failure_scope: "endpoint" };
  let reconciled = false;
  let unavailable = true;
  const fetchMock = vi.fn(async (path: string, _options?: RequestInit) => {
    if (path.endsWith("/catalog")) return response(catalog);
    if (path.endsWith("/endpoint-profiles")) return response({ profiles: [] });
    if (path.endsWith("/attempts")) return response({ attempts: [] });
    if (path.includes("/attempts/unknown?")) {
      const after = new URL(path, "http://localhost").searchParams.get("after");
      if (unavailable) return response({}, 503);
      return response(after || reconciled ? { attempts: [last], next_cursor: null } : { attempts: [first], next_cursor: first.attempt_id });
    }
    if (path.endsWith(`/attempts/${first.attempt_id}/reconcile`)) {
      reconciled = true;
      return response({ released: true });
    }
    return response({}, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  const user = userEvent.setup();
  render(<ModelRoutingPage/>);
  await user.click(await screen.findByRole("tab", { name: "路由状态" }));
  expect(screen.queryByText(/old-request/)).toBeNull();
  const tab = screen.getByRole("tab", { name: "待核销" });
  await user.click(tab);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.queryByText("没有待核销的尝试。")).toBeNull();
  unavailable = false;
  await user.click(screen.getByRole("button", { name: "重试本页" }));
  expect(await screen.findByText(/old-request/)).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "下一页" }));
  expect(await screen.findByText(/later-request/)).toBeTruthy();
  expect(screen.getByText("上游服务暂不可用 · 上游端点")).toBeTruthy();
  expect(screen.queryByText(/old-request/)).toBeNull();
  await user.click(screen.getByRole("button", { name: "上一页" }));
  expect(await screen.findByText(/old-request/)).toBeTruthy();
  const opener = screen.getByRole("button", { name: "凭证核销" });
  await user.click(opener);
  await user.keyboard("{Escape}");
  await waitFor(() => expect(document.activeElement).toBe(opener));
  await user.keyboard("{Enter}");
  const dialog = within(screen.getByRole("dialog"));
  const submit = dialog.getByRole("button", { name: "确认核销" });
  const digest = "f".repeat(64);
  await user.type(dialog.getByRole("textbox", { name: "证据 SHA-256" }), digest);
  await user.click(submit);
  expect(fetchMock.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(0);
  await user.click(dialog.getByRole("checkbox", { name: "已确认上游执行终止" }));
  await user.click(submit);
  await waitFor(() => expect(document.activeElement).toBe(tab));
  expect(await screen.findByText(/later-request/)).toBeTruthy();
  expect(screen.queryByText(/old-request/)).toBeNull();
  const writes = fetchMock.mock.calls.filter(([, options]) => options?.method === "POST");
  expect(writes).toHaveLength(1);
  expect(JSON.parse(String(writes[0]?.[1]?.body))).toEqual({ receipt_sha256: digest, upstream_termination_confirmed: true });
});

it("requires a fresh edit after a revision conflict and never replays the write", async () => {
  const initial = { id: "model", revision: 1, name: "Original routing model", enabled: true, published: true };
  let current = initial;
  let unavailable = false;
  const fetchMock = vi.fn(async (path: string, options?: RequestInit) => {
    if (path.endsWith("/catalog")) return unavailable ? response({}, 503) : response({ ...catalog, logical_models: [current] });
    if (path.endsWith("/endpoint-profiles")) return response({ profiles: [] });
    if (path.endsWith("/attempts")) return response({ attempts: [] });
    if (path.endsWith("/models/model") && options?.method === "PATCH") return response({ detail: { code: "routing_catalog_conflict" } }, 409);
    return response({}, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  const user = userEvent.setup();
  render(<ModelRoutingPage/>);
  await user.click(await screen.findByRole("tab", { name: "模型与绑定" }));
  const opener = within(screen.getByRole("table", { name: "逻辑模型" })).getByRole("button", { name: "编辑" });
  await user.click(opener);
  const dialog = within(screen.getByRole("dialog"));
  const name = dialog.getByRole("textbox", { name: "名称" }) as HTMLInputElement;
  await user.clear(name);
  await user.type(name, "Unapplied draft");
  current = { ...initial, revision: 2, name: "Other operator's change" };
  await user.click(dialog.getByRole("button", { name: "确认" }));
  const alert = await dialog.findByRole("alert");
  expect(document.activeElement).toBe(alert);
  expect((dialog.getByRole("button", { name: "确认" }) as HTMLButtonElement).disabled).toBe(true);
  expect(name.value).toBe("Unapplied draft");

  unavailable = true;
  await user.click(dialog.getByRole("button", { name: "放弃草稿并刷新目录" }));
  expect(await dialog.findByText(/刷新失败/)).toBeTruthy();
  expect(name.value).toBe("Unapplied draft");
  unavailable = false;
  await user.click(dialog.getByRole("button", { name: "放弃草稿并刷新目录" }));
  await waitFor(() => expect(document.activeElement).toBe(opener));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(fetchMock.mock.calls.filter(([, options]) => options?.method === "PATCH")).toHaveLength(1);
  await user.keyboard("{Enter}");
  expect((within(screen.getByRole("dialog")).getByRole("textbox", { name: "名称" }) as HTMLInputElement).value).toBe(current.name);
  await user.keyboard("{Escape}");
  await waitFor(() => expect(document.activeElement).toBe(opener));
});

it("excludes an isolated Binding from ready Keys and shows the scoped failure", async () => {
  const data = {
    ...catalog,
    logical_models: [{ id: "model", name: "Routed model", enabled: true, revision: 1, published: true }],
    bindings: [{ id: "binding", key_id: "key", logical_model_id: "model", upstream_model_id: "example", display_name: "Isolated binding", enabled: true, validation_state: "access_denied" }],
  };
  vi.stubGlobal("fetch", vi.fn(async (path: string) => {
    if (path.endsWith("/catalog")) return response(data);
    if (path.endsWith("/endpoint-profiles")) return response({ profiles: [] });
    if (path.endsWith("/attempts")) return response({ attempts: [{ attempt_id: "attempt", request_id: "request", key_id: "key", logical_model_id: "model", upstream_model_id: "example", started_at: "2026-01-01T00:00:00Z", state: "model_access_denied", failure_code: "routing_model_access_denied", failure_scope: "binding" }] });
    return response({}, 404);
  }));
  const user = userEvent.setup();
  render(<ModelRoutingPage/>);
  await user.click(await screen.findByRole("tab", { name: "模型与绑定" }));
  const modelRow = within(screen.getByRole("row", { name: /Routed model routing:model/ }));
  expect(modelRow.getByRole("cell", { name: "0" })).toBeTruthy();
  const bindingRow = within(screen.getByRole("row", { name: /Isolated binding/ }));
  expect(bindingRow.getByText("模型权限已隔离")).toBeTruthy();
  expect((bindingRow.getByRole("button", { name: "测试" }) as HTMLButtonElement).disabled).toBe(true);
  await user.click(screen.getByRole("tab", { name: "路由状态" }));
  expect(screen.getByText("上游拒绝模型访问 · 模型绑定")).toBeTruthy();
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

it("checks rollback eligibility without executing a migration or rollback", async () => {
  let eligible = false;
  const fetchMock = vi.fn(async (path: string, _options?: RequestInit) => {
    if (path.endsWith("/catalog")) return response(catalog);
    if (path.endsWith("/endpoint-profiles")) return response({ profiles: [] });
    if (path.endsWith("/attempts")) return response({ attempts: [] });
    if (path.endsWith("/migration/preview")) return response({ fingerprint: "a".repeat(64), records: [], batches: [{ id: "batch", created_at: "2026-01-01T00:00:00Z", rolled_back_at: null }] });
    if (path.endsWith("/migration/batch/rollback-check")) return response({ batch_id: "batch", eligible, blocker: eligible ? null : "unsettled_attempts", requires_gateway_shutdown: true });
    return response({}, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  const user = userEvent.setup();
  render(<ModelRoutingPage/>);
  await user.click(await screen.findByRole("tab", { name: "旧模型迁移" }));
  const check = await screen.findByRole("button", { name: "检查回滚条件" });
  expect(screen.queryByText(/rollback batch/)).toBeNull();
  await user.click(check);
  expect(await screen.findByText(/仍有未结清请求/)).toBeTruthy();
  expect(screen.queryByText(/rollback batch/)).toBeNull();
  eligible = true;
  await user.click(check);
  expect(await screen.findByText(/执行时重新核验/)).toBeTruthy();
  expect(screen.getByText(/rollback batch/)).toBeTruthy();
  expect(fetchMock.mock.calls.every(([, options]) => options?.method === "GET" && !options.body)).toBe(true);
});

it("saves the declared Binding output ceiling separately from its default", async () => {
  const data = {
    ...catalog,
    logical_models: [{ id: "model", name: "Routed model", enabled: true, revision: 1, published: true }],
    bindings: [{ id: "binding", key_id: "key", logical_model_id: "model", upstream_model_id: "example", display_name: "Example binding", enabled: true, revision: 4, capabilities: ["tools", "future-capability"], output_ceiling: 1000, parameters: { max_tokens: 80 } }],
  };
  const fetchMock = vi.fn(async (path: string, _options?: RequestInit) => {
    if (path.endsWith("/catalog")) return response(data);
    if (path.endsWith("/endpoint-profiles")) return response({ profiles: [] });
    if (path.endsWith("/attempts")) return response({ attempts: [] });
    if (path.endsWith("/bindings/binding")) return response({ id: "binding", revision: 5 });
    return response({}, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  const user = userEvent.setup();
  render(<ModelRoutingPage/>);
  await user.click(await screen.findByRole("tab", { name: "模型与绑定" }));
  await user.click(within(screen.getByRole("table", { name: "模型绑定" })).getByRole("button", { name: "编辑" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.queryByRole("checkbox", { name: "模型原生联网搜索" })).toBeNull();
  const field = dialog.getByRole("spinbutton", { name: "输出能力上限（Token）" });
  await user.clear(field);
  await user.type(field, "512");
  await user.type(dialog.getByRole("spinbutton", { name: "上下文上限（Token）" }), "32768");
  await user.type(dialog.getByRole("spinbutton", { name: "协议预留（Token）" }), "128");
  await user.click(dialog.getByRole("checkbox", { name: "内嵌图片" }));
  await user.click(dialog.getByRole("checkbox", { name: "结构化流式" }));
  await user.click(dialog.getByRole("button", { name: "确认" }));
  const call = fetchMock.mock.calls.find(([path]) => path.endsWith("/bindings/binding"));
  expect(call?.[1]?.method).toBe("PATCH");
  expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({ revision: 4, output_ceiling: 512, context_budget: { window_tokens: 32768, overhead_tokens: 128 }, parameters: { max_tokens: 80 }, capabilities: ["future-capability", "tools", "image", "structured_streaming"] });
});

it.each([false, true])("toggles Responses search on a binding (initially enabled: %s)", async (enabled) => {
  const data = {
    ...catalog,
    logical_models: [{ id: "model", name: "Routed model", protocol: "openai-responses", enabled: true, revision: 1, published: true }],
    bindings: [{ id: "binding", key_id: "key", logical_model_id: "model", upstream_model_id: "example", display_name: "Example binding", enabled: true, revision: 4,
      capabilities: enabled ? ["future", "tools", "streaming", "web_search"] : ["future"], parameters: {} }],
  };
  const fetchMock = vi.fn(async (path: string, _options?: RequestInit) => {
    if (path.endsWith("/catalog")) return response(data);
    if (path.endsWith("/endpoint-profiles")) return response({ profiles: [] });
    if (path.endsWith("/attempts")) return response({ attempts: [] });
    if (path.endsWith("/bindings/binding")) return response({ id: "binding", revision: 5 });
    return response({}, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  const user = userEvent.setup();
  render(<ModelRoutingPage/>);
  await user.click(await screen.findByRole("tab", { name: "模型与绑定" }));
  await user.click(within(screen.getByRole("table", { name: "模型绑定" })).getByRole("button", { name: "编辑" }));
  const dialog = within(screen.getByRole("dialog"));
  const search = dialog.getByRole("checkbox", { name: "模型原生联网搜索" });
  expect(search.getAttribute("aria-checked")).toBe(String(enabled));
  await user.click(search);
  await user.click(dialog.getByRole("button", { name: "确认" }));
  const call = fetchMock.mock.calls.find(([path]) => path.endsWith("/bindings/binding"));
  expect(call?.[1]?.method).toBe("PATCH");
  expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({
    revision: 4, capabilities: enabled ? ["future", "tools", "streaming"] : ["future", "tools", "streaming", "web_search"],
  });
});
