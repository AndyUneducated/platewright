/**
 * Loads font files on demand and answers "which file draws this character?".
 *
 * Packages split a font into subset files. `unicode.json` in each package maps a subset name to
 * the code points it covers, so only the files that contain the characters in use are fetched.
 */

import type { Font } from "harfbuzzjs";
import { loadHarfBuzz } from "./harfbuzz";
import { DEFAULT_FONT, fileStyle, fontInfo, isFontId, type FontId, type FontInfo, type Script } from "./registry";
import { unpackWoff } from "./woff";

/** Where bytes come from: HTTP in the browser, node_modules on the command line. */
export interface FontSource {
  ranges(pkg: string): Promise<Record<string, string>>;
  file(pkg: string, name: string): Promise<ArrayBuffer>;
  /** Fetches what the text engine will ask for while it starts, when that can fail. */
  engine?(): Promise<void>;
}

export interface LoadedFont {
  key: string;
  info: FontInfo;
  font: Font;
  unitsPerEm: number;
}

export type Resolution =
  | { state: "ready"; face: LoadedFont }
  | { state: "pending"; load: () => Promise<void> }
  | { state: "missing" };

type Ranges = { subset: string; spans: [number, number][] }[];

export function parseRanges(json: Record<string, string>): Ranges {
  return Object.entries(json).map(([subset, value]) => ({
    subset: subset.replace(/[[\]]/g, ""),
    spans: value.split(",").map((part): [number, number] => {
      const [from, to] = part.trim().replace(/^U\+/i, "").split("-");
      const start = parseInt(from ?? "", 16);
      return [start, to ? parseInt(to, 16) : start];
    }),
  }));
}

/** Scripts other than Chinese, Japanese and Korean, in the order they are tested. */
const SCRIPTS: [Script, RegExp][] = [
  ["latin", /\p{Script=Latin}/u],
  // Vowel signs, tatweel and the comma belong to Arabic only through their script extensions.
  ["arabic", /\p{Script_Extensions=Arabic}/u],
  ["cyrillic", /\p{Script=Cyrillic}/u],
  ["greek", /\p{Script=Greek}/u],
  ["hebrew", /\p{Script=Hebrew}/u],
  ["thai", /[\p{Script=Thai}฿]/u],
  ["lao", /\p{Script=Lao}/u],
  ["khmer", /\p{Script=Khmer}/u],
  ["myanmar", /\p{Script=Myanmar}/u],
  ["devanagari", /\p{Script=Devanagari}/u],
  ["bengali", /\p{Script=Bengali}/u],
  ["tamil", /\p{Script=Tamil}/u],
  ["sinhala", /\p{Script=Sinhala}/u],
  ["georgian", /\p{Script=Georgian}/u],
  ["armenian", /\p{Script=Armenian}/u],
  ["ethiopic", /\p{Script=Ethiopic}/u],
  ["syllabics", /\p{Script=Canadian_Aboriginal}/u],
  ["tibetan", /\p{Script=Tibetan}/u],
];

/** The script a character needs, or null for characters any font may have. */
export function scriptOf(char: string): Script | null {
  if (/\p{Script=Han}/u.test(char)) return "han";
  if (/[\p{Script=Hiragana}\p{Script=Katakana}ー]/u.test(char)) return "kana";
  if (/\p{Script=Hangul}/u.test(char)) return "hangul";
  return SCRIPTS.find(([, test]) => test.test(char))?.[0] ?? null;
}

/** Joiners and variation selectors: they steer the letters around them and draw nothing. */
export const isInvisible = (char: string) => /\p{Default_Ignorable_Code_Point}/u.test(char);

/** Stands for a layer's `inline` symbol inside its text. */
export const OBJECT = "\uFFFC";

export const hasGlyph = (face: LoadedFont, char: string) => (face.font.nominalGlyph(char.codePointAt(0) as number) ?? 0) > 0;

export class FontStore {
  private readonly ranges = new Map<string, Ranges>();
  private readonly faces = new Map<string, LoadedFont>();
  private readonly inflight = new Map<string, Promise<void>>();
  /** Goes up whenever a font, or the list of its characters, arrives; shaped text cached under an older number is stale. */
  version = 0;

  constructor(private readonly source: FontSource) {}

  /** Finds the face that draws a character: the font itself, then its fallback chain. */
  resolve(char: string, fontId: FontId): Resolution {
    const code = char.codePointAt(0) as number;
    const script = scriptOf(char);
    const primary = fontInfo(fontId);
    for (const id of [isFontId(fontId) ? fontId : DEFAULT_FONT, ...primary.fallback]) {
      const info = fontInfo(id);
      if (script && !info.scripts.includes(script)) continue;
      const ranges = this.ranges.get(info.package);
      if (!ranges) return { state: "pending", load: () => this.loadRanges(info.package) };
      // Subsets can overlap, so a glyph may be in any of the files that claim the character.
      for (const { subset, spans } of ranges) {
        if (!spans.some(([a, b]) => code >= a && code <= b)) continue;
        const face = this.faces.get(`${id}/${subset}`);
        if (!face) return { state: "pending", load: () => this.loadFace(id, info, subset) };
        if (hasGlyph(face, char)) return { state: "ready", face };
      }
    }
    return { state: "missing" };
  }

  /** Loads everything needed to draw the text. Rejects when a file cannot be fetched. */
  async ensure(text: string, fontId: FontId): Promise<void> {
    const chars = [...new Set(text.normalize("NFC"))].filter((c) => c.trim() && c !== OBJECT && !isInvisible(c));
    // Each round may reveal the next step (ranges, then file, then fallback), so loop until settled.
    for (;;) {
      const loads = chars.flatMap((c) => {
        const r = this.resolve(c, fontId);
        return r.state === "pending" ? [r.load()] : [];
      });
      if (loads.length === 0) return;
      await Promise.all(loads);
    }
  }

  private once(key: string, run: () => Promise<void>): Promise<void> {
    let task = this.inflight.get(key);
    if (!task) {
      task = run().finally(() => this.inflight.delete(key));
      this.inflight.set(key, task);
    }
    return task;
  }

  private loadRanges(pkg: string): Promise<void> {
    return this.once(pkg, async () => {
      this.ranges.set(pkg, parseRanges(await this.source.ranges(pkg)));
      this.version++; // a character that was awaited may turn out to be in no font at all
    });
  }

  private loadFace(id: FontId, info: FontInfo, subset: string): Promise<void> {
    const key = `${id}/${subset}`;
    return this.once(key, async () => {
      const [bytes, hb] = await Promise.all([
        this.source.file(info.package, `${info.package}-${subset}-${fileStyle(info)}.woff`).then(unpackWoff),
        Promise.resolve(this.source.engine?.()).then(loadHarfBuzz),
      ]);
      const face = new hb.Face(new hb.Blob(bytes));
      this.faces.set(key, { key, info, font: new hb.Font(face), unitsPerEm: face.upem });
      this.version++;
    });
  }
}
