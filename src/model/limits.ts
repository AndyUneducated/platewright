/**
 * The limits of the design schema, applied while editing. A design beyond them would be taken for
 * damaged the next time it is opened, so an edit stops at the limit instead.
 */

import type { Design, Layer } from "./types";

/** Longest text of a layer. A plate has room for a few dozen characters. */
export const MAX_TEXT = 500;
export const MAX_NAME = 200;
export const MAX_LAYERS = 2000;
/** Longest markup of an artwork layer, in characters. */
export const MAX_MARKUP = 2_000_000;

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Shortens a string without cutting a character in two. */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
}

const LENGTH: [number, number] = [0.01, 5000];
const PLACE: [number, number] = [-5000, 5000];
const SPACING: [number, number] = [-100, 500];
const RANGES: Record<string, [number, number]> = {
  x: PLACE, y: PLACE, width: LENGTH, height: LENGTH, size: LENGTH,
  letterSpacing: SPACING, wordSpacing: SPACING, arc: [-2500, 2500],
};

function bounded<T extends object>(source: T): T {
  let out = source;
  for (const [key, [min, max]] of Object.entries(RANGES)) {
    const value = (source as Record<string, unknown>)[key];
    if (typeof value === "number" && (value < min || value > max)) out = { ...out, [key]: clamp(value, min, max) };
  }
  return out;
}

function boundedLayer(layer: Layer): Layer {
  const out = bounded(layer);
  if (out.type !== "text") return out;
  const text = clip(out.text, MAX_TEXT);
  const inline = out.inline && bounded(out.inline);
  return text === out.text && inline === out.inline ? out : { ...out, text, ...(inline ? { inline } : {}) };
}

/** Returns the same object when nothing is out of bounds. */
export function withinLimits(design: Design): Design {
  const layers = design.layers.map(boundedLayer);
  const same = layers.every((l, i) => l === design.layers[i]) && design.name.length <= MAX_NAME;
  return same ? design : { ...design, name: clip(design.name, MAX_NAME), layers };
}
