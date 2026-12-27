import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { chooseTemplate } from "./actions";
import { useEditor } from "./state/editor";
import { useLibrary } from "./state/library";
import { useSettings } from "./state/settings";
import { loadDraft, saveDraft } from "./storage/db";
import { builtIn } from "./templates/library";
import { App, ErrorBoundary } from "./ui/App";
import "./styles.css";

const FIRST_TEMPLATE = "cn-passenger-blue";

/** Keeps the open design in storage so that a reload loses nothing. */
function autosave() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const write = () => {
    clearTimeout(timer);
    timer = undefined;
    const design = useEditor.getState().history?.present;
    if (design) void saveDraft({ design }).catch(() => {});
  };
  useEditor.subscribe((state, previous) => {
    if (state.history?.present === previous.history?.present) return;
    clearTimeout(timer);
    timer = setTimeout(write, 200);
  });
  // Leaving the page within that delay must not lose the last edit.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && timer !== undefined) write();
  });
}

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
  const [draft] = await Promise.all([
    loadDraft().catch(() => undefined),
    useLibrary.getState().load().catch(() => {}),
  ]);
  if (draft?.design) useEditor.getState().reset(draft.design);
  else {
    const first = builtIn.find((m) => m.id === FIRST_TEMPLATE) ?? builtIn[0];
    if (first) await chooseTemplate(first);
  }
  autosave();
}

void start();
