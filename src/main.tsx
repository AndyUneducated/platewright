import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { openStored } from "./startup";
import { useSettings } from "./state/settings";
import { App, ErrorBoundary } from "./ui/App";
import "./styles.css";

/**
 * Safari runs the script before the stylesheet has arrived when the script is there first. What is
 * measured then is wrong: the tree of the Templates page did not scroll to the chosen place.
 */
async function styled() {
  const missing = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].some((link) => !link.sheet);
  // The page counts as loaded also when the file could not be fetched.
  if (missing && document.readyState !== "complete") await new Promise((resolve) => addEventListener("load", resolve, { once: true }));
}

async function start() {
  await Promise.all([useSettings.getState().load(), styled()]);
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
