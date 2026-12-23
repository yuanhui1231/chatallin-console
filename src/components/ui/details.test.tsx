// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Button, CodeBlock, Command, DataTable, DatePicker, DateRangeFilter, Field, ScrollArea, SearchableSelect, Skeleton, SkeletonGroup, Tabs, TabsContent, TabsList, TabsTrigger } from "./index";

globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView = () => {};
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("announces an entire skeleton group only once and hides decorative placeholders", () => {
  render(<><SkeletonGroup label="加载模型"><Skeleton/><Skeleton/></SkeletonGroup><Skeleton decorative/></>);
  expect(screen.getAllByRole("status")).toHaveLength(1);
  expect(screen.getByRole("status", {name:"加载模型"})).toBeTruthy();
  expect(document.querySelectorAll('.ds-skeleton[aria-hidden="true"]')).toHaveLength(3);
});

it("prevents aria-disabled button actions and keeps the loading label without inserting extra layout space", async () => {
  const click = vi.fn();
  render(<><Button aria-disabled="true" onClick={click}>不可用</Button><Button loading>保存</Button></>);
  await userEvent.click(screen.getByText("不可用"));
  expect(click).not.toHaveBeenCalled();
  const busy = screen.getByRole("button", {name:"保存"});
  expect(busy.querySelector(".ds-spinner")?.parentElement?.classList.contains("absolute")).toBe(true);
});

it("associates a searchable select with its field, submits it and resets the choice", async () => {
  const user = userEvent.setup();
  render(<form aria-label="设置"><Field label="服务" error="请选择可用服务">
    <SearchableSelect label="服务" name="service" defaultValue="a" options={[{value:"a",label:"甲"},{value:"b",label:"乙"}]} />
  </Field><button type="reset">重置</button></form>);
  const trigger = screen.getByRole("combobox", {name:"服务"});
  expect(trigger.getAttribute("aria-invalid")).toBe("true");
  expect(trigger.getAttribute("aria-describedby")).toBe(screen.getByText("请选择可用服务").id);
  trigger.focus();
  await user.keyboard("{ArrowDown}");
  await user.click(await screen.findByRole("option",{name:"乙"}));
  const value = () => new FormData(screen.getByRole<HTMLFormElement>("form")).get("service");
  expect(value()).toBe("b");
  await user.click(screen.getByText("重置"));
  await waitFor(() => expect(value()).toBe("a"));
});

it("closes open calendars when a field becomes unavailable", async () => {
  const user = userEvent.setup();
  const view = render(<DatePicker aria-label="日期" />);
  await user.click(screen.getByRole("button", {name:"打开日历"}));
  expect(screen.getByRole("dialog")).toBeTruthy();
  view.rerender(<DatePicker aria-label="日期" readOnly/>);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  view.rerender(<DateRangeFilter label="统计范围"/>);
  await user.click(screen.getByRole("button", {name:/统计范围/}));
  expect(screen.getByRole("dialog")).toBeTruthy();
  view.rerender(<DateRangeFilter label="统计范围" disabled/>);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("keeps pagination valid after shrinking and growing, and exposes a named table", () => {
  const table = (rows: string[]) => <DataTable label="模型列表" rows={rows} pageSize={1} rowKey={v=>v} columns={[{ key:"name", header:"名称", cell:v=>v }]}/>;
  const view = render(table(["A","B","C"]));
  fireEvent.click(screen.getByText("下一页"));
  view.rerender(table(["A"]));
  view.rerender(table(["A","B","C"]));
  expect(screen.getByText("第 1 / 3 页")).toBeTruthy();
  expect(screen.getByRole("table", {name:"模型列表"})).toBeTruthy();
  expect(screen.getByRole("navigation", {name:"模型列表分页"})).toBeTruthy();
});

it("puts the scroll viewport in keyboard order and skips disabled tabs", async () => {
  const user = userEvent.setup();
  render(<><ScrollArea aria-label="示例列表">项目</ScrollArea><Tabs defaultValue="a">
    <TabsList aria-label="视图"><TabsTrigger value="a">甲</TabsTrigger><TabsTrigger disabled value="b">乙</TabsTrigger><TabsTrigger value="c">丙</TabsTrigger></TabsList>
    <TabsContent value="a">内容甲</TabsContent><TabsContent value="c">内容丙</TabsContent>
  </Tabs></>);
  await user.tab();
  expect(document.activeElement).toBe(screen.getByRole("region",{name:"示例列表"}));
  await user.tab();
  await user.keyboard("{ArrowRight}");
  expect(await screen.findByText("内容丙")).toBeTruthy();
});

it("clears stale copy feedback after the content changes and shows a visible failure", async () => {
  const user = userEvent.setup();
  const copy = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValueOnce().mockRejectedValueOnce(new Error());
  const view = render(<CodeBlock code="one"/>);
  await user.click(screen.getByText("复制"));
  expect(copy).toHaveBeenCalledWith("one");
  expect(screen.getByRole("button",{name:"已复制"})).toBeTruthy();
  view.rerender(<CodeBlock code="two"/>);
  await user.click(screen.getByRole("button",{name:"复制"}));
  expect(screen.getByText(/复制失败/).className).not.toContain("sr-only");
});

it("keeps an aria-disabled link focusable without following it or firing its action", async () => {
  const user = userEvent.setup();
  const action = vi.fn();
  render(<Button asChild aria-disabled><a onClick={action} href="#unavailable">文档</a></Button>);
  const link = screen.getByRole("link", { name: "文档" });
  expect(link.getAttribute("aria-disabled")).toBe("true");
  await user.tab();
  expect(document.activeElement).toBe(link);
  await user.keyboard("{Enter}");
  expect(action).not.toHaveBeenCalled();
  expect(location.hash).not.toBe("#unavailable");
});

it("keeps controlled search selections on reset and omits disabled fields from submission", () => {
  const form = (disabled: boolean) => <form aria-label="筛选">
    <SearchableSelect label="服务" name="service" value="a" options={[{value:"a",label:"甲"}]} disabled={disabled}/>
  </form>;
  const view = render(form(false));
  const element = screen.getByRole<HTMLFormElement>("form");
  fireEvent.reset(element);
  expect(new FormData(element).get("service")).toBe("a");
  view.rerender(form(true));
  expect(new FormData(element).has("service")).toBe(false);
});

it("reserves command search for the exact shortcut outside an active overlay", () => {
  const change = vi.fn();
  render(<>
    <Command open={false} onOpenChange={change} shortcut><span>命令</span></Command>
    <div role="dialog" aria-label="编辑"><input aria-label="名称" /></div>
    <button>页面</button>
  </>);
  const field = screen.getByRole("textbox");
  fireEvent.keyDown(field, { key: "k", metaKey: true });
  const page = screen.getByRole("button");
  fireEvent.keyDown(page, { key: "K", shiftKey: true, ctrlKey: true });
  expect(change).not.toHaveBeenCalled();
  fireEvent.keyDown(page, { key: "k", ctrlKey: true });
  expect(change).toHaveBeenCalledWith(true);
});
