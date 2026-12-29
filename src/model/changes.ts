/**
 * Whether a design holds work that is not in the collection. This is the only definition.
 *
 * It needs nothing but the design and the collection, so it also holds after a reload and after
 * an undo that leads back to another design. Every edit gives a design a new `updatedAt` (`touch`
 * in ops.ts), and undoing it brings back the old one.
 */

import type { Design } from "./types";

/** The collection has the design exactly as it is. */
export const isSaved = (design: Design, collection: Design[]) => collection.find((d) => d.id === design.id)?.updatedAt === design.updatedAt;

/** Edited since it was saved or opened from the collection, or, when it is not in there, since it was made from a template. */
export function hasUnsavedChanges(design: Design, collection: Design[]): boolean {
  if (collection.some((d) => d.id === design.id)) return !isSaved(design, collection);
  return design.updatedAt !== design.createdAt;
}
