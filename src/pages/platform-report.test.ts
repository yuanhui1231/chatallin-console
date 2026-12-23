import { expect, it } from "vitest";
import { cacheRate, knownReads, periodRange, reportCsv, type PlatformReport } from "./platform-report";

it("uses Monday and local calendar boundaries", () => {
  const sunday = new Date(2026, 0, 4);
  expect(periodRange("本周", sunday)).toEqual({ from: "2025-12-29", to: "2026-01-04" });
  expect(periodRange("本月", sunday).from).toBe("2026-01-01");
  expect(periodRange("近七天", sunday).from).toBe("2025-12-29");
});

it("exports the complete selected report and escapes spreadsheet formulas", () => {
  const metrics = { input_tokens: 1, output_tokens: 2, tokens: 3, runs: 1, calls: 1, cost: null, incomplete_runs: 0 };
  const report: PlatformReport = {
    total_calls: 1,
    total_tokens: 3,
    total_cost: null,
    total_runs: 1,
    currency: null,
    incomplete_runs: 0,
    days: [{ ...metrics, date: "2026-01-04", total_tokens: 3 }],
    by_user: [{ ...metrics, user_id: "a" }],
    by_model: { '=model,"x"': { ...metrics, cache_read_tokens: 0 } },
  };
  const csv = reportCsv(report, new Map([["a", "+member@example.com"]]), "a");
  expect(csv.split("\r\n")).toHaveLength(4);
  expect(csv).toContain('\'=model,""x""');
  expect(csv).toContain("'+member@example.com");
  expect(csv).toContain("未知");
});

it("distinguishes zero hits from missing cache information", () => {
  expect(knownReads({cache_read_tokens:0,cache_read_calls:0})).toBeNull();
  expect(cacheRate({cache_read_tokens:0,cache_read_calls:1},100)).toBe(0);
  expect(cacheRate({cache_read_tokens:50,cache_read_calls:1},0)).toBeNull();
  expect(cacheRate({cache_read_tokens:50,cache_read_calls:1,cache_unknown_calls:1},100)).toBe(0.5);
});
