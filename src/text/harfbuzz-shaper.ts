/** Text shaping with HarfBuzz: joined Arabic, Thai and Indic marks, ligatures, kerning, features. */

import { harfBuzz } from "../fonts/harfbuzz";
import { fontInfo, type FontId } from "../fonts/registry";
import { hasGlyph, isInvisible, OBJECT, scriptOf, type FontStore, type LoadedFont } from "../fonts/store";
import type { Piece, ShapedText, ShapeOptions, TextShaper } from "./shaper";

/**
 * Ideographs, kana and hangul fill a square that hangs a little below the baseline. These are
 * its edges in em. The square is scaled to the character height, so 京 is as tall as A.
 */
const CJK_TOP = 0.85;
const CJK_BOTTOM = -0.09;

/** Width of the narrow spaces, compared with the ordinary space of the same font. */
const NARROW_SPACES: Record<string, number> = {
  "\u2005": 0.75, // four-per-em space
  "\u2009": 0.5, // thin space
  "\u202F": 0.5, // narrow no-break space
  "\u2006": 0.4, // six-per-em space
  "\u200A": 0.25, // hair space
};
/** Every other kind of space is an ordinary one. */
const spaceOf = (char: string) => (char in NARROW_SPACES ? char : " ");

interface Run {
  kind: "text" | "object";
  face: LoadedFont | null; // null: no font has it, or it is still loading
  text: string;
  cjk: boolean;
  rtl: boolean;
  /** Letters that join, so letter spacing would tear them apart. */
  joined: boolean;
  /** One character that the font wrongly lists as a mark, which would take no room. */
  falseMark: boolean;
  pending: boolean;
}

const isDigit = (c: string) => /\p{Nd}/u.test(c);
const isRtl = (c: string) => !isDigit(c) && ["arabic", "hebrew"].includes(scriptOf(c) ?? "");
/** Scripts whose letters hang from a common line. */
const isHanging = (c: string) => /^[\p{Script=Devanagari}\p{Script=Bengali}]/u.test(c) && !/^\p{Nd}/u.test(c);

/** Overpass, for example, classes "·" as a mark, so that it lands on top of its neighbour. */
function isFalseMark({ font }: LoadedFont, char: string): boolean {
  if (/\p{M}/u.test(char)) return false;
  const glyph = font.nominalGlyph(char.codePointAt(0) as number) ?? 0;
  return font.face.getGlyphClass(glyph) === harfBuzz().GlyphClass.MARK && font.glyphHAdvance(glyph) > 0;
}

export class HarfBuzzShaper implements TextShaper {
  private cache = new Map<string, ShapedText>();
  private cacheVersion = -1;

  constructor(private readonly fonts: FontStore) {}

  ensure(text: string, font: FontId): Promise<void> {
    return this.fonts.ensure(text, font);
  }

  shape(text: string, font: FontId, size: number, letterSpacing: number, options: ShapeOptions = {}): ShapedText {
    if (this.cacheVersion !== this.fonts.version || this.cache.size > 2000) {
      this.cache.clear();
      this.cacheVersion = this.fonts.version;
    }
    const { wordSpacing = 0, scaleX = 1, skew = 0, features = [], inline } = options;
    const key = [font, size, letterSpacing, wordSpacing, scaleX, skew, features.join(), inline?.width, inline?.height, text].join("|");
    let shaped = this.cache.get(key);
    if (!shaped) {
      shaped = this.compute(text, font, size, letterSpacing, { wordSpacing, scaleX, skew, features, inline });
      this.cache.set(key, shaped);
    }
    return shaped;
  }

  private compute(text: string, fontId: FontId, size: number, letterSpacing: number, options: ShapeOptions): ShapedText {
    const missing = new Set<string>();
    const runs = visualOrder(this.split(text.normalize("NFC"), fontId, missing));
    const { scaleX = 1, inline } = options;
    const pen = new Pen(letterSpacing, size, Math.tan(((options.skew ?? 0) * Math.PI) / 180));
    for (const run of runs) {
      if (run.kind === "object") {
        if (inline) pen.object(inline.width);
      } else if (run.face) this.drawRun(run, run.face, size, (run.cjk ? (fontInfo(fontId).cjkWidth ?? 1) : 1) * scaleX, options, pen);
      else for (const _ of run.text) pen.block(run.pending, scaleX);
    }
    return {
      d: pen.pieces.map((p) => p.d).join(""),
      pieces: pen.pieces,
      inlines: pen.inlines,
      width: pen.width,
      pending: runs.some((r) => r.pending),
      missing: [...missing],
    };
  }

