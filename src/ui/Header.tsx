import { useEffect, useRef, useState } from "react";
import { isSaved, runExport, saveCurrent } from "../actions";
import { useT } from "../i18n";
import { useEditor } from "../state/editor";
import { useLibrary } from "../state/library";
import { THEMES, useSettings, type Theme } from "../state/settings";
import type { View } from "./App";

const COLORS: Record<Theme, string> = { night: "#161718", blue: "#1744c4", cream: "#ece2cc", white: "#ffffff" };

function ThemeButtons({ onPick }: { onPick?: () => void }) {
  const { t } = useT();
  const { theme, setTheme } = useSettings();
  return THEMES.map((name) => (
    <button
      type="button"
      key={name}
      className={name === theme ? "on" : ""}
      style={{ background: COLORS[name] }}
      title={t(`theme.${name}`)}
      aria-label={t(`theme.${name}`)}
      aria-pressed={name === theme}
      onClick={() => {
        setTheme(name);
        onPick?.();
      }}
    />
  ));
}

/** On a phone the four theme dots fold into one button, which keeps every target large enough. */
function ThemeMenu() {
  const { t } = useT();
  const theme = useSettings((s) => s.theme);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    addEventListener("pointerdown", close);
    addEventListener("keydown", close);
    return () => {
      removeEventListener("pointerdown", close);
      removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div className="theme-menu" ref={box}>
      <button type="button" className="icon" aria-label={t("theme.label")} aria-expanded={open} onClick={() => setOpen(!open)}>
        <i style={{ background: COLORS[theme] }} />
      </button>
      {open ? <div className="themes pop" role="group" aria-label={t("theme.label")}><ThemeButtons onPick={() => setOpen(false)} /></div> : null}
    </div>
  );
}

export function Header({ view }: { view: View }) {
  const { t, language } = useT();
  const designs = useLibrary((s) => s.designs);
  const design = useEditor((s) => s.history?.present);
  const saved = design ? isSaved(design, designs) : false;
  const [busy, setBusy] = useState(false);
  return (
    <header className="top">
      <a className="logo" href="#/design" aria-label="Platewright"><i aria-hidden="true" /><span>Platewright</span></a>
      <nav aria-label={t("nav.views")}>
        {(["design", "templates", "saved"] as View[]).map((v) => (
          <a key={v} href={`#/${v}`} className={v === view ? "on" : ""} aria-current={v === view ? "page" : undefined}>
            <span>{t(`nav.${v}`)}</span>{v === "saved" && designs.length > 0 ? <span className="badge">{designs.length}</span> : null}
          </a>
        ))}
      </nav>
      <div className="sp" />
      <div className="themes" role="group" aria-label={t("theme.label")}><ThemeButtons /></div>
      <ThemeMenu />
      <button type="button" className="icon" aria-label={t("language.switch")} title="English / 中文" onClick={() => useSettings.getState().setLanguage(language === "en" ? "zh" : "en")}>
        {language === "en" ? "中文" : "EN"}
      </button>
      {view === "design" ? (
        <>
          <button type="button" className="ghost" data-testid="save-button" onClick={() => void saveCurrent()}>{saved ? `★ ${t("action.saved")}` : `☆ ${t("action.save")}`}</button>
          <button
            type="button"
            className="primary top-export"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void runExport().finally(() => setBusy(false));
            }}
          >
            {t("action.export")}
          </button>
        </>
      ) : null}
    </header>
  );
}
