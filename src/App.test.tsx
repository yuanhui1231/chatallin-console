// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";

class TestResizeObserver { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = TestResizeObserver;
Element.prototype.scrollIntoView = () => {};
Element.prototype.hasPointerCapture = () => false;
Element.prototype.setPointerCapture = () => {};
Element.prototype.releasePointerCapture = () => {};

const admin = { id: "owner", email: "admin@example.com", system_role: "admin" };
const providers = [{ id: "openai", display_name: "OpenAI", custom_endpoint: false, requires_api_key: true }, { id: "openai-compatible", display_name: "兼容接口", custom_endpoint: true, requires_api_key: true }];
const model = { name: "existing", display_name: "现有模型", model: "model-1", source: "managed", enabled: true, provider: "openai", has_api_key: true, revision: "r1" };
const response = (body: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

let loggedIn: boolean;
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  window.history.replaceState(null, "", "/");
  loggedIn = true;
  localStorage.clear();
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/v1/auth/me")) return loggedIn ? response(admin) : response({}, 401);
    if (url.endsWith("/v1/auth/login/local")) { loggedIn = true; return response({}); }
    if (url.endsWith("/model-routing/catalog")) return response({}, 404);
    if (url.endsWith("/managed-models/providers")) return response({ providers });
    if (url.endsWith("/managed-models") && init?.method === "PUT") return response({});
    if (url.endsWith("/managed-models")) return response({ models: [model] });
    if (url.includes("/console/usage?")) return response({ days: [], by_model: {}, total_tokens: 0, total_runs: 0, total_cost: null, currency: null });
    if (url.endsWith("/console/stats")) return response({ total_runs: 0 });
    if (url.includes("/console/runs?")) return response({ runs: [] });
    if (url.endsWith("/v1/admin/users")) return response([]);
    throw new Error("Unexpected request: " + url);
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("uses branded accessible login fields and preserves form submission", async () => {
  loggedIn = false;
  const user = userEvent.setup();
  render(<App />);
  expect(await screen.findByText("使用 ChatAllIn 管理员账户登录。")).toBeTruthy();
  expect(document.title).toBe("登录 · ChatAllIn Console");
  await user.type(screen.getByLabelText(/邮箱/), "admin@example.com");
  await user.type(screen.getByLabelText(/密码/), "test-password");
  await user.click(screen.getByRole("button", { name: "登录" }));
  expect(await screen.findByRole("heading", {name: /好，\s*admin/})).toBeTruthy();
  expect(document.title).toBe("仪表板 · ChatAllIn Console");
  const docs = await screen.findByRole("link", { name: /上游文档/ });
  expect(docs.textContent).not.toMatch(/deerflow/i);
  expect(docs.getAttribute("href")).toBe("https://github.com/bytedance/deer-flow");
  const login = fetchMock.mock.calls.find(([url]) => url.endsWith("/v1/auth/login/local"));
  expect(login?.[1]?.body).toBeInstanceOf(URLSearchParams);
});

it("edits a model through shared fields and preserves its key and revision", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByRole("button", { name: "模型管理" }));
  const edit = await screen.findByRole("button", { name: "编辑" });
  await user.click(edit);
  const dialog = screen.getByRole("dialog", { name: "编辑模型" });
  expect(within(dialog).getByRole("combobox", { name: "供应商" })).toBeTruthy();
  expect(within(dialog).getByRole("checkbox", { name: "启用模型" }).getAttribute("data-state")).toBe("checked");
  await user.clear(within(dialog).getByLabelText("显示名称"));
  await user.type(within(dialog).getByLabelText("显示名称"), "新的名称");
  await user.click(within(dialog).getByRole("button", { name: "保存模型" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const save = fetchMock.mock.calls.find(([url, init]) => url.endsWith("/managed-models") && init?.method === "PUT");
  const body = JSON.parse(String(save?.[1]?.body));
  expect(body.expected_revision).toBe("r1");
  expect(body.config.display_name).toBe("新的名称");
  expect(body.config).not.toHaveProperty("api_key");
});

it("restores focus after Escape and prevents closing during a model save", async () => {
  const user = userEvent.setup();
  render(<App />);
  const add = await screen.findByRole("button", { name: "添加模型" });
  await user.click(add);
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(add));
  let resolveSave!: (value: ReturnType<typeof response>) => void;
  const pending = new Promise<ReturnType<typeof response>>((resolve) => { resolveSave = resolve; });
  const fallback = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation((url: string, init?: RequestInit) => url.endsWith("/managed-models") && init?.method === "PUT" ? pending : fallback(url, init));
  await user.click(add);
  const dialog = screen.getByRole("dialog", { name: "添加模型" });
  await user.type(within(dialog).getByLabelText(/模型 ID/), "test-model");
  await user.type(within(dialog).getByLabelText("API Key"), "test-key");
  await user.click(within(dialog).getByRole("button", { name: "保存模型" }));
  expect(within(dialog).getByRole("button", { name: "保存模型" }).getAttribute("aria-busy")).toBe("true");
  expect((within(dialog).getByRole("button", { name: "关闭" }) as HTMLButtonElement).disabled).toBe(true);
  await user.keyboard("{Escape}");
  await user.click(within(dialog).getByRole("button", { name: "关闭" }));
  expect(screen.getByRole("dialog", { name: "添加模型" })).toBeTruthy();
  resolveSave(response({}));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("clears credentials on provider changes and resets the draft when reopened", async () => {
  const user = userEvent.setup();
  render(<App />);
  const add = await screen.findByRole("button", { name: "添加模型" });
  await user.click(add);
  let dialog = screen.getByRole("dialog", { name: "添加模型" });
  await user.type(within(dialog).getByLabelText("API Key"), "test-key");
  const provider = within(dialog).getByRole("combobox", { name: "供应商" });
  provider.focus();
  await user.keyboard("{Enter}");
  await user.click(await screen.findByRole("option", { name: "兼容接口" }));
  expect((within(dialog).getByLabelText("API Key") as HTMLInputElement).value).toBe("");
  expect(within(dialog).getByLabelText(/接口地址/)).toBeTruthy();
  await user.type(within(dialog).getByLabelText("API Key"), "another-test-key");
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await user.click(add);
  dialog = screen.getByRole("dialog", { name: "添加模型" });
  expect((within(dialog).getByLabelText("API Key") as HTMLInputElement).value).toBe("");
  expect(within(dialog).queryByLabelText(/接口地址/)).toBeNull();
});

it("filters models and reloads usage when the shared select changes", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByRole("button", { name: "模型管理" }));
  expect(screen.getByRole("table", { name: "模型" }).parentElement?.className).toContain("overflow-x-auto");
  expect(screen.getByRole("columnheader", { name: "操作" })).toBeTruthy();
  await user.type(screen.getByRole("searchbox", { name: "搜索模型" }), "不存在");
  expect(screen.getByText("没有找到模型")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "支出与用量" }));
  const trigger = screen.getByRole("combobox", { name: "统计周期" });
  trigger.focus();
  await user.keyboard("{Enter}");
  await user.click(await screen.findByRole("option", { name: "过去 30 天" }));
  await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url.includes("/console/usage?days=30"))).toBe(true));
  expect(trigger.textContent).toContain("过去 30 天");
});

