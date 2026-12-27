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

/** The design JSON inside an SVG file, or null when there is none. */
export function extractDesignJson(svg: string): string | null {
  const m = /<(?:[\w-]+:)?design\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?design>/.exec(svg);
  if (!m) return null;
  const body = m[1] as string;
  if (body.includes("<![CDATA[")) return [...body.matchAll(/<!\[CDATA\[([\s\S]*?)\]\]>/g)].map((c) => c[1]).join("");
  // Some editors turn CDATA into escaped text when they save.
  return body
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");
}
