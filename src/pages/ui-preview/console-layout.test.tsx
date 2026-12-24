// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Preview from "./index";

class TestResizeObserver { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = TestResizeObserver;
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("shows the reusable console examples without making backend requests", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const user = userEvent.setup();
  render(<Preview />);
  expect(screen.getByRole("heading", { name: "控制台框架组件" })).toBeTruthy();
  const nav = screen.getByRole("button", { name: "仪表板" });
  expect(nav.hasAttribute("aria-current")).toBe(false);
  await user.click(screen.getByRole("button", { name: /示例操作卡/ }));
  expect(nav.getAttribute("aria-current")).toBe("page");
  expect(fetch).not.toHaveBeenCalled();
});

it("navigates to a linked section after the preview loads and updates the local meters", async () => {
  const original = Element.prototype.scrollIntoView;
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  const url = window.location.href;
  try {
    window.history.replaceState(null, "", "#usage-widgets");
    render(<Preview />);
    expect(scroll.mock.contexts).toContain(document.getElementById("usage-widgets"));
    await userEvent.click(screen.getByRole("button", { name: "增加数值" }));
    expect(screen.getByRole("meter", {name:"并发占用"}).getAttribute("aria-valuetext")).toBe("90%");
    await userEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(screen.getByText("示例数据已更新")).toBeTruthy();
  } finally {
    Element.prototype.scrollIntoView = original;
    window.history.replaceState(null, "", url);
  }
});
