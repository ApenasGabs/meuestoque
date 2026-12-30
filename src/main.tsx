import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "./index.css";
import App from "./App.tsx";
import { SessionBootstrap } from "./components/SessionBootstrap";
import { applyStoredPreferences } from "./hooks/usePreferences";
import { registerPwaServiceWorker } from "./lib/pwa";
import { Analytics } from "@vercel/analytics/react";

applyStoredPreferences();
registerPwaServiceWorker();

const isVercelAnalyticsEnabled =
  import.meta.env.VITE_ENABLE_VERCEL_ANALYTICS === "true" ||
  (typeof window !== "undefined" && window.location.hostname.endsWith(".vercel.app"));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <SessionBootstrap />
      {isVercelAnalyticsEnabled ? <Analytics /> : null}
      <App />
    </BrowserRouter>
  </StrictMode>,
);
