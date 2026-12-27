/** Turns text into outlines. Callers never depend on a particular font engine. */

import type { FontId } from "../fonts/registry";
import type { TextLayer } from "../model/types";

export interface ShapeOptions {
  /** Added to the advance of every space character, in mm. */
  wordSpacing?: number;
  /** Horizontal scale of the glyphs. Letter and word spacing stay in mm. */
  scaleX?: number;
  /** Slant in degrees, positive to the right, about the middle of the character height. */
  skew?: number;
  /** OpenType features to switch on where the font has them. */
  features?: string[];
  /** Size in mm of the symbol that each U+FFFC stands for. Without it the character is skipped. */
  inline?: { width: number; height: number };
}

/** A letter, or a group of glyphs that must stay together such as a Thai consonant with its marks. */
export interface Piece {
  d: string;
  x: number;
  width: number;
}

export interface ShapedText {
  /**
   * SVG path data in mm. The origin is the top-left corner of the text: capitals and digits
   * span y = 0 to y = size, and so do Chinese, Japanese and Korean characters.
   */
  d: string;
  /** The same outlines letter by letter, from left to right. */
  pieces: Piece[];
  /** Where the inline symbols go. */
  inlines: { x: number; width: number }[];
  /** Advance width in mm, including letter and word spacing. */
  width: number;
  /** True while a font is loading; `d` then holds neutral blocks. */
  pending: boolean;
  /** Characters no bundled font can draw. They appear as empty boxes. */
  missing: string[];
}

export interface TextShaper {
  /** Synchronous: uses the fonts that are loaded now. */
  shape(text: string, font: FontId, size: number, letterSpacing: number, options?: ShapeOptions): ShapedText;
  /** Loads the fonts a text needs, so that the next shape() call is final. */
  ensure(text: string, font: FontId): Promise<void>;
}

/** Shapes the text of a layer with everything the layer asks for, except `fit` and `arc`. */
export function shapeLayer(shaper: TextShaper, layer: TextLayer): ShapedText {
  const { wordSpacing, scaleX, skew, features, inline } = layer;
  return shaper.shape(layer.text, layer.font, layer.size, layer.letterSpacing ?? 0, { wordSpacing, scaleX, skew, features, inline });
}

/** Loads every font a drawing needs. */
export async function ensureFonts(layers: readonly { type: string }[], shaper: TextShaper): Promise<void> {
  const texts = layers.filter((l): l is TextLayer => l.type === "text");
  await Promise.all(texts.map((l) => shaper.ensure(l.text, l.font)));
}
