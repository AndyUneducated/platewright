/**
 * A quick look at stored documents, without the schema validator, which is too large for the
 * first download. It asks only for what the renderer and the interface rely on, so that a
 * document that passes can be shown at once. The full check follows later, see src/startup.ts.
 */

import { isCheckId } from "./check";
import { NUMERALS } from "./serial";
import type { Design } from "./types";

type Fields = Record<string, unknown>;

const isObject = (v: unknown): v is Fields => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string";
const isNumber = (v: unknown): v is number => Number.isFinite(v);
const isSize = (v: unknown) => isNumber(v) && v > 0;
const optional = (v: unknown, test: (v: unknown) => boolean) => v === undefined || test(v);

const isPaint = (v: unknown) =>
  isText(v) || (isObject(v) && isNumber(v.angle) && Array.isArray(v.stops) && v.stops.every((s) => isObject(s) && isNumber(s.offset) && isText(s.color)));

const isInline = (v: unknown) => isObject(v) && isText(v.asset) && isSize(v.width) && isSize(v.height) && optional(v.colors, isColors);
const isColors = (v: unknown) => isObject(v) && Object.values(v).every(isText);

const LAYERS: Record<string, (l: Fields) => boolean> = {
  rect: (l) => isSize(l.height) && optional(l.radius, isNumber) && optional(l.fill, isPaint),
  ellipse: (l) => isSize(l.height) && optional(l.fill, isPaint),
  text: (l) =>
    isText(l.text) && isText(l.font) && isSize(l.size) && isPaint(l.fill) &&
    [l.letterSpacing, l.wordSpacing, l.scaleX, l.skew, l.arc].every((v) => optional(v, isNumber)) &&
    optional(l.features, (v) => Array.isArray(v) && v.every(isText)) && optional(l.inline, isInline),
  svg: (l) => isSize(l.height) && isText(l.markup) && Array.isArray(l.viewBox) && l.viewBox.length === 4 && l.viewBox.every(isNumber),
  asset: (l) => isSize(l.height) && isText(l.asset) && optional(l.colors, isColors),
  image: (l) => isSize(l.height) && isText(l.href),
};

const isLayer = (v: unknown) =>
  isObject(v) && isText(v.id) && isNumber(v.x) && isNumber(v.y) && isSize(v.width) &&
  [v.rotation, v.opacity, v.strokeWidth].every((n) => optional(n, isNumber)) &&
  [v.role, v.name, v.stroke].every((s) => optional(s, isText)) &&
  isText(v.type) && Object.hasOwn(LAYERS, v.type) && (LAYERS[v.type] as (l: Fields) => boolean)(v);

const isDrawable = (v: Fields) =>
  isObject(v.plate) && isSize(v.plate.width) && isSize(v.plate.height) && isNumber(v.plate.cornerRadius) && Array.isArray(v.layers) && v.layers.every(isLayer);

const isNames = (v: unknown) => isObject(v) && isText(v.en) && isText(v.zh);

const isMirror = (v: unknown) =>
  isObject(v) && isText(v.of) && optional(v.numerals, (n) => isText(n) && Object.hasOwn(NUMERALS, n)) && optional(v.letters, isColors) &&
  optional(v.separator, isText) && optional(v.run, isNumber);

const isSegment = (v: unknown) =>
  isObject(v) && [v.layer, v.pattern, v.sample].every(isText) && [v.letters, v.digits].every((s) => optional(s, isText)) &&
  optional(v.label, isNames) && optional(v.mirror, isMirror);

const isSerial = (v: unknown) =>
  isObject(v) && isText(v.pattern) && isText(v.sample) && isNames(v.hint) && [v.letters, v.digits].every((s) => optional(s, isText)) &&
  optional(v.check, isCheckId) && optional(v.segments, (s) => Array.isArray(s) && s.every(isSegment));

export function looksLikeDesign(v: unknown): v is Design {
  return (
    isObject(v) && v.format === "platewright-design" && v.version === 2 &&
    [v.id, v.name, v.createdAt, v.updatedAt].every(isText) && isDrawable(v) && optional(v.serial, isSerial)
  );
}

/** Written before designs were self-contained. Such an item is dropped, not reported as damaged. */
export const isOutdated = (v: unknown) => isObject(v) && v.format === "platewright-design" && v.version === 1;
