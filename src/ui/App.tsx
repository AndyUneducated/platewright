import { Component, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { t as translateNow, useT } from "../i18n";
import { moveLayer } from "../model/ops";
import { startFresh } from "../startup";
import { useDesign, useEditor } from "../state/editor";
import { useSettings } from "../state/settings";
import { useUi, type PhoneTab } from "../state/ui";
import { Canvas } from "./Canvas";
import { Header } from "./Header";
import { Inspector } from "./Inspector";
import { deleteSelected, duplicateSelected } from "./LayerPanel";
import { DialogHost, Toasts } from "./overlays";
import { SavedView } from "./SavedView";
import { TemplateColumn, TemplatesView } from "./TemplateList";

export type View = "design" | "templates" | "saved";

const readView = (): View => (location.hash === "#/templates" ? "templates" : location.hash === "#/saved" ? "saved" : "design");
const subscribeHash = (run: () => void) => {
  addEventListener("hashchange", run);
  return () => removeEventListener("hashchange", run);
};

export function App() {
  const view = useSyncExternalStore(subscribeHash, readView);
  const theme = useSettings((s) => s.theme);
  const language = useSettings((s) => s.language);
  useKeyboardRoom();
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    document.documentElement.lang = language === "zh" ? "zh-CN" : "en";
  }, [language]);
  return (
    <div className={`app view-${view}`}>
      <Header view={view} />
      {view === "templates" ? <TemplatesView /> : view === "saved" ? <SavedView /> : <Editor />}
      <DialogHost />
      <Toasts />
    </div>
  );
}

/**
 * An on-screen keyboard covers the lower half of a phone. Browsers leave the page as it is and push
 * the plate off the screen, so the app shrinks to the part that can be seen. Where a browser makes
 * the page itself smaller, nothing is covered and nothing is left to do.
 */
function useKeyboardRoom() {
  useEffect(() => {
    const seen = window.visualViewport;
    if (!seen) return;
    const { style, dataset } = document.documentElement;
    const fit = () => {
      const covered = innerHeight - seen.height;
      // Zooming in with two fingers makes the visible part smaller too.
      if (seen.scale < 1.05 && covered > 120 && matchMedia("(max-width: 860px)").matches) {
        style.setProperty("--app-height", `${seen.height}px`);
        style.setProperty("--app-top", `${seen.offsetTop}px`);
        const opened = dataset.keyboard === undefined;
        dataset.keyboard = "";
        if (opened) document.activeElement?.scrollIntoView({ block: "nearest" });
      } else {
        style.removeProperty("--app-height");
        style.removeProperty("--app-top");
        delete dataset.keyboard;
      }
    };
    seen.addEventListener("resize", fit);
    seen.addEventListener("scroll", fit);
    return () => {
      seen.removeEventListener("resize", fit);
      seen.removeEventListener("scroll", fit);
    };
  }, []);
}

const TABS: { id: PhoneTab; icon: string; label: "nav.templates" | "action.text" | "layer.colors" | "parts.title" | "export.title" }[] = [
  { id: "templates", icon: "▦", label: "nav.templates" },
  { id: "text", icon: "Aa", label: "action.text" },
  { id: "style", icon: "◑", label: "layer.colors" },
  { id: "parts", icon: "▤", label: "parts.title" },
  { id: "export", icon: "⇩", label: "export.title" },
];

function Editor() {
  const { t } = useT();
  const design = useDesign();
  const { tab, setTab } = useUi();
  const selected = useEditor((s) => s.selectedId !== null);
  useShortcuts();
  if (!design) return <main className="page"><p className="empty">{t("app.loading")}</p></main>;
  return (
    <>
      <main className="bench" data-tab={tab} data-selected={selected}>
        <aside className="left" aria-label={t("templates.title")}><TemplateColumn /></aside>
        <Canvas design={design} />
        <aside className="right" aria-label={t("nav.sections")}><Inspector design={design} /></aside>
      </main>
      <nav className="tabs" aria-label={t("nav.sections")}>
        {TABS.map((x) => (
          <button
            type="button"
            key={x.id}
            className={x.id === tab && !selected ? "on" : ""}
            aria-pressed={x.id === tab && !selected}
            onClick={() => {
              useEditor.getState().select(null);
              setTab(x.id);
            }}
          >
            <i aria-hidden="true">{x.icon}</i>{t(x.label)}
          </button>
        ))}
      </nav>
    </>
  );
}

/** Keyboard editing. Shortcuts stay out of the way while a field or a dialog has the focus. */
function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, select, dialog, [contenteditable]") || document.querySelector("dialog[open]")) return;
      const editor = useEditor.getState();
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && key === "z") {
        e.preventDefault();
        if (e.shiftKey) editor.redo();
        else editor.undo();
        return;
      }
      if (mod && key === "y") {
        e.preventDefault();
        editor.redo();
        return;
      }
      const id = editor.selectedId;
      if (!id) return;
      if (mod && key === "d") {
        e.preventDefault();
        duplicateSelected();
      } else if (key === "escape") editor.select(null);
      else if (key === "delete" || key === "backspace") {
        e.preventDefault();
        deleteSelected();
      } else if (key.startsWith("arrow") && !mod) {
        const layer = editor.history?.present.layers.find((l) => l.id === id);
        if (!layer || layer.locked || layer.role === "base") return;
        e.preventDefault();
        const step = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
        const dx = key === "arrowleft" ? -step : key === "arrowright" ? step : 0;
        const dy = key === "arrowup" ? -step : key === "arrowdown" ? step : 0;
        editor.apply((d) => moveLayer(d, id, dx, dy), `${id}:nudge`);
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
}

/** Shows a way out instead of a blank page. When the open design itself is the cause, a reload does not help. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="crash">
        <p>{translateNow("app.error")}</p>
        <button type="button" className="primary" onClick={() => location.reload()}>{translateNow("app.reload")}</button>
        <button type="button" className="ghost" onClick={() => void startFresh()}>{translateNow("app.fresh")}</button>
      </div>
    );
  }
}