it("searches only the local management pages and navigates by keyboard", async () => {
  const user = userEvent.setup();
  render(<App />);
  await screen.findByRole("heading", {name: /好，\s*admin/});
  await user.keyboard("{Control>}k{/Control}");
  const dialog = screen.getByRole("dialog", { name: "搜索 Console" });
  await user.type(within(dialog).getByPlaceholderText("搜索管理页面…"), "模型管理");
  await user.keyboard("{Enter}");
  expect(await screen.findByRole("heading", { name: "模型管理" })).toBeTruthy();
  expect(screen.queryByRole("dialog", { name: "搜索 Console" })).toBeNull();
  expect(screen.getByRole("button", { name: "模型管理" }).getAttribute("aria-current")).toBe("page");
});

it("opens mobile navigation as a dialog, closes on Escape, and restores focus", async () => {
  const user = userEvent.setup();
  render(<App />);
  const trigger = await screen.findByRole("button", { name: "打开导航" });
  await user.click(trigger);
  expect(screen.getByRole("dialog", { name: "导航" })).toBeTruthy();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "导航" })).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(trigger));
});

it("keeps unavailable cost unknown instead of presenting a balance or bill", async () => {
  render(<App />);
  const summary = await screen.findByRole("region", { name: "账户概览" });
  await waitFor(() => expect(within(summary).getByText("未知")).toBeTruthy());
  expect(within(summary).getByText("按配置价格估算，非供应商账单")).toBeTruthy();
  expect(screen.queryByText("充值")).toBeNull();
});

it("renders daily usage and responsive model artwork from actual data", async () => {
  const fallback = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation((url: string, init?: RequestInit) => url.includes("/console/usage?") ? response({ days: [{ date: "2026-12-08", total_tokens: 25 }], by_model: {}, total_tokens: 25, total_runs: 1, total_cost: null, currency: null }) : fallback(url, init));
  render(<App />);
  expect(await screen.findByRole("img", { name: "过去七天 Token 用量" })).toBeTruthy();
  const card = await screen.findByRole("button", { name: /现有模型/ });
  const cover = card.querySelector('[aria-hidden="true"]');
  expect(cover?.classList.contains("size-12")).toBe(true);
  expect(cover?.classList.contains("sm:h-[90px]")).toBe(true);
  expect(cover?.querySelector("svg")).toBeTruthy();
});

