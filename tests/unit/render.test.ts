// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { cleanMarkup, sanitizeSvg, splitSvgDocument } from "../../src/render/sanitize";
import { isPlateOpaque, renderDesign, splitColor } from "../../src/render/render";
import { FontStore, parseRanges } from "../../src/fonts/store";
import { FONTS, FONT_IDS, type FontId } from "../../src/fonts/registry";
import { HarfBuzzShaper } from "../../src/text/harfbuzz-shaper";
import { bendText } from "../../src/text/arc";
import type { TextLayer } from "../../src/model/types";
import { assets, nodeFontSource, renderNode, ROOT, shaper } from "../../scripts/lib/node";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fontsDoc } from "../../scripts/fonts-doc";
import { sampleDesign } from "./helpers";

function parse(svg: string): Document {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  expect(doc.querySelector("parsererror")).toBeNull();
  return doc;
}

/** Vertical extent of path data made of absolute commands. */
function yRange(d: string): [number, number] {
  const ys: number[] = [];
  for (const [, , args] of d.matchAll(/([MLQC])([^MLQCZ]*)/g)) {
    const n = (args ?? "").trim().split(/\s+/).map(Number);
    for (let i = 1; i < n.length; i += 2) ys.push(n[i] as number);
  }
  return [Math.min(...ys), Math.max(...ys)];
}

