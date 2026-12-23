// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BarChart, FileUpload, OverflowTooltip, RelativeTime, TableRowActions } from "./index";

globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView = () => {};
Element.prototype.hasPointerCapture = () => false;
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("collapses actions, passes the persistent opener and skips disabled items", async () => {
  const user = userEvent.setup();
  const action = vi.fn(), row = vi.fn();
  render(<div onClick={row}><TableRowActions label="Atlas 操作" collapseAfter={1} actions={[
    {label:"编辑", onSelect:action}, {label:"停用", disabled:true, onSelect:action}, {label:"查看", onSelect:action},
  ]}/></div>);
  const trigger = screen.getByRole("button", {name:"Atlas 操作，更多操作"});
  trigger.focus();
  await user.keyboard("{Enter}");
  expect((await screen.findByRole("menuitem", {name:"停用"})).getAttribute("aria-disabled")).toBe("true");
  await user.keyboard("{End}{Enter}");
  expect(action).toHaveBeenCalledWith(trigger);
  expect(row).not.toHaveBeenCalled();
});

it("keeps short text out of the tab order and reveals clipped content", async () => {
  const user = userEvent.setup();
  render(<OverflowTooltip>很长的模型名称</OverflowTooltip>);
  const element = screen.getByText("很长的模型名称");
  expect(element.tabIndex).toBe(-1);
  Object.defineProperties(element, {clientWidth:{value:50},scrollWidth:{value:150}});
  await user.hover(element);
  expect((await screen.findByRole("tooltip")).textContent).toBe("很长的模型名称");
  expect(element.tabIndex).toBe(0);
});

it("preserves an absolute timestamp and handles missing or invalid times", () => {
  const view = render(<RelativeTime value="2026-12-01T00:00:00Z" now={Date.parse("2026-12-01T00:03:00Z")}/>);
  expect(screen.getByText("3分钟前").getAttribute("datetime")).toBe("2026-12-01T00:00:00.000Z");
  view.rerender(<RelativeTime value="invalid"/>);
  expect(screen.getByText("未知")).toBeTruthy();
});

it("validates selection and drops through the same path without losing earlier files", async () => {
  const user = userEvent.setup({applyAccept:false});
  const change = vi.fn();
  render(<FileUpload label="导入文件" accept=".csv" maxFiles={2} maxBytes={5} onFilesChange={change}/>);
  const picker = screen.getByLabelText("导入文件", {selector:"input"});
  const csv = new File(["1"], "a.CSV", {type:"text/csv"});
  await user.upload(picker, csv);
  expect(change).toHaveBeenLastCalledWith([csv]);
  const zone = screen.getByRole("group", {name:"导入文件"});
  const drop = (files: File[]) => fireEvent.drop(zone, {dataTransfer:{types:["Files"],files}});
  drop([new File([""], "bad.exe")]);
  expect(screen.getByRole("alert").textContent).toContain("bad.exe");
  drop([new File(["123456"], "large.csv")]);
  expect(screen.getByRole("alert").textContent).toContain("large.csv");
  drop([csv]);
  expect(screen.getByRole("alert").textContent).toContain("重复");
  const csv2 = new File(["2"], "b.csv");
  drop([csv2, new File(["3"],"c.csv")]);
  expect(change).toHaveBeenCalledTimes(1);
  drop([csv2]);
  expect(change).toHaveBeenLastCalledWith([csv,csv2]);
  await user.click(screen.getByRole("button", {name:"移除 a.CSV"}));
  expect(change).toHaveBeenLastCalledWith([csv2]);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("does not accept disabled drops and respects externally managed file lists", () => {
  const change = vi.fn();
  const file = new File(["a"],"test.txt");
  const view = render(<FileUpload disabled label="选择" onFilesChange={change}/>);
  const drop = () => fireEvent.drop(screen.getByRole("group"), {dataTransfer:{types:["Files"],files:[file]}});
  drop();
  expect(change).not.toHaveBeenCalled();
  view.rerender(<FileUpload label="选择" files={[]} onFilesChange={change}/>);
  drop();
  expect(change).toHaveBeenCalledWith([file]);
  expect(screen.queryByText("test.txt")).toBeNull();
});

it("reads every series and keeps unknown values distinct from zero", async () => {
  const user = userEvent.setup();
  render(<BarChart label="用量" series={[{key:"in",label:"输入"},{key:"out",label:"输出"}]}
    data={[{label:"周一",values:{in:0,out:null}},{label:"周二",values:{in:55,out:10}}]}/>);
  expect(screen.getByRole("list", {name:"图例"}).textContent).toContain("输入");
  await user.tab();
  expect(screen.getByRole("status").textContent).toMatch(/周一.*输入 0.*输出 未知/);
  await user.keyboard("{ArrowRight}");
  expect(screen.getByRole("status").textContent).toMatch(/周二.*输入 55.*输出 10/);
});
