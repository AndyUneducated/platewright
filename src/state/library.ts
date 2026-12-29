/** Saved designs, kept in step with IndexedDB. */

import { create } from "zustand";
import { looksLikeDesign } from "../model/precheck";
import type { Design } from "../model/types";
import { cleanDesign } from "../render/clean";
import * as db from "../storage/db";

interface LibraryState {
  designs: Design[];
  /** Stored items that are left out of the list because they are damaged. */
  damaged: number;
  /** Storage cannot be read, as in some private windows. The list then lives until the page is closed. */
  memoryOnly: boolean;
  /** Reads everything that passes a quick check. */
  load(): Promise<void>;
  /** Checks the list against the schema and leaves out what does not match. Loads the validator. */
  verify(): Promise<void>;
  putDesigns(list: Design[]): Promise<void>;
  removeDesign(id: string): Promise<void>;
}

const merge = (current: Design[], incoming: Design[]) => {
  const map = new Map(current.map((x) => [x.id, x]));
  for (const x of incoming) map.set(x.id, x);
  return [...map.values()];
};

/** Newest first. */
const sortDesigns = (list: Design[]) => list.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

const writing = new Set<Promise<void>>();

/** Resolves when the list contains every change that was asked for. */
export async function libraryWritten(): Promise<void> {
  while (writing.size > 0) await Promise.allSettled([...writing]);
}

/** Storage is written first: when it fails (for example when the disk is full) the list does not lie. */
function store(write: Promise<unknown>, change: () => void): Promise<void> {
  const task = write
    .catch((error: unknown) => {
      if (!useLibrary.getState().memoryOnly) throw error;
    })
    .then(change)
    .finally(() => writing.delete(task));
  writing.add(task);
  return task;
}

export const useLibrary = create<LibraryState>()((set, get) => ({
  designs: [],
  damaged: 0,
  memoryOnly: false,
  async load() {
    const stored = await db.loadLibrary().catch(() => null);
    if (!stored) return set({ memoryOnly: true });
    const designs = stored.filter(looksLikeDesign).map(cleanDesign);
    set({ designs: sortDesigns(designs), damaged: stored.length - designs.length });
  },
  async verify() {
    if (get().designs.length === 0) return;
    const { validateDesign } = await import("../model/schema");
    const { designs, damaged } = get();
    const good = designs.filter((d) => validateDesign(d).ok);
    if (good.length < designs.length) set({ designs: good, damaged: damaged + designs.length - good.length });
  },
  putDesigns: (list) => store(db.putDesigns(list), () => set((s) => ({ designs: sortDesigns(merge(s.designs, list)) }))),
  removeDesign: (id) => store(db.deleteDesign(id), () => set((s) => ({ designs: s.designs.filter((d) => d.id !== id) }))),
}));