describe("renderDesign", () => {
  it("draws a fixed design the same way every time", async () => {
    const svg = await renderNode(sampleDesign());
    expect(svg).toBe(await renderNode(sampleDesign()));
    expect(svg.replace(/ d="M[^"]{200,}"/g, ' d="…"')).toMatchSnapshot();
  });
  it("is well-formed, in millimetres, with outlined text and no outside references", async () => {
    const doc = parse(await renderNode(sampleDesign(), { physicalSize: true }));
    const root = doc.documentElement;
    expect(root.getAttribute("viewBox")).toBe("0 0 200 100");
    expect(root.getAttribute("width")).toBe("200mm");
    expect(doc.querySelectorAll("text, script, style, foreignObject")).toHaveLength(0);
    for (const el of doc.querySelectorAll("*")) {
      const href = el.getAttribute("xlink:href");
      if (href) expect(href).toMatch(/^(#|data:image\/png)/);
    }
    // Every url(#id) has a definition.
    const ids = new Set([...doc.querySelectorAll("[id]")].map((e) => e.id));
    for (const m of new XMLSerializer().serializeToString(doc).matchAll(/url\(#([^)]+)\)/g)) expect(ids).toContain(m[1]);
  });
  it("skips hidden layers and prefixes ids", async () => {
    const d = sampleDesign();
    d.layers.forEach((l) => (l.visible = false));
    const svg = await renderNode(d, { idPrefix: "p-" });
    expect(svg).toContain('id="p-plate"');
    expect(svg).not.toContain("<path");
    expect(svg).toContain("#FFFFFF");
  });
  it("cannot be broken by hostile values", async () => {
    const d = sampleDesign();
    Object.assign(d.layers[0]!, { fill: '"><script>alert(1)</script>' });
    Object.assign(d.layers[5]!, { markup: '</g></svg><script>alert(1)</script><g onclick="x()"><rect width="1" height="1"/>' });
    Object.assign(d.layers[6]!, { href: "https://example.com/x.png" });
    const svg = await renderNode(d);
    parse(svg);
    expect(svg).not.toMatch(/script|onclick|example\.com/);
  });
  it("knows when a plate lets the background through", () => {
    const opaque = (patch: object) => {
      const d = sampleDesign();
      Object.assign(d.layers[0]!, patch);
      return isPlateOpaque(d);
    };
    expect(opaque({})).toBe(true);
    expect(opaque({ visible: false })).toBe(true); // drawn white
    expect(opaque({ fill: "#11223380" })).toBe(false);
    expect(opaque({ opacity: 0.5 })).toBe(false);
    expect(opaque({ fill: { type: "linear", angle: 0, stops: [{ offset: 0, color: "#FFFFFF" }, { offset: 1, color: "#FFFFFF00" }] } })).toBe(false);
  });
  it("splits colours with alpha", () => {
    expect(splitColor("#11223380")).toEqual({ color: "#112233", opacity: 0.502 });
    expect(splitColor("red")).toEqual({ color: "#000000", opacity: 1 });
  });
});

describe("sanitizer", () => {
  it.each([
    ["scripts", "<script>alert(1)</script>"],
    ["scripts in CDATA", "<g><script><![CDATA[<rect/>]]></script></g>"],
    ["foreign content", '<foreignObject><body xmlns="x"><img src="x" onerror="alert(1)"/></body></foreignObject>'],
    ["images", '<image href="https://example.com/a.png"/>'],
    ["event attributes", '<rect onload="alert(1)" width="1"/>'],
    ["event attributes in odd case", '<rect oNcLiCk="alert(1)" width="1"/>'],
    ["external use", '<use href="https://example.com/a.svg#x"/>'],
    ["javascript links", '<use xlink:href="javascript:alert(1)"/>'],
    ["external paint", '<rect fill="url(https://example.com/#a)" width="1"/>'],
    ["external paint in style", '<rect style="fill:url(https://example.com/#a)" width="1"/>'],
    ["escaped external paint", '<rect fill="u&#114;l(https://example.com/#a)" width="1"/>'],
    ["css escapes", '<rect style="fill:\\75rl(https://example.com)" width="1"/>'],
    ["animation", '<animate attributeName="href" to="javascript:alert(1)"/>'],
    ["style sheets", "<style>@import url(https://example.com)</style>"],
    ["links", '<a href="https://example.com"><rect width="1"/></a>'],
  ])("strips %s", (_, markup) => {
    const { removed } = sanitizeSvg(markup);
    expect(cleanMarkup(markup)).not.toMatch(/script|example\.com|alert|onload|onclick|onerror|foreignObject|<a |<image|<style|<animate|style=/i);
    expect(removed.length).toBeGreaterThan(0);
  });
  it("keeps allowed artwork unchanged and is stable", () => {
    const ok = '<defs><clipPath id="c"><circle cx="5" cy="5" r="5"/></clipPath></defs><g clip-path="url(#c)" transform="scale(2)"><path d="M0 0L5 5Z" fill="#fff"/></g>';
    expect(sanitizeSvg(ok).removed).toEqual([]);
    expect(cleanMarkup(ok)).toBe(ok);
    const messy = `<!-- note --><rect style="fill:#FFF; stroke-width: 2" x='1' width="1"/>`;
    expect(cleanMarkup(cleanMarkup(messy))).toBe(cleanMarkup(messy));
    expect(cleanMarkup(messy)).toBe('<rect x="1" width="1" fill="#FFF" stroke-width="2"/>');
  });
  it("refuses nested <use>, which could grow without limit", () => {
    const bomb = '<defs><path id="a" d="M0 0"/><g id="b"><use href="#a"/><use href="#a"/></g></defs><use href="#b"/>';
    expect(cleanMarkup(bomb)).not.toContain('href="#b"');
    expect(cleanMarkup(bomb)).toContain('href="#a"');
  });
  it("survives broken input", () => {
    for (const s of ["<", "<g", "</g>", "<g><rect", '<g a="', "<!--", "<![CDATA[", "&&&", "<g></rect></g></g>"]) parse(`<svg xmlns="x" xmlns:xlink="y">${cleanMarkup(s)}</svg>`);
  });
  it("splits SVG documents", () => {
    expect(splitSvgDocument('<?xml version="1.0"?><svg viewBox="0 0 4 2"><g/></svg>')).toMatchObject({ viewBox: [0, 0, 4, 2], markup: "<g/>" });
    expect(splitSvgDocument('<svg width="30px" height="20"><g/></svg>')?.viewBox).toEqual([0, 0, 30, 20]);
    expect(splitSvgDocument("<svg><g/></svg>")).toBeNull();
    expect(splitSvgDocument("hello")).toBeNull();
  });
});

describe("assets", () => {
  it("replace named colours", async () => {
    const svg = await renderNode(sampleDesign());
    expect(svg).toContain("#123456");
    for (const name of assets.names()) expect(assets.get(name)?.nodes.length).toBeGreaterThan(0);
  });
});

describe("text shaping", () => {
  it("makes capitals and ideographs as tall as the size", async () => {
    await shaper.ensure("H京가Ж", "barlow-condensed");
    const [top, bottom] = yRange(shaper.shape("H", "barlow-condensed", 50, 0).d);
    expect(top).toBeCloseTo(0, 0);
    expect(bottom).toBeCloseTo(50, 0);
    for (const c of ["京", "가"]) {
      const [t, b] = yRange(shaper.shape(c, "noto-sans-sc", 50, 0).d);
      expect(t).toBeGreaterThan(-2);
      expect(b).toBeLessThan(52);
      expect(b - t).toBeGreaterThan(42);
    }
  });
  it("falls back by script and reports characters nobody can draw", async () => {
    await shaper.ensure("AЖΩ京さ가ق\u{10FFFD}", "yellowtail");
    const s = shaper.shape("AЖΩ京さ가ق", "yellowtail", 10, 0);
    expect(s.missing).toEqual([]);
    expect(s.pending).toBe(false);
    expect(shaper.shape("\u{10FFFD}", "yellowtail", 10, 0).missing).toEqual(["\u{10FFFD}"]);
  });
  it("adds letter spacing between characters only", async () => {
    await shaper.ensure("ABC", "overpass");
    const w = (n: number) => shaper.shape("ABC", "overpass", 10, n).width;
    expect(w(2) - w(0)).toBeCloseTo(4, 5);
  });
  it("condenses ideographs in condensed plate fonts", async () => {
    await Promise.all([shaper.ensure("京", "barlow-condensed"), shaper.ensure("京", "noto-sans-sc")]);
    expect(shaper.shape("京", "barlow-condensed", 90, 0).width).toBeCloseTo(shaper.shape("京", "noto-sans-sc", 90, 0).width * 0.52, 1);
  });
  const box = (d: string) => {
    const points = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
    const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map((n) => Math.round(n * 10) / 10);
  };
  const shapeNow = async (text: string, font: FontId = "barlow-condensed", spacing = 0, options = {}) => {
    await shaper.ensure(text, font);
    return shaper.shape(text, font, 50, spacing, options);
  };
  it("closes every contour, so that outlines have no notch where they start", async () => {
    for (const id of FONT_IDS) {
      const { d } = await shapeNow("A15", id);
      expect(d.match(/M/g)?.length, id).toBe(d.match(/Z/g)?.length);
      expect(d.endsWith("Z"), id).toBe(true);
    }
  });
  it.each([
    ["Arabic", "محمد"],
    ["Persian", "ایران ۱۲۳"],
    ["Urdu", "پنجاب ٹڈے"],
    ["Hebrew", "ישראל"],
    ["Thai", "ที่นี่"],
    ["Lao", "ກຳແພງ"],
    ["Devanagari", "प्रदेश क्षि"],
    ["Bengali", "মেট্রো"],
    ["Tamil", "தமிழ்"],
    ["Sinhala", "ශ්‍රී"],
    ["Khmer", "ភ្នំពេញ"],
    ["Burmese", "မြန်မာ"],
    ["Tibetan", "འབྲུག"],
    ["Georgian", "საქართველო"],
    ["Armenian", "ՀԱՅԱՍՏԱՆ"],
    ["Amharic", "ኢትዮጵያ"],
    ["Mongolian Cyrillic", "УНӨҮ"],
    ["Inuktitut", "ᓄᓇᕗᑦ"],
  ])("shapes %s", async (_, text) => {
    const s = await shapeNow(text);
    expect(s.missing).toEqual([]);
    expect(s.pending).toBe(false);
    expect({ length: s.d.length, pieces: s.pieces.length, width: Math.round(s.width * 10) / 10, box: box(s.d) }).toMatchSnapshot();
  });
  it("joins Arabic letters and puts marks on their letters", async () => {
    const width = async (text: string) => (await shapeNow(text)).width;
    // Inside a word a letter has another shape than alone, and it touches its neighbour.
    const word = await shapeNow("محمد");
    const alone = (await shapeNow("م")).pieces[0]!;
    expect(word.pieces).toHaveLength(4);
    expect(word.pieces[3]!.d.length).not.toBe(alone.d.length);
    word.pieces.slice(1).forEach((piece, i) => expect(box(word.pieces[i]!.d)[2]).toBeGreaterThanOrEqual(box(piece.d)[0]!));
    // Vowels and tone marks take no room of their own.
    expect(await width("مُ")).toBeCloseTo(await width("م"), 1);
    expect(await width("นี่")).toBeCloseTo(await width("น"), 1);
    // Two stacked Thai marks do not overlap: the tone mark moves up.
    expect(box((await shapeNow("นี่")).d)[1]).toBeLessThan(box((await shapeNow("น่")).d)[1]!);
    // A conjunct is one shape, not two letters and a sign.
    expect(await width("क्ष")).toBeLessThan(0.8 * ((await width("क")) + (await width("ष"))));
    // Khmer subscript consonants hang below the first one.
    expect(box((await shapeNow("ភ្ន")).d)[3]).toBeGreaterThan(box((await shapeNow("ភ")).d)[3]! + 5);
  });
  it("keeps joined letters together when there is letter spacing", async () => {
    expect((await shapeNow("محمد", "overpass", 5)).width).toBeCloseTo((await shapeNow("محمد", "overpass")).width, 5);
    expect((await shapeNow("प्रदेश", "overpass", 5)).width).toBeCloseTo((await shapeNow("प्रदेश", "overpass")).width, 5);
    expect((await shapeNow("ที่นี่", "overpass", 5)).width).toBeCloseTo((await shapeNow("ที่นี่", "overpass")).width + 5, 5);
  });
  it("orders right-to-left lines, with digits and spaces in place", async () => {
    const first = (await shapeNow("12")).pieces[0]!.d;
    const line = await shapeNow("ب 12");
    expect(line.pieces[0]!.d).toBe(first);
    // Digits typed first stand on the right, and the space stays between them and the letter.
    const other = await shapeNow("12 ب");
    const [letter, one] = [other.pieces[0]!, other.pieces[1]!];
    expect(one.x - (letter.x + letter.width)).toBeGreaterThan(5);
  });
  it("keeps narrow spaces narrow and treats every other space as an ordinary one", async () => {
    const gap = async (space: string) => (await shapeNow(`1${space}2`, "overpass", 3)).width - (await shapeNow("12", "overpass", 3)).width - 3;
    const normal = await gap(" ");
    expect(normal).toBeGreaterThan(5);
    for (const [space, ratio] of [["\u2005", 0.75], ["\u2009", 0.5], ["\u202F", 0.5], ["\u2006", 0.4], ["\u200A", 0.25], ["\u00A0", 1], ["\u3000", 1]] as const) {
      expect(await gap(space), `U+${space.charCodeAt(0).toString(16)}`).toBeCloseTo(normal * ratio, 4);
    }
  });
  it("adds word spacing to every space, in mm, and to nothing else", async () => {
    const width = async (text: string, wordSpacing: number, options = {}) => (await shapeNow(text, "overpass", 3, { wordSpacing, ...options })).width;
    expect((await width("A B C", 7)) - (await width("A B C", 0))).toBeCloseTo(14, 4);
    expect((await width("A\u2009B", -2)) - (await width("A\u2009B", 0))).toBeCloseTo(-2, 4);
    expect((await width("A B", 7, { scaleX: 2 })) - (await width("A B", 0, { scaleX: 2 }))).toBeCloseTo(7, 4);
    expect(await width("ABC", 7)).toBe(await width("ABC", 0));
    expect((await width("ب 12", 7)) - (await width("ب 12", 0))).toBeCloseTo(7, 4);
    const [plain, wide] = [await shapeNow("A B", "overpass"), await shapeNow("A B", "overpass", 0, { wordSpacing: 7 })];
    expect(wide.pieces[1]!.x - plain.pieces[1]!.x).toBeCloseTo(7, 4);
  });
  it("gives a separator its room even when the font calls it a mark", async () => {
    const { width } = await shapeNow("·", "overpass");
    expect(width).toBeGreaterThan(10);
    expect((await shapeNow("V·8", "overpass")).width).toBeCloseTo((await shapeNow("V", "overpass")).width + width + (await shapeNow("8", "overpass")).width, 4);
  });
  it("scales and slants letters without touching their spacing or height", async () => {
    const plain = await shapeNow("H1", "overpass", 4);
    const wide = await shapeNow("H1", "overpass", 4, { scaleX: 1.5 });
    expect(wide.width - 4).toBeCloseTo((plain.width - 4) * 1.5, 4);
    expect([box(wide.d)[1], box(wide.d)[3]]).toEqual([box(plain.d)[1], box(plain.d)[3]]);
    const slanted = await shapeNow("H1", "overpass", 4, { skew: 20 });
    expect(slanted.width).toBe(plain.width);
    expect(box(slanted.d)[2]! - box(plain.d)[2]!).toBeCloseTo(25 * Math.tan(Math.PI / 9), 0);
  });
  it("applies the features a font has and ignores the others", async () => {
    const plain = await shapeNow("1/2", "overpass");
    expect((await shapeNow("1/2", "overpass", 0, { features: ["frac"] })).d).not.toBe(plain.d);
    expect((await shapeNow("1/2", "overpass", 0, { features: ["zero", "ss19"] })).d).toBe(plain.d);
  });
  it("leaves room for an inline symbol", async () => {
    const a = await shapeNow("A\uFFFCB", "overpass", 2, { inline: { width: 11, height: 9 } });
    expect(a.missing).toEqual([]);
    expect(a.width).toBeCloseTo((await shapeNow("A", "overpass")).width + (await shapeNow("B", "overpass")).width + 11 + 4, 4);
    expect(a.inlines).toEqual([{ x: a.pieces[0]!.width + 2, width: 11 }]);
    expect((await shapeNow("A\uFFFC", "overpass")).inlines).toEqual([]);
  });
  it("bends text: the middle stays, the ends drop by the rise", async () => {
    const s = await shapeNow("IIIIIIIII", "overpass");
    const flat = box(s.d);
    const up = box(bendText(s, 50, s.width, 12, 0, 1).d);
    expect(up[1]).toBeCloseTo(flat[1]!, 0);
    expect(up[3]! - flat[3]!).toBeGreaterThan(9);
    expect(up[3]! - flat[3]!).toBeLessThan(15);
    const down = box(bendText(s, 50, s.width, -12, 0, 1).d);
    expect(down[3]).toBeCloseTo(flat[3]!, 0);
    expect(down[1]).toBeLessThan(-9);
    // A rise beyond a half circle is limited.
    expect(bendText(s, 50, s.width, 9999, 0, 1).d).toBe(bendText(s, 50, s.width, s.width / 2, 0, 1).d);
  });
  it("draws inline symbols with the text, squeezed and bent along with it", async () => {
    const d = sampleDesign();
    const serial = d.layers[2] as TextLayer;
    Object.assign(serial, { text: "AB\uFFFC12", inline: { asset: "star", width: 20, height: 18, colors: { fill: "#ABCDEF" } } });
    const symbol = (svg: string) => /<g transform="translate\(([\d.]+) ([\d.]+)\) scale\(([\d.]+) ([\d.]+)\)"><polygon[^>]*#ABCDEF/.exec(svg)?.slice(1).map(Number);
    const [, y, kx, ky] = symbol(await renderNode(d))!;
    expect([y, kx, ky]).toEqual([serial.y + (serial.size - 18) / 2, 1, 0.9]);
    serial.width = 60;
    const [x, , squeezed] = symbol(await renderNode(d))!;
    expect(squeezed).toBeLessThan(0.8);
    expect(x).toBeGreaterThan(serial.x);
    expect(x! + squeezed! * 20).toBeLessThan(serial.x + 60);
    const bent = await renderNode({ ...d, layers: [{ ...serial, arc: 10 }] });
    expect(bent).toMatch(/<g transform="rotate\(/);
    parse(bent);
  });
  it("draws blocks while fonts load, then loads only the files it needs", async () => {
    const files: string[] = [];
    const fresh = new HarfBuzzShaper(new FontStore({ ...nodeFontSource, file: (p, n) => (files.push(n), nodeFontSource.file(p, n)) }));
    expect(fresh.shape("京A", "barlow-condensed", 10, 0).pending).toBe(true);
    const svg = renderDesign(sampleDesign(), { shaper: fresh, assets });
    expect(svg).toContain('opacity="0.25"');
    await fresh.ensure("京A", "barlow-condensed");
    expect(fresh.shape("京A", "barlow-condensed", 10, 0).pending).toBe(false);
    expect(files).toHaveLength(2);
  });
  it("rejects when a font cannot be loaded, and can try again", async () => {
    let online = false;
    const flaky = new HarfBuzzShaper(new FontStore({ ...nodeFontSource, file: (p, n) => (online ? nodeFontSource.file(p, n) : Promise.reject(new Error("offline"))) }));
    await expect(flaky.ensure("A", "overpass")).rejects.toThrow("offline");
    online = true;
    await flaky.ensure("A", "overpass");
    expect(flaky.shape("A", "overpass", 10, 0).pending).toBe(false);
  });
  it("has every registered font on disk with a correct cap height", async () => {
    for (const id of FONT_IDS) {
      await shaper.ensure("H", id);
      const [top, bottom] = yRange(shaper.shape("H", id, 100, 0).d);
      expect(Math.abs(top), id).toBeLessThan(3);
      expect(bottom, id).toBeGreaterThan(97);
      // Script capitals may swing below the baseline.
      expect(bottom, id).toBeLessThan(FONTS[id].style === "script" ? 115 : 103);
      expect(["OFL-1.1", "Apache-2.0"]).toContain(FONTS[id].licence);
    }
  });
  it("lists every font in docs/FONTS.md", () => {
    expect(readFileSync(path.join(ROOT, "docs/FONTS.md"), "utf8")).toBe(fontsDoc());
  });
  it("parses unicode ranges", () => {
    expect(parseRanges({ "[4]": "U+41,U+4e00-4e02" })).toEqual([{ subset: "4", spans: [[0x41, 0x41], [0x4e00, 0x4e02]] }]);
  });
});
