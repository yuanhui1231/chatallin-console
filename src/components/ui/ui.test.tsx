// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogTrigger, Button, Checkbox, Command, CommandGroup, CommandItem, ConfirmationDialog, DataTable, DatePicker, DateRangeFilter, Dialog, DialogContent, DialogTrigger, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Field, IconButton, Input, Popover, PopoverContent, PopoverTrigger, Radio, RadioGroup, SearchableSelect, SearchInput, SegmentedControl, SegmentedControlItem, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Slider, Switch, ToastProvider, TooltipButton, useToast } from "./index";

afterEach(() => cleanup());
class TestResizeObserver { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = TestResizeObserver;
Element.prototype.scrollIntoView = () => {};
Element.prototype.hasPointerCapture = () => false;
Element.prototype.setPointerCapture = () => {};
Element.prototype.releasePointerCapture = () => {};

describe("design system interactions", () => {
  it("keeps search labels, validation, input events and icon-area focus", async () => {
    const user = userEvent.setup(); const change = vi.fn();
    render(<Field label="搜索模型" error="请输入关键词"><SearchInput placeholder="搜索" onChange={change}/></Field>);
    const input = screen.getByRole("searchbox", { name: "搜索模型" }) as HTMLInputElement;
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toBe(screen.getByText("请输入关键词").id);
    expect(input.parentElement?.className).toContain("has-[input[aria-invalid=true]]");
    expect(input.parentElement?.className).not.toContain("ds-search ");
    await user.click(input.parentElement!.querySelector("svg")!);
    expect(document.activeElement).toBe(input);
    await user.type(input, "模型");
    expect(input.value).toBe("模型");
    expect(change).toHaveBeenCalled();
  });

  it("prevents activation while a button is loading", async () => {
    const click = vi.fn();
    render(<Button loading onClick={click}>保存</Button>);
    const button = screen.getByRole("button", { name: "保存" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.getAttribute("aria-busy")).toBe("true");
    await userEvent.click(button);
    expect(click).not.toHaveBeenCalled();
  });

  it("replaces an icon with the spinner while an icon button is loading", () => {
    render(<IconButton label="添加" loading><span data-testid="icon">+</span></IconButton>);
    expect(screen.getByRole("button", { name: "添加" }).getAttribute("aria-busy")).toBe("true");
    expect(screen.queryByTestId("icon")).toBeNull();
    expect(screen.getByRole("button", { name: "添加" }).querySelector(".ds-spinner")).toBeTruthy();
  });

  it("uses valid layered backgrounds for secondary hover and pressed states", () => {
    render(<Button>按钮</Button>);
    const button = screen.getByRole("button", { name: "按钮" });
    expect(button.className).toContain("[&:hover:not(:disabled):not([aria-disabled=true])]:bg-[linear-gradient(var(--ds-ghost-hover),var(--ds-ghost-hover))]");
    expect(button.className).not.toContain("var(--ds-ghost-hover)),var(--ds-secondary-fill)");
  });

  it("opens a default icon tooltip on keyboard focus and dismisses it with Escape", async () => {
    const user = userEvent.setup(); const click = vi.fn();
    render(<IconButton label="添加" onClick={click}><span aria-hidden="true">+</span></IconButton>);
    await user.tab();
    const button = screen.getByRole("button", { name: "添加" });
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip.textContent).toContain("添加");
    expect(button.getAttribute("aria-describedby")).toBe(tooltip.id);
    expect(button.hasAttribute("title")).toBe(false);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
    expect(click).not.toHaveBeenCalled();
  });

  it("supports custom tooltip content, disabling it, and button callbacks", async () => {
    const user = userEvent.setup(); const click = vi.fn();
    const { rerender } = render(<TooltipButton tooltip="查看用量说明" tooltipSide="bottom" onClick={click}>说明</TooltipButton>);
    await user.tab(); expect((await screen.findByRole("tooltip")).textContent).toContain("查看用量说明");
    await user.click(screen.getByRole("button", { name: "说明" })); expect(click).toHaveBeenCalledOnce();
    rerender(<TooltipButton tooltip="查看用量说明" tooltipDisabled>说明</TooltipButton>);
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
  });

  it("shows an explanatory tooltip on disabled icon hover without activating it", async () => {
    const user = userEvent.setup(); const click = vi.fn();
    render(<IconButton label="不可用" disabled onClick={click}>+</IconButton>);
    const button = screen.getByRole("button", { name: "不可用" });
    await user.hover(button.parentElement!);
    expect((await screen.findByRole("tooltip")).textContent).toContain("不可用");
    expect(click).not.toHaveBeenCalled();
  });

  it("retains existing descriptions when a tooltip opens and closes", async () => {
    const user = userEvent.setup();
    render(<><span id="existing-description">现有说明</span><IconButton label="帮助" aria-describedby="existing-description">?</IconButton></>);
    await user.tab();
    const button = screen.getByRole("button", { name: "帮助" });
    const tooltip = await screen.findByRole("tooltip");
    expect(button.getAttribute("aria-describedby")?.split(" ")).toEqual(["existing-description", tooltip.id]);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(button.getAttribute("aria-describedby")).toBe("existing-description"));
  });

  it("can suppress focus tooltips without suppressing focus callbacks", async () => {
    const user = userEvent.setup(); const focus = vi.fn();
    render(<TooltipButton tooltip="说明" tooltipOnFocus={false} onFocus={focus}>按钮</TooltipButton>);
    await user.tab();
    expect(focus).toHaveBeenCalledOnce();
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("toggles an opt-in touch tooltip without swallowing button clicks", async () => {
    const user = userEvent.setup(); const click = vi.fn();
    render(<TooltipButton tooltip="触屏提示" tooltipOnPress onClick={click}>触屏按钮</TooltipButton>);
    const button = screen.getByRole("button", { name: "触屏按钮" });
    await user.pointer([{ keys: "[TouchA>]", target: button }, { keys: "[/TouchA]" }]);
    expect((await screen.findByRole("tooltip")).textContent).toContain("触屏提示");
    expect(click).toHaveBeenCalledTimes(1);
    await user.pointer([{ keys: "[TouchA>]", target: button }, { keys: "[/TouchA]" }]);
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
    expect(click).toHaveBeenCalledTimes(2);
  });

  it("keeps icon button asChild links keyboard accessible", async () => {
    const user = userEvent.setup();
    render(<IconButton asChild label="文档"><a href="#docs">文档</a></IconButton>);
    await user.tab();
    const link = screen.getByRole("link", { name: "文档" });
    expect(document.activeElement).toBe(link);
    expect((await screen.findByRole("tooltip")).textContent).toContain("文档");
  });

  it("associates fields with labels, hints, and errors", () => {
    render(<Field label="名称" hint="用于显示" error="请输入名称" required><Input /></Field>);
    const input = screen.getByRole("textbox", { name: "名称" });
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-required")).toBe("true");
    const ids = input.getAttribute("aria-describedby")?.split(" ") ?? [];
    expect(ids.map((id) => document.getElementById(id)?.textContent)).toEqual(["用于显示", "请输入名称"]);
  });

  it("associates a select trigger with its field label and description", () => {
    render(<Field label="类型" hint="选择一个类型"><Select defaultValue="a"><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="a">Alpha</SelectItem></SelectContent></Select></Field>);
    const trigger = screen.getByRole("combobox", { name: "类型" });
    expect(document.getElementById(trigger.getAttribute("aria-describedby")!)?.textContent).toBe("选择一个类型");
  });

  it("centers the select chevron independently of text baselines", () => {
    render(<Select defaultValue="a"><SelectTrigger aria-label="选择"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="a">Alpha</SelectItem></SelectContent></Select>);
    const icon = screen.getByRole("combobox", { name: "选择" }).querySelector("svg")?.parentElement;
    expect(icon?.classList.contains("inline-flex")).toBe(true);
    expect(icon?.classList.contains("items-center")).toBe(true);
  });

  it("opens a select with the keyboard, skips disabled options and restores focus", async () => {
    const user = userEvent.setup(); const change = vi.fn();
    render(<Select defaultValue="a" onValueChange={change}><SelectTrigger aria-label="类型"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="a">Alpha</SelectItem><SelectItem value="b" disabled>Beta</SelectItem><SelectItem value="c">Gamma</SelectItem></SelectContent></Select>);
    const trigger = screen.getByRole("combobox", { name: "类型" });
    await user.tab(); await user.keyboard("{Enter}");
    expect(screen.getByRole("option", { name: "Beta" }).getAttribute("aria-disabled")).toBe("true");
    await user.keyboard("{ArrowDown}{Enter}");
    expect(change).toHaveBeenCalledWith("c");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it("supports keyboard slider changes and disabled sliders", async () => {
    const user = userEvent.setup(); const change = vi.fn();
    render(<><Slider aria-label="令牌数" defaultValue={[40]} max={100} step={10} onValueChange={change}/><Slider aria-label="不可调整" disabled defaultValue={[20]}/></>);
    const slider = screen.getByRole("slider", { name: "令牌数" });
    expect(slider.getAttribute("aria-valuenow")).toBe("40");
    slider.focus(); await user.keyboard("{ArrowRight}");
    expect(change).toHaveBeenCalledWith([50]);
    expect(slider.getAttribute("aria-valuenow")).toBe("50");
    expect(screen.getByRole("slider", { name: "不可调整" }).getAttribute("data-disabled")).not.toBeNull();
  });

  it("submits slider values and preserves separate range thumb labels", async () => {
    const user = userEvent.setup();
    render(<form aria-label="滑块表单"><Slider name="range" defaultValue={[20, 80]} thumbLabels={["最小值", "最大值"]}/></form>);
    const low = screen.getByRole("slider", { name: "最小值" });
    low.focus(); await user.keyboard("{ArrowRight}");
    expect(new FormData(screen.getByRole("form") as HTMLFormElement).getAll("range[]")).toEqual(["21", "80"]);
    expect(screen.getByRole("slider", { name: "最大值" }).getAttribute("aria-valuenow")).toBe("80");
  });

  it("supports controlled segmented selection and skips disabled options", async () => {
    const user = userEvent.setup();
    function Example() { const [value, setValue] = useState("a"); return <SegmentedControl aria-label="速度" value={value} onValueChange={setValue}><SegmentedControlItem value="a">标准</SegmentedControlItem><SegmentedControlItem value="b" disabled>不可用</SegmentedControlItem><SegmentedControlItem value="c">快速</SegmentedControlItem></SegmentedControl>; }
    render(<Example/>);
    const first = screen.getByRole("radio", { name: "标准" });
    first.focus(); await user.keyboard("{ArrowRight>}");
    await waitFor(() => expect(screen.getByRole("radio", { name: "快速" }).getAttribute("aria-checked")).toBe("true"));
    await user.keyboard("{/ArrowRight}");
    expect(screen.getByRole("radio", { name: "不可用" }).hasAttribute("disabled")).toBe(true);
  });

  it("submits an uncontrolled segmented value", async () => {
    const user = userEvent.setup();
    render(<form aria-label="速度表单"><SegmentedControl name="speed" aria-label="速度" defaultValue="standard"><SegmentedControlItem value="standard">标准</SegmentedControlItem><SegmentedControlItem value="fast">快速</SegmentedControlItem></SegmentedControl></form>);
    await user.click(screen.getByRole("radio", { name: "快速" }));
    expect(new FormData(screen.getByRole("form") as HTMLFormElement).get("speed")).toBe("fast");
  });

  it("selects a date through a custom calendar and submits the input value", async () => {
    const user = userEvent.setup(); const change = vi.fn();
    render(<form aria-label="表单"><Field label="日期" hint="选择日期"><DatePicker name="date" defaultValue="2024-02-28" min="2024-02-28" max="2024-02-29" onChange={change} /></Field></form>);
    const input = screen.getByRole("textbox", { name: "日期" }) as HTMLInputElement;
    expect(input.type).toBe("text");
    expect(document.getElementById(input.getAttribute("aria-describedby")!)?.textContent).toBe("选择日期");
    const trigger = screen.getByRole("button", { name: "打开日历" });
    await user.click(trigger);
    expect(screen.getByRole("dialog")).toBeTruthy();
    const day = screen.getByRole("button", { name: /2024.*2.*29/ });
    await user.click(day);
    expect(input.value).toBe("2024-02-29");
    expect(change).toHaveBeenCalled();
    expect(new FormData(screen.getByRole("form") as HTMLFormElement).get("date")).toBe("2024-02-29");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it("supports controlled dates, bounds, Escape, and disabled input", async () => {
    const user = userEvent.setup();
    function Example() { const [value, setValue] = useState("2024-02-28"); return <DatePicker aria-label="日期" value={value} min="2024-02-28" max="2024-02-29" onChange={(event) => setValue(event.target.value)} />; }
    const { rerender } = render(<Example />);
    const trigger = screen.getByRole("button", { name: "打开日历" });
    await user.click(trigger);
    expect((screen.getByRole("button", { name: /2024.*2.*27/ }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: /2024.*2.*29/ }));
    expect((screen.getByRole("textbox", { name: "日期" }) as HTMLInputElement).value).toBe("2024-02-29");
    await user.click(trigger); await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(trigger);
    rerender(<DatePicker aria-label="日期" disabled />);
    expect((screen.getByRole("button", { name: "打开日历" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("rejects invalid typed dates and dates outside the permitted range", async () => {
    const user = userEvent.setup();
    render(<DatePicker aria-label="日期" min="2024-02-28" max="2024-02-29" />);
    const input = screen.getByRole("textbox", { name: "日期" }) as HTMLInputElement;
    await user.type(input, "2024-02-30"); expect(input.checkValidity()).toBe(false);
    await user.clear(input); await user.type(input, "2024-02-27"); expect(input.checkValidity()).toBe(false);
    await user.clear(input); await user.type(input, "2024-02-29"); expect(input.checkValidity()).toBe(true);
  });

  it("navigates the calendar by keyboard and respects form reset", async () => {
    const user = userEvent.setup();
    render(<form aria-label="表单"><DatePicker aria-label="日期" defaultValue="2024-02-28" /><button type="reset">重置</button></form>);
    const input = screen.getByRole("textbox", { name: "日期" }) as HTMLInputElement;
    await user.click(screen.getByRole("button", { name: "打开日历" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /2024.*2.*28/ }));
    await user.keyboard("{ArrowRight}{Enter}");
    expect(input.value).toBe("2024-02-29");
    await user.click(screen.getByRole("button", { name: "重置" }));
    await waitFor(() => expect(input.value).toBe("2024-02-28"));
    await user.click(screen.getByRole("button", { name: "打开日历" }));
    expect(screen.getByRole("button", { name: /2024.*2.*28/ }).closest("[role=gridcell]")?.getAttribute("aria-selected")).toBe("true");
  });

  it("uses a six-week calendar and constrains single-date month navigation", async () => {
    const user = userEvent.setup();
    render(<DatePicker aria-label="日期" defaultValue="2024-02-28" min="2024-02-01" max="2024-02-29" />);
    await user.click(screen.getByRole("button", { name: "打开日历" }));
    const dialog = screen.getByRole("dialog", { name: "选择日期" });
    const grid = screen.getByRole("grid", { name: "2024年2月" });
    expect(grid.querySelectorAll("tbody tr")).toHaveLength(6);
    expect(grid.querySelector("thead th")?.textContent).toBe("一");
    expect(screen.getByRole("button", { name: "前往上个月" }).getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("button", { name: "前往下个月" }).getAttribute("aria-disabled")).toBe("true");
    expect(grid.querySelector('[data-day="2024-03-01"]')?.textContent).toBe("1");
    expect(grid.querySelector('[data-day="2024-03-01"]')?.getAttribute("aria-hidden")).toBe("true");
    expect(dialog.className).toContain("ds-calendar-popover");
  });

  it("opens the single-date calendar within the permitted months when the value is empty", async () => {
    const user = userEvent.setup();
    render(<DatePicker aria-label="日期" min="2024-02-01" max="2024-02-29" />);
    await user.click(screen.getByRole("button", { name: "打开日历" }));
    expect(screen.getByRole("grid", { name: "2024年2月" })).toBeTruthy();
  });

  it("stages a date range and applies it only on confirmation", async () => {
    const user = userEvent.setup(); const change = vi.fn();
    render(<DateRangeFilter label="创建时间" today="2026-12-09" max="2026-12-09" onValueChange={change} />);
    const trigger = screen.getByRole("button", { name: /创建时间.*所有时间/ });
    await user.click(trigger);
    expect(screen.getByRole("dialog", { name: "创建时间" })).toBeTruthy();
    expect(screen.getByRole("listbox", { name: "快捷时间范围" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "所有时间" }).getAttribute("aria-selected")).toBe("true");
    expect((screen.getByRole("button", { name: "应用" }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: /2026年12月3日/ }));
    expect(screen.getByRole("option", { name: "所有时间" }).getAttribute("aria-selected")).toBe("false");
    await user.click(screen.getByRole("button", { name: /2026年12月8日/ }));
    expect(change).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /已选择.*选定的范围.*2026年12月3日星期四/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /今天，即.*2026年12月9日星期三.*最后一个可用日期/ })).toBeTruthy();
    expect((screen.getByRole("button", { name: /2026年12月10日星期四/ }) as HTMLButtonElement).disabled).toBe(true);
    const nextMonth = screen.getByRole("button", { name: "前往下个月" });
    expect(nextMonth.getAttribute("aria-disabled")).toBe("true");
    await user.click(nextMonth); expect(screen.getByRole("grid", { name: "2026年12月" })).toBeTruthy();
    const outside = screen.getByRole("grid", { name: "2026年12月" }).querySelector('[data-day="2027-01-01"]');
    expect(outside?.textContent).toBe("1");
    expect(outside?.getAttribute("aria-hidden")).toBe("true");
    expect(outside?.querySelector("button")).toBeNull();
    await user.click(screen.getByRole("button", { name: "应用" }));
    expect(change).toHaveBeenCalledWith({ from: "2026-12-03", to: "2026-12-08" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it("applies presets immediately and discards an unconfirmed range on Escape", async () => {
    const user = userEvent.setup(); const change = vi.fn();
    render(<DateRangeFilter label="创建时间" today="2026-12-09" max="2026-12-09" onValueChange={change} />);
    const trigger = screen.getByRole("button", { name: /创建时间.*所有时间/ });
    await user.click(trigger); await user.click(screen.getByRole("option", { name: "最近 7 天" }));
    expect(change).toHaveBeenCalledWith({ from: "2026-12-03", to: "2026-12-09" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(trigger);
    expect(screen.getByRole("button", { name: /已选择.*今天，即.*2026年12月9日星期三/ })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /2026年12月1日/ }));
    await user.keyboard("{Escape}"); expect(change).toHaveBeenCalledTimes(1);
    await user.click(trigger);
    expect(screen.getByRole("button", { name: /2026年12月3日/ }).closest("[role=gridcell]")?.getAttribute("aria-selected")).toBe("true");
    await user.click(screen.getByRole("option", { name: "所有时间" }));
    expect(change).toHaveBeenLastCalledWith(null);
  });

  it("supports controlled ranges and preserves the chosen preset when limits truncate it", async () => {
    const user = userEvent.setup(); const change = vi.fn();
    function Example() {
      const [value, setValue] = useState<{ from: string; to: string } | null>(null);
      return <DateRangeFilter label="创建时间" value={value} today="2026-01-03" min="2025-12-30" max="2026-01-03" onValueChange={(next) => { change(next); setValue(next); }} />;
    }
    render(<Example />);
    await user.click(screen.getByRole("button", { name: /创建时间.*所有时间/ }));
    await user.click(screen.getByRole("option", { name: "最近 30 天" }));
    expect(change).toHaveBeenCalledWith({ from: "2025-12-30", to: "2026-01-03" });
    expect(screen.getByRole("button", { name: /创建时间.*最近 30 天/ })).toBeTruthy();
  });

  it("navigates preset options with arrow keys and applies the focused option", async () => {
    const user = userEvent.setup(); const change = vi.fn();
    render(<DateRangeFilter label="创建时间" today="2026-12-09" max="2026-12-09" onValueChange={change} />);
    const trigger = screen.getByRole("button", { name: /创建时间.*所有时间/ });
    await user.click(trigger);
    const all = screen.getByRole("option", { name: "所有时间" });
    all.focus();
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(screen.getByRole("option", { name: "最近 7 天" }));
    expect(change).not.toHaveBeenCalled();
    await user.keyboard("{End}{Enter}");
    expect(change).toHaveBeenCalledWith({ from: "2026-11-10", to: "2026-12-09" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it("skips disabled preset options during keyboard navigation", async () => {
    const user = userEvent.setup();
    render(<DateRangeFilter label="创建时间" today="2026-12-09" min="2026-12-10" max="2026-12-09" />);
    await user.click(screen.getByRole("button", { name: /创建时间.*所有时间/ }));
    const all = screen.getByRole("option", { name: "所有时间" });
    expect(screen.getByRole("option", { name: "最近 7 天" }).getAttribute("aria-disabled")).toBe("true");
    all.focus(); await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(all);
  });

  it("supports keyboard toggling of selection controls", async () => {
    const user = userEvent.setup();
    render(<label><Checkbox />启用</label>);
    const checkbox = screen.getByRole("checkbox", { name: "启用" });
    await user.tab();
    await user.keyboard("[Space]");
    expect(checkbox.getAttribute("aria-checked")).toBe("true");
  });

  it("renders a distinct mixed indicator for an indeterminate checkbox", () => {
    render(<Checkbox aria-label="部分选择" checked="indeterminate" />);
    const checkbox = screen.getByRole("checkbox", { name: "部分选择" });
    expect(checkbox.getAttribute("aria-checked")).toBe("mixed");
    expect(checkbox.querySelector(".ds-checkbox-indeterminate")).toBeTruthy();
  });

  it("transitions a mixed checkbox to checked and ignores a disabled checkbox", async () => {
    const user = userEvent.setup(); const change = vi.fn();
    render(<><Checkbox aria-label="部分选择" defaultChecked="indeterminate" onCheckedChange={change}/><Checkbox aria-label="禁用复选框" disabled onCheckedChange={change}/></>);
    await user.click(screen.getByRole("checkbox", { name: "部分选择" }));
    expect(change).toHaveBeenCalledWith(true);
    expect(screen.getByRole("checkbox", { name: "部分选择" }).getAttribute("aria-checked")).toBe("true");
    await user.click(screen.getByRole("checkbox", { name: "禁用复选框" }));
    expect(change).toHaveBeenCalledTimes(1);
  });

  it("supports keyboard navigation of radio groups and switches", async () => {
    const user = userEvent.setup();
    render(<><RadioGroup defaultValue="a" aria-label="类型"><Radio value="a" aria-label="甲"/><Radio value="b" aria-label="乙"/></RadioGroup><Switch aria-label="启用"/></>);
    await user.tab(); await user.keyboard("{ArrowDown>}");
    await waitFor(() => expect(screen.getByRole("radio", { name: "乙" }).getAttribute("aria-checked")).toBe("true"));
    await user.keyboard("{/ArrowDown}");
    await user.tab(); await user.keyboard("[Space]");
    expect(screen.getByRole("switch", { name: "启用" }).getAttribute("aria-checked")).toBe("true");
  });

  it("provides accent and reduced-motion styles for the switch", () => {
    render(<Switch aria-label="启用" defaultChecked />);
    const control = screen.getByRole("switch", { name: "启用" });
    expect(control.classList.contains("data-[state=checked]:bg-[var(--ds-checkbox-fill)]")).toBe(true);
    expect(control.querySelector(".ds-switch-thumb")?.classList.contains("motion-reduce:transition-none")).toBe(true);
  });

  it("keeps switch form submission and disabled behavior", async () => {
    const user = userEvent.setup(); const change = vi.fn();
    render(<form aria-label="设置"><Switch aria-label="启用" name="enabled" value="yes" defaultChecked onCheckedChange={change}/><Switch aria-label="禁用" name="disabled" disabled onCheckedChange={change}/></form>);
    const form = screen.getByRole("form") as HTMLFormElement;
    expect(new FormData(form).get("enabled")).toBe("yes");
    await user.click(screen.getByRole("switch", { name: "启用" }));
    expect(new FormData(form).has("enabled")).toBe(false);
    await user.click(screen.getByRole("switch", { name: "禁用" }));
    expect(new FormData(form).has("disabled")).toBe(false);
    expect(change).toHaveBeenCalledTimes(1);
  });

  it("opens a dialog and restores focus after Escape", async () => {
    const user = userEvent.setup();
    render(<Dialog><DialogTrigger asChild><Button>打开</Button></DialogTrigger><DialogContent title="设置" description="编辑设置"><Button>保存</Button></DialogContent></Dialog>);
    const trigger = screen.getByRole("button", { name: "打开" });
    await user.click(trigger);
    expect(screen.getByRole("dialog", { name: "设置" })).toBeTruthy();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it("provides open and close motion classes for dialogs and their overlay", async () => {
    const user = userEvent.setup();
    render(<Dialog><DialogTrigger asChild><Button>打开</Button></DialogTrigger><DialogContent title="设置"><Button>保存</Button></DialogContent></Dialog>);
    await user.click(screen.getByRole("button", { name: "打开" }));
    const dialog = screen.getByRole("dialog", { name: "设置" });
    const overlay = document.querySelector(".ds-overlay--standard")!;
    for (const element of [dialog, overlay]) {
      expect(element.classList.contains("data-[state=open]:animate-in")).toBe(true);
      expect(element.classList.contains("data-[state=closed]:animate-out")).toBe(true);
      expect(element.classList.contains("motion-reduce:animate-none")).toBe(true);
    }
  });

  it("keeps tab focus inside an open dialog", async () => {
    const user = userEvent.setup();
    render(<Dialog><DialogTrigger asChild><Button>打开</Button></DialogTrigger><DialogContent title="设置" description="编辑设置"><Input aria-label="名称"/><Button>保存</Button></DialogContent></Dialog>);
    await user.click(screen.getByRole("button", { name: "打开" }));
    const dialog = screen.getByRole("dialog", { name: "设置" });
    for (let i = 0; i < 6; i++) { await user.tab(); expect(dialog.contains(document.activeElement)).toBe(true); }
    await user.keyboard("{Escape}");
  });

  it("initially focuses the first enabled form field in a dialog", async () => {
    const user = userEvent.setup();
    render(<Dialog><DialogTrigger asChild><Button>打开</Button></DialogTrigger><DialogContent title="设置"><Input aria-label="禁用名称" disabled/><Input aria-label="名称"/><Button>保存</Button></DialogContent></Dialog>);
    await user.click(screen.getByRole("button", { name: "打开" }));
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "名称" }));
  });

  it("honors a caller-provided dialog autofocus override", async () => {
    const user = userEvent.setup(); const autofocus = vi.fn((event: Event) => { event.preventDefault(); screen.getByRole("button", { name: "保存" }).focus(); });
    render(<Dialog><DialogTrigger asChild><Button>打开</Button></DialogTrigger><DialogContent title="设置" onOpenAutoFocus={autofocus}><Input aria-label="名称"/><Button>保存</Button></DialogContent></Dialog>);
    await user.click(screen.getByRole("button", { name: "打开" }));
    expect(autofocus).toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "保存" }));
  });

  it("keeps nested confirmation separate and restores focus to its trigger", async () => {
    const user = userEvent.setup();
    render(<Dialog><DialogTrigger asChild><Button>打开</Button></DialogTrigger><DialogContent title="编辑"><AlertDialog><AlertDialogTrigger asChild><Button>放弃更改</Button></AlertDialogTrigger><AlertDialogContent title="确认放弃？" description="更改会丢失。"><div className="ds-dialog-actions"><AlertDialogCancel asChild><Button>继续编辑</Button></AlertDialogCancel><AlertDialogAction asChild><Button>放弃</Button></AlertDialogAction></div></AlertDialogContent></AlertDialog></DialogContent></Dialog>);
    await user.click(screen.getByRole("button", { name: "打开" }));
    const parent = screen.getByRole("dialog", { name: "编辑" });
    expect(parent.classList.contains("ds-dialog--standard")).toBe(true);
    const trigger = screen.getByRole("button", { name: "放弃更改" });
    await user.click(trigger);
    const alert = screen.getByRole("alertdialog", { name: "确认放弃？" });
    expect(alert.classList.contains("ds-dialog--alert")).toBe(true);
    expect(alert.classList.contains("[&_.ds-button--danger:hover:not(:disabled)]:!bg-[var(--ds-alert-danger-fill)]")).toBe(true);
    expect(alert.classList.contains("data-[state=closed]:animate-out")).toBe(true);
    expect(document.querySelector(".ds-overlay--alert")?.classList.contains("data-[state=closed]:animate-out")).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "继续编辑" }));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(document.activeElement).toBe(trigger);
    expect(screen.getByRole("dialog", { name: "编辑" })).toBe(parent);
  });

  it("opens and closes a dropdown and popover with the keyboard", async () => {
    const user = userEvent.setup();
    render(<><DropdownMenu><DropdownMenuTrigger asChild><Button>菜单</Button></DropdownMenuTrigger><DropdownMenuContent><DropdownMenuItem>选项</DropdownMenuItem></DropdownMenuContent></DropdownMenu><Popover><PopoverTrigger asChild><Button>更多</Button></PopoverTrigger><PopoverContent>说明</PopoverContent></Popover></>);
    await user.tab(); await user.keyboard("{Enter}");
    expect(screen.getByRole("menuitem", { name: "选项" })).toBeTruthy();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await user.click(screen.getByRole("button", { name: "更多" }));
    expect(screen.getByRole("dialog").textContent).toContain("说明");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("filters and selects a searchable option", async () => {
    const user = userEvent.setup();
    const change = vi.fn();
    render(<SearchableSelect label="选择模型" options={[{ value: "a", label: "Alpha" }, { value: "b", label: "Beta" }]} onValueChange={change} />);
    await user.click(screen.getByRole("combobox", { name: "选择模型" }));
    await user.type(screen.getByPlaceholderText("搜索…"), "Beta");
    expect(screen.queryByRole("option", { name: "Alpha" })).toBeNull();
    await user.click(screen.getByRole("option", { name: "Beta" }));
    expect(change).toHaveBeenCalledWith("b");
  });

  it("uses unique option values even when labels are identical", async () => {
    const user = userEvent.setup(); const change = vi.fn();
    render(<SearchableSelect label="选择" options={[{ value: "a", label: "同名" }, { value: "b", label: "同名" }]} onValueChange={change} />);
    await user.click(screen.getByRole("combobox", { name: "选择" }));
    await user.keyboard("{ArrowDown}{Enter}");
    expect(change).toHaveBeenCalledWith("b");
  });

  it("shows searchable option descriptions, empty state and restores focus on Escape", async () => {
    const user = userEvent.setup();
    render(<SearchableSelect label="模型" defaultValue="a" options={[{ value: "a", label: "Alpha", description: "快速模型" }, { value: "b", label: "Beta", description: "复杂任务" }]} />);
    const trigger = screen.getByRole("combobox", { name: "模型" });
    await user.click(trigger);
    expect(screen.getByText("快速模型")).toBeTruthy();
    const input = screen.getByPlaceholderText("搜索…");
    expect(document.activeElement).toBe(input);
    await user.type(input, "不存在");
    expect(screen.getByText("没有匹配的选项")).toBeTruthy();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByText("没有匹配的选项")).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it("opens global command search with a shortcut, filters groups, and closes on Escape", async () => {
    const user = userEvent.setup(); const selected = vi.fn();
    function Example() { const [open, setOpen] = useState(false); return <><button onClick={() => setOpen(true)}>搜索</button><Command open={open} onOpenChange={setOpen} shortcut><CommandGroup heading="页面"><CommandItem value="dashboard" keywords={["仪表板"]} onSelect={selected}>仪表板</CommandItem><CommandItem value="settings" keywords={["设置"]} onSelect={selected}>设置</CommandItem></CommandGroup></Command></>; }
    render(<Example/>);
    await user.tab();
    await user.keyboard("{Meta>}k{/Meta}");
    expect(screen.getByRole("dialog", { name: "命令" })).toBeTruthy();
    const input = screen.getByPlaceholderText("搜索命令…");
    expect(document.activeElement).toBe(input);
    await user.type(input, "设置");
    expect(screen.queryByRole("option", { name: /仪表板/ })).toBeNull();
    await user.keyboard("{Enter}");
    expect(selected).toHaveBeenCalled();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "搜索" }));
  });

  it("sorts data and paginates without duplicating rows", () => {
    const rows = [{ id: "1", name: "C" }, { id: "2", name: "A" }, { id: "3", name: "B" }];
    render(<DataTable rows={rows} rowKey={(row) => row.id} pageSize={2} columns={[{ key: "name", header: "名称", cell: (row) => row.name, sortValue: (row) => row.name }]} />);
    fireEvent.click(screen.getByRole("button", { name: /名称/ }));
    expect(screen.getByRole("columnheader", { name: /名称/ }).getAttribute("aria-sort")).toBe("ascending");
    expect(screen.getByRole("table").className).toContain("[&_td]:!box-content");
    expect(screen.getByRole("table").parentElement?.className).toContain("overflow-x-auto");
    expect(screen.getByText("A")).toBeTruthy();
    expect(screen.queryByText("C")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "下一页" }));
    expect(screen.getByText("C")).toBeTruthy();
    expect(screen.queryByText("A")).toBeNull();
  });

  it("clamps the visible page when rows shrink", () => {
    const rows = [{ id: "1" }, { id: "2" }, { id: "3" }];
    const columns = [{ key: "id", header: "编号", cell: (row: { id: string }) => row.id }];
    const { rerender } = render(<DataTable rows={rows} rowKey={(row) => row.id} pageSize={1} columns={columns} />);
    fireEvent.click(screen.getByRole("button", { name: "下一页" }));
    fireEvent.click(screen.getByRole("button", { name: "下一页" }));
    rerender(<DataTable rows={rows.slice(0, 1)} rowKey={(row) => row.id} pageSize={1} columns={columns} />);
    expect(screen.getByText("第 1 / 1 页")).toBeTruthy();
    expect(screen.getByText("1")).toBeTruthy();
  });

  it("only calls confirmation on the explicit action", async () => {
    const user = userEvent.setup(); const confirm = vi.fn(); const change = vi.fn();
    const { rerender } = render(<ConfirmationDialog open onOpenChange={change} title="确认？" description="说明" onConfirm={confirm} />);
    await user.click(screen.getByRole("button", { name: "取消" }));
    expect(confirm).not.toHaveBeenCalled();
    expect(change).toHaveBeenCalledWith(false);
    rerender(<ConfirmationDialog open onOpenChange={change} title="确认？" description="说明" onConfirm={confirm} />);
    await user.click(screen.getByRole("button", { name: "确认" }));
    expect(confirm).toHaveBeenCalledOnce();
  });

  it("announces and dismisses toast messages", async () => {
    function Example() { const toast = useToast(); return <Button onClick={() => toast({ title: "完成", description: "已保存" })}>显示</Button>; }
    const user = userEvent.setup(); render(<ToastProvider><Example /></ToastProvider>);
    await user.click(screen.getByRole("button", { name: "显示" }));
    expect(screen.getByText("完成")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "关闭通知" }));
    await waitFor(() => expect(screen.queryByText("完成")).toBeNull());
  });
});
