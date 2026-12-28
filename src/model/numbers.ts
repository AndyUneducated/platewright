/** Reading what people type into a number box. */

import { clamp } from "./limits";

/**
 * A number typed with a decimal point or comma, also in the full-width characters of a Chinese or
 * Japanese keyboard. Null for anything else.
 */
export function parseNumber(text: string): number | null {
  const plain = text.normalize("NFKC").trim().replace(/[\u2212\u2013]/g, "-").replace(/[,、。]/, ".");
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(plain)) return null;
  const n = Number(plain);
  return Number.isFinite(n) ? n : null;
}

export type NumberProblem = "invalid" | "range";

export interface NumberEntry {
  /** The number to use: the typed one, or the nearest that is allowed. Null when there is none. */
  value: number | null;
  /** What is wrong with the text as it stands. */
  problem?: NumberProblem;
  /** More typing can still make it right: "-", or the 5 of 520 where 10 is the least. */
  unfinished: boolean;
}

export function readNumber(text: string, min: number, max: number): NumberEntry {
  const n = parseNumber(text);
  if (n === null) return { value: null, problem: "invalid", unfinished: /^\s*[-+\u2212]?[.,]?\s*$/.test(text) || /^[\d.,-]+e[+-]?$/i.test(text.trim()) };
  if (n >= min && n <= max) return { value: n, unfinished: false };
  return { value: clamp(n, min, max), problem: "range", unfinished: n >= 0 && n < min };
}
