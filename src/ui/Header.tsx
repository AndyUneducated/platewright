import { useState } from "react";
import { runExport, saveCurrent } from "../actions";
import { useT } from "../i18n";
import { isSaved } from "../model/changes";
import { useEditor } from "../state/editor";
import { useLibrary } from "../state/library";
import { THEMES, useSettings, type Theme } from "../state/settings";
import { Menu } from "./Menu";
import type { View } from "./route";

const COLORS: Record<Theme, string> = { night: "#161718", blue: "#1744c4", cream: "#ece2cc", white: "#ffffff" };

/** The name gives way to the swatch alone where the header is tight, see src/styles.css. */
function ThemeMenu() {
  const { t } = useT();
  const { theme, setTheme } = useSettings();
  return (
    <Menu
      className="theme-menu"
      label={t("theme.label")}
      value={theme}
      options={THEMES.map((name) => ({ value: name, label: t(`theme.${name}`), icon: <i className="theme-dot" style={{ background: COLORS[name] }} /> }))}
      onChange={setTheme}
    />
  );
}

export function Header({ view, hash }: { view: View; hash: string }) {
  const { t, language } = useT();
  const designs = useLibrary((s) => s.designs);
  const design = useEditor((s) => s.history?.present);
  const saved = design ? isSaved(design, designs) : false;
  const [busy, setBusy] = useState(false);
  return (
    <header className="top">
      <a className="logo" href="#/design" aria-label="Platewright"><i aria-hidden="true" /><span>Platewright</span></a>
      <nav aria-label={t("nav.views")}>
        {(["design", "templates", "mine"] as View[]).map((v) => (
          <a key={v} href={v === view && hash ? hash : `#/${v}`} className={v === view ? "on" : ""} aria-current={v === view ? "page" : undefined}>
            <span>{t(`nav.${v}`)}</span>{v === "mine" && designs.length > 0 ? <span className="badge">{designs.length}</span> : null}
          </a>
        ))}
      </nav>
      <div className="sp" />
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
