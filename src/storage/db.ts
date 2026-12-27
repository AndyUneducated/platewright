/** Local storage in IndexedDB. One entry per item, so saving one design never rewrites the others. */

import { createStore, del, entries, get, promisifyRequest, set, setMany, type UseStore } from "idb-keyval";
import type { Design, Template } from "../model/types";

let store: UseStore | undefined;
const db = () => (store ??= createStore("platewright", "items"));

export interface Draft {
  design: Design;
}

export interface Settings {
  theme?: string;
  language?: string;
}

/** Whatever is stored, unchecked: the caller decides what is usable. */
export async function loadLibrary(): Promise<{ designs: unknown[]; templates: unknown[] }> {
  const designs: unknown[] = [];
  const templates: unknown[] = [];
  for (const [key, value] of await entries<string, unknown>(db())) {
    if (key.startsWith("design:")) designs.push(value);
    else if (key.startsWith("template:")) templates.push(value);
  }
  return { designs, templates };
}

export const putDesigns = (list: Design[]) => setMany(list.map((d) => [`design:${d.id}`, d]), db());
export const putTemplates = (list: Template[]) => setMany(list.map((t) => [`template:${t.id}`, t]), db());
export const deleteDesign = (id: string) => del(`design:${id}`, db());
export const deleteTemplate = (id: string) => del(`template:${id}`, db());

/** Unchecked, like loadLibrary. Normally a `Draft`. */
export const loadDraft = () => get<unknown>("draft", db());
export const saveDraft = (draft: Draft) => set("draft", draft, db());

/**
 * Moves the draft to a key that the app does not read, `damaged-draft:<time>`, so that it can
 * still be rescued. `draft` is the value to keep when the stored one may have been overwritten.
 */
export async function setDraftAside(draft?: unknown): Promise<void> {
  const value = draft ?? (await loadDraft());
  if (value === undefined) return;
  await db()("readwrite", (items) => {
    items.put(value, `damaged-draft:${new Date().toISOString()}`);
    items.delete("draft");
    return promisifyRequest(items.transaction);
  });
}

export const loadSettings = async (): Promise<Settings> => (await get<Settings>("settings", db())) ?? {};
export const saveSettings = (settings: Settings) => set("settings", settings, db());
