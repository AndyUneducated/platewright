/** Saved designs and personal templates, kept in step with IndexedDB. */

import { create } from "zustand";
import { looksLikeDesign, looksLikeTemplate } from "../model/precheck";
import type { Design, Template } from "../model/types";
import { cleanDesign, cleanTemplate } from "../render/clean";
import * as db from "../storage/db";

interface LibraryState {
  designs: Design[];
  templates: Template[];
  /** Stored items that are left out of the lists because they are damaged. */
  damaged: number;
  /** Storage cannot be read, as in some private windows. The lists then live until the page is closed. */
  memoryOnly: boolean;
  /** Reads everything that passes a quick check. */
  load(): Promise<void>;
  /** Checks the lists against the schemas and leaves out what does not match. Loads the validator. */
  verify(): Promise<void>;
  putDesigns(list: Design[]): Promise<void>;
  putTemplates(list: Template[]): Promise<void>;
  removeDesign(id: string): Promise<void>;
  removeTemplate(id: string): Promise<void>;
}

const merge = <T extends { id: string }>(current: T[], incoming: T[]) => {
  const map = new Map(current.map((x) => [x.id, x]));
  for (const x of incoming) map.set(x.id, x);
  return [...map.values()];
};

/** Newest first. */
const sortDesigns = (list: Design[]) => list.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

const writing = new Set<Promise<void>>();

/** Resolves when the lists contain every change that was asked for. */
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
  templates: [],
  damaged: 0,
  memoryOnly: false,
  async load() {
    const stored = await db.loadLibrary().catch(() => null);
    if (!stored) return set({ memoryOnly: true });
    const designs = stored.designs.filter(looksLikeDesign).map(cleanDesign);
    const templates = stored.templates.filter(looksLikeTemplate).map(cleanTemplate);
    const damaged = stored.designs.length + stored.templates.length - designs.length - templates.length;
    set({ designs: sortDesigns(designs), templates, damaged });
  },
  async verify() {
    if (get().designs.length + get().templates.length === 0) return;
    const { validateDesign, validateTemplate } = await import("../model/schema");
    const { designs, templates, damaged } = get();
    const bad = new Set<Design | Template>([...designs.filter((d) => !validateDesign(d).ok), ...templates.filter((x) => !validateTemplate(x).ok)]);
    if (bad.size > 0) set({ designs: designs.filter((d) => !bad.has(d)), templates: templates.filter((x) => !bad.has(x)), damaged: damaged + bad.size });
  },
  putDesigns: (list) => store(db.putDesigns(list), () => set((s) => ({ designs: sortDesigns(merge(s.designs, list)) }))),
  putTemplates: (list) => store(db.putTemplates(list), () => set((s) => ({ templates: merge(s.templates, list) }))),
  removeDesign: (id) => store(db.deleteDesign(id), () => set((s) => ({ designs: s.designs.filter((d) => d.id !== id) }))),
  removeTemplate: (id) => store(db.deleteTemplate(id), () => set((s) => ({ templates: s.templates.filter((t) => t.id !== id) }))),
}));