const routingCatalog = {
  providers: [{ id: "p", name: "示例供应商", enabled: true, key_count: 1, protocol: "openai-chat-completions", configured: true, revision: 1 }],
  keys: [{ id: "k", name: "主钥匙", provider_id: "p", masked_secret: "mask…1234", enabled: true,
    active_attempts: 1, max_concurrency: 3, unknown_attempts: 1, binding_count: 1, revision: 1 }],
  logical_models: [
    { id: "m", name: "工作台模型", enabled: true, published: true, revision: 1 },
    { id: "draft", name: "草稿模型", enabled: true, published: false, revision: 1 },
  ],
  bindings: [{ id: "b", display_name: "本地绑定", logical_model_id: "m", key_id: "k", enabled: true,
    upstream_model_id: "upstream-one", validation_state: "verified", capabilities: ["tools"], parameters: {} }],
};

function withRouting(catalog = routingCatalog) {
  const fallback = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    if (url.endsWith("/model-routing/catalog")) return response(catalog);
    if (url.endsWith("/endpoint-profiles")) return response({ profiles: [{ id: "example" }] });
    if (url.endsWith("/attempts")) return response({ attempts: [] });
    if (url.includes("/attempts/unknown?")) return response({ attempts: [], next_cursor: null });
    if (url.endsWith("/migration/preview")) return response({ records: [], batches: [] });
    return fallback(url, init);
  });
}

it("uses published routes on the dashboard and shows binding details without credential previews", async () => {
  withRouting();
  const user = userEvent.setup();
  render(<App />);
  const preview = await screen.findByRole("button", {name:"查看绑定关系"});
  const summary = within(screen.getByRole("region", {name:"账户概览"}));
  expect(summary.getByText("已发布模型")).toBeTruthy();
  expect(summary.getByText("工作台模型")).toBeTruthy();
  expect(summary.queryByText("草稿模型")).toBeNull();
  expect(screen.queryByText("现有模型")).toBeNull();
  expect(screen.queryByText(/mask…/)).toBeNull();
  await user.click(preview);
  const dialog = within(await screen.findByRole("dialog", {name:"模型绑定关系"}));
  expect(dialog.getByText("upstream-one")).toBeTruthy();
  expect(dialog.getByText("主钥匙")).toBeTruthy();
  expect(dialog.queryByText(/mask…/)).toBeNull();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(document.activeElement).toBe(preview));
  await user.click(within(screen.getByRole("main")).getByRole("button", { name:"添加模型" }));
  expect(await screen.findByRole("dialog", { name:"新增逻辑模型" })).toBeTruthy();
  expect(fetchMock.mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(true);
});

it("opens routed pages directly, restores history and keeps legacy configuration behind migration", async () => {
  withRouting();
  const user = userEvent.setup();
  window.history.replaceState(null, "", "#keys");
  render(<App />);
  await screen.findByRole("table", {name:"API Key"});
  const nav = within(screen.getByRole("navigation", {name:"主导航"}));
  expect(nav.getByRole("button", {name:"API 密钥"}).getAttribute("aria-current")).toBe("page");
  expect(screen.queryByRole("tablist", {name:"模型配置来源"})).toBeNull();
  await user.click(nav.getByRole("button", {name:"模型管理"}));
  await screen.findByRole("table", {name:"模型绑定"});
  expect(window.location.hash).toBe("#models");
  window.history.back();
  await screen.findByRole("table", {name:"API Key"});
  await user.click(nav.getByRole("button", {name:"模型迁移"}));
  await screen.findByText("未找到旧目录记录。");
  await user.click(screen.getByRole("button", {name:"旧版模型配置"}));
  expect(await screen.findByRole("table", {name:"模型"})).toBeTruthy();
  expect(screen.getByText("现有模型")).toBeTruthy();
});

it("navigates to the reconciliation queue with command search and keeps logout in the account menu", async () => {
  withRouting();
  const user = userEvent.setup();
  render(<App />);
  await screen.findByText("工作台模型");
  await user.keyboard("{Control>}k{/Control}");
  await user.type(screen.getByPlaceholderText("搜索管理页面…"), "待核销");
  await user.keyboard("{Enter}");
  await screen.findByText("没有待核销的尝试。");
  expect(screen.getByRole("tab", {name:"待核销"}).getAttribute("aria-selected")).toBe("true");
  await user.click(screen.getByRole("button", {name:/账户菜单/}));
  expect(await screen.findByRole("menuitem", {name:"退出登录"})).toBeTruthy();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("menu")).toBeNull();
});

it("does not show a false empty catalog or open the old editor on a transient route error", async () => {
  const fallback = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation((url: string, init?: RequestInit) =>
    url.endsWith("/model-routing/catalog") ? response({}, 503) : fallback(url, init));
  render(<App />);
  expect((await screen.findByRole("alert")).textContent).toContain("路由目录");
  expect(screen.queryByText("还没有模型配置")).toBeNull();
  expect(screen.queryByText("现有模型")).toBeNull();
  expect(screen.queryByRole("button", {name:"添加模型"})).toBeNull();
});


