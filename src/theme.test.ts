import { afterEach, expect, it, vi } from "vitest";
import { applyTheme, readTheme } from "./theme";

afterEach(() => vi.unstubAllGlobals());

it("defaults to light and applies and saves the selected theme", () => {
  const values = new Map<string, string>();
  const root = { dataset: {} as Record<string, string> };
  vi.stubGlobal("document", { documentElement: root });
  vi.stubGlobal("localStorage", { getItem: (key: string) => values.get(key), setItem: (key: string, value: string) => values.set(key, value) });
  expect(readTheme()).toBe("light");
  applyTheme("dark");
  expect(root.dataset.theme).toBe("dark");
  expect(readTheme()).toBe("dark");
});

it("still applies a theme when storage is unavailable", () => {
  const root = { dataset: {} as Record<string, string> };
  vi.stubGlobal("document", { documentElement: root });
  vi.stubGlobal("localStorage", { getItem: () => { throw Error("disabled"); }, setItem: () => { throw Error("disabled"); } });
  expect(readTheme()).toBe("light");
  applyTheme("light");
  expect(root.dataset.theme).toBe("light");
});
