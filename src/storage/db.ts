/** Local storage in IndexedDB. One entry per item, so saving one design never rewrites the others. */

import { createStore, del, entries, get, set, setMany, type UseStore } from "idb-keyval";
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

export async function loadLibrary(): Promise<{ designs: Design[]; templates: Template[] }> {
  const designs: Design[] = [];
  const templates: Template[] = [];
  for (const [key, value] of await entries<string, unknown>(db())) {
    if (key.startsWith("design:")) designs.push(value as Design);
    else if (key.startsWith("template:")) templates.push(value as Template);
  }
  return { designs, templates };
}

export const putDesigns = (list: Design[]) => setMany(list.map((d) => [`design:${d.id}`, d]), db());
export const putTemplates = (list: Template[]) => setMany(list.map((t) => [`template:${t.id}`, t]), db());
export const deleteDesign = (id: string) => del(`design:${id}`, db());
export const deleteTemplate = (id: string) => del(`template:${id}`, db());

export const loadDraft = () => get<Draft>("draft", db());
export const saveDraft = (draft: Draft) => set("draft", draft, db());

export const loadSettings = async (): Promise<Settings> => (await get<Settings>("settings", db())) ?? {};
export const saveSettings = (settings: Settings) => set("settings", settings, db());