it("searches users by name or identifier without re-requesting the user directory", async () => {
  const fallback = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation((url: string, init?: RequestInit) =>
    url.endsWith("/v1/admin/users") ? response([admin, {id:"second", email:"viewer@example.com",system_role:"user",disabled:true}]) : fallback(url,init));
  const user = userEvent.setup();
  render(<App/>);
  await user.click(await screen.findByRole("button", {name:"用户"}));
  const search = await screen.findByRole("searchbox", {name:"搜索用户"});
  await user.type(search,"SECOND");
  const table = within(screen.getByRole("table", {name:"用户"}));
  expect(table.getByText("viewer@example.com")).toBeTruthy();
  expect(table.getByText("已停用")).toBeTruthy();
  expect(table.queryByText(admin.email)).toBeNull();
  await user.clear(search);
  await user.type(search,"admin@");
  expect(table.getByText("管理员")).toBeTruthy();
  expect(fetchMock.mock.calls.filter(([path]) => path.endsWith("/v1/admin/users"))).toHaveLength(1);
});

it("distinguishes zero usage from unknown readings and does not draw an empty chart", async () => {
  const fallback = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation((url: string, init?: RequestInit) =>
    url.includes("/console/usage?") ? response({days:[{date:"2026-12-09",total_tokens:0,input_tokens:0,output_tokens:0}],
      by_model:{}, total_tokens:0,total_runs:0,total_cost:null,currency:null}) : fallback(url,init));
  const user = userEvent.setup();
  render(<App/>);
  await user.click(await screen.findByRole("button", {name:"支出与用量"}));
  expect(await screen.findByText("过去 7 天没有已记录的输入或输出 Token")).toBeTruthy();
  expect(screen.queryByRole("img",{name:"每日输入与输出 Token"})).toBeNull();
  expect(within(screen.getByRole("main")).getByText("未知")).toBeTruthy();
  expect(screen.getByText(/仅统计当前账户/)).toBeTruthy();
});

it("does not read model or user records until an administrator is authenticated", async () => {
  fetchMock.mockImplementation(async () => response({...admin,system_role:"user"}));
  render(<App/>);
  expect(await screen.findByText("需要管理员权限")).toBeTruthy();
  expect(document.title).toBe("需要管理员权限 · ChatAllIn Console");
  expect(fetchMock.mock.calls.map(([path])=>path)).toEqual(["/api/v1/auth/me"]);
});