  /** Groups characters that share a font file. Spaces stay with the run before them. */
  private split(text: string, fontId: FontId, missing: Set<string>): Run[] {
    const runs: Run[] = [];
    for (const char of text) {
      const last = runs.at(-1)?.kind === "text" ? runs.at(-1) : undefined;
      if (char === OBJECT) {
        runs.push({ kind: "object", face: null, text: char, cjk: false, rtl: false, joined: false, falseMark: false, pending: false });
        continue;
      }
      if (isInvisible(char)) {
        if (last?.face) last.text += char;
        continue;
      }
      if (!char.trim() && last) {
        last.text += spaceOf(char);
        continue;
      }
      // A mark goes with the letter it sits on.
      if (last && /\p{M}/u.test(char) && (last.pending || (last.face && hasGlyph(last.face, char)))) {
        last.text += char;
        continue;
      }
      const script = scriptOf(char);
      const cjk = script === "han" || script === "kana" || script === "hangul";
      const rtl = isRtl(char);
      const found = this.fonts.resolve(char.trim() ? char : "0", fontId);
      if (found.state === "missing") missing.add(char);
      const face = found.state === "ready" ? found.face : null;
      const pending = found.state === "pending";
      const falseMark = face !== null && isFalseMark(face, char);
      if (last && !falseMark && !last.falseMark && last.face === face && last.cjk === cjk && last.rtl === rtl && last.pending === pending) last.text += char;
      else runs.push({ kind: "text", face, text: char.trim() ? char : spaceOf(char), cjk, rtl, joined: rtl && script === "arabic", falseMark, pending });
    }
    return runs;
  }

  private drawRun(run: Run, face: LoadedFont, size: number, xScale: number, { features = [], wordSpacing = 0 }: ShapeOptions, pen: Pen) {
    const { font, info } = face;
    const em = run.cjk ? size / (CJK_TOP - CJK_BOTTOM) : size / info.capHeight;
    const baseline = run.cjk ? em * CJK_TOP : size;
    const k = em / face.unitsPerEm;

    const hb = harfBuzz();
    const buffer = new hb.Buffer();
    buffer.addText(run.text.replace(/\s/gu, " "));
    buffer.guessSegmentProperties();
    buffer.setDirection(run.rtl ? hb.Direction.RTL : hb.Direction.LTR);
    buffer.setFlags(hb.BufferFlag.DO_NOT_INSERT_DOTTED_CIRCLE);
    hb.shape(font, buffer, features.map((tag) => new hb.Feature(tag, 1)));
    const infos = buffer.getGlyphInfos();
    const positions = buffer.getGlyphPositions();

    // Glyphs with the same cluster number belong together, for example a letter and its marks.
    let previous = "";
    for (let i = 0; i < infos.length; ) {
      const cluster = infos[i]?.cluster ?? 0;
      const letter = run.text.slice(cluster);
      const touching = isHanging(previous) && isHanging(letter);
      previous = letter;
      let x = 0;
      const parts: string[] = [];
      const start = pen.next(!touching);
      for (; i < infos.length && infos[i]?.cluster === cluster; i++) {
        const glyph = infos[i]?.codepoint ?? 0;
        const at = positions[i];
        if (!at) continue;
        // Some subset files have no space of their own.
        if (glyph === 0 && letter.startsWith(" ")) {
          x += face.unitsPerEm / 4;
          continue;
        }
        const dx = start + (x + at.xOffset) * k * xScale;
        parts.push(outline(font.glyphToJson(glyph), (px) => dx + px * k * xScale, (py) => baseline - (py + at.yOffset) * k, pen));
        x += run.falseMark && at.xAdvance === 0 ? font.glyphHAdvance(glyph) : at.xAdvance;
      }
      x *= NARROW_SPACES[letter.charAt(0)] ?? 1;
      // Like letter spacing, word spacing is in mm whatever the width of the letters.
      const extra = /^\s/u.test(letter) ? wordSpacing : 0;
      pen.add(parts.join(""), x * k * xScale + extra, !run.joined);
    }
  }
}

