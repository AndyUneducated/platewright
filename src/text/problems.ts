/** What a reader of the plate would trip over, so that the editor can mention it. */

import type { Plate, TextLayer } from "../model/types";
import type { ShapedText } from "./shaper";

/**
 * Letters squeezed to less than this part of their width run into each other. The tightest text of
 * any template keeps 0.69.
 */
export const LEGIBLE = 0.4;

export interface TextProblems {
  squeezed: boolean;
  /** Longer than the plate, so that its ends are cut off. */
  cutOff: boolean;
  /** Characters without a glyph in any font, ready to be shown. */
  missing: string[];
}

/** Characters that cannot be seen, or not on their own, are given by their number. */
const printable = (char: string) =>
  /[\p{C}\p{Z}\p{M}]/u.test(char) ? `U+${(char.codePointAt(0) as number).toString(16).toUpperCase().padStart(4, "0")}` : char;

export function textProblems(layer: TextLayer, plate: Plate, shaped: ShapedText): TextProblems {
  const tight = layer.fit === "squeeze" && shaped.width > layer.width;
  return {
    squeezed: !shaped.pending && tight && layer.width / shaped.width < LEGIBLE,
    cutOff: !shaped.pending && !tight && !layer.rotation && shaped.width > plate.width,
    missing: shaped.missing.map(printable),
  };
}