it("keeps the old model APIs off routed landing pages, including an empty but available catalog", async () => {
  withRouting({providers:[],keys:[],logical_models:[],bindings:[]});
  const user = userEvent.setup();
  render(<App/>);
  const add = await screen.findByRole("button", {name:"添加模型"});
  expect(screen.getByText("共 0 个逻辑模型")).toBeTruthy();
  expect(fetchMock.mock.calls.some(([path])=>path.includes("/managed-models"))).toBe(false);
  await user.click(add);
  const dialog=await screen.findByRole("dialog",{name:"新增逻辑模型"});
  expect(within(dialog).getByRole("textbox", {name:"名称"})).toBeTruthy();
  await user.keyboard("{Escape}");
  await waitFor(()=>expect(document.activeElement).toBe(screen.getByRole("button",{name:"新增逻辑模型"})));
  expect(fetchMock.mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(true);
});

it("drops a routed key draft on history navigation without writing or reopening it", async () => {
  withRouting();
  const user = userEvent.setup();
  window.history.replaceState(null, "", "#models");
  render(<App/>);
  await screen.findByRole("table", { name: "模型绑定" });
  await user.click(screen.getByRole("button", { name: "API 密钥" }));
  await user.click(await screen.findByRole("button", { name: "新增 Key" }));
  const dialog = await screen.findByRole("dialog", { name: "新增 API Key" });
  await user.type(within(dialog).getByLabelText(/API Key/), "local-only");
  window.history.back();
  await waitFor(() => expect(document.title).toContain("模型管理"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await screen.findByRole("table", { name: "模型绑定" });
  window.history.forward();
  await screen.findByRole("table", { name: "API Key" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(window.location.hash).toEqual("#keys");
  expect(fetchMock.mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(true);
});

it("closes a managed model draft when leaving the page with browser back", async () => {
  const user = userEvent.setup();
  render(<App/>);
  await screen.findByRole("button", { name: "添加模型" });
  await user.click(screen.getByRole("button", { name: "模型管理" }));
  await user.click(await screen.findByRole("button", { name: "编辑" }));
  const dialog = await screen.findByRole("dialog", { name: "编辑模型" });
  await user.type(within(dialog).getByLabelText("API Key"), "local-only");
  window.history.back();
  await waitFor(() => expect(document.title).toContain("仪表板"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fetchMock.mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(true);
});

const member = { ...admin, system_role: "user" };
const publicModels = [
  { name: "primary", display_name: "模型 A（主）", context_window: 32768,
    reasoning: { thinking: "optional", effort: { values: ["low", "high", "max"], default: "high" } },
    api_key: "should-never-render" },
  { name: "secondary", display_name: "模型 A（备用）",
    reasoning: { thinking: "optional", effort: { values: ["low", "medium", "high"], default: "high" } } },
];

function workspaceSession(responseForModels: () => ReturnType<typeof response>, account = member) {
  window.history.replaceState(null, "", "#my-models");
  fetchMock.mockImplementation(async (path: string) => {
    if (path === "/api/v1/auth/me") return response(account);
    if (path === "/api/desktop/v1/models") return responseForModels();
    throw new Error("Unexpected request: " + path);
  });
}

it("shows members only the signed-in workbench model list, including distinct aliases and effort labels", async () => {
  workspaceSession(() => response({ models: publicModels, default_model:"secondary" }));
  const user = userEvent.setup();
  render(<App/>);
  const table = within(await screen.findByRole("table", {name:"聊天模型"}));
  expect(document.title).toBe("我的模型 · ChatAllIn Console");
  expect(table.getByText("模型 A（主）")).toBeTruthy();
  expect(table.getByText("模型 A（备用）")).toBeTruthy();
  expect(table.getByRole("row", {name:/备用.*默认/})).toBeTruthy();
  expect(table.getAllByRole("row")[1].textContent).toContain("模型 A（主）");
  expect(table.getByText("32,768")).toBeTruthy();
  expect(table.getByText("中等")).toBeTruthy();
  expect(table.getByText("高")).toBeTruthy();
  expect(screen.queryByText("should-never-render")).toBeNull();
  expect(screen.queryByRole("button", {name:"模型管理"})).toBeNull();
  expect(screen.queryByRole("button", {name:"添加模型"})).toBeNull();
  expect(screen.queryByRole("button", {name:"API 密钥"})).toBeNull();
  await user.type(screen.getByRole("searchbox", {name:"搜索聊天模型"}),"SECONDARY");
  expect(table.queryByText("模型 A（主）")).toBeNull();
  expect(table.getByText("模型 A（备用）")).toBeTruthy();
  expect(fetchMock.mock.calls.map(([path])=>path)).toEqual(["/api/v1/auth/me","/api/desktop/v1/models"]);
  expect(fetchMock.mock.calls[1][1]).toMatchObject({ cache:"no-store" });
});

it("keeps a member's direct model link read-only and never reads admin data on permission errors", async () => {
  workspaceSession(() => response({ detail:"private response" }, 403));
  window.history.replaceState(null, "", "#models");
  render(<App/>);
  expect((await screen.findByRole("alert")).textContent).toContain("当前账号无权查看聊天模型");
  expect(screen.queryByText(/private response/)).toBeNull();
  expect(screen.queryByRole("button",{name:"新增逻辑模型"})).toBeNull();
  expect(fetchMock.mock.calls.map(([path])=>path)).toEqual(["/api/v1/auth/me","/api/desktop/v1/models"]);
});

it("provides a safe way from the admin gate to the member's own model list", async () => {
  workspaceSession(() => response({ models: [] }));
  window.history.replaceState(null, "", "#keys");
  const user = userEvent.setup();
  render(<App/>);
  await user.click(await screen.findByRole("button", {name:"查看我的模型"}));
  expect(await screen.findByText("当前账号暂无可用的聊天模型。")).toBeTruthy();
  expect(window.location.hash).toBe("#my-models");
  expect(fetchMock.mock.calls.map(([path])=>path)).toEqual(["/api/v1/auth/me","/api/desktop/v1/models"]);
});

it("keeps the personal view independent of the managed catalog and retries only the workbench API", async () => {
  let count = 0;
  workspaceSession(() => (++count === 1 ? response({}) : response({models: publicModels})), admin);
  const user = userEvent.setup();
  render(<App/>);
  await user.click(within(await screen.findByRole("alert")).getByRole("button",{name:"重试"}));
  await screen.findByText("模型 A（备用）");
  expect(fetchMock.mock.calls.map(([path])=>path)).toEqual(["/api/v1/auth/me","/api/desktop/v1/models","/api/desktop/v1/models"]);
  expect(screen.getByRole("button",{name:"模型管理"})).toBeTruthy();
});

it("drops workbench data and returns to sign-in on an expired member session", async () => {
  let count = 0;
  workspaceSession(() => (++count === 1 ? response({models:publicModels}) : response({},401)));
  const user = userEvent.setup();
  render(<App/>);
  await screen.findByText("模型 A（主）");
  await user.click(screen.getByRole("button", {name:"刷新聊天模型"}));
  expect(await screen.findByRole("button",{name:"登录"})).toBeTruthy();
  expect(screen.queryByText("模型 A（主）")).toBeNull();
  expect(window.location.hash).toBe("#my-models");
});

it("keeps the personal model directory local even on a page with a stale preview link", async () => {
  const point = (name:string,content:string) => {
    const meta = document.createElement("meta");
    meta.name = name;
    meta.content = content;
    document.head.append(meta);
    return meta;
  };
  const app = point("chatallin-workbench-url","http://127.0.0.1:5900/");
  const portal = point("chatallin-workbench-console-url","http://127.0.0.1:5901/");
  try {
    withRouting();
    render(<App/>);
    const personal = await screen.findByRole("button", {name:"我的模型"});
    expect(screen.queryByText("独立验证环境")).toBeNull();
    expect(screen.queryByRole("link",{name:"查看工作台模型"})).toBeNull();
    expect(screen.getByRole("link",{name:"打开工作台"}).getAttribute("href")).toBe("http://127.0.0.1:5900/");
    await userEvent.setup().click(personal);
    expect(window.location.hash).toBe("#my-models");
    expect(fetchMock.mock.calls.every(([path])=>path.startsWith("/api/"))).toBe(true);
  } finally { app.remove(); portal.remove(); }
});

it("never follows deployment links from a query or an unsafe HTML setting", async () => {
  const override = document.createElement("meta");
  override.name = "chatallin-workbench-url";
  override.content = "javascript:alert('ignored')";
  document.head.append(override);
  try {
    window.history.replaceState(null, "", "/?workbench-url=https://untrusted.example");
    render(<App/>);
    await screen.findByRole("button", { name: "我的模型" });
    expect(screen.queryByRole("link",{name:"查看工作台模型"})).toBeNull();
    expect(screen.getByRole("link",{name:"打开工作台"}).getAttribute("href")).toBe("http://127.0.0.1:2026/");
  } finally { override.remove(); }
});

it("shows a failed sign-out without granting a member access to the admin console", async () => {
  workspaceSession(() => response({models:publicModels}));
  const fallback=fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation((url:string,init?:RequestInit) =>
    url.endsWith("/logout") ? response({},503) : fallback(url,init));
  const user = userEvent.setup();
  render(<App/>);
  await screen.findByText("模型 A（主）");
  await user.click(screen.getByRole("button",{name:/账户菜单/}));
  await user.click(await screen.findByRole("menuitem",{name:"退出登录"}));
  expect((await screen.findByRole("alert")).textContent).toContain("退出登录失败");
  expect(screen.getByText("模型 A（主）")).toBeTruthy();
  expect(fetchMock.mock.calls.map(([path])=>path)).toEqual(["/api/v1/auth/me","/api/desktop/v1/models","/api/v1/auth/logout"]);
});

it("hides admin shortcuts and masks model errors if a workbench has no inference endpoint", async () => {
  workspaceSession(() => response({detail:"not-for-view"},404));
  const user = userEvent.setup();
  render(<App/>);
  await screen.findByRole("alert");
  expect(screen.queryByText(/not-for-view/)).toBeNull();
  await user.keyboard("{Control>}k{/Control}");
  expect(screen.queryByRole("dialog", {name:"搜索 Console"})).toBeNull();
  expect(fetchMock.mock.calls.map(([path])=>path)).toEqual(["/api/v1/auth/me","/api/desktop/v1/models"]);
});


it("never falls back to the file editor when the unified catalog is unavailable", async () => {
  const setting = document.createElement("meta");
  setting.name = "chatallin-model-source";
  setting.content = "routing";
  document.head.append(setting);
  try {
    window.history.replaceState(null, "", "#legacy");
    render(<App/>);
    await screen.findByText(/无法读取统一模型目录/);
    expect(screen.queryByRole("button",{name:"添加模型"})).toBeNull();
    expect(fetchMock.mock.calls.some(([url])=>url.includes("/managed-models"))).toBe(false);
  } finally { setting.remove(); }
});

function mountAccounts() {
  const member = { id: "member", email: "member@example.com", system_role: "user", disabled: false };
  const fallback = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    if (url.includes("/console/admin/usage?"))
      return response({
        days: [],
        by_user: [],
        by_model: {},
        total_tokens: 0,
        total_runs: 0,
        total_calls: 0,
        total_cost: null,
        currency: null,
        incomplete_runs: 0,
      });
    if (url.endsWith("/users/roles")) return response(["admin", "user", "guest"]);
    if (url.endsWith("/users/member/reset-password")) return response(member);
    if (url.endsWith("/users/member")) return response({ ...member, ...JSON.parse(String(init?.body)) });
    if (url.endsWith("/admin/users"))
      return init?.method === "POST"
        ? response({ ...member, id: "new", email: "new@example.com" }, 201)
        : response([admin, member]);
    return fallback(url, init);
  });
  window.history.replaceState(null, "", "/#users");
  render(<App />);
  return userEvent.setup();
}

it("requires confirmation for status changes and protects the current admin", async () => {
  const user = mountAccounts();
  await screen.findByText("member@example.com");
  await user.click(screen.getByRole("button", { name: /member@example.com，更多操作/ }));
  await user.click(screen.getByRole("menuitem", { name: "停用账户" }));
  expect(fetchMock.mock.calls.some(([, i]) => i?.method === "PATCH")).toBe(false);
  await user.click(screen.getByRole("button", { name: "确认停用" }));
  expect(await within(screen.getByRole("table")).findByText("已停用")).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/v1/admin/users/member",
    expect.objectContaining({ method: "PATCH", body: JSON.stringify({ disabled: true }) })
  );
  expect(screen.queryByRole("button", { name: /admin@example.com，更多操作/ })).toBeNull();
});

it("creates a member without logging in and validates matching passwords", async () => {
  const user = mountAccounts();
  await user.click(await screen.findByRole("button", { name: "新增用户" }));
  await user.type(screen.getByLabelText("邮箱"), "new@example.com");
  await user.type(screen.getByLabelText("初始密码"), "Sample-9999");
  await user.type(screen.getByLabelText("确认密码"), "Sample-999");
  await user.click(screen.getByRole("button", { name: "确认创建" }));
  expect(await screen.findByText("两次输入的密码不一致")).toBeTruthy();
  await user.type(screen.getByLabelText("确认密码"), "9");
  await user.click(screen.getByRole("button", { name: "确认创建" }));
  expect(await within(screen.getByRole("table")).findByText("new@example.com")).toBeTruthy();
  expect(fetchMock.mock.calls.filter(([, i]) => i?.method === "POST").map(([path]) => path)).toEqual([
    "/api/v1/admin/users",
  ]);
});

it("uses server roles and resets passwords in an independent action", async () => {
  const user = mountAccounts();
  await screen.findByText("member@example.com");
  const more = () => screen.getByRole("button", { name: /member@example.com，更多操作/ });
  await user.click(more());
  await user.click(screen.getByRole("menuitem", { name: "修改角色" }));
  await user.click(screen.getByRole("combobox", { name: "账户角色" }));
  await user.click(screen.getByRole("option", { name: "guest" }));
  await user.click(screen.getByRole("button", { name: "确认修改" }));
  expect(await within(screen.getByRole("table")).findByText("guest")).toBeTruthy();
  await user.click(more());
  await user.click(screen.getByRole("menuitem", { name: "重置密码" }));
  for (const field of ["新密码", "确认密码"]) await user.type(screen.getByLabelText(field), "Example-9988");
  await user.click(screen.getByRole("button", { name: "确认重置" }));
  await waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/admin/users/member/reset-password",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ password: "Example-9988" }) })
    )
  );
});

it("paginates, filters, and shows details without offering local resets for SSO", async () => {
  const fallback = fetchMock.getMockImplementation()!;
  const users = Array.from({ length: 11 }, (_, i) => ({
    id: "id" + i,
    email: "person" + i + "@example.com",
    system_role: i === 10 ? "guest" : "user",
    disabled: i === 10,
    oauth_provider: "github",
  }));
  fetchMock.mockImplementation((url: string, init?: RequestInit) =>
    url.endsWith("/users/roles")
      ? response(["user", "guest", "admin"])
      : url.endsWith("/admin/users")
      ? response(users)
      : fallback(url, init)
  );
  window.history.replaceState(null, "", "/#users");
  render(<App />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "下一页" }));
  await user.click(screen.getByRole("button", { name: "详情" }));
  expect(within(await screen.findByRole("dialog")).getByText("id10")).toBeTruthy();
  await user.keyboard("{Escape}");
  for (const [label, value] of [
    ["筛选角色", "guest"],
    ["筛选状态", "已停用"],
  ]) {
    await user.click(screen.getByRole("combobox", { name: label }));
    await user.click(screen.getByRole("option", { name: value }));
  }
  expect(screen.queryByRole("button", { name: "下一页" })).toBeNull();
  await user.click(screen.getByRole("button", { name: /person10@example.com，更多操作/ }));
  expect(screen.getByRole("menuitem", { name: "恢复账户" })).toBeTruthy();
  expect(screen.queryByRole("menuitem", { name: "重置密码" })).toBeNull();
});

it("keeps the account unchanged when the server rejects the action", async () => {
  const user = mountAccounts();
  await user.click(await screen.findByRole("button", { name: /member@example.com，更多操作/ }));
  await user.click(screen.getByRole("menuitem", { name: "停用账户" }));
  fetchMock.mockResolvedValueOnce(response({ detail: "cannot disable the last remaining active admin" }, 409));
  await user.click(screen.getByRole("button", { name: "确认停用" }));
  expect(await screen.findByText("至少保留一个已启用的管理员账户。")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "取消" }));
  expect(within(screen.getByRole("table")).queryByText("已停用")).toBeNull();
});

