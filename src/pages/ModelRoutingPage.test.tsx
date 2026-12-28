// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ModelRoutingPage } from "./ModelRoutingPage";
import { providerInput } from "./RoutingFields";

it("allows a compatible proxy rooted at /chat and catches Ollama operation URLs", () => {
  const data = new FormData();
  data.set("provider_name", "Enterprise");
  data.set("base_url", "https://vendor.example/chat");
  expect(providerInput(data)).toEqual({ name: "Enterprise", base_url: "https://vendor.example/chat" });
  data.set("provider_protocol", "ollama");
  data.set("base_url", "https://vendor.example/api/chat");
  expect(() => providerInput(data, [{ id: "ollama", operation_paths: ["/chat", "/tags"] }])).toThrow(/API Base URL/);
});

class TestResizeObserver { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = TestResizeObserver;
Element.prototype.scrollIntoView = () => {};
Element.prototype.hasPointerCapture = () => false;
Element.prototype.setPointerCapture = () => {};
Element.prototype.releasePointerCapture = () => {};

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
  expect(screen.getByRole("meter", {name: "Primary 并发占用"}).getAttribute("aria-valuetext")).toBe("50%");
  expect(screen.queryByRole("button", { name: "删除" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Primary 操作，更多操作" }));
  await user.click(await screen.findByRole("menuitem", {name:"更换密钥"}));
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
  render(<ModelRoutingPage section="status"/>);
  await screen.findByRole("tab", { name: "最近请求" });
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
  render(<ModelRoutingPage section="models"/>);
  await screen.findByRole("table", {name:"逻辑模型"});
  expect(screen.getByText(/暂无模型绑定/)).toBeTruthy();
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
  const view = render(<ModelRoutingPage section="models"/>);
  await screen.findByRole("table", {name:"模型绑定"});
  const modelRow = within(screen.getByRole("row", { name: /Routed model routing:model/ }));
  expect(modelRow.getByRole("cell", { name: "0" })).toBeTruthy();
  const bindingRow = within(screen.getByRole("row", { name: /Isolated binding/ }));
  expect(bindingRow.getByText("模型权限已隔离")).toBeTruthy();
  expect((bindingRow.getByRole("button", { name: "测试" }) as HTMLButtonElement).disabled).toBe(true);
  view.rerender(<ModelRoutingPage section="status"/>);
  expect(await screen.findByText("上游拒绝模型访问 · 模型绑定")).toBeTruthy();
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
  const view = render(<ModelRoutingPage/>);
  await screen.findByRole("table", {name:"API Key"});
  expect(fetchMock.mock.calls.some(([path]) => path.endsWith("/migration/preview"))).toBe(false);
  view.rerender(<ModelRoutingPage section="migration"/>);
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
  render(<ModelRoutingPage section="migration"/>);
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
  render(<ModelRoutingPage section="models"/>);
  await screen.findByRole("table", {name:"模型绑定"});
  await user.click(within(screen.getByRole("table", { name: "模型绑定" })).getByRole("button", { name: "编辑" }));
  const dialog = within(screen.getByRole("dialog"));
  const advanced = dialog.getByRole("button", {name:"高级设置"});
  expect(advanced.getAttribute("aria-expanded")).toBe("false");
  await user.click(advanced);
  expect(advanced.getAttribute("aria-expanded")).toBe("true");
  const field = dialog.getByRole("spinbutton", { name: "输出能力上限（Token）" });
  await user.clear(field);
  await user.type(field, "512");
  await user.type(dialog.getByRole("spinbutton", { name: "上下文上限（Token）" }), "32768");
  await user.type(dialog.getByRole("spinbutton", { name: "协议预留（Token）" }), "128");
  await user.click(dialog.getByRole("checkbox", { name: "内嵌图片" }));
  await user.click(dialog.getByText("高级能力"));
  await user.click(dialog.getByRole("checkbox", { name: "结构化流式" }));
  await user.click(advanced);
  await user.click(dialog.getByRole("button", { name: "确认" }));
  const call = fetchMock.mock.calls.find(([path]) => path.endsWith("/bindings/binding"));
  expect(call?.[1]?.method).toBe("PATCH");
  expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({ revision: 4, output_ceiling: 512, context_budget: { window_tokens: 32768, overhead_tokens: 128 }, parameters: { max_tokens: 80 }, capabilities: ["future-capability", "tools", "streaming", "image", "structured_streaming"] });
});

it("returns focus to the compact action menu after cancelling a key rotation", async () => {
  vi.stubGlobal("matchMedia", () => ({matches:true, addEventListener() {}, removeEventListener() {}}));
  vi.stubGlobal("fetch", vi.fn(async (path: string) => {
    if (path.endsWith("/catalog")) return response(catalog);
    if (path.endsWith("/endpoint-profiles")) return response({ profiles: [{ id: "local" }] });
    return response({ attempts: [] });
  }));
  const user = userEvent.setup();
  render(<ModelRoutingPage/>);
  const opener = await screen.findByRole("button", { name: "Primary 操作，更多操作" });
  await user.click(opener);
  await user.click(await screen.findByRole("menuitem", {name:"更换密钥"}));
  const dialog = await screen.findByRole("dialog");
  await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByLabelText(/API Key/)));
  await user.keyboard("{Escape}");
  await waitFor(() => expect(document.activeElement).toBe(opener));
});

it("filters credentials by key and provider, clears an empty search and separates destructive actions", async () => {
  vi.stubGlobal("fetch", vi.fn(async (path: string) => {
    if (path.endsWith("/catalog")) return response(catalog);
    if (path.endsWith("/endpoint-profiles")) return response({ profiles: [{ id: "local" }] });
    return response({attempts:[]});
  }));
  const user = userEvent.setup();
  render(<ModelRoutingPage/>);
  const search = await screen.findByRole("searchbox", {name:"搜索 API Key"});
  await user.type(search, "local");
  expect(screen.getByText("offlin...1234")).toBeTruthy();
  await user.type(search, "wrong");
  expect(screen.getByText("没有匹配的 API Key")).toBeTruthy();
  await user.click(screen.getByRole("button", {name:"清除搜索"}));
  expect(document.activeElement).toBe(search);
  const trigger = screen.getByRole("button", {name:"Primary 操作，更多操作"});
  const group = within(screen.getByRole("group", {name:"Primary 操作"}));
  expect(group.getAllByRole("button")).toHaveLength(3);
  expect(group.queryByRole("button", {name:"停用"})).toBeNull();
  await user.click(trigger);
  expect(await screen.findByRole("menuitem", {name:"同步模型"})).toBeTruthy();
  await user.click(screen.getByRole("menuitem", {name:"删除"}));
  const dialog = within(await screen.findByRole("dialog", {name:"删除 API Key"}));
  expect(dialog.getByText(/Primary/)).toBeTruthy();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(document.activeElement).toBe(trigger));
});

it("isolates unrelated routing endpoints so a monitoring failure cannot block editing keys", async () => {
  const fetchMock = vi.fn(async (path: string) => {
    if (path.endsWith("/catalog")) return response(catalog);
    if (path.endsWith("/endpoint-profiles")) return response({ profiles: [{ id: "local" }] });
    return response({}, 503);
  });
  vi.stubGlobal("fetch",fetchMock);
  const view=render(<ModelRoutingPage section="keys"/>);
  expect(await screen.findByText("offlin...1234")).toBeTruthy();
  expect(fetchMock.mock.calls.some(([path]) => path.endsWith("/attempts"))).toBe(false);
  view.rerender(<ModelRoutingPage section="status"/>);
  expect((await screen.findByRole("alert")).textContent).toContain("503");
  expect(screen.queryByText("尚无路由尝试。")).toBeNull();
  view.rerender(<ModelRoutingPage section="keys"/>);
  await waitFor(()=>expect(screen.queryByRole("alert")).toBeNull());
  expect(await screen.findByText("offlin...1234")).toBeTruthy();
});

const unified = {
  ...catalog,
  inference_profiles: [{id:"native",protocol:"openai-responses",context_window:128000,max_tokens:24576,supports_vision:false}],
  logical_models: [{ id:"original", public_name:"kept-model-id", name:"My imported model", revision:2, enabled:true, published:true, inference_profile:"native",protocol:"openai-responses" }],
  bindings: [{ id:"b1", key_id:"key", logical_model_id:"original", upstream_model_id:"upstream", display_name:"One", enabled:true, revision:7, capabilities:["streaming","tools"], parameters:{} }]
};
it("keeps the workbench identifier visible and removes only the reviewed bindings", async () => {
  const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
    if (url.endsWith("/catalog")) return response(unified);
    if (options?.method === "POST" && url.endsWith("/models/original/remove")) return response({},204);
    return response({},404);
  });
  vi.stubGlobal("fetch", fetchMock);
  const user=userEvent.setup();
  render(<ModelRoutingPage section="models"/>);
  const models = within(await screen.findByRole("table",{name:"逻辑模型"}));
  expect(models.getByText("kept-model-id")).toBeTruthy();
  expect(models.getByText("Responses")).toBeTruthy();
  await user.click(models.getByRole("button",{name:"My imported model 操作，更多操作"}));
  await user.click(await screen.findByRole("menuitem",{name:"删除"}));
  const dialog=within(await screen.findByRole("dialog",{name:"删除逻辑模型"}));
  expect(dialog.getByText(/Primary · upstream/)).toBeTruthy();
  expect(dialog.getByText(/保留 API Key 和历史记录/)).toBeTruthy();
  expect(fetchMock.mock.calls.filter(([,opt])=>opt?.method==="POST")).toHaveLength(0);
  await user.click(dialog.getByRole("button",{name:"确认删除"}));
  const write=fetchMock.mock.calls.find(([url])=>url.endsWith("/remove"));
  expect(JSON.parse(String(write?.[1]?.body))).toEqual({revision:2,bindings:{b1:7}});
});

