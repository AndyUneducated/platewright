/**
 * Serial patterns: L letter, N digit, X either, H CJK province or office character.
 * A backslash makes the next character literal; everything else is literal already.
 */

// I, O and Q are left out because most countries skip them.
const LETTERS = "ABCDEFGHJKLMNPRSTUVWXYZ";
const DIGITS = "0123456789";
const PROVINCES = "京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼";

const pick = (from: string, random: () => number) => {
  const chars = [...from];
  return chars[Math.min(chars.length - 1, Math.floor(random() * chars.length))] ?? "";
};

/** The ten digits of the numeral system a text uses, for example ٠ to ٩. Western digits by default. */
function digitsOf(text: string): string {
  const digit = /\p{Nd}/u.exec(text)?.[0]?.codePointAt(0);
  if (digit === undefined) return DIGITS;
  // Unicode keeps every decimal digit set in a contiguous run of ten.
  let zero = digit;
  while (digit - zero < 9 && /\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero--;
  return Array.from({ length: 10 }, (_, i) => String.fromCodePoint(zero + i)).join("");
}

/** A random serial that matches the pattern, in the same numerals as the sample. */
export function sampleSerial(pattern: string, sample = "", random: () => number = Math.random): string {
  const numerals = digitsOf(sample);
  const chars = [...pattern];
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (c === "\\") out += chars[++i] ?? "";
    else if (c === "L") out += pick(LETTERS, random);
    else if (c === "N") out += pick(numerals, random);
    else if (c === "X") out += pick(LETTERS + DIGITS, random);
    else if (c === "H") out += pick(PROVINCES, random);
    else out += c;
  }
  return out;
}

/** Whether a text has the shape of the pattern. Used by tooling only, never enforced on users. */
export function matchesPattern(pattern: string, text: string): boolean {
  const chars = [...pattern];
  let source = "";
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i] as string;
    if (c === "L") source += "\\p{Lu}";
    else if (c === "N") source += "\\p{Nd}";
    else if (c === "X") source += "[\\p{Lu}\\p{Nd}]";
    else if (c === "H") source += "\\p{Script=Han}";
    else source += (c === "\\" ? (chars[++i] ?? "") : c).replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
  }
  return new RegExp(`^${source}$`, "u").test(text);
}
