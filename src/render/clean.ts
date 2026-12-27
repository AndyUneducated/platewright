/** Makes a stored or imported document safe to draw: sanitised artwork, and only fonts that exist. */

import { DEFAULT_FONT, isFontId } from "../fonts/registry";
import type { Design, Layer, Template } from "../model/types";
import { cleanMarkup } from "./sanitize";

function cleanLayers(layers: Layer[]): Layer[] {
  return layers.map((l) => {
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