it("saves the protocol and first binding together and explicitly confirms tombstone restoration", async () => {
  const restore = {id:"a".repeat(32),revision:4};
  const fetchMock=vi.fn(async (url:string, options?:RequestInit) => {
    if (url.endsWith("/catalog")) return response(unified);
    if (options?.method === "POST" && url.endsWith("/models")) {
      if (!JSON.parse(String(options.body)).first_binding?.restore) return response({detail:{code:"routing_binding_deleted",...restore}},409);
      return response({id:"new"},201);
    }
    return response({},404);
  });
  vi.stubGlobal("fetch", fetchMock);
  const user=userEvent.setup();
  render(<ModelRoutingPage section="models"/>);
  await user.click(await screen.findByRole("button",{name:"新增逻辑模型"}));
  const dialog=within(screen.getByRole("dialog"));
  await user.type(dialog.getByRole("textbox",{name:"名称"}),"New agent");
  await user.clear(dialog.getByLabelText("实际倍率"));
  await user.type(dialog.getByLabelText("实际倍率"),"0.8");
  await user.click(dialog.getByRole("combobox",{name:/推理协议/}));
  await user.click(await screen.findByRole("option",{name:/Responses/}));
  expect(dialog.getByRole("combobox",{name:"绑定密钥"}).textContent).toContain("Primary");
  expect(await dialog.findByText(/获取模型列表失败/)).toBeTruthy();
  await user.click(dialog.getByRole("button",{name:"手动输入"}));
  await user.type(dialog.getByRole("textbox",{name:"上游模型 ID"}),"example");
  await user.click(dialog.getByRole("checkbox",{name:"工具调用"}));
  await user.click(dialog.getByRole("button",{name:"确认"}));
  const writes = () => fetchMock.mock.calls.filter(([path,options])=>path.endsWith("/models") && options?.method==="POST").map(([,options])=>JSON.parse(String(options?.body)));
  const prompt = await dialog.findByRole("button",{name:"恢复绑定并保存"});
  expect(writes()).toHaveLength(1);
  expect(writes()[0]).toEqual({name:"New agent",multiplier:"0.8",inference_profile:"native",first_binding:{key_id:"key",upstream_model_id:"example",display_name:"example",capabilities:["streaming","tools"]}});
  await user.click(prompt);
  await waitFor(()=>expect(screen.queryByRole("dialog")).toBeNull());
  expect(writes()[1].first_binding.restore).toEqual(restore);
});

it("uses the operator profile for context caps when editing imported bindings", async () => {
  vi.stubGlobal("fetch",vi.fn(async () => response(unified)));
  const user=userEvent.setup();
  render(<ModelRoutingPage section="models"/>);
  await user.click(within(await screen.findByRole("table",{name:"模型绑定"})).getByRole("button",{name:"编辑"}));
  const dialog=within(screen.getByRole("dialog"));
  await user.click(dialog.getByRole("button",{name:"高级设置"}));
  expect(dialog.queryByRole("spinbutton",{name:"上下文上限（Token）"})).toBeNull();
  expect(dialog.getByText(/128,000/)).toBeTruthy();
  expect(dialog.getByRole("spinbutton",{name:"默认输出 Token"}).getAttribute("max")).toBe("24576");
});


it("finds bindings by their exact workbench identifier without confusing upstream aliases", async () => {
  vi.stubGlobal("fetch",vi.fn(async () => response(unified)));
  const user = userEvent.setup();
  render(<ModelRoutingPage section="models"/>);
  const search = await screen.findByRole("searchbox", {name:"搜索绑定"});
  await user.type(search, "kept-model-id");
  const table = within(screen.getByRole("table", {name:"模型绑定"}));
  expect(table.getByText("My imported model")).toBeTruthy();
  await user.type(search, "-missing");
  expect(screen.getByText("没有匹配的绑定")).toBeTruthy();
});


function displayCatalog() {
  const logical_models = ["Alpha", "Beta", "Gamma"].map((name, index) => ({
    name, id: name.toLowerCase(), public_name: "alias-" + name, revision: 1, enabled: index < 2, published: true,
  }));
  return {
    ...catalog,
    logical_models,
    bindings: logical_models.map(({ id }) => ({
      id: "link-" + id, key_id: "key", logical_model_id: id, enabled: true, display_name: id, upstream_model_id: id,
      capabilities: ["streaming"], parameters: {}, validation_state: "unverified", revision: 1,
    })),
    model_display: { revision: "version-a", default_model_id: null as string | null },
  };
}

it("saves display order and a different default together, and can return to automatic selection", async () => {
  const user = userEvent.setup();
  document.cookie = "csrf_token=display-test";
  let live = displayCatalog();
  const saved: unknown[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith("/catalog")) return response(live);
    if (url !== "/api/model-routing/model-display" || init.method !== "PUT") return response({}, 404);
    expect(new Headers(init.headers).get("X-CSRF-Token")).toBe("display-test");
    const body = JSON.parse(String(init.body));
    saved.push(body);
    live = { ...live, logical_models: body.model_ids.map((id: string) => live.logical_models.find(model => model.id === id)!),
      model_display: { revision: "version-b", default_model_id: body.default_model_id } };
    return response(null, 204);
  }));
  render(<ModelRoutingPage section="models" />);
  const opener = await screen.findByRole("button", {name: "排序与默认"});
  const table = within(screen.getByRole("table", {name:"逻辑模型"}));
  expect(table.getByRole("row", {name:/Alpha.*默认/})).toBeTruthy();
  await user.click(opener);
  const editor = within(screen.getByRole("dialog", { name: "排序与默认模型" }));
  expect(editor.getByRole("radio", {name:"跟随排序"}).getAttribute("aria-checked")).toBe("true");
  expect(editor.getByRole("radio", {name:"设为默认模型，Gamma"}).hasAttribute("disabled")).toBe(true);
  expect(editor.getByRole("button", {name:"上移 Alpha"}).hasAttribute("disabled")).toBe(true);
  expect(editor.getByRole("button", {name:"下移 Gamma"}).hasAttribute("disabled")).toBe(true);
  expect(editor.getByRole("button", {name:"保存"}).hasAttribute("disabled")).toBe(true);
  await user.click(editor.getByRole("radio", {name:"设为默认模型，Alpha"}));
  await user.click(editor.getByRole("button", {name:"上移 Beta"}));
  expect(editor.getAllByRole("listitem").map(row=>row.textContent?.match(/Alpha|Beta|Gamma/)?.[0])).toEqual(["Beta","Alpha","Gamma"]);
  expect(saved).toEqual([]);
  await user.click(editor.getByRole("button", {name:"保存"}));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(saved).toEqual([{revision:"version-a",model_ids:["beta","alpha","gamma"],default_model_id:"alpha"}]);
  expect(table.getAllByRole("row")[1].textContent).toContain("Beta");
  expect(table.getByRole("row", {name:/Alpha.*默认/})).toBeTruthy();
  await user.click(opener);
  const reopened = within(screen.getByRole("dialog"));
  await user.click(reopened.getByRole("radio", { name:"跟随排序" }));
  await user.click(reopened.getByRole("button", { name:"保存" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(saved[1]).toEqual({ revision:"version-b",model_ids:["beta","alpha","gamma"],default_model_id:null });
  expect(table.getByRole("row", {name:/Beta.*默认/})).toBeTruthy();
});

it("discards the sort draft on cancel and requires a fresh catalog after an edit conflict", async () => {
  const user = userEvent.setup();
  let puts = 0;
  const live = displayCatalog();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith("/catalog")) return response(live);
    if (init.method === "PUT") puts++;
    return response({detail:{code:"routing_display_conflict"}},409);
  }));
  render(<ModelRoutingPage section="models" />);
  const opener = await screen.findByRole("button", {name:"排序与默认"});
  await user.click(opener);
  await user.click(screen.getByRole("button", {name:"下移 Alpha"}));
  await user.click(screen.getByRole("button", {name:"取消"}));
  expect(puts).toBe(0);
  await user.click(opener);
  expect(screen.getByRole("button", {name:"上移 Alpha"}).hasAttribute("disabled")).toBe(true);
  await user.click(screen.getByRole("radio", {name:"设为默认模型，Beta"}));
  await user.click(screen.getByRole("button", {name:"保存"}));
  expect(document.activeElement).toBe(await screen.findByRole("alert"));
  expect(screen.getByRole("button", {name:"保存"}).hasAttribute("disabled")).toBe(true);
  await user.click(screen.getByRole("button", {name:"放弃草稿并刷新目录"}));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(puts).toBe(1);
});

it("drags rows by ID, previews the first usable model and keeps a disabled pin until explicitly changed", async () => {
  const user = userEvent.setup();
  const live = displayCatalog();
  live.model_display.default_model_id = "gamma";
  vi.stubGlobal("fetch", vi.fn(async () => response(live)));
  render(<ModelRoutingPage section="models"/>);
  await user.click(await screen.findByRole("button", { name:"排序与默认" }));
  const editor = within(screen.getByRole("dialog"));
  expect(editor.getByRole("radio", { name:"设为默认模型，Gamma" }).getAttribute("aria-checked")).toBe("true");
  expect(editor.getByText("默认预览")).toBeTruthy();
  const [first, second] = editor.getAllByRole("listitem");
  const dataTransfer = { setData: vi.fn() };
  fireEvent.dragStart(first.querySelector('[draggable="true"]')!, { dataTransfer });
  fireEvent.dragOver(second, { dataTransfer });
  fireEvent.drop(second, { dataTransfer });
  expect(editor.getAllByRole("listitem")[0].textContent).toContain("Beta");
  expect(within(second).getByText("默认预览")).toBeTruthy();
  expect(editor.getByRole("radio", { name:"设为默认模型，Gamma" }).getAttribute("aria-checked")).toBe("true");
  await user.click(editor.getByRole("button", { name:"取消" }));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name:"排序与默认" })));
});

