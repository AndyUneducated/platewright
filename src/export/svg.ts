/** SVG files, plain or with the editable design inside. See docs/FILE_FORMAT.md. */

import type { Design } from "../model/types";
import { renderDesign, type RenderOptions } from "../render/render";

export const PW_NAMESPACE = "https://andyuneducated.github.io/platewright/ns/1";

/** The <metadata> element that carries a design. "<" and ">" are escaped so the JSON can never end the CDATA section. */
export function designMetadata(design: Design): string {
  const json = JSON.stringify(design).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
  return `<metadata><pw:design xmlns:pw="${PW_NAMESPACE}"><![CDATA[${json}]]></pw:design></metadata>`;
}

export function exportSvg(design: Design, options: RenderOptions, editable: boolean): string {
  const svg = renderDesign(design, { ...options, physicalSize: true, prologue: editable ? designMetadata(design) : "" });
  return `<?xml version="1.0" encoding="UTF-8"?>\n${svg}\n`;
}
