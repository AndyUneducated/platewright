/** Reads files made by Platewright. Everything is validated and sanitised before it is used. */

import { DEFAULT_FONT, isFontId } from "../fonts/registry";
import { validateCollection, validateDesign, validateTemplate } from "../model/schema";
import type { Collection, Design, Layer, Template } from "../model/types";
import { cleanMarkup } from "../render/sanitize";

export type Imported =
  | { kind: "design"; design: Design }
  | { kind: "template"; template: Template }
  | { kind: "collection"; collection: Collection };

export type ImportErrorCode = "not-editable" | "not-recognised" | "newer-version" | "invalid";

export class ImportError extends Error {
  constructor(readonly code: ImportErrorCode, readonly detail = "") {
    super(detail || code);
  }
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

export function parseImport(content: string): Imported {
  const text = content.replace(/^\uFEFF/, "").trim();
  let json = text;
  if (text.startsWith("<")) {
    const inner = extractDesignJson(text);
    if (inner === null) throw new ImportError(/<svg[\s>]/.test(text) ? "not-editable" : "not-recognised");
    json = inner;
  }
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new ImportError("not-recognised");
  }
  const doc = value as { format?: unknown; version?: unknown } | null;
  const format = typeof doc === "object" && doc ? doc.format : undefined;
  if (typeof format !== "string" || !format.startsWith("platewright-")) throw new ImportError("not-recognised");
  if (typeof doc?.version === "number" && doc.version > 1) throw new ImportError("newer-version");

  const accept = <T>(result: { ok: true; value: T } | { ok: false; error: string }): T => {
    if (!result.ok) throw new ImportError("invalid", result.error);
    return result.value;
  };
  switch (format) {
    case "platewright-design":
      return { kind: "design", design: cleanDesign(accept(validateDesign(value))) };
    case "platewright-template":
      return { kind: "template", template: cleanTemplate(accept(validateTemplate(value))) };
    case "platewright-collection": {
      const c = accept(validateCollection(value));
      return { kind: "collection", collection: { ...c, designs: c.designs.map(cleanDesign), templates: c.templates.map(cleanTemplate) } };
    }
    default:
      throw new ImportError("not-recognised");
  }
}
