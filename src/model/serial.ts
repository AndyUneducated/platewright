/**
 * Serial patterns: L letter, N digit, X either (digits in the numerals of the sample), H CJK province or office character.
 * A backslash makes the next character literal; everything else is literal already.
 */

import type { SerialFormat, SerialMirror, SerialSegment } from "./types";

/** Marks the place of a layer's inline symbol in its text. */
export const PLACEHOLDER = "\uFFFC";

// I, O and Q are left out because most countries skip them.
export const LETTERS = "ABCDEFGHJKLMNPRSTUVWXYZ";
const DIGITS = "0123456789";
const PROVINCES = "京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼";

const pick = (from: string, random: () => number) => {
  const chars = [...from];
  return chars[Math.min(chars.length - 1, Math.floor(random() * chars.length))] ?? "";
};

/** Zero in the numeral systems a mirror can use, by their Unicode (CLDR) names. */
export const NUMERALS = { latn: 0x30, arab: 0x660, arabext: 0x6f0 } as const;

/** Code point of the zero that belongs to a digit. */
function zeroOf(digit: string): number {
  const code = digit.codePointAt(0) as number;
  // Unicode keeps every decimal digit set in a contiguous run of ten.
  let zero = code;
  while (code - zero < 9 && /\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero--;
  return zero;
}

/** The allowed digits, given in Western form, in the numeral system a text uses, for example ٠ to ٩. Western by default. */
function digitsOf(text: string, allowed = DIGITS): string {
  const digit = /\p{Nd}/u.exec(text)?.[0];
  const zero = digit === undefined ? NUMERALS.latn : zeroOf(digit);
  return [...allowed].map((d) => String.fromCodePoint(zero + Number(d))).join("");
}

/** A random serial that matches the pattern, in the same numerals as the sample. */
export function sampleSerial(pattern: string, sample = "", random: () => number = Math.random, letters = LETTERS, digits = DIGITS): string {
  const numerals = digitsOf(sample, digits);
  const chars = [...pattern];
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (c === "\\") out += chars[++i] ?? "";
    else if (c === "L") out += pick(letters, random);
    else if (c === "N") out += pick(numerals, random);
    else if (c === "X") out += pick(letters + numerals, random);
    else if (c === "H") out += pick(PROVINCES, random);
    else out += c;
  }
  return out;
}

/** What decides which texts a pattern stands for. */
export type PatternRules = Pick<SerialFormat, "letters" | "digits" | "check">;

/** A part of a registration with everything it inherits. `check` is on the part that ends with the check character. */
export type SerialPart = SerialSegment & PatternRules;

/** The parts of a registration that is spread over several layers; empty for the usual single layer. */
export function segmentsOf({ segments = [], letters, digits, check }: SerialFormat): SerialPart[] {
  const last = segments.findLast((s) => !s.mirror);
  return segments.map((s) => ({ ...(letters ? { letters } : {}), ...(digits ? { digits } : {}), ...s, ...(check && s === last ? { check } : {}) }));
}

/**
 * The text of a layer that repeats another one in a second script. A number counts as one unit:
 * it is never turned round and never spaced out. What the letter map does not know stays as it is.
 */
export function mirrorText({ numerals, letters = {}, reverse, separator, run }: SerialMirror, source: string): string {
  let text = source.replaceAll(PLACEHOLDER, "");
  if (run !== undefined) text = text.match(/\p{Nd}+|[\p{L}\p{M}]+/gu)?.[run - 1] ?? "";
  const keys = Object.keys(letters).sort((a, b) => b.length - a.length); // KH before K
  let units: string[] = [];
  while (text) {
    const number = /^\p{Nd}+/u.exec(text)?.[0];
    const key = keys.find((k) => k && text.slice(0, k.length).toUpperCase() === k.toUpperCase());
    const taken = number ?? key ?? String.fromCodePoint(text.codePointAt(0) as number);
    if (number !== undefined) units.push(numerals ? number.replace(/\p{Nd}/gu, (d) => String.fromCodePoint(NUMERALS[numerals] + (d.codePointAt(0) as number) - zeroOf(d))) : number);
    else units.push(key === undefined ? taken : (letters[key] as string));
    text = text.slice(taken.length);
  }
  if (separator !== undefined) units = units.filter((u) => u.trim());
  return (reverse ? units.reverse() : units).join(separator ?? "");
}

/**
 * A random text for a layer that now holds `current`. A symbol that the user deleted from the
 * text stays deleted.
 */
export function randomText(format: { pattern: string; sample: string; letters?: string; digits?: string }, current: string, random?: () => number): string {
  const text = sampleSerial(format.pattern, format.sample, random, format.letters, format.digits);
  return current && !current.includes(PLACEHOLDER) ? text.replaceAll(PLACEHOLDER, "") : text;
}

/**
 * Whether a text has the shape of the pattern, with all its digits in one set of numerals, as
 * `sampleSerial` writes them. A check character at the end may be any letter, also one outside
 * `letters`. Used by tooling only, never enforced on users.
 */
export function matchesPattern(pattern: string, text: string, { letters, digits: allowed, check }: PatternRules = {}): boolean {
  const escape = (s: string) => s.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
  const letter = letters ? letters.replace(/[\\\]^-]/g, "\\$&") : "\\p{Lu}";
  const digits = digitsOf(text, allowed);
  const chars = [...pattern];
  let source = "";
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i] as string;
    if (c === "L") source += check && i === chars.length - 1 ? "\\p{Lu}" : `[${letter}]`;
    else if (c === "N") source += `[${digits}]`;
    else if (c === "X") source += `[${letter}${digits}]`;
    else if (c === "H") source += "\\p{Script=Han}";
    else source += escape(c === "\\" ? (chars[++i] ?? "") : c);
  }
  return new RegExp(`^${source}$`, "u").test(text);
}
