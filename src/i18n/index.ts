import { useSettings, type Language } from "../state/settings";
import { en } from "./en";
import { zh } from "./zh";

export type MessageKey = keyof typeof en;
export type Translate = (key: MessageKey, values?: Record<string, string | number>) => string;

const messages: Record<Language, Record<MessageKey, string>> = { en, zh };

export function translate(language: Language, key: MessageKey, values: Record<string, string | number> = {}): string {
  return messages[language][key].replace(/\{(\w+)\}/g, (all, name: string) => String(values[name] ?? all));
}

export function useT(): { t: Translate; language: Language } {
  const language = useSettings((s) => s.language);
  return { language, t: (key, values) => translate(language, key, values) };
}

/** For code outside components. */
export const t: Translate = (key, values) => translate(useSettings.getState().language, key, values);