/**
 * Left-to-right order of the runs. The first letter decides the direction of the whole line.
 * Letters and digits that run the other way keep their own order, as typed.
 */
function visualOrder(runs: Run[]): Run[] {
  if (!runs.some((r) => r.rtl)) return runs;
  const first = runs.find((r) => r.kind === "text" && r.text.trim() && !/^[\p{Nd}\p{P}\s]+$/u.test(r.text));
  const base = first?.rtl ?? false;
  const directed = runs.map((run, i) => {
    if (run.kind !== "object") return run;
    // A symbol follows its neighbours when they agree, and the line when they do not.
    const [before, after] = [runs[i - 1], runs[i + 1]];
    return { ...run, rtl: before && after && before.rtl === after.rtl ? before.rtl : base };
  });
  const groups: Run[][] = [];
  for (const run of directed) {
    const group = groups.at(-1);
    if (group && group[0]?.rtl === run.rtl) group.push(run);
    else groups.push([run]);
  }
  // A space between two directions belongs to the line, so it stays between them.
  const spaced = groups.flatMap((group, i): Run[][] => {
    const last = group.at(-1);
    if (!last || last.rtl === base || i === groups.length - 1 || !/\S\s+$/.test(last.text)) return [group];
    const text = last.text.trimEnd();
    return [[...group.slice(0, -1), { ...last, text }], [{ ...last, text: last.text.slice(text.length), rtl: base }]];
  });
  const ordered = spaced.map((group) => (group[0]?.rtl ? [...group].reverse() : group));
  return (base ? ordered.reverse() : ordered).flat();
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Collects path data and keeps track of the horizontal position. */
class Pen {
  readonly pieces: Piece[] = [];
  readonly inlines: { x: number; width: number }[] = [];
  private x = 0;
  private gap = 0;

  constructor(private readonly spacing: number, private readonly size: number, private readonly slant: number) {}

  get width() {
    return Math.max(0, this.x);
  }

  /** Slants a point about the middle of the characters. */
  slanted(x: number, y: number) {
    return this.slant ? x + (this.size / 2 - y) * this.slant : x;
  }

  /** Position of the next piece, after the letter spacing. */
  next(spaced = true) {
    if (spaced) this.x += this.gap;
    this.gap = 0;
    return this.x;
  }

  add(d: string, width: number, spaced = true) {
    if (d) this.pieces.push({ d, x: this.x, width });
    this.x += width;
    this.gap = spaced ? this.spacing : 0;
  }

  object(width: number) {
    this.inlines.push({ x: this.next(), width });
    this.x += width;
    this.gap = this.spacing;
  }

  /** A stand-in for a character: a solid block while loading, a hollow box when no font has it. */
  block(solid: boolean, scaleX: number) {
    const { size } = this;
    const x = this.next();
    const w = size * 0.5 * scaleX;
    const t = size * 0.06;
    const box = (x0: number, y0: number, x1: number, y1: number, hole: boolean) => {
      const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as [number, number][];
      return `M${(hole ? corners.reverse() : corners).map(([cx, cy]) => `${round(this.slanted(cx, cy))} ${round(cy)}`).join("L")}Z`;
    };
    const [x0, x1] = [x + w * 0.1, x + w * 0.9];
    this.add(box(x0, 0, x1, size, false) + (solid ? "" : box(x0 + t, t, x1 - t, size - t, true)), w);
  }
}

/** Path data of one glyph in mm, rounded to a micrometre. HarfBuzz closes every contour. */
function outline(commands: { type: string; values: number[] }[], X: (x: number) => number, Y: (y: number) => number, pen: Pen): string {
  let d = "";
  for (const { type, values } of commands) {
    const points: string[] = [];
    for (let i = 0; i + 1 < values.length; i += 2) {
      const y = Y(values[i + 1] as number);
      points.push(`${round(pen.slanted(X(values[i] as number), y))} ${round(y)}`);
    }
    d += type + points.join(" ");
  }
  return d;
}