it("lets a name select a default and keeps keyboard focus with its row at the sort boundary", async () => {
  const user = userEvent.setup();
  vi.stubGlobal("fetch", vi.fn(async () => response(displayCatalog())));
  render(<ModelRoutingPage section="models" />);
  await user.click(await screen.findByRole("button", { name:"排序与默认" }));
  const editor = within(screen.getByRole("dialog"));
  await user.click(editor.getByText("Beta"));
  expect(editor.getByRole("radio", {name:"设为默认模型，Beta"}).getAttribute("aria-checked")).toBe("true");
  editor.getByRole("button", {name:"上移 Beta"}).focus();
  await user.keyboard("{Enter}");
  expect(editor.getAllByRole("listitem")[0].textContent).toContain("Beta");
  expect(document.activeElement).toBe(editor.getByRole("button", {name:"下移 Beta"}));
  await user.keyboard("{Enter}");
  expect(editor.getAllByRole("listitem")[1].textContent).toContain("Beta");
  expect(document.activeElement).toBe(editor.getByRole("button", {name:"下移 Beta"}));
  await user.click(editor.getByText("Gamma"));
  expect(editor.getByRole("radio", {name:"设为默认模型，Beta"}).getAttribute("aria-checked")).toBe("true");
});

it("previews only published streaming models while a busy Key does not reorder the menu", async () => {
  const user = userEvent.setup();
  const live = displayCatalog();
  live.bindings[0].capabilities = ["tools"];
  live.logical_models[2].enabled = true;
  live.logical_models[2].published = false;
  vi.stubGlobal("fetch", vi.fn(async () => response(live)));
  render(<ModelRoutingPage section="models"/>);
  await user.click(await screen.findByRole("button", { name: "排序与默认" }));
  const editor = within(screen.getByRole("dialog"));
  const items = editor.getAllByRole("listitem");
  expect(items.map(row => row.textContent?.match(/Alpha|Beta|Gamma/)?.[0])).toEqual(["Alpha", "Beta", "Gamma"]);
  expect(within(items[0]).getByRole("radio").hasAttribute("disabled")).toBe(true);
  expect(within(items[1]).getByText("默认预览")).toBeTruthy();
  expect(within(items[1]).getByRole("radio").hasAttribute("disabled")).toBe(false);
  expect(within(items[2]).getByText("未发布")).toBeTruthy();
  expect(within(items[2]).getByRole("radio").hasAttribute("disabled")).toBe(true);
});

it("keeps a draft on a rejected pin, then lets the admin save the same order with automatic selection", async () => {
  const user = userEvent.setup();
  const live = displayCatalog();
  const attempts: unknown[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith("/catalog")) return response(live);
    const body = JSON.parse(String(init.body));
    attempts.push(body);
    if (body.default_model_id) return response({ detail: { code: "routing_invalid_input" } }, 422);
    live.logical_models = body.model_ids.map((id: string) => live.logical_models.find(item => item.id === id)!);
    return response(null, 204);
  }));
  render(<ModelRoutingPage section="models" />);
  await user.click(await screen.findByRole("button", { name: "排序与默认" }));
  const editor = within(screen.getByRole("dialog"));
  await user.click(editor.getByRole("button", { name: "上移 Beta" }));
  await user.click(editor.getByText("Alpha"));
  await user.click(editor.getByRole("button", { name: "保存" }));
  const alert = await editor.findByRole("alert");
  expect(document.activeElement).toBe(alert);
  expect(alert.textContent).toContain("跟随排序");
  expect(editor.getAllByRole("listitem")[0].textContent).toContain("Beta");
  await user.click(editor.getByRole("radio", { name: "跟随排序" }));
  await user.click(editor.getByRole("button", { name: "保存" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const order = { revision: "version-a", model_ids: ["beta", "alpha", "gamma"] };
  expect(attempts).toEqual([{ ...order, default_model_id: "alpha" }, { ...order, default_model_id: null }]);
});

const protocolOptions = [
  { id: "openai-compatible", name: "OpenAI 兼容", uses_profiles: true, discovery: true, supports_vision: true, secret_label: "API Key" },
  { id: "anthropic", name: "Anthropic Messages", uses_profiles: false, discovery: true, supports_vision: true, secret_label: "API Key", hint: "自动添加 messages 路径。" },
  { id: "vendor-text", name: "企业文本", supports_tools: false, uses_profiles: false, discovery: false, supports_vision: false, secret_label: "访问令牌" },
  { id: "ollama-local", name: "Ollama 内网", uses_profiles: false, discovery: true, supports_vision: true, secret_label: "", operator_only: true },
];
const nativeCatalog = {
  provider_protocols: protocolOptions,
  provider_presets: [
    { name: "Anthropic", protocol: "anthropic", base_url: "https://api.anthropic.com/v1/" },
    { name: "企业预设", protocol: "vendor-text", base_url: "https://text.example/v2/" },
  ],
};

function providerConsole(options: { native?: boolean; empty?: boolean; custom?: boolean; templates?: boolean; fail?: boolean } = {}) {
  document.cookie = "csrf_token=console-test";
  const third = { ...catalog.providers[0], id: "new-provider", name: "Vendor", endpoint_profile: null, base_url: "https://vendor.example/v1/" };
  const added = { ...catalog.keys[0], id: "new-key", name: "Project", provider_id: third.id, binding_count: 0 };
  let saved = false;
  const writes: { url: string; body: Record<string, unknown> }[] = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/catalog")) {
      return response({
        ...unified,
        ...(options.native ? nativeCatalog : {}),
        providers: [...(options.empty ? [] : catalog.providers), ...(saved ? [third] : [])],
        keys: [...(options.empty ? [] : catalog.keys), ...(saved ? [added] : [])],
      });
    }
    if (url.endsWith("/endpoint-profiles")) {
      return response({ profiles: options.templates === false ? [] : [{ id: "local" }], allow_custom_providers: options.custom !== false });
    }
    if (init?.method === "POST") {
      expect((init.headers as Headers).get("X-CSRF-Token")).toBe("console-test");
      writes.push({ url, body: init.body ? JSON.parse(String(init.body)) : {} });
      if (options.fail) return response({ detail: { code: "routing_invalid_base_url" } }, 422);
      if (url.endsWith("/providers")) {
        saved = true;
        return response({ id: third.id, revision: 1 }, 201);
      }
      if (url.endsWith("/keys")) {
        if (options.native) Object.assign(third, JSON.parse(String(init.body)).new_provider);
        saved = true;
        return response({ id: added.id, provider_id: third.id, revision: 1 }, 201);
      }
      if (url.endsWith("/sync")) return response({ models: ["example-1", "example-2"], truncated: false });
      return response({ id: "created" }, 201);
    }
    return response({}, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<ModelRoutingPage section="keys" />);
  return { user: userEvent.setup(), writes };
}

