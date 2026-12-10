export type Theme = "dark" | "light";
const key = "deerflow-console-theme";

export function readTheme(): Theme {
  try { return localStorage.getItem(key) === "dark" ? "dark" : "light"; } catch { return "light"; }
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem(key, theme); } catch { /* The current page still applies the chosen theme. */ }
}
