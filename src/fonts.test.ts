import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("uses system font fallbacks in distributable builds", () => {
  const entry = readFileSync("src/main.tsx", "utf8");
  const tokens = readFileSync("src/styles/tokens.css", "utf8");
  expect(tokens).toContain("Noto Sans SC");
  expect(entry).not.toContain("fonts.css");
  expect(entry).not.toContain("fonts.local.css");
});