it("provider onboarding creates a custom provider and first Key atomically, then binds the new model to that exact Key", async () => {
  const { user, writes } = providerConsole();
  await user.click(await screen.findByRole("button", { name: "新增 Key" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByRole("combobox", { name: "所属供应商" }).textContent).toContain("Local");
  await user.click(dialog.getByRole("radio", { name: "新供应商" }));
  expect(dialog.queryByRole("combobox", { name: "所属供应商" })).toBeNull();
  await user.type(dialog.getByRole("textbox", { name: "供应商名称" }), "Vendor");
  await user.type(dialog.getByRole("textbox", { name: "API Base URL" }), "https://vendor.example/v1");
  await user.type(dialog.getByRole("textbox", { name: "Key 名称" }), "Project");
  await user.type(dialog.getByLabelText(/API Key/), "offline-secret");
  expect(writes).toEqual([]);
  await user.click(dialog.getByRole("button", { name: "确认" }));
  const next = await screen.findByRole("button", { name: "为此 Key 添加模型" });
  expect(writes).toEqual([{
    url: "/api/model-routing/keys",
    body: { new_provider: { name: "Vendor", base_url: "https://vendor.example/v1" }, name: "Project",
      secret: "offline-secret", max_concurrency: 1, priority: 0, weight: 1 },
  }]);
  expect(document.body.textContent).not.toContain("offline-secret");
  expect(screen.getByText("https://vendor.example/v1/")).toBeTruthy();
  await user.click(next);
  const model = within(screen.getByRole("dialog", { name: "新增逻辑模型" }));
  expect(model.getByRole("combobox", { name: "绑定密钥" }).textContent).toContain("Project");
  expect(model.getByRole("combobox", { name: "推理协议" }).textContent).toContain("自动匹配");
  await user.click(model.getByRole("combobox", { name: "上游模型" }));
  await user.type(await screen.findByPlaceholderText("搜索模型 ID"), "example-2");
  expect(screen.queryByRole("option", { name: "example-1" })).toBeNull();
  await user.click(await screen.findByRole("option", { name: "example-2" }));
  await user.click(screen.getByRole("button", { name: "完成" }));
  expect((model.getByRole("textbox", { name: "名称" }) as HTMLInputElement).value).toBe("example-2");
  expect(model.queryByRole("textbox", { name: "上游模型 ID" })).toBeNull();
  await user.click(model.getByRole("button", { name: "确认" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(writes[1].url).toBe("/api/model-routing/keys/new-key/sync");
  expect(writes[2]).toEqual({
    url: "/api/model-routing/models",
    body: { name: "example-2", first_binding: { key_id: "new-key", display_name: "example-2", upstream_model_id: "example-2", capabilities: ["streaming"] } },
  });
});

it("provider onboarding starts from zero providers and zero templates and keeps a rejected draft", async () => {
  const { user, writes } = providerConsole({ empty: true, templates: false, fail: true });
  await user.click(await screen.findByRole("button", { name: "新增 Key" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.queryByRole("combobox", { name: "所属供应商" })).toBeNull();
  await user.type(dialog.getByRole("textbox", { name: "供应商名称" }), "Vendor");
  const base = dialog.getByRole("textbox", { name: "API Base URL" }) as HTMLInputElement;
  await user.type(base, "https://vendor.example/v1/chat/completions");
  await user.type(dialog.getByRole("textbox", { name: "Key 名称" }), "Team");
  await user.type(dialog.getByLabelText(/API Key/), "offline-secret");
  await user.click(dialog.getByRole("button", { name: "确认" }));
  expect(writes).toHaveLength(0);
  expect((await dialog.findByRole("alert")).textContent).toContain("API Base URL");
  await user.clear(base);
  await user.type(base, "https://vendor.example/v1");
  expect((dialog.getByLabelText(/API Key/) as HTMLInputElement).value).toBe("");
  await user.type(dialog.getByLabelText(/API Key/), "offline-secret");
  await user.click(dialog.getByRole("button", { name: "确认" }));
  expect((await dialog.findByRole("alert")).textContent).toContain("公网 HTTPS");
  expect(base.value).toBe("https://vendor.example/v1");
  expect(writes).toHaveLength(1);
  expect(dialog.getByRole("alert").textContent).not.toContain("offline-secret");
});

it("provider onboarding discards the inactive branch and keeps adding a Key to an existing provider", async () => {
  const { user, writes } = providerConsole();
  await user.click(await screen.findByRole("button", { name: "新增 Key" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.click(dialog.getByRole("radio", { name: "新供应商" }));
  await user.type(dialog.getByRole("textbox", { name: "供应商名称" }), "Discard this");
  await user.type(dialog.getByRole("textbox", { name: "API Base URL" }), "https://vendor.example/v1");
  await user.click(dialog.getByRole("radio", { name: "已有供应商" }));
  await user.type(dialog.getByRole("textbox", { name: "Key 名称" }), "Existing");
  await user.type(dialog.getByLabelText(/API Key/), "offline-secret");
  await user.click(dialog.getByRole("button", { name: "确认" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(writes[0]?.body).toEqual({ name: "Existing", provider_id: "provider", secret: "offline-secret", max_concurrency: 1, priority: 0, weight: 1 });
});

it("provider onboarding preserves a deployment that permits only approved templates", async () => {
  const { user, writes } = providerConsole({ custom: false, empty: true });
  await user.click(await screen.findByRole("button", { name: "新增 Key" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.queryByRole("textbox", { name: "API Base URL" })).toBeNull();
  await user.type(dialog.getByRole("textbox", { name: "供应商名称" }), "Vendor");
  await user.click(dialog.getByRole("combobox", { name: "地址模板" }));
  await user.click(await screen.findByRole("option", { name: "local" }));
  await user.type(dialog.getByRole("textbox", { name: "Key 名称" }), "Protected");
  await user.type(dialog.getByLabelText(/API Key/), "offline-secret");
  await user.click(dialog.getByRole("button", { name: "确认" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(writes[0].body.new_provider).toEqual({ name: "Vendor", endpoint_profile: "local" });
  expect(writes[0].body.endpoint_profile).toBeUndefined();
});

it("provider onboarding also accepts a standalone provider and lets a Key's synced candidates create a new model", async () => {
  const { user, writes } = providerConsole();
  await user.click(await screen.findByRole("button", { name: "新增供应商" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.type(dialog.getByRole("textbox", { name: "供应商名称" }), "Vendor");
  await user.type(dialog.getByRole("textbox", { name: "API Base URL" }), "https://vendor.example/v1");
  await user.click(dialog.getByRole("button", { name: "确认" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(writes[0]).toEqual({ url: "/api/model-routing/providers", body: { name: "Vendor", base_url: "https://vendor.example/v1" } });
  await user.click(screen.getByRole("button", { name: "Primary 操作，更多操作" }));
  await user.click(await screen.findByRole("menuitem", { name: "同步模型" }));
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "确认" }));
  await user.click(await screen.findByRole("button", { name: "为此 Key 添加模型" }));
  const model = within(screen.getByRole("dialog"));
  await user.type(model.getByRole("textbox", { name: "名称" }), "New");
  await user.click(model.getByRole("combobox", { name: "上游模型" }));
  await user.click(await screen.findByRole("option", { name: "example-2" }));
  await user.click(screen.getByRole("button", { name: "完成" }));
  await user.click(model.getByRole("button", { name: "确认" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(writes[2].body.name).toBe("New");
  expect(writes[2].body.first_binding).toMatchObject({ key_id: "key", upstream_model_id: "example-2" });
});


it("provider onboarding reuses the standalone provider without offering endpoint overrides and preserves advanced limits", async () => {
  const { user, writes } = providerConsole();
  await user.click(await screen.findByRole("button", { name: "新增供应商" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.type(dialog.getByRole("textbox", { name: "供应商名称" }), "Vendor");
  await user.type(dialog.getByRole("textbox", { name: "API Base URL" }), "https://vendor.example/v1");
  await user.click(dialog.getByRole("button", { name: "确认" }));
  await user.click(await screen.findByRole("button", { name: "为此供应商添加 Key" }));
  const key = within(screen.getByRole("dialog", { name: "新增 API Key" }));
  expect(key.getByRole("combobox", { name: "所属供应商" }).textContent).toContain("Vendor");
  expect(key.queryByRole("combobox", { name: "地址模板" })).toBeNull();
  expect(key.getByText("https://vendor.example/v1/")).toBeTruthy();
  await user.type(key.getByRole("textbox", { name: "Key 名称" }), "Custom 2");
  await user.type(key.getByLabelText(/API Key/), "offline-secret");
  await user.click(key.getByText("高级设置"));
  await user.type(key.getByLabelText(/共享额度组/), "team");
  fireEvent.change(key.getByRole("spinbutton", { name: "并发上限" }), { target: { value: "6" } });
  await user.click(key.getByText("高级设置"));
  await user.click(key.getByRole("button", { name: "确认" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(writes[1].body).toEqual({ name: "Custom 2", secret: "offline-secret", max_concurrency: 6, weight: 1, priority: 0,
    quota_group_id: "team", provider_id: "new-provider" });
});

it("provider onboarding can explicitly choose a template instead of the custom URL and clears credentials on switching vendor", async () => {
  const { user, writes } = providerConsole();
  await user.click(await screen.findByRole("button", { name: "新增 Key" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.type(dialog.getByLabelText(/API Key/), "wrong-vendor-secret");
  await user.click(dialog.getByRole("radio", { name: "新供应商" }));
  expect((dialog.getByLabelText(/API Key/) as HTMLInputElement).value).toBe("");
  await user.type(dialog.getByRole("textbox", { name: "供应商名称" }), "Template partner");
  await user.type(dialog.getByRole("textbox", { name: "API Base URL" }), "https://discard.example/v1");
  await user.click(dialog.getByRole("button", { name: "使用地址模板" }));
  expect(dialog.queryByRole("textbox", { name: "API Base URL" })).toBeNull();
  await user.click(dialog.getByRole("combobox", { name: "地址模板" }));
  await user.click(await screen.findByRole("option", { name: "local" }));
  await user.type(dialog.getByRole("textbox", { name: "Key 名称" }), "Shared");
  await user.type(dialog.getByLabelText(/API Key/), "right-vendor-secret");
  await user.click(dialog.getByRole("button", { name: "确认" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(writes[0].body).toMatchObject({ new_provider: { name: "Template partner", endpoint_profile: "local" }, secret: "right-vendor-secret" });
  expect(JSON.stringify(writes)).not.toContain("discard.example");
});

it("native protocols use editable presets, clear credentials and bind Claude without an OpenAI profile", async () => {
  const { user, writes } = providerConsole({ empty: true, native: true });
  await user.click(await screen.findByRole("button", { name: "新增 Key" }));
  const form = within(screen.getByRole("dialog"));
  const secret = () => form.getByLabelText(/API Key/) as HTMLInputElement;
  await user.type(secret(), "old-secret");
  await user.click(form.getByRole("combobox", { name: "供应商预设" }));
  await user.click(await screen.findByRole("option", { name: "Anthropic" }));
  expect(secret().value).toBe("");
  expect(form.getByRole("combobox", { name: "接入协议" }).textContent).toContain("Anthropic Messages");
  expect((form.getByRole("textbox", { name: "供应商名称" }) as HTMLInputElement).value).toBe("Anthropic");
  expect((form.getByRole("textbox", { name: "API Base URL" }) as HTMLInputElement).value).toBe("https://api.anthropic.com/v1/");
  expect(form.getByText(/自动添加 messages 路径/)).toBeTruthy();
  await user.type(form.getByRole("textbox", { name: "供应商名称" }), " EU");
  await user.type(form.getByRole("textbox", { name: "Key 名称" }), "Claude");
  await user.type(secret(), "native-test");
  expect(writes).toHaveLength(0);
  await user.click(form.getByRole("button", { name: "确认" }));
  await user.click(await screen.findByRole("button", { name: "为此 Key 添加模型" }));
  expect(writes[0].body.new_provider).toEqual({ name: "Anthropic EU", protocol: "anthropic", base_url: "https://api.anthropic.com/v1/" });
  const model = within(screen.getByRole("dialog"));
  expect(model.queryByRole("combobox", { name: "推理协议" })).toBeNull();
  expect(model.getByText(/Anthropic Messages/)).toBeTruthy();
  await user.type(model.getByRole("textbox", { name: "名称" }), "Claude");
  await user.click(model.getByRole("button", { name: "手动输入" }));
  await user.type(model.getByRole("textbox", { name: "上游模型 ID" }), "claude-for-test");
  await user.click(model.getByRole("checkbox", { name: "工具调用" }));
  await user.click(model.getByRole("button", { name: "确认" }));
  await waitFor(() => expect(writes).toHaveLength(3));
  expect(writes[2].body).toEqual({ name: "Claude", first_binding: { key_id: "new-key", display_name: "claude-for-test", upstream_model_id: "claude-for-test", capabilities: ["streaming", "tools"] } });
});

it("native protocols can be selected independently and restrict discovery, credentials and unsupported features", async () => {
  const { user, writes } = providerConsole({ empty: true, native: true });
  await user.click(await screen.findByRole("button", { name: "新增 Key" }));
  const form = within(screen.getByRole("dialog"));
  await user.type(form.getByLabelText(/API Key/), "old-secret");
  await user.click(form.getByRole("combobox", { name: "接入协议" }));
  expect(screen.queryByRole("option", { name: "Ollama 内网" })).toBeNull();
  await user.click(await screen.findByRole("option", { name: "企业文本" }));
  expect((form.getByLabelText(/访问令牌/) as HTMLInputElement).value).toBe("");
  await user.type(form.getByRole("textbox", { name: "供应商名称" }), "Team");
  await user.type(form.getByRole("textbox", { name: "API Base URL" }), "https://team.example/api");
  await user.type(form.getByRole("textbox", { name: "Key 名称" }), "Token");
  await user.type(form.getByLabelText(/访问令牌/), "test-token");
  await user.click(form.getByRole("button", { name: "确认" }));
  const add = await screen.findByRole("button", { name: "为此 Key 添加模型" });
  expect(writes[0].body.new_provider).toEqual({ name: "Team", protocol: "vendor-text", base_url: "https://team.example/api" });
  expect(screen.queryByRole("button", { name: "测试" })).toBeNull();
  await user.click(add);
  const model = within(screen.getByRole("dialog"));
  expect(model.getByText(/手动填写上游模型 ID/)).toBeTruthy();
  expect(model.queryByRole("checkbox", { name: "工具调用" })).toBeNull();
  expect(model.getByText(/仅支持聊天/)).toBeTruthy();
  expect(model.queryByRole("checkbox", { name: "内嵌图片" })).toBeNull();
});

it("native protocols allow anonymous local connections only through registered destinations", async () => {
  const { user, writes } = providerConsole({ empty: true, native: true });
  await user.click(await screen.findByRole("button", { name: "新增 Key" }));
  const form = within(screen.getByRole("dialog"));
  await user.click(form.getByRole("button", { name: "使用地址模板" }));
  await user.click(form.getByRole("combobox", { name: "接入协议" }));
  await user.click(await screen.findByRole("option", { name: "Ollama 内网" }));
  expect(form.queryByLabelText(/API Key/)).toBeNull();
  await user.click(form.getByRole("combobox", { name: "地址模板" }));
  await user.click(await screen.findByRole("option", { name: "local" }));
  await user.type(form.getByRole("textbox", { name: "供应商名称" }), "Ollama");
  await user.type(form.getByRole("textbox", { name: "Key 名称" }), "Local");
  await user.click(form.getByRole("button", { name: "确认" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0].body.new_provider).toEqual({ name: "Ollama", protocol: "ollama-local", endpoint_profile: "local" });
  expect(writes[0].body).not.toHaveProperty("secret");
});


it("keeps generic Responses independent of limits, and switches to a fixed native protocol with its Key", async () => {
  const state = {
    ...unified,
    ...nativeCatalog,
    inference_profiles: [...unified.inference_profiles, {id:"builtin-responses",protocol:"openai-responses",context_window:null,max_tokens:null,supports_vision:true}],
    providers: [...unified.providers, {...unified.providers[0], id:"p2", protocol:"anthropic"}],
    keys: [...unified.keys, {...unified.keys[0], id:"k2", name:"Claude", provider_id:"p2"}],
  };
  const writes: Record<string, unknown>[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url:string, init?:RequestInit) => {
    if (url.endsWith("/catalog")) return response(state);
    if (url.endsWith("/keys/k2/sync")) return response({models: [], truncated: false});
    if (init?.method === "POST") {
      writes.push(JSON.parse(String(init.body)));
      return response({id:"new"},201);
    }
    return response({},404);
  }));
  const user=userEvent.setup();
  render(<ModelRoutingPage section="models"/>);
  await user.click(await screen.findByRole("button",{name:"新增逻辑模型"}));
  const dialog=within(screen.getByRole("dialog"));
  await user.type(dialog.getByRole("textbox",{name:"名称"}),"New agent");
  await user.click(dialog.getByRole("combobox",{name:"推理协议"}));
  await user.click(await screen.findByRole("option",{name:"Responses · 通用"}));
  expect(dialog.getByText(/思考强度按模型匹配/)).toBeTruthy();
  expect(dialog.queryByText(/24,576/)).toBeNull();
  await user.click(dialog.getByRole("combobox",{name:"绑定密钥"}));
  await user.click(await screen.findByRole("option",{name:"Claude"}));
  expect(dialog.queryByRole("combobox",{name:"推理协议"})).toBeNull();
  await user.click(await dialog.findByRole("button",{name:"手动输入"}));
  await user.type(await dialog.findByRole("textbox",{name:"上游模型 ID"}),"sample");
  await user.click(dialog.getByRole("button",{name:"确认"}));
  await waitFor(()=>expect(writes).toHaveLength(1));
  expect(writes[0]).not.toHaveProperty("inference_profile");
});

it("loads only the chosen Key, cancels stale discovery and allows deferring the binding", async () => {
  const keys = [...catalog.keys, { ...catalog.keys[0], id: "second", name: "Backup" }];
  let pending: AbortSignal | undefined;
  let saved: unknown;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/catalog")) return response({ ...unified, keys });
    if (url.endsWith("/keys/key/sync")) {
      pending = init?.signal ?? undefined;
      return new Promise(() => {});
    }
    if (url.endsWith("/keys/second/sync")) return response({ models: ["upstream"], truncated: false });
    if (url.endsWith("/models")) saved = JSON.parse(String(init?.body));
    return response({});
  }));
  const user = userEvent.setup();
  render(<ModelRoutingPage section="models" />);
  await user.click(await screen.findByRole("button", { name: "新增逻辑模型" }));
  const dialog = within(screen.getByRole("dialog"));
  const choose = async (name: string) => {
    await user.click(dialog.getByRole("combobox", { name: "绑定密钥" }));
    await user.click(await screen.findByRole("option", { name }));
  };
  expect(pending).toBeUndefined();
  expect(dialog.queryByRole("combobox", { name: "上游模型" })).toBeNull();
  await choose("Primary");
  await waitFor(() => expect(pending?.aborted).toBe(false));
  await choose("Backup");
  expect(pending?.aborted).toBe(true);
  await user.click(await dialog.findByText("请选择模型"));
  await user.click(await screen.findByRole("option", { name: "upstream" }));
  await user.click(screen.getByRole("button", { name: "完成" }));
  const name = dialog.getByRole("textbox", { name: "名称" }) as HTMLInputElement;
  expect(name.value).toBe("upstream");
  await choose("稍后绑定");
  expect(name.value).toBe("");
  await user.type(name, "Draft");
  await user.click(dialog.getByRole("button", { name: "确认" }));
  await waitFor(() => expect(saved).toEqual({ name: "Draft" }));
});

it("retries empty lists in new bindings, marks duplicates and submits the selected model", async () => {
  let requests = 0;
  let saved: unknown;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/catalog")) return response(unified);
    if (url.endsWith("/keys/key/sync")) return response({ models: ++requests === 1 ? [] : ["upstream", "new-model"], truncated: true });
    if (url.endsWith("/bindings")) saved = JSON.parse(String(init?.body));
    return response({});
  }));
  const user = userEvent.setup();
  render(<ModelRoutingPage section="models" />);
  await user.click(await screen.findByRole("button", { name: "新增绑定" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.click(await dialog.findByRole("button", { name: "重试" }));
  expect(await dialog.findByText(/仅显示部分模型/)).toBeTruthy();
  await user.click(dialog.getByRole("combobox", { name: "上游模型" }));
  expect((await screen.findByRole("option", { name: "upstream（已绑定）" })).getAttribute("aria-disabled")).toBe("true");
  await user.click(await screen.findByRole("option", { name: "new-model" }));
  await user.click(dialog.getByRole("button", { name: "确认" }));
  await waitFor(() => expect(saved).toMatchObject({ key_id: "key", upstream_model_id: "new-model", display_name: "new-model" }));
  expect(requests).toBe(2);
});

it("explains blocked DNS, keeps the picker visible and recovers without typing an ID", async () => {
  let count = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.endsWith("/catalog")) return response(unified);
    if (url.endsWith("/keys/key/sync")) return ++count === 1
      ? response({ detail: { code: "routing_endpoint_not_public", message: "private debug details" } }, 502)
      : response({ models: ["example-chat"], truncated: false });
    return response({}, 404);
  }));
  const user = userEvent.setup();
  render(<ModelRoutingPage section="models" />);
  await user.click(await screen.findByRole("button", { name: "新增逻辑模型" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(await dialog.findByText(/无法将供应商域名解析为公网 IP/)).toBeTruthy();
  expect(document.body.textContent).not.toContain("private debug details");
  expect(dialog.queryByRole("textbox", { name: "上游模型 ID" })).toBeNull();
  await user.click(dialog.getByRole("button", { name: "重试" }));
  await user.click(await dialog.findByText("请选择模型"));
  await user.click(await screen.findByRole("option", { name: "example-chat" }));
  await user.click(screen.getByRole("button", { name: "完成" }));
  expect((dialog.getByRole("textbox", { name: "名称" }) as HTMLInputElement).value).toBe("example-chat");
});

function batchSetup(failOnce?: string, models = ["upstream", "gpt-5.5", "gpt-4.1", "deepseek-chat", "text-embedding-3-small", "other"], outputs = false,
  probe?: (model: string, check: string) => unknown) {
  const data = {
    ...unified,
    capability_probes: !!probe,
    ultra_configurable: true,
    responses_output_options: outputs,
    providers: [{ ...catalog.providers[0], endpoint_profile: null, protocol: "openai-compatible", base_url: "https://api.openai.com/v1/" }],
    pricing_available: true,
    effort_presets: {
      "gpt-6.3-astra": ["low", "medium", "high", "xhigh", "max"],
      "gpt-6.2-sol": ["low", "medium", "high", "xhigh", "max"],
      "gpt-6.1-terra": ["none", "low", "medium", "high", "xhigh", "max"],
      "gpt-6-luna": ["none", "low", "medium", "high", "xhigh", "max"],
    },
    inference_profiles: [
      { id: "builtin-responses", protocol: "openai-responses", supports_vision: true },
      { id: "deepseek-chat", protocol: "deepseek-chat", supports_vision: false },
    ],
  };
  const writes: { name: string; inference_profile?: string; multiplier: string; first_binding: { upstream_model_id: string; capabilities: string[] } }[] = [];
  const mock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/catalog")) return response(data);
    if (url.endsWith("/library")) return response({ library: [], multipliers: {} });
    if (probe && url.endsWith("/capabilities")) {
      const { upstream_model_id, check } = JSON.parse(String(init?.body));
      return response(await probe(upstream_model_id, check));
    }
    if (url.endsWith("/sync")) return response({ models, truncated: false });
    if (url.endsWith("/models") && init?.method === "POST") {
      const body = JSON.parse(String(init.body));
      writes.push(body);
      if (failOnce === body.first_binding.upstream_model_id) {
        failOnce = undefined;
        return response({}, 422);
      }
      return response({ id: "new-" + writes.length }, 201);
    }
    return response({}, 404);
  });
  vi.stubGlobal("fetch", mock);
  render(<ModelRoutingPage section="models" />);
  return { user: userEvent.setup(), writes, mock };
}

it("keeps cross-search selections and saves separate names and protocols without sending probes", async () => {
  const { user, writes, mock } = batchSetup();
  await user.click(await screen.findByRole("button", { name: "新增逻辑模型" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.click(await dialog.findByText("请选择模型"));
  expect((screen.getByRole("option", { name: /upstream/ }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.queryByRole("option", { name: /text-embedding/ })).toBeNull();
  const search = screen.getByPlaceholderText("搜索模型 ID");
  await user.type(search, "gpt");
  await user.click(screen.getByRole("button", { name: /全选搜索结果/ }));
  await user.clear(search);
  await user.type(search, "deepseek");
  await user.click(screen.getByRole("option", { name: "deepseek-chat" }));
  await user.click(screen.getByRole("button", { name: "完成" }));
  const alias = dialog.getByRole("textbox", { name: "gpt-5.5 的名称" });
  await user.clear(alias);
  await user.type(alias, "Primary model");
  await user.click(dialog.getByRole("button", { name: "0.8×" }));
  expect(writes).toHaveLength(0);
  await user.click(dialog.getByRole("button", { name: "添加 3 个模型" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(writes.map((entry) => entry.name)).toEqual(["Primary model", "gpt-4.1", "deepseek-chat"]);
  expect(writes.map((entry) => entry.inference_profile)).toEqual(["builtin-responses", "builtin-responses", "deepseek-chat"]);
  expect(writes.map((entry) => entry.first_binding.upstream_model_id)).toEqual(["gpt-5.5", "gpt-4.1", "deepseek-chat"]);
  for (const entry of writes) expect(entry).toMatchObject({ multiplier: "0.8", first_binding: { key_id: "key" } });
  expect(writes.map((entry) => entry.first_binding.capabilities)).toEqual([
    ["streaming", "tools", "image"], ["streaming", "tools", "image"], ["streaming", "tools"],
  ]);
  expect(mock.mock.calls.some(([url]) => url.endsWith("/test"))).toBe(false);
});

it("retains only unsuccessful models for retry and allows manual protocol override", async () => {
  const { user, writes } = batchSetup("gpt-4.1");
  await user.click(await screen.findByRole("button", { name: "新增逻辑模型" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.click(await dialog.findByText("请选择模型"));
  await user.click(screen.getByRole("button", { name: /全选 \(4\)/ }));
  await user.click(screen.getByRole("button", { name: "完成" }));
  await user.click(dialog.getByRole("button", { name: "添加 4 个模型" }));
  expect(await dialog.findByText(/已添加 3 个，1 个未完成/)).toBeTruthy();
  expect(dialog.getByRole("combobox", { name: "推理协议" }).textContent).toContain("自动匹配 · Responses");
  expect(dialog.getByRole("combobox", { name: "上游模型" }).textContent).toContain("gpt-4.1");
  expect(writes[3]).not.toHaveProperty("inference_profile");
  await user.click(dialog.getByRole("combobox", { name: "推理协议" }));
  await user.click(await screen.findByRole("option", { name: "Chat Completions" }));
  await user.click(dialog.getByRole("button", { name: "确认" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(writes.map((entry) => entry.name)).toEqual(["gpt-5.5", "gpt-4.1", "deepseek-chat", "other", "gpt-4.1"]);
  expect(writes[4]).not.toHaveProperty("inference_profile");
});

it("matches Responses and all three capabilities for a batch of GPT-6 models", async () => {
  const ids = ["gpt-6.3-astra", "gpt-6.2-sol", "gpt-6.1-terra"];
  const { user, writes } = batchSetup(undefined, ids);
  await user.click(await screen.findByRole("button", { name: "新增逻辑模型" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.click(await dialog.findByText("请选择模型"));
  for (const name of ids) await user.click(await screen.findByRole("option", { name }));
  await user.click(screen.getByRole("button", { name: "完成" }));
  expect(dialog.queryByText("能力待确认")).toBeNull();
  expect(dialog.getAllByText(/在聊天里写代码/)).toHaveLength(3);
  await user.click(dialog.getByRole("button", { name: "添加 3 个模型" }));
  await waitFor(() => expect(writes).toHaveLength(3));
  expect(writes).toMatchObject(ids.map((name) => ({
    name, inference_profile: "builtin-responses", first_binding: { capabilities: ["streaming", "tools", "image"] },
  })));
});

it("suggests capabilities for one model and restores them after a manual change", async () => {
  const { user, writes } = batchSetup();
  await user.click(await screen.findByRole("button", { name: "新增逻辑模型" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.click(await dialog.findByText("请选择模型"));
  await user.click(screen.getByRole("option", { name: "gpt-5.5" }));
  await user.click(screen.getByRole("button", { name: "完成" }));
  for (const name of ["流式", "工具调用", "内嵌图片"]) {
    expect(dialog.getByRole("checkbox", { name }).getAttribute("aria-checked")).toBe("true");
  }
  await user.click(dialog.getByRole("checkbox", { name: "工具调用" }));
  expect(dialog.getByRole("checkbox", { name: "工具调用" }).getAttribute("aria-checked")).toBe("false");
  await user.click(dialog.getByRole("button", { name: "恢复自动匹配" }));
  expect(dialog.getByRole("checkbox", { name: "工具调用" }).getAttribute("aria-checked")).toBe("true");
  await user.click(dialog.getByRole("combobox", { name: "推理协议" }));
  await user.click(await screen.findByRole("option", { name: "DeepSeek Chat" }));
  expect(dialog.queryByRole("checkbox", { name: "内嵌图片" })).toBeNull();
  expect(dialog.queryByRole("checkbox", { name: "模型原生联网搜索" })).toBeNull();
  await user.click(dialog.getByRole("button", { name: "确认" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0].first_binding.capabilities).toEqual(["streaming", "tools"]);
});

it("edits capabilities on a single batch row without touching its neighbors", async () => {
  const { user, writes } = batchSetup();
  await user.click(await screen.findByRole("button", { name: "新增逻辑模型" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.click(await dialog.findByText("请选择模型"));
  for (const name of ["gpt-5.5", "gpt-4.1", "other"]) await user.click(screen.getByRole("option", { name }));
  await user.click(screen.getByRole("button", { name: "完成" }));
  expect(dialog.getByText("能力待确认")).toBeTruthy();
  const summary = dialog.getByText("gpt-4.1 的能力").closest("summary")!;
  await user.click(summary);
  await user.click(within(summary.parentElement!).getByRole("checkbox", { name: "工具调用" }));
  await user.click(dialog.getByRole("button", { name: "添加 3 个模型" }));
  await waitFor(() => expect(writes).toHaveLength(3));
  expect(writes.map((entry) => entry.first_binding.capabilities)).toEqual([
    ["streaming", "tools", "image"], ["streaming", "image"], ["streaming"],
  ]);
});

it("submits the capability defaults of the selected upstream when adding a new binding", async () => {
  const { user, mock } = batchSetup();
  await user.click(await screen.findByRole("button", { name: "新增绑定" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.click(await dialog.findByText("请选择模型"));
  await user.click(await screen.findByRole("option", { name: "gpt-5.5" }));
  expect(dialog.getByRole("checkbox", { name: "内嵌图片" }).getAttribute("aria-checked")).toBe("true");
  await user.click(dialog.getByRole("button", { name: "确认" }));
  const call = mock.mock.calls.find(([url]) => url.endsWith("/bindings"));
  expect(JSON.parse(String(call?.[1]?.body)).capabilities.sort()).toEqual(["image", "streaming", "tools"]);
});

it("requires an explicit opt-in for hosted search on a Responses binding", async () => {
  const { user, writes } = batchSetup(undefined, ["gpt-6.1-terra"]);
  await user.click(await screen.findByRole("button", { name: "新增逻辑模型" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.click(await dialog.findByText("请选择模型"));
  await user.click(await screen.findByRole("option", { name: "gpt-6.1-terra" }));
  await user.click(screen.getByRole("button", { name: "完成" }));
  const toggle = dialog.getByRole("checkbox", { name: "模型原生联网搜索" });
  expect(toggle.getAttribute("aria-checked")).toBe("false");
  await user.click(toggle);
  await user.click(dialog.getByRole("button", { name: "确认" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0].first_binding.capabilities).toEqual(["streaming", "tools", "image", "web_search"]);
});

it("can turn off hosted search without changing other binding capabilities", async () => {
  const data = { ...unified, bindings: [{ ...unified.bindings[0], capabilities: ["tools", "streaming", "web_search", "future"] }] };
  const mock = vi.fn(async (path: string, _options?: RequestInit) => path.endsWith("/bindings/b1") ? response({ revision: 8 }) : response(data));
  vi.stubGlobal("fetch", mock);
  const user = userEvent.setup();
  render(<ModelRoutingPage section="models"/>);
  await user.click(within(await screen.findByRole("table", { name: "模型绑定" })).getByRole("button", { name: "编辑" }));
  const dialog = within(screen.getByRole("dialog"));
  const toggle = dialog.getByRole("checkbox", { name: "模型原生联网搜索" });
  expect(toggle.getAttribute("aria-checked")).toBe("true");
  await user.click(toggle);
  await user.click(dialog.getByRole("button", { name: "确认" }));
  const call = mock.mock.calls.find(([path]) => path.endsWith("/bindings/b1"));
  expect(call?.[1]?.method).toBe("PATCH");
  expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({ revision: 7, capabilities: ["future", "tools", "streaming"] });
});

it("saves effort and advanced capabilities independently across a batch", async () => {
  const { user, writes } = batchSetup(undefined, ["gpt-6.3-astra", "gpt-6-luna"]);
  await user.click(await screen.findByRole("button", { name: "新增逻辑模型" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.click(await dialog.findByText("请选择模型"));
  for (const name of ["gpt-6.3-astra", "gpt-6-luna"]) await user.click(await screen.findByRole("option", { name }));
  await user.click(screen.getByRole("button", { name: "完成" }));
  const summary = dialog.getByText("gpt-6.3-astra 的能力").closest("summary")!;
  await user.click(summary);
  const row = within(summary.parentElement!);
  await user.click(row.getByRole("combobox", { name: "默认思考强度" }));
  expect(screen.queryByRole("option", { name: "关闭" })).toBeNull();
  await user.click(await screen.findByRole("option", { name: "极高" }));
  await user.click(row.getByRole("checkbox", { name: "启用 Ultra" }));
  await user.click(row.getByText("高级能力"));
  await user.click(row.getByRole("checkbox", { name: "并行工具" }));
  await user.click(summary);
  await user.click(dialog.getByRole("button", { name: "添加 2 个模型" }));
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[0]).toMatchObject({ ultra_enabled: true, default_effort: "xhigh", first_binding: { capabilities: ["streaming", "tools", "image", "parallel_tools"] } });
  expect(writes[1]).not.toHaveProperty("default_effort");
  expect(writes[1]).not.toHaveProperty("ultra_enabled");
  expect(writes[1].first_binding.capabilities).toEqual(["streaming", "tools", "image"]);
});

it("offers off for Luna and submits its selected default on creation", async () => {
  const { user, writes } = batchSetup(undefined, ["gpt-6-luna"], true);
  await user.click(await screen.findByRole("button", { name: "新增逻辑模型" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.click(await dialog.findByText("请选择模型"));
  await user.click(await screen.findByRole("option", { name: "gpt-6-luna" }));
  await user.click(screen.getByRole("button", { name: "完成" }));
  await user.click(dialog.getByRole("combobox", { name: "默认思考强度" }));
  await user.click(await screen.findByRole("option", { name: "关闭" }));
  await user.click(dialog.getByRole("button", { name: "确认" }));
  await waitFor(() => expect(writes[0]).toMatchObject({ default_effort: "none", first_binding: { capabilities: ["streaming", "tools", "image", "parallel_tools", "json_schema", "structured_streaming"] } }));
});

it.each(["逻辑模型", "模型绑定"])("edits a shared effort default in %s and keeps saved capabilities", async (table) => {
  const data = { ...unified, profile_efforts: { native: { values: ["low", "high", "max"], default: "high" } },
    logical_models: [{ ...unified.logical_models[0], default_effort: "max" }],
    bindings: [{ ...unified.bindings[0], capabilities: ["streaming", "json_schema", "future"] }] };
  const writes: unknown[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_path: string, options?: RequestInit) => {
    if (options?.method === "PATCH") writes.push(JSON.parse(String(options.body)));
    return response(data);
  }));
  const user = userEvent.setup();
  render(<ModelRoutingPage section="models"/>);
  await user.click(within(await screen.findByRole("table", { name: table })).getByRole("button", { name: "编辑" }));
  const dialog = within(screen.getByRole("dialog"));
  const control = dialog.getByRole("combobox", { name: "默认思考强度" });
  expect(control.textContent).toContain("高");
  await user.click(control);
  await user.click(await screen.findByRole("option", { name: "轻度" }));
  await user.click(dialog.getByRole("button", { name: "确认" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject(table === "逻辑模型" ? { revision: 2, default_effort: "low" }
    : { revision: 7, default_effort: "low", model_revision: 2, capabilities: ["future", "streaming", "json_schema"] });
});

it("applies the Responses recommendations to a saved binding only on request and preserves search", async () => {
  const data = {
    ...unified, responses_output_options: true,
    providers: [{ ...catalog.providers[0], base_url: "https://api.openai.com/v1/", endpoint_profile: null }],
    bindings: [{ ...unified.bindings[0], upstream_model_id: "gpt-6.3-astra", capabilities: ["tools", "streaming", "web_search"] }],
  };
  const writes: unknown[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_path: string, options?: RequestInit) => {
    if (options?.method === "PATCH") writes.push(JSON.parse(String(options.body)));
    return response(data);
  }));
  const user = userEvent.setup();
  render(<ModelRoutingPage section="models"/>);
  await user.click(within(await screen.findByRole("table", { name: "模型绑定" })).getByRole("button", { name: "编辑" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.click(dialog.getByText("高级能力"));
  const checked = (name: string) => dialog.getByRole("checkbox", { name }).getAttribute("aria-checked");
  expect(checked("并行工具")).toBe("false");
  await user.click(dialog.getByRole("button", { name: "应用推荐" }));
  for (const name of ["并行工具", "原生 JSON Schema", "结构化流式", "模型原生联网搜索"]) expect(checked(name)).toBe("true");
  expect(checked("JSON 模式")).toBe("false");
  await user.click(dialog.getByRole("button", { name: "确认" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject({ capabilities: ["tools", "parallel_tools", "streaming", "web_search", "json_schema", "structured_streaming"] });
});

it("auto-selects four advanced options per eligible model and respects per-row opt-outs", async () => {
  const { user, writes } = batchSetup(undefined, ["gpt-4.1", "gpt-4o-mini", "gpt-5.5"], true);
  await user.click(await screen.findByRole("button", { name: "新增逻辑模型" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.click(await dialog.findByText("请选择模型"));
  await user.click(screen.getByRole("button", { name: "全选 (3)" }));
  await user.click(screen.getByRole("button", { name: "完成" }));
  expect(dialog.getAllByText("· 高级 4/4")).toHaveLength(2);
  const summary = dialog.getByText("gpt-4o-mini 的能力").closest("summary")!;
  await user.click(summary);
  const row = within(summary.parentElement!);
  await user.click(row.getByText("高级能力 · 已开 4 项"));
  await user.click(row.getByRole("checkbox", { name: "并行工具" }));
  await user.click(dialog.getByRole("button", { name: "添加 3 个模型" }));
  await waitFor(() => expect(writes).toHaveLength(3));
  const base = ["streaming", "tools", "image"];
  expect(writes.map((entry) => entry.first_binding.capabilities)).toEqual([
    [...base, "parallel_tools", "json_mode", "json_schema", "structured_streaming"],
    [...base, "json_mode", "json_schema", "structured_streaming"],
    [...base, "parallel_tools", "json_schema", "structured_streaming"],
  ]);
});

it("saves manually enabled advanced capabilities for a new unrecognized model", async () => {
  const id = "unknown-next-model-901";
  const { user, writes } = batchSetup(undefined, [id], true);
  await user.click(await screen.findByRole("button", { name: "新增逻辑模型" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.click(await dialog.findByText("请选择模型"));
  await user.click(await screen.findByRole("option", { name: id }));
  await user.click(screen.getByRole("button", { name: "完成" }));
  await user.click(dialog.getByText("高级能力"));
  for (const name of ["并行工具", "JSON 模式", "原生 JSON Schema", "结构化流式"]) {
    await user.click(dialog.getByRole("checkbox", { name }));
  }
  await user.click(dialog.getByRole("button", { name: "确认" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0].first_binding).toMatchObject({
    upstream_model_id: id,
    capabilities: ["streaming", "tools", "parallel_tools", "json_mode", "json_schema", "structured_streaming"],
  });
});

function outcome(...passed: string[]) {
  return { passed, at: 1800000000, code: passed.length ? "ok" : "mismatch" };
}

it("probes each confirmed selection on its own protocol and saves only verified capabilities", async () => {
  const probe = vi.fn((model: string, check: string) => {
    if (check === "streaming") return outcome("streaming");
    if (model === "deepseek-chat") return check === "single" ? outcome("tools") : outcome();
    if (check === "tools") return outcome("tools", "parallel_tools");
    if (check === "json_schema") return outcome("json_schema", "structured_streaming");
    return outcome();
  });
  const { user, writes } = batchSetup(undefined, ["gpt-4.1", "deepseek-chat"], true, probe);
  await user.click(await screen.findByRole("button", { name: "新增逻辑模型" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.click(await dialog.findByText("请选择模型"));
  await user.click(screen.getByRole("option", { name: "gpt-4.1" }));
  await user.click(screen.getByRole("option", { name: "deepseek-chat" }));
  expect(probe).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "完成" }));
  await dialog.findByText("实测通过 2 项");
  expect(probe.mock.calls.filter(([id]) => id === "gpt-4.1").map(([, check]) => check))
    .toEqual(["streaming", "tools", "image", "json_mode", "json_schema"]);
  expect(probe.mock.calls.filter(([id]) => id === "deepseek-chat").map(([, check]) => check))
    .toEqual(["streaming", "tools", "single", "json_mode", "json_schema"]);
  await user.click(dialog.getByRole("button", { name: "添加 2 个模型" }));
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes.map((w) => w.first_binding.capabilities)).toEqual([
    ["streaming", "tools", "parallel_tools", "json_schema", "structured_streaming"], ["streaming", "tools"],
  ]);
});

it("reads history for free on edit, retests explicitly and allows overrides before saving", async () => {
  const calls: string[] = [];
  const writes: unknown[] = [];
  vi.stubGlobal("fetch", vi.fn(async (path: string, init?: RequestInit) => {
    if (path.endsWith("/capabilities")) {
      const { check } = JSON.parse(String(init?.body));
      calls.push(check);
      if (check === "history") return response({ results: { streaming: outcome("streaming"), tools: outcome() } });
      return response(check === "tools" ? outcome("tools", "parallel_tools") : outcome(check));
    }
    if (init?.method === "PATCH") writes.push(JSON.parse(String(init.body)));
    return response({ ...unified, capability_probes: true, responses_output_options: true });
  }));
  const user = userEvent.setup();
  render(<ModelRoutingPage section="models"/>);
  await user.click(within(await screen.findByRole("table", { name: "模型绑定" })).getByRole("button", { name: "编辑" }));
  const dialog = within(screen.getByRole("dialog"));
  await dialog.findByText(/上次实测/);
  expect(calls).toEqual(["history"]);
  const check = (name: string) => dialog.getByRole("checkbox", { name }).getAttribute("aria-checked");
  expect(check("工具调用")).toBe("true");
  await user.click(dialog.getByRole("button", { name: "重新实测并应用" }));
  await dialog.findByText("已按实测勾选");
  expect(calls).toEqual(["history", "streaming", "tools", "json_mode", "json_schema"]);
  expect(writes).toHaveLength(0);
  await user.click(dialog.getByText(/高级能力/));
  expect(check("并行工具")).toBe("true");
  await user.click(dialog.getByRole("checkbox", { name: "JSON 模式" }));
  await user.click(dialog.getByRole("button", { name: "确认" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject({ capabilities: ["tools", "parallel_tools", "streaming", "json_schema"] });
});

it("stops the remaining paid checks on rate limits and keeps the selection editable", async () => {
  const probe = vi.fn(() => ({ ...outcome(), code: "limited" }));
  const { user } = batchSetup(undefined, ["trial-1", "trial-2"], true, probe);
  await user.click(await screen.findByRole("button", { name: "新增逻辑模型" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.click(await dialog.findByText("请选择模型"));
  for (const name of ["trial-1", "trial-2"]) await user.click(screen.getByRole("option", { name }));
  await user.click(screen.getByRole("button", { name: "完成" }));
  await dialog.findByText(/实测已中止/);
  expect(probe).toHaveBeenCalledTimes(1);
  expect(dialog.getByRole("button", { name: "添加 2 个模型" }).hasAttribute("disabled")).toBe(false);
});

it("allows cancelling an in-flight check without applying a late answer", async () => {
  let complete!: (result: unknown) => void;
  const probe = vi.fn(() => new Promise((resolve) => { complete = resolve; }));
  const { user, writes } = batchSetup(undefined, ["trial"], true, probe);
  await user.click(await screen.findByRole("button", { name: "新增逻辑模型" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.click(await dialog.findByText("请选择模型"));
  await user.click(screen.getByRole("option", { name: "trial" }));
  await user.click(screen.getByRole("button", { name: "完成" }));
  await waitFor(() => expect(probe).toHaveBeenCalledTimes(1));
  expect(dialog.getByRole("button", { name: "确认" }).hasAttribute("disabled")).toBe(true);
  await user.click(dialog.getByRole("button", { name: "停止实测" }));
  complete(outcome("streaming", "tools"));
  await user.click(dialog.getByRole("button", { name: "确认" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0].first_binding.capabilities).toEqual(["streaming"]);
  expect(probe).toHaveBeenCalledTimes(1);
});

it("offers an official Work preset without changing the ordinary Chat default", async () => {
  const data = {
    ...unified, ultra_configurable: true,
    work_effort_presets: { "gpt-6.1-sol": ["low", "medium", "high", "xhigh", "max"] },
    logical_models: [{ ...unified.logical_models[0], inference_profile: "builtin-responses" }],
    bindings: [
      { ...unified.bindings[0], upstream_model_id: "openai/gpt-6.1-sol-2026-12-01" },
      { ...unified.bindings[0], id: "retired", enabled: false, upstream_model_id: "without-a-preset" },
    ],
  };
  vi.stubGlobal("fetch", vi.fn(async () => response(data)));
  const user = userEvent.setup();
  render(<ModelRoutingPage section="models"/>);
  await user.click(within(await screen.findByRole("table", { name: "逻辑模型" })).getByRole("button", { name: "编辑" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.queryByText("默认思考强度")).toBeNull();
  expect(dialog.getByText("普通 Chat 使用上游默认设置。启用 Ultra 后，桌面端和网页 Work 可选择推理强度。")).toBeTruthy();
  await user.click(dialog.getByRole("checkbox", { name: "启用 Ultra" }));
  expect(dialog.getByRole("checkbox", { name: "启用 Ultra" }).getAttribute("aria-checked")).toBe("true");
});

it.each([false, true])("saves only the changed Ultra policy with the model revision (was %s)", async (enabled) => {
  const data = {
    ...unified, ultra_configurable: true,
    profile_efforts: { native: enabled ? { values: ["low", "high", "max"], default: "high" } : { values: ["regular", "intensive.v2"], default: "regular" } },
    logical_models: [{ ...unified.logical_models[0], ultra_enabled: enabled }],
  };
  const writes: unknown[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_path: string, options?: RequestInit) => {
    if (options?.method === "PATCH") writes.push(JSON.parse(String(options.body)));
    return response(data);
  }));
  const user = userEvent.setup();
  render(<ModelRoutingPage section="models"/>);
  const table = within(await screen.findByRole("table", { name: "逻辑模型" }));
  expect(Boolean(table.queryByText("Ultra"))).toBe(enabled);
  await user.click(table.getByRole("button", { name: "编辑" }));
  const dialog = within(screen.getByRole("dialog"));
  const control = dialog.getByRole("checkbox", { name: "启用 Ultra" });
  expect(control.getAttribute("aria-checked")).toBe(String(enabled));
  await user.click(control);
  await user.click(dialog.getByRole("button", { name: "确认" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject({ revision: 2, ultra_enabled: !enabled });
  expect(writes[0]).not.toHaveProperty("default_effort");
});

it.each([{}, { native: { values: ["high"], default: "high", ultra_compatible: false } }])("does not let an incompatible model enable Ultra (%j)", async (profiles) => {
  vi.stubGlobal("fetch", vi.fn(async () => response({ ...unified, ultra_configurable: true, profile_efforts: profiles })));
  const user = userEvent.setup();
  render(<ModelRoutingPage section="models"/>);
  await user.click(within(await screen.findByRole("table", { name: "逻辑模型" })).getByRole("button", { name: "编辑" }));
  const control = screen.getByRole("checkbox", { name: "启用 Ultra" });
  expect(control.hasAttribute("disabled")).toBe(true);
});