it("loads platform usage only on demand and scopes the report to a selected account", async () => {
  const fallback = fetchMock.getMockImplementation()!;
  const member = { id: "member", email: "member@example.com", system_role: "user" };
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    if (url.endsWith("/admin/users")) return response([member, admin]);
    if (!url.includes("/console/admin/usage?")) return fallback(url, init);
    const scoped = url.includes("user_id=member");
    const metric = { tokens: 123, input_tokens: 100, output_tokens: 23, runs: 1, cost: null, calls: 2, incomplete_runs: 1 };
    return response({
      days: [{ date: "2026-12-01", ...metric, total_tokens: 123 }],
      by_user: [{ user_id: "member", ...metric }],
      by_model: { example: metric },
      total_tokens: scoped ? 123 : 321,
      total_cost: null,
      cache_read_tokens: 75,
      cache_read_calls: 1,
      total_input_tokens: 100,
      cache_savings: 1.25,
      known_cost: 4.82400219,
      priced_tokens: 120,
      currency: "CNY",
      total_runs: 1,
      total_calls: 2,
      incomplete_runs: 1,
    });
  });
  window.history.replaceState(null, "", "/#usage");
  const user = userEvent.setup();
  render(<App />);
  const tab = await screen.findByRole("tab", { name: "全平台" });
  expect(fetchMock.mock.calls.some(([p]) => p.includes("/admin/usage"))).toBe(false);
  await user.click(tab);
  expect(await screen.findByText("321")).toBeTruthy();
  expect(screen.getByText(/用量上报不完整/)).toBeTruthy();
  expect(screen.getByText(/部分估算 · 覆盖/)).toBeTruthy();
  expect(screen.getByText(/4\.824/)).toBeTruthy();
  const cache = within(screen.getByRole("group", {name:"输入缓存"}));
  expect(cache.getByText("75%")).toBeTruthy();
  expect(cache.getByText("75")).toBeTruthy();
  expect(cache.getByText(/1\.25/)).toBeTruthy();
  expect(screen.queryByText("最近运行")).toBeNull();
  await user.click(screen.getByRole("button", { name: "查看用量" }));
  await waitFor(() => expect(fetchMock.mock.calls.some(([p]) => p.includes("user_id=member"))).toBe(true));
  expect(await screen.findByText("example")).toBeTruthy();
  expect(screen.queryByText("321")).toBeNull();
  await user.click(screen.getByRole("button", { name: "今日" }));
  const query = new URL(fetchMock.mock.calls.at(-1)![0], "http://localhost").searchParams;
  expect(query.get("start")).toEqual(query.get("end"));
  expect(query.get("user_id")).toBe("member");
  await user.click(screen.getByRole("tab", { name: "当前账户" }));
  expect(await screen.findByText("最近运行")).toBeTruthy();
});

