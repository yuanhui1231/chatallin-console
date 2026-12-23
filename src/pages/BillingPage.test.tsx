// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BillingPage } from "./BillingPage";
import type { Catalog } from "./routing-catalog";

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.scrollIntoView = () => {};
Element.prototype.hasPointerCapture = () => false;
Element.prototype.setPointerCapture = () => {};
Element.prototype.releasePointerCapture = () => {};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const catalog = {
  providers: [{ id: "p", name: "供应商 A" }],
  keys: [{ id: "k", name: "主密钥", provider_id: "p" }],
  logical_models: [{ id: "m", name: "模型 A" }],
  bindings: [{ id: "b", revision: 4, key_id: "k", logical_model_id: "m", upstream_model_id: "test-model" }],
} as Catalog;
function setup() {
  const writes: { url: string; body: Record<string, unknown> }[] = [];
  const report = {
    enabled: false,
    revision: 3,
    accounts: {},
    keys: [{ key_id: "k", calls: 2, unknown: 1, tokens: 20, known: "0.000012", charged: "0", cost: null }],
    models: [],
    providers: [],
    users: [],
    days: [],
    prices: [],
    ledger: [],
    attempts: [],
    summary: { calls: 2, tokens: 20, known: "0.000012", charged: "0", unknown: 1 },
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, options: RequestInit) => {
      if (options.method === "POST") writes.push({ url, body: JSON.parse(String(options.body)) });
      return { ok: true, json: async () => (options.method === "POST" ? { ok: true } : report) };
    }),
  );
  render(
    <BillingPage
      catalog={catalog}
      users={[{ id: "someone", email: "member@example.com", system_role: "user" }]}
      onExpired={() => {}}
    />,
  );
  return { writes, user: userEvent.setup() };
}

it("does not charge or switch defaults when only viewing and cancelling", async () => {
  const { writes, user } = setup();
  expect(await screen.findByText("主密钥")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "开启扣费" }));
  await user.click(screen.getByRole("button", { name: "取消" }));
  expect(writes).toHaveLength(0);
});

it("confirms balance adjustments with an idempotency key and revision", async () => {
  const { writes, user } = setup();
  await user.click(await screen.findByRole("tab", { name: "账户额度" }));
  await user.click(screen.getByRole("button", { name: "调整余额" }));
  await user.type(screen.getByLabelText("调整金额（元）"), "12.001");
  await user.type(screen.getByLabelText("操作原因"), "测试");
  await user.click(screen.getByRole("button", { name: "下一步" }));
  expect(writes).toHaveLength(0);
  await user.click(screen.getByRole("button", { name: "确认提交" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0].url).toBe("/api/model-routing/billing/adjust");
  expect(writes[0].body).toMatchObject({
    revision: 0,
    user_id: "someone",
    amount: "12.001",
    reason: "测试",
    operation: expect.any(String),
  });
});

it("sets rates for the correct binding, without a global switch", async () => {
  const { writes, user } = setup();
  await user.click(await screen.findByRole("tab", { name: "模型价格" }));
  await user.click(screen.getByRole("button", { name: "设置价格" }));
  await user.clear(screen.getByLabelText("实际倍率"));
  await user.type(screen.getByLabelText("实际倍率"), "0.75");
  for (const label of ["输入", "输出", "缓存读取", "缓存写入"]) await user.type(screen.getByLabelText(label), "1.25");
  await user.click(screen.getByRole("button", { name: "下一步" }));
  await user.click(screen.getByRole("button", { name: "确认提交" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0].body).toMatchObject({ input: "1.25", output: "1.25", binding_id: "b", multiplier: "0.75", revision: 0 });
});

it("confirms account limits independently of the global switch", async () => {
  const { user, writes } = setup();
  await user.click(await screen.findByRole("tab", { name: "账户额度" }));
  await user.click(screen.getByRole("button", { name: "编辑额度" }));
  await user.type(screen.getByLabelText("每日 Token"), "200");
  await user.type(screen.getByLabelText("每月费用（元）"), "5.25");
  await user.click(screen.getByRole("checkbox", { name: "模型 A" }));
  await user.click(screen.getByRole("button", { name: "下一步" }));
  await user.click(screen.getByRole("button", { name: "确认提交" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0].url).toBe("/api/model-routing/billing/policy");
  expect(writes[0].body).toMatchObject({
    revision: 0,
    user_id: "someone",
    debit: false,
    day_tokens: 200,
    month_cost: "5.25",
    models: ["m"],
  });
});

it("only enables billing with explicit confirmation and the observed revision", async () => {
  const { user, writes } = setup();
  await user.click(await screen.findByRole("button", { name: "开启扣费" }));
  expect(writes).toHaveLength(0);
  await user.click(screen.getByRole("button", { name: "确认提交" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject({ url: "/api/model-routing/billing/switch", body: { enabled: true, revision: 3 } });
});

it("compares standard and effective rates and preserves the draft while going back", async () => {
  const { user, writes } = setup();
  await user.click(await screen.findByRole("tab", { name: "模型价格" }));
  await user.click(screen.getByRole("button", { name: "设置价格" }));
  for (const label of ["输入", "输出", "缓存读取", "缓存写入"]) await user.type(screen.getByLabelText(label), "1.25");
  await user.click(screen.getByRole("button", { name: "0.8×" }));
  expect(screen.getByRole("dialog").textContent).toContain("实际单价");
  await user.click(screen.getByRole("button", { name: "下一步" }));
  await user.click(screen.getByRole("button", { name: "返回修改" }));
  expect((screen.getByLabelText("输入") as HTMLInputElement).value).toBe("1.25");
  expect((screen.getByLabelText("实际倍率") as HTMLInputElement).value).toBe("0.8");
  expect(writes).toHaveLength(0);
});
