/** Loading the fonts of the open design, and deciding when a failure is worth a message. */

import type { Layer, TextLayer } from "../model/types";
import type { TextShaper } from "../text/shaper";

/** Fonts whose failure the user has been told about. */
const reported = new Set<string>();

/** Before another attempt that the user asked for, so that its failure is reported again. */
export const forgetFontFailures = () => reported.clear();

/**
 * Loads every font the visible layers need. Resolves to true when a font failed that had not been
 * reported yet: a font is reported once, until it has loaded, and not again on every keystroke.
 */
export async function loadLayerFonts(layers: readonly Layer[], shaper: TextShaper): Promise<boolean> {
  const texts = layers.filter((l): l is TextLayer => l.type === "text" && l.visible);
  const results = await Promise.allSettled(texts.map((l) => shaper.ensure(l.text, l.font)));
  const failed = new Set(texts.filter((_, i) => results[i]?.status === "rejected").map((l) => l.font as string));
  for (const { font } of texts) if (!failed.has(font)) reported.delete(font);
  const news = [...failed].filter((font) => !reported.has(font));
  for (const font of news) reported.add(font);
  return news.length > 0;
}
