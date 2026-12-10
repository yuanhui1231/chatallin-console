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
  loggedIn = true;
  localStorage.clear();
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/v1/auth/me")) return loggedIn ? response(admin) : response({}, 401);
    if (url.endsWith("/v1/auth/login/local")) { loggedIn = true; return response({}); }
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
  await user.type(screen.getByLabelText(/邮箱/), "admin@example.com");
  await user.type(screen.getByLabelText(/密码/), "test-password");
  await user.click(screen.getByRole("button", { name: "登录" }));
  expect(await screen.findByText("欢迎回来")).toBeTruthy();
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
  await screen.findByText("欢迎回来");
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
  expect(card.querySelector('[class~="sm:hidden"]')).toBeTruthy();
  expect(card.querySelector('[class~="sm:flex"]')).toBeTruthy();
});
