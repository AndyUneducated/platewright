/** Collection backups and merging them into what is on this device. */

import type { Collection, Design, Template } from "./types";

export function makeCollection(designs: Design[], templates: Template[], now = new Date()): Collection {
  return { format: "platewright-collection", version: 1, exportedAt: now.toISOString(), designs, templates };
}

export const collectionFileName = (now = new Date()) => `platewright-collection-${now.toISOString().slice(0, 10)}.json`;

export interface MergePlan {
  /** Not on this device, or older here: safe to write. */
  designs: Design[];
  templates: Template[];
  /** Newer on this device (or a differing template): the user decides. */
  conflictingDesigns: Design[];
  conflictingTemplates: Template[];
}

/** A file may hold two items with one id. The newer one counts, of equal ones the later. */
function unique<T extends { id: string }>(items: T[], newer: (a: T, b: T) => boolean): T[] {
  const map = new Map<string, T>();
  for (const x of items) {
    const known = map.get(x.id);
    if (!known || !newer(known, x)) map.set(x.id, x);
  }
  return [...map.values()];
}

/** Sorts incoming items by id into safe writes and conflicts. Identical items are skipped. */
export function planMerge(local: { designs: Design[]; templates: Template[] }, incoming: { designs: Design[]; templates: Template[] }): MergePlan {
  const plan: MergePlan = { designs: [], templates: [], conflictingDesigns: [], conflictingTemplates: [] };
  for (const d of unique(incoming.designs, (a, b) => Date.parse(a.updatedAt) > Date.parse(b.updatedAt))) {
    const mine = local.designs.find((x) => x.id === d.id);
    if (mine && JSON.stringify(mine) === JSON.stringify(d)) continue;
    const newerHere = mine && Date.parse(mine.updatedAt) > Date.parse(d.updatedAt);
    (newerHere ? plan.conflictingDesigns : plan.designs).push(d);
  }
  for (const t of unique(incoming.templates, () => false)) {
    const mine = local.templates.find((x) => x.id === t.id);
    if (mine && JSON.stringify(mine) === JSON.stringify(t)) continue;
    // Templates carry no date, so any difference is a question for the user.
    (mine ? plan.conflictingTemplates : plan.templates).push(t);
  }
  return plan;
}