it("never substitutes personal numbers for failed platform requests", async () => {
  const fallback = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation((url: string, init?: RequestInit) =>
    url.includes("/console/admin/usage?") ? response({}, 403) : fallback(url, init)
  );
  window.history.replaceState(null, "", "/#usage");
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByRole("tab", { name: "全平台" }));
  expect(await screen.findByText(/无权查看全平台用量/)).toBeTruthy();
  expect(screen.queryByText("总 Token")).toBeNull();
});

it("opens scoped usage from details without putting an account ID in navigation history", async () => {
  const user = mountAccounts();
  const row = await screen.findByRole("row", { name: /member@example.com/ });
  await user.click(within(row).getByRole("button", { name: "详情" }));
  await user.click(screen.getByRole("button", { name: "查看用量" }));
  await waitFor(() =>
    expect(fetchMock.mock.calls.some(([url]) => url.includes("/admin/usage?") && url.includes("user_id=member"))).toBe(true)
  );
  expect(window.location.hash).toBe("#usage");
  expect(screen.getByRole("combobox", { name: "统计用户" }).textContent).toContain("member@example.com");
});

it("groups the new admin destinations and keeps policy edits separate from charging", async () => {
  const settings = {revision:0,notice:"",period:30,page_size:20};
  const extended = {...routingCatalog,console_settings:settings};
  withRouting(extended);
  const fallback = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation((url:string, init?:RequestInit)=>url.endsWith("/model-routing/management")
    ? response({settings,debit:false,Group:[],Strategy:[],revisions:{}}) : fallback(url,init));
  window.history.replaceState(null,"","/#groups");
  const user=userEvent.setup();
  render(<App/>);
  await screen.findByRole("button",{name:"新增分组"});
  const nav=within(screen.getByRole("navigation",{name:"主导航"}));
  for(const name of ["用户管理","模型管理","用量与费用","额度管理","运行监控","系统管理"]) expect(nav.getByRole("button",{name})).toBeTruthy();
  await user.click(nav.getByRole("button",{name:"额度管理"}));
  await user.click(nav.getByRole("button",{name:"限额策略"}));
  await user.click(await screen.findByRole("button",{name:"新增策略"}));
  const dialog = within(screen.getByRole("dialog"));
  await user.type(dialog.getByLabelText("策略名称"),"研究");
  await user.type(dialog.getByLabelText("每日 Token"),"2000");
  await user.click(dialog.getByRole("button",{name:"保存"}));
  expect(await screen.findByText("已保存")).toBeTruthy();
  const post = fetchMock.mock.calls.find(([path,init])=>path.endsWith("/management")&&init?.method==="POST");
  expect(JSON.parse(post![1].body).limits).toEqual({day_tokens:2000,models:[]});
  expect(fetchMock.mock.calls.some(([path])=>path.endsWith("/billing/switch"))).toBe(false);
});
