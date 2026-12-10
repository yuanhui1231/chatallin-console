import { readTheme, type Theme } from "../../theme";
const key = "deerflow-ui-preview-theme";
export function readPreviewTheme(): Theme {
  try { const saved = localStorage.getItem(key); return saved === "light" || saved === "dark" ? saved : readTheme(); } catch { return "dark"; }
}
export function applyPreviewTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem(key, theme); } catch { /* The current preview still applies the chosen theme. */ }
}
