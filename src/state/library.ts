/** Saved designs and personal templates, kept in step with IndexedDB. */

import { create } from "zustand";
import type { Design, Template } from "../model/types";
import * as db from "../storage/db";

interface LibraryState {
  designs: Design[];
  templates: Template[];
  load(): Promise<void>;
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

// Storage is written first: when it fails (for example when the disk is full) the list does not lie.
export const useLibrary = create<LibraryState>()((set) => ({
  designs: [],
  templates: [],
  async load() {
    const { designs, templates } = await db.loadLibrary();
    set({ designs: sortDesigns(designs), templates });
  },
  async putDesigns(list) {
    await db.putDesigns(list);
    set((s) => ({ designs: sortDesigns(merge(s.designs, list)) }));
  },
  async putTemplates(list) {
    await db.putTemplates(list);
    set((s) => ({ templates: merge(s.templates, list) }));
  },
  async removeDesign(id) {
    await db.deleteDesign(id);
    set((s) => ({ designs: s.designs.filter((d) => d.id !== id) }));
  },
  async removeTemplate(id) {
    await db.deleteTemplate(id);
    set((s) => ({ templates: s.templates.filter((t) => t.id !== id) }));
  },
}));
