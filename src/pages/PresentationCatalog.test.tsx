// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { PresentationCatalog } from "./PresentationCatalog";
import { navSections, pages } from "./console-navigation";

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
  document.cookie = "csrf_token=; Max-Age=0";
});

const root = "/api/codex-agent/v1/library/presentation-templates";
const item = {
  title: "新品发布",
  template_id: "a".repeat(32),
  revision: "b".repeat(32),
  sha256: "c".repeat(64),
  example_sha256: "d".repeat(64),
  listed: false,
  created: 1700000000,
};
it("keeps uploads in the signed shared catalog, then explicitly lists the saved revision", async () => {
  expect(pages["presentation-templates"].label).toBe("PPT 模板与案例");
  expect(navSections.some((section) => section.items.includes("presentation-templates"))).toBe(true);
  let created = false;
  const writes: [string, RequestInit][] = [];
  document.cookie = "csrf_token=token";
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    expect(headers.get("X-ChatAllIn-Template-Admin")).toBe("1");
    expect(headers.get("X-Expected-User-Id")).toBe("admin");
    if (init.method) {
      expect(headers.get("X-CSRF-Token")).toBe("token");
      writes.push([url, init]);
      created = true;
      return Response.json(item);
    }
    if (url.includes("/cover?")) return new Response(null, { status: 404 });
    return Response.json({ admin_catalog: true, total: created ? 1 : 0, items: created ? [item] : [] });
  });
  vi.stubGlobal("fetch", fetcher);
  render(<PresentationCatalog user="admin" onExpired={vi.fn()} />);
  await screen.findByText("暂无匹配的模板");
  fireEvent.click(screen.getByRole("button", { name: "添加模板" }));
  fireEvent.change(screen.getByLabelText(/名称/), { target: { value: item.title } });
  for (const slot of ["纯模板", "完整案例"])
    fireEvent.change(screen.getByLabelText(slot, { selector: "input" }), {
      target: { files: [new File([slot], slot + ".pptx")] },
    });
  fireEvent.click(screen.getByRole("button", { name: "保存草稿" }));
  await screen.findByText(item.title);
  expect(writes).toHaveLength(1);
  const [path, upload] = writes[0];
  expect(path).toBe(root);
  expect(upload.method).toBe("POST");
  const data = upload.body as FormData;
  expect((data.get("reference") as File).name).toBe("纯模板.pptx");
  expect((data.get("example") as File).name).toBe("完整案例.pptx");
  fireEvent.click(screen.getByRole("button", { name: "上架" }));
  expect(writes).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "确认上架" }));
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[1][0]).toBe(root + "/" + item.template_id + "/catalog");
  expect(JSON.parse(String(writes[1][1].body))).toEqual({ revision: item.revision, listed: true });
});
it("reports expired sessions and avoids rendering stale results", async () => {
  const expired = vi.fn();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 401 })));
  render(<PresentationCatalog user="expired" onExpired={expired} />);
  await waitFor(() => expect(expired).toHaveBeenCalledOnce());
  expect(screen.queryByText(item.title)).toBeNull();
});

it("will not display or modify a personal library if a proxy drops the catalog mode", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ total: 1, items: [item] })));
  render(<PresentationCatalog user="admin" onExpired={vi.fn()} />);
  await screen.findByText(/没有返回管理目录/);
  expect(screen.queryByText(item.title)).toBeNull();
  expect(screen.getByRole("button", { name: "添加模板" }).hasAttribute("disabled")).toBe(true);
});
