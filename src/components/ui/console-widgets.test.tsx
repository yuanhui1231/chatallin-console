// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Banner, BarChart, Field, InfoTip, Meter, NumberInput, Shortcut, StackedMeter } from "./index";

globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
afterEach(cleanup);

it("keeps the numeric field label, constraints, form value and reset with steppers", async () => {
  const user = userEvent.setup();
  const { container } = render(<form>
    <Field label="权重" hint="范围 1 到 3"><NumberInput name="weight" min={1} max={3} defaultValue={2} /></Field>
    <button type="reset">重置</button>
  </form>);
  const input = screen.getByRole<HTMLInputElement>("spinbutton", { name: "权重" });
  expect(document.getElementById(input.getAttribute("aria-describedby")!)?.textContent).toBe("范围 1 到 3");
  const plus = screen.getByRole("button", { name: "增加数值" });
  await user.click(plus);
  await user.click(plus);
  expect(new FormData(container.querySelector("form")!).get("weight")).toBe("3");
  expect(document.activeElement).toBe(input);
  await user.click(screen.getByText("重置"));
  expect(input.value).toBe("2");
  await user.clear(input);
  await user.type(input, "5");
  expect(input.validity.rangeOverflow).toBe(true);
});

it("supports controlled fractional steps and does not invent a step for any", async () => {
  const user = userEvent.setup();
  function Example() {
    const [value, setValue] = useState("0.3");
    return <NumberInput value={value} step={0.1} onChange={event => setValue(event.currentTarget.value)} />;
  }
  const view = render(<Example />);
  await user.click(screen.getByRole("button", { name: "减少数值" }));
  expect(screen.getByRole<HTMLInputElement>("spinbutton").value).toBe("0.2");
  view.rerender(<NumberInput step="any" />);
  expect(screen.queryByRole("button")).toBeNull();
  view.rerender(<NumberInput readOnly defaultValue={2} />);
  expect(screen.getAllByRole<HTMLButtonElement>("button").every(b => b.disabled)).toBe(true);
});

it("keeps static notes quiet and lets an error offer a retry action", async () => {
  const retry = vi.fn();
  render(<><Banner variant="warning">统计范围</Banner>
    <Banner variant="danger" title="读取失败" action={<button onClick={retry}>重试</button>}>连接超时</Banner></>);
  expect(screen.getByRole("alert").textContent).toContain("读取失败");
  expect(screen.getByRole("alert").textContent).not.toContain("统计范围");
  await userEvent.click(screen.getByText("重试"));
  expect(retry).toHaveBeenCalledOnce();
});

it("shows help on keyboard focus and exposes shortcut names", async () => {
  const user = userEvent.setup();
  render(<><InfoTip label="用量说明">仅统计当前账号</InfoTip><Shortcut keys={["⌘", "K"]} label="Command K" /></>);
  await user.tab();
  expect((await screen.findByRole("tooltip")).textContent).toContain("仅统计当前账号");
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("tooltip")).toBeNull();
  expect(screen.getByLabelText("Command K").querySelectorAll("kbd")).toHaveLength(2);
});

it("clamps meter geometry and distinguishes unavailable measurements from zero", () => {
  const view = render(<Meter label="容量" value={110} max={100} shape="ring" />);
  expect(screen.getByRole("meter", { name: "容量" }).getAttribute("aria-valuenow")).toBe("100");
  view.rerender(<Meter label="容量" value={0} />);
  expect(screen.getByRole("meter").getAttribute("aria-valuenow")).toBe("0");
  view.rerender(<Meter label="容量" value={null} />);
  expect(screen.queryByRole("meter")).toBeNull();
  expect(screen.getByText("未知")).toBeTruthy();
  view.rerender(<StackedMeter label="分布" segments={[{label:"输入",value:3},{label:"输出",value:1}]} />);
  expect(screen.getByRole("img", { name: /分布.*输入.*3.*输出.*1/ })).toBeTruthy();
  expect(view.container.querySelector<HTMLElement>('[style*="width"]')?.style.width).toBe("75%");
  view.rerender(<StackedMeter label="分布" segments={[{label:"输入",value:0}]} />);
  expect(view.container.innerHTML).not.toMatch(/NaN|Infinity/);
});

it("supports keyboard chart inspection, missing values, dismissal and an empty dataset", async () => {
  const user = userEvent.setup();
  const view = render(<BarChart label="每日用量" data={[{label:"周一",value:0},{label:"周二",value:null},{label:"周三",value:9}]} />);
  const chart = screen.getByRole("img", { name: "每日用量" });
  await user.tab();
  expect(document.activeElement).toBe(chart);
  expect(screen.getByRole("status").textContent).toContain("周一 0");
  await user.keyboard("{ArrowRight}");
  expect(screen.getByRole("status").textContent).toContain("周二 未知");
  await user.keyboard("{End}");
  expect(screen.getByRole("status").textContent).toContain("周三 9");
  await user.keyboard("{Escape}");
  expect(screen.getByRole("status").textContent).toBe("");
  view.rerender(<BarChart label="每日用量" data={[]} emptyMessage="无记录" />);
  expect(screen.getByText("无记录")).toBeTruthy();
});
