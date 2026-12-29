/** Local storage in IndexedDB. One entry per item, so saving one design never rewrites the others. */

import { createStore, del, delMany, entries, get, promisifyRequest, set, setMany, type UseStore } from "idb-keyval";
import { isOutdated } from "../model/precheck";
import type { Design } from "../model/types";

let store: UseStore | undefined;
/** Always answers with a promise. Where storage is blocked, opening the database can throw at once. */
const run: UseStore = async (mode, use) => (store ??= createStore("platewright", "items"))(mode, use);
const db = () => run;

export interface Draft {
  design: Design;
}

export interface Settings {
  theme?: string;
  language?: string;
  /** Ids of the inspector sections that are collapsed. */
  collapsed?: string[];
}

/**
 * Whatever is stored, unchecked: the caller decides what is usable. Designs of version 1 and
 * personal templates, which came before designs carried their own serial rules, are deleted.
 */
export async function loadLibrary(): Promise<unknown[]> {
  const designs: unknown[] = [];
  const outdated: string[] = [];
  for (const [key, value] of await entries<string, unknown>(db())) {
    if (key.startsWith("template:") || (key.startsWith("design:") && isOutdated(value))) outdated.push(key);
    else if (key.startsWith("design:")) designs.push(value);
  }
  if (outdated.length > 0) await delMany(outdated, db()).catch(() => {}); // next time, then
  return designs;
}

export const putDesigns = (list: Design[]) => setMany(list.map((d) => [`design:${d.id}`, d]), db());
export const deleteDesign = (id: string) => del(`design:${id}`, db());

/** Key in localStorage of a draft that was written while the page was closing. */
const LAST_DRAFT = "platewright-draft";
let last: Draft | undefined;

/**
 * Unchecked, like loadLibrary. Normally a `Draft`. The copy made while closing exists only when the
 * database did not get the same draft any more, so it is the newer one.
 */
export async function loadDraft(): Promise<unknown> {
  try {
    const text = localStorage.getItem(LAST_DRAFT);
    localStorage.removeItem(LAST_DRAFT);
    if (text) return JSON.parse(text) as unknown;
  } catch {
    // Blocked or unreadable: the database is asked as usual.
  }
  return get<unknown>("draft", db());
}

export async function saveDraft(draft: Draft): Promise<void> {
  await set("draft", draft, db());
  if (last && last.design !== draft.design) return; // the copy is newer than what was just stored
  last = undefined;
  try {
    localStorage.removeItem(LAST_DRAFT);
  } catch {
    // Blocked: then there is no copy either.
  }
}

/**
 * For the moment the page goes away. Browsers stop a database write that is under way, but not
 * this one. A design with pictures can be too large for it, and is then as old as the last autosave.
 */
export function saveDraftAtOnce(draft: Draft) {
  try {
    localStorage.setItem(LAST_DRAFT, JSON.stringify(draft));
    last = draft;
  } catch {
    // Full or blocked.
  }
}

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
