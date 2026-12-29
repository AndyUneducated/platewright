/** Reads files made by Platewright. Everything is validated and sanitised before it is used. */

import { validateCollection, validateDesign } from "../model/schema";
import type { Design } from "../model/types";
import { cleanDesign } from "../render/clean";
import { extractDesignJson, PW_NAMESPACE } from "./svg";

export type Imported =
  | { kind: "design"; design: Design }
  | { kind: "collection"; designs: Design[] };

/** The version of designs and collections that is written and read. */
const VERSION = 2;

export type ImportErrorCode = "not-editable" | "not-recognised" | "newer-version" | "older-version" | "invalid" | "incomplete";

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
  if (format !== "platewright-design" && format !== "platewright-collection") throw new ImportError("not-recognised");
  if (typeof doc?.version === "number" && doc.version !== VERSION) throw new ImportError(doc.version > VERSION ? "newer-version" : "older-version");

  const accept = <T>(result: { ok: true; value: T } | { ok: false; error: string }): T => {
    if (!result.ok) throw new ImportError("invalid", result.error);
    return result.value;
  };
  if (format === "platewright-design") return { kind: "design", design: cleanDesign(accept(validateDesign(value))) };
  return { kind: "collection", designs: accept(validateCollection(value)).designs.map(cleanDesign) };
}
