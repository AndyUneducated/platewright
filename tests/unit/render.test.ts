// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { cleanMarkup, sanitizeSvg, splitSvgDocument } from "../../src/render/sanitize";
import { renderDesign, splitColor } from "../../src/render/render";
import { FontStore, parseRanges } from "../../src/fonts/store";
import { FONTS, FONT_IDS } from "../../src/fonts/registry";
import { shapeArabic } from "../../src/text/arabic";
import { OpenTypeShaper } from "../../src/text/opentype-shaper";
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
  it("joins Arabic letters, right to left", () => {
    expect(shapeArabic("مصر").map((x) => x.form).join("")).toBe("\uFEAE\uFEBC\uFEE3");
    expect(shapeArabic("ب").map((x) => x.form)).toEqual(["\uFE8F"]);
    expect(shapeArabic("سلام").map((x) => x.form)).toEqual(["\uFEE1", "\uFEFC", "\uFEB3"]);
  });
  it("draws blocks while fonts load, then loads only the files it needs", async () => {
    const files: string[] = [];
    const fresh = new OpenTypeShaper(new FontStore({ ...nodeFontSource, file: (p, n) => (files.push(n), nodeFontSource.file(p, n)) }));
    expect(fresh.shape("京A", "barlow-condensed", 10, 0).pending).toBe(true);
    const svg = renderDesign(sampleDesign(), { shaper: fresh, assets });
    expect(svg).toContain('opacity="0.25"');
    await fresh.ensure("京A", "barlow-condensed");
    expect(fresh.shape("京A", "barlow-condensed", 10, 0).pending).toBe(false);
    expect(files).toHaveLength(2);
  });
  it("rejects when a font cannot be loaded, and can try again", async () => {
    let online = false;
    const flaky = new OpenTypeShaper(new FontStore({ ...nodeFontSource, file: (p, n) => (online ? nodeFontSource.file(p, n) : Promise.reject(new Error("offline"))) }));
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
