import React, { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import "./theme.css";
import "./styles/tokens.css";
import "./styles/themes.css";
import "./styles/motion.css";
import "./components/ui/ui.css";

const Preview = lazy(() => import("./pages/ui-preview"));
createRoot(document.getElementById("root")!).render(<React.StrictMode>{window.location.pathname === "/ui-preview" ? <Suspense fallback={null}><Preview /></Suspense> : <App />}</React.StrictMode>);
