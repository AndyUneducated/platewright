/** Runtime validation of designs, templates and collections against the JSON Schemas. */

import Ajv, { type ErrorObject, type ValidateFunction } from "ajv";
import designSchema from "./schemas/design.schema.json";
import templateSchema from "./schemas/template.schema.json";
import collectionSchema from "./schemas/collection.schema.json";
import type { Collection, Design, Template } from "./types";

const ajv = new Ajv({ allErrors: false, discriminator: true, strict: false });
ajv.addSchema(designSchema);
ajv.addSchema(templateSchema);
ajv.addSchema(collectionSchema);

export type Validation<T> = { ok: true; value: T } | { ok: false; error: string };

function describe(errors: ErrorObject[] | null | undefined): string {
  const e = errors?.[0];
  if (!e) return "invalid document";
  const extra = "additionalProperty" in e.params ? ` (${String(e.params.additionalProperty)})` : "";
  return `${e.instancePath || "document"} ${e.message ?? "is invalid"}${extra}`;
}

function check<T>(id: string, value: unknown): Validation<T> {
  const validate = ajv.getSchema(id) as ValidateFunction | undefined;
  if (!validate) throw new Error(`Schema not registered: ${id}`);
  return validate(value) ? { ok: true, value: value as T } : { ok: false, error: describe(validate.errors) };
}

export const validateDesign = (value: unknown) => check<Design>(designSchema.$id, value);
export const validateTemplate = (value: unknown) => check<Template>(templateSchema.$id, value);
export const validateCollection = (value: unknown) => check<Collection>(collectionSchema.$id, value);
