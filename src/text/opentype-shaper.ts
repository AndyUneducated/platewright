import type { Glyph } from "opentype.js";
import { fontInfo, type FontId } from "../fonts/registry";
import { scriptOf, type FontStore, type LoadedFont } from "../fonts/store";
import { shapeArabic } from "./arabic";
import type { ShapedText, TextShaper } from "./shaper";

/**
 * Ideographs, kana and hangul fill a square that hangs a little below the baseline. These are
 * its edges in em. The square is scaled to the character height, so 京 is as tall as A.
 */
const CJK_TOP = 0.85;
const CJK_BOTTOM = -0.09;

interface Run {
  face: LoadedFont | null; // null: no font has it, or it is still loading
  text: string;
  cjk: boolean;
  rtl: boolean;
  pending: boolean;
}

const isArabic = (c: string) => /\p{Script=Arabic}/u.test(c) && !/\p{Nd}/u.test(c);

export class OpenTypeShaper implements TextShaper {
  private cache = new Map<string, ShapedText>();
  private cacheVersion = -1;

  constructor(private readonly fonts: FontStore) {}

  ensure(text: string, font: FontId): Promise<void> {
    return this.fonts.ensure(text, font);
  }

  shape(text: string, font: FontId, size: number, letterSpacing: number): ShapedText {
    if (this.cacheVersion !== this.fonts.version || this.cache.size > 2000) {
      this.cache.clear();
      this.cacheVersion = this.fonts.version;
    }
    const key = `${font}|${size}|${letterSpacing}|${text}`;
    let shaped = this.cache.get(key);
    if (!shaped) {
      shaped = this.compute(text, font, size, letterSpacing);
      this.cache.set(key, shaped);
    }
    return shaped;
  }

  private compute(text: string, fontId: FontId, size: number, letterSpacing: number): ShapedText {
    const missing = new Set<string>();
    let runs = this.split(text.normalize("NFC"), fontId, missing);
    // Right-to-left text: the first strong character decides the direction of the whole line.
    if (runs.find((r) => r.text.trim() && !/^[\p{Nd}\p{P}\s]+$/u.test(r.text))?.rtl) runs = runs.reverse();
    const pen = new Pen(letterSpacing);
    for (const run of runs) {
      if (run.face) this.drawRun(run, run.face, size, run.cjk ? (fontInfo(fontId).cjkWidth ?? 1) : 1, pen);
      else for (let i = 0; i < [...run.text].length; i++) pen.block(size, run.pending);
    }
    return { d: pen.path.join(""), width: pen.width, pending: runs.some((r) => r.pending), missing: [...missing] };
  }

  /** Groups characters that share a font file. Spaces stay with the run before them. */
  private split(text: string, fontId: FontId, missing: Set<string>): Run[] {
    const runs: Run[] = [];
    for (const char of text) {
      const last = runs.at(-1);
      if (!char.trim() && last) {
        last.text += " ";
        continue;
      }
      const script = scriptOf(char);
      const cjk = script === "han" || script === "kana" || script === "hangul";
      const rtl = isArabic(char);
      const found = this.fonts.resolve(char.trim() ? char : "0", fontId);
      if (found.state === "missing") missing.add(char);
      const face = found.state === "ready" ? found.face : null;
      const pending = found.state === "pending";
      if (last && last.face === face && last.cjk === cjk && last.rtl === rtl && last.pending === pending) last.text += char;
      else runs.push({ face, text: char.trim() ? char : " ", cjk, rtl, pending });
    }
    return runs;
  }

  private drawRun(run: Run, face: LoadedFont, size: number, xScale: number, pen: Pen) {
    const { font, info } = face;
    const em = run.cjk ? size / (CJK_TOP - CJK_BOTTOM) : size / info.capHeight;
    const baseline = run.cjk ? em * CJK_TOP : size;
    const k = em / font.unitsPerEm;
    const glyphs = run.rtl
      ? shapeArabic(run.text).flatMap(({ form, base }) =>
          font.charToGlyphIndex(form) > 0 ? [font.charToGlyph(form)] : [...base].reverse().map((c) => font.charToGlyph(c)),
        )
      : font.stringToGlyphs(run.text);
    // Joined Arabic letters must not be pulled apart.
    const spaced = !run.rtl;
    glyphs.forEach((glyph: Glyph, i: number) => {
      const next = glyphs[i + 1];
      const kerning = next && spaced ? font.getKerningValue(glyph, next) * k : 0;
      pen.glyph(glyph, em, baseline, xScale, ((glyph.advanceWidth ?? 0) * k + kerning) * xScale, spaced);
    });
  }
}

/** Collects path data and keeps track of the horizontal position. */
class Pen {
  path: string[] = [];
  private x = 0;
  private gap = 0;

  constructor(private readonly spacing: number) {}

  get width() {
    return Math.max(0, this.x);
  }

  private advance(width: number, spaced = true) {
    this.x += width;
    this.gap = spaced ? this.spacing : 0;
  }

  glyph(glyph: Glyph, em: number, baseline: number, xScale: number, width: number, spaced: boolean) {
    this.x += this.gap;
    const d = outline(glyph, this.x, baseline, em, xScale);
    if (d) this.path.push(d);
    this.advance(width, spaced);
  }

  /** A stand-in for a character: a solid block while loading, a hollow box when no font has it. */
  block(size: number, solid: boolean) {
    this.x += this.gap;
    const w = size * 0.5;
    const t = size * 0.06;
    const r = (n: number) => Math.round(n * 1000) / 1000;
    const x0 = r(this.x + w * 0.1);
    const x1 = r(this.x + w * 0.9);
    this.path.push(`M${x0} 0H${x1}V${r(size)}H${x0}Z`);
    if (!solid) this.path.push(`M${r(x0 + t)} ${r(t)}V${r(size - t)}H${r(x1 - t)}V${r(t)}Z`);
    this.advance(w);
  }
}


/** Path data of one glyph in mm, rounded to a micrometre. */
function outline(glyph: Glyph, x: number, baseline: number, em: number, xScale: number): string {
  const path = glyph.getPath(0, baseline, em);
  const r = (n: number) => Math.round(n * 1000) / 1000;
  const X = (n: number) => r(x + n * xScale);
  return path.commands
    .map((c) => {
      switch (c.type) {
        case "M":
        case "L":
          return `${c.type}${X(c.x)} ${r(c.y)}`;
        case "Q":
          return `Q${X(c.x1)} ${r(c.y1)} ${X(c.x)} ${r(c.y)}`;
        case "C":
          return `C${X(c.x1)} ${r(c.y1)} ${X(c.x2)} ${r(c.y2)} ${X(c.x)} ${r(c.y)}`;
        case "Z":
          return "Z";
      }
    })
    .join("");
}
