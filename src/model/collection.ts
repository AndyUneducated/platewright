/** Collection backups and merging them into what is on this device. */

import type { Collection, Design } from "./types";

export function makeCollection(designs: Design[], now = new Date()): Collection {
  return { format: "platewright-collection", version: 2, exportedAt: now.toISOString(), designs };
}

export const collectionFileName = (now = new Date()) => `platewright-collection-${now.toISOString().slice(0, 10)}.json`;

export interface MergePlan {
  /** Not on this device, or older here: safe to write. */
  safe: Design[];
  /** Newer on this device: the user decides. */
  conflicts: Design[];
}

const newer = (a: Design, b: Design) => Date.parse(a.updatedAt) > Date.parse(b.updatedAt);

/** A file may hold two designs with one id. The newer one counts, of equal ones the later. */
function unique(designs: Design[]): Design[] {
  const map = new Map<string, Design>();
  for (const d of designs) {
    const known = map.get(d.id);
    if (!known || !newer(known, d)) map.set(d.id, d);
  }
  return [...map.values()];
}

/** Sorts incoming designs by id into safe writes and conflicts. Identical ones are skipped. */
export function planMerge(local: Design[], incoming: Design[]): MergePlan {
  const plan: MergePlan = { safe: [], conflicts: [] };
  for (const d of unique(incoming)) {
    const mine = local.find((x) => x.id === d.id);
    if (mine && JSON.stringify(mine) === JSON.stringify(d)) continue;
    (mine && newer(mine, d) ? plan.conflicts : plan.safe).push(d);
  }
  return plan;
}
