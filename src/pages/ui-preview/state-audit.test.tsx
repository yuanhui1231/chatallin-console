// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { StateAudit } from "./state-audit";
class TestResizeObserver { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = TestResizeObserver;
afterEach(cleanup);
it("exposes error, disabled and mixed states with accessible labels", () => {
  render(<StateAudit />);
  expect(screen.getByRole("combobox", { name: "选择错误" }).getAttribute("aria-invalid")).toBe("true");
  expect((screen.getByRole("combobox", { name: "禁用选择" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByRole("checkbox", { name: "半选" }).getAttribute("aria-checked")).toBe("mixed");
  expect((screen.getByRole("button", { name: "禁用图标按钮" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("textbox", { name: "日期" }) as HTMLInputElement).value).toBe("2024-02-28");
  expect(screen.getByRole("textbox", { name: "错误日期" }).getAttribute("aria-invalid")).toBe("true");
  expect((screen.getByRole("textbox", { name: "禁用日期" }) as HTMLInputElement).disabled).toBe(true);
  expect((screen.getByRole("searchbox", { name: "禁用搜索状态" }) as HTMLInputElement).disabled).toBe(true);
  expect(screen.getByRole("slider", { name: "最大令牌数" }).getAttribute("aria-valuenow")).toBe("76247");
  expect(screen.getByRole("radiogroup", { name: "速度" })).toBeTruthy();
  expect(screen.getByRole("combobox", { name: "思考强度" })).toBeTruthy();
});
