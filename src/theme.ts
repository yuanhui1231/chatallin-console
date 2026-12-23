export type Theme = "dark" | "light";
const key = "deerflow-console-theme";

export function readTheme(): Theme {
  try { return localStorage.getItem(key) === "dark" ? "dark" : "light"; } catch { return "light"; }
}

export function setThemeColors(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector?.('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", getComputedStyle(document.documentElement).getPropertyValue("--surface-1").trim());
}

export function applyTheme(theme: Theme) {
  setThemeColors(theme);
  try { localStorage.setItem(key, theme); } catch { /* The current page still applies the chosen theme. */ }
}
