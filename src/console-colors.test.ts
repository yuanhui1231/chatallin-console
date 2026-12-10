import { expect, it } from "vitest";
import { readFileSync } from "node:fs";

const themes = readFileSync(new URL("./styles/themes.css", import.meta.url), "utf8");

it("defines separate console page, chrome and card colors for both themes", () => {
  const [dark, light] = themes.split(':root[data-theme="light"]');
  expect(dark).toContain("--console-page-bg: #191919");
  expect(dark).toContain("--console-card-fill: #202020");
  expect(dark).toContain("--console-card-hover: #242424");
  expect(light).toContain("--console-page-bg: #fff");
  expect(light).toContain("--console-chrome-bg: #fcfcfc");
  expect(light).toContain("--console-card-fill: #f7f7f7");
  expect(light).toContain("--console-card-hover: #f1f1f1");
  expect(dark).toContain("--console-model-blue: #6aabf1");
  expect(dark).toContain("--console-model-orange: #f39e77");
  expect(dark).toContain("--console-model-sand: #f0eee6");
  expect(dark).toContain("--console-model-green: #bcd1ca");
});
