import { create } from "zustand";
import { loadSettings, saveSettings } from "../storage/db";

export const THEMES = ["night", "blue", "cream", "white"] as const;
export type Theme = (typeof THEMES)[number];
export type Language = "en" | "zh";

interface SettingsState {
  theme: Theme;
  language: Language;
  /** Ids of the inspector sections that are collapsed. */
  collapsed: string[];
  load(): Promise<void>;
  setTheme(theme: Theme): void;
  setLanguage(language: Language): void;
  setCollapsed(section: string, collapsed: boolean): void;
}

/** First visit: follow the system. */
export const systemTheme = (): Theme => (matchMedia("(prefers-color-scheme: dark)").matches ? "night" : "white");
export const systemLanguage = (): Language => (/^zh\b/i.test(navigator.languages?.[0] ?? navigator.language) ? "zh" : "en");

const persist = (s: SettingsState) => void saveSettings({ theme: s.theme, language: s.language, collapsed: s.collapsed }).catch(() => {});

export const useSettings = create<SettingsState>()((set, get) => ({
  theme: "white",
  language: "en",
  collapsed: [],
  async load() {
    // Storage can be unavailable in private windows; the app still works, it just forgets.
    const saved = await loadSettings().catch(() => ({}) as Awaited<ReturnType<typeof loadSettings>>);
    set({
      theme: THEMES.find((t) => t === saved.theme) ?? systemTheme(),
      language: saved.language === "en" || saved.language === "zh" ? saved.language : systemLanguage(),
      collapsed: Array.isArray(saved.collapsed) ? saved.collapsed.filter((id) => typeof id === "string") : [],
    });
  },
  setTheme(theme) {
    set({ theme });
    persist(get());
  },
  setLanguage(language) {
    set({ language });
    persist(get());
  },
  setCollapsed(section, collapsed) {
    const others = get().collapsed.filter((id) => id !== section);
    set({ collapsed: collapsed ? [...others, section] : others });
    persist(get());
  },
}));
