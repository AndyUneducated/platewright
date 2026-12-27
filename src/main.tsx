import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { openStored } from "./startup";
import { useSettings } from "./state/settings";
import { App, ErrorBoundary } from "./ui/App";
import "./styles.css";

async function start() {
  await useSettings.getState().load();
  document.documentElement.dataset.theme = useSettings.getState().theme;
  createRoot(document.getElementById("root") as HTMLElement).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  );
  await openStored();
}

void start();
