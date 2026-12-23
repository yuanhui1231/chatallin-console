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

it("maps CDS text, surfaces, controls and chart colors for both themes", () => {
  const [dark, light] = themes.split(':root[data-theme="light"]');
  function check(source: string, expected: Record<string, string>) {
    for (const [key, value] of Object.entries(expected)) expect(source).toContain("--" + key + ": " + value + ";");
  }
  check(light, {foreground:"#000000e6", muted:"#00000099", "surface-1":"#fff", "surface-popover":"#fff", "primary-hover":"#3c3c3c", "chart-1":"#257de0", "chart-2":"#f47230", warning:"#895902"});
  check(dark, {foreground:"#ffffffed", muted:"#ffffff91", "surface-1":"#191919", "surface-popover":"#303030", "primary-hover":"#d7d7d7", "chart-1":"#338ced", "chart-2":"#e76624", success:"#53c556"});
});

function luminance(rgb: number[]) {
  return rgb.reduce((sum, channel, i) => {
    const v = channel / 255;
    return sum + [0.2126, 0.7152, 0.0722][i] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  }, 0);
}

function contrast(text: number[], background: number[]) {
  const alpha = (text[3] ?? 255) / 255;
  const fg = luminance(background.map((channel, i) => text[i] * alpha + channel * (1 - alpha)));
  const bg = luminance(background);
  return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
}

it("keeps muted labels, pressed and danger button text readable in either theme", () => {
  for (const source of themes.split(':root[data-theme="light"]')) {
    function token(name: string) {
      const raw = source.split("--" + name + ": #")[1].split(";")[0];
      const hex = raw.length === 3 ? raw.split("").map(c => c + c).join("") : raw;
      return hex.match(/../g)!.map(channel => parseInt(channel, 16));
    }
    for (const name of ["console-page-bg", "console-card-fill", "surface-popover"]) {
      expect(contrast(token("muted"), token(name))).toBeGreaterThanOrEqual(4.5);
    }
    const selected = token("fill-selected");
    const panel = token("surface-2");
    const selectedBackground = panel.map((v, i) => v + (selected[i] - v) * selected[3] / 255);
    expect(contrast(token("ds-pressed-text"), selectedBackground)).toBeGreaterThanOrEqual(4.5);
    for (const name of ["ds-danger-fill", "ds-danger-hover"]) {
      expect(contrast(token("ds-on-danger"), token(name))).toBeGreaterThanOrEqual(4.5);
    }
  }
});
