/** Turns text into outlines. Callers never depend on a particular font engine. */

import type { FontId } from "../fonts/registry";
import type { TextLayer } from "../model/types";

export interface ShapedText {
  /**
   * SVG path data in mm. The origin is the top-left corner of the text: capitals and digits
   * span y = 0 to y = size, and so do Chinese, Japanese and Korean characters.
   */
  d: string;
  /** Advance width in mm, including letter spacing between characters. */
  width: number;
  /** True while a font is loading; `d` then holds neutral blocks. */
  pending: boolean;
  /** Characters no bundled font can draw. They appear as empty boxes. */
  missing: string[];
}

export interface TextShaper {
  /** Synchronous: uses the fonts that are loaded now. */
  shape(text: string, font: FontId, size: number, letterSpacing: number): ShapedText;
  /** Loads the fonts a text needs, so that the next shape() call is final. */
  ensure(text: string, font: FontId): Promise<void>;
}

/** Loads every font a drawing needs. */
export async function ensureFonts(layers: readonly { type: string }[], shaper: TextShaper): Promise<void> {
  const texts = layers.filter((l): l is TextLayer => l.type === "text");
  await Promise.all(texts.map((l) => shaper.ensure(l.text, l.font)));
}
