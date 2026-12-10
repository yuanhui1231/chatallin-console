// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { applyPreviewTheme, readPreviewTheme } from "./preview-theme";
afterEach(() => { localStorage.clear(); delete document.documentElement.dataset.theme; });
it("keeps the preview preference separate from the business console", () => {
  localStorage.setItem("deerflow-console-theme", "light");
  expect(readPreviewTheme()).toBe("light");
  applyPreviewTheme("dark");
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(readPreviewTheme()).toBe("dark");
  expect(localStorage.getItem("deerflow-console-theme")).toBe("light");
});
