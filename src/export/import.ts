/** Reads files made by Platewright. Everything is validated and sanitised before it is used. */

import { validateCollection, validateDesign, validateTemplate } from "../model/schema";
import type { Collection, Design, Template } from "../model/types";
import { cleanDesign, cleanTemplate } from "../render/clean";
import { extractDesignJson, PW_NAMESPACE } from "./svg";

export type Imported =
  | { kind: "design"; design: Design }
  | { kind: "template"; template: Template }
  | { kind: "collection"; collection: Collection };

export type ImportErrorCode = "not-editable" | "not-recognised" | "newer-version" | "invalid" | "incomplete";

export class ImportError extends Error {
  constructor(readonly code: ImportErrorCode, readonly detail = "") {
    super(detail || code);
  }
}

export function parseImport(content: string): Imported {
  const text = content.replace(/^\uFEFF/, "").trim();
  let json = text;
  if (text.startsWith("<")) {
    const inner = extractDesignJson(text);
    if (inner === null && text.includes(PW_NAMESPACE)) throw new ImportError("incomplete");
    if (inner === null) throw new ImportError(/<svg[\s>]/.test(text) ? "not-editable" : "not-recognised");
    json = inner;
  }
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new ImportError(/"format"\s*:\s*"platewright-/.test(json) ? "incomplete" : "not-recognised");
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
