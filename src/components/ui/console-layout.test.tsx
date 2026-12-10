// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConsoleCard, ConsoleMetricCard, ConsoleNavItem, ConsoleSection, ConsoleShell } from "./console-layout";

afterEach(cleanup);

it("keeps desktop navigation in the document grid while allowing the rail to scroll", () => {
  const { container } = render(<ConsoleShell brand="品牌" search="搜索" actions="操作" navigation="导航项目" account="账户" menuOpen={false} onMenuOpenChange={() => {}}>正文</ConsoleShell>);
  const shell = container.firstElementChild as HTMLElement;
  const header = shell.querySelector("header")!;
  const sidebar = shell.querySelector("aside")!;
  const main = shell.querySelector("main")!;
  expect(shell.className).toContain("grid-rows-[3rem_minmax(calc(100dvh-3rem),auto)]");
  expect(header.className).toContain("sticky");
  expect(sidebar.className).toContain("sticky");
  expect(sidebar.className.split(" ")).not.toContain("fixed");
  expect(sidebar.className).toContain("h-[calc(100dvh-3rem)]");
  expect(sidebar.querySelector("nav")?.className).toContain("overflow-y-auto");
  expect(main.className).toContain("md:col-start-2");
});

it("exposes the current navigation item and interactive cards without nested controls", async () => {
  const user = userEvent.setup();
  const navigate = vi.fn();
  render(<><ConsoleNavItem icon={<span>图标</span>} current onClick={navigate}>仪表板</ConsoleNavItem><ConsoleSection title="资源"><ConsoleCard asChild><button type="button" onClick={navigate}>查看详情</button></ConsoleCard></ConsoleSection><ConsoleMetricCard title="用量"><strong>未知</strong></ConsoleMetricCard></>);
  expect(screen.getByRole("button", { name: "仪表板" }).getAttribute("aria-current")).toBe("page");
  expect(screen.getByRole("heading", { name: "资源" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "用量" })).toBeTruthy();
  const card = screen.getByRole("button", { name: "查看详情" });
  expect(card.className).toContain("bg-[var(--console-card-fill)]");
  expect(card.className).toContain("hover:bg-[var(--console-card-hover)]");
  expect(card.className).toContain("forced-colors:border-[CanvasText]");
  await user.click(card);
  expect(navigate).toHaveBeenCalledOnce();
});
