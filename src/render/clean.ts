/** Makes a stored or imported document safe to use: sanitised artwork, only fonts that exist, every layer with an id of its own. */

import { DEFAULT_FONT, isFontId } from "../fonts/registry";
import type { Design, Layer, Template } from "../model/types";
import { cleanMarkup } from "./sanitize";

function cleanLayers(layers: Layer[]): Layer[] {
  const ids = new Set<string>();
  return layers.map((source) => {
    let l = source;
    // Selecting, editing and the lists go by id.
    for (let n = 2; ids.has(l.id); n++) l = { ...source, id: `${source.id.slice(0, 90)}~${n}` };
    ids.add(l.id);
    if (l.type === "svg") return { ...l, markup: cleanMarkup(l.markup) };
    if (l.type === "text" && !isFontId(l.font)) return { ...l, font: DEFAULT_FONT };
    return l;
  });
}

export const cleanDesign = (design: Design): Design => ({ ...design, layers: cleanLayers(design.layers) });
export const cleanTemplate = (template: Template): Template => ({
  ...template,
  design: { ...template.design, layers: cleanLayers(template.design.layers) },
});
