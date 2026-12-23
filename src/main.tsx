import React, { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { readTheme, setThemeColors } from "./theme";
import { readPreviewTheme } from "./pages/ui-preview/preview-theme";
import "./styles.css";
import "./theme.css";
import "./styles/tokens.css";
import "./styles/themes.css";
import "./styles/motion.css";
import "./components/ui/ui.css";

const isPreview = window.location.pathname === "/ui-preview";
setThemeColors(isPreview ? readPreviewTheme() : readTheme());
const Screen = isPreview ? lazy(() => import("./pages/ui-preview")) : lazy(() => import("./App"));
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Suspense
      fallback={
        <div role="status" className="grid min-h-dvh place-items-center text-sm text-secondary">
          正在加载…
        </div>
      }
    >
      <Screen />
    </Suspense>
  </React.StrictMode>,
);
