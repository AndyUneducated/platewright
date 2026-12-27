// @vitest-environment jsdom
import { Resvg } from "@resvg/resvg-js";
import { describe, expect, it } from "vitest";
import { safeFileName } from "../../src/export";
import { ImportError, parseImport } from "../../src/export/import";
import { largestDpi, pixelSize, pngChunks, withPixelSize, withResolution } from "../../src/export/png";
import { exportSvg, extractDesignJson, PW_NAMESPACE } from "../../src/export/svg";
import { makeCollection } from "../../src/model/collection";
import { templateFromDesign } from "../../src/model/ops";
import { validateDesign } from "../../src/model/schema";
import { cleanMarkup } from "../../src/render/sanitize";
import { ensureFonts } from "../../src/text/shaper";
import { assets, renderNode, shaper } from "../../scripts/lib/node";
import { sampleDesign } from "./helpers";

const options = { shaper, assets };
async function editable() {
  const design = sampleDesign();
  await ensureFonts(design.layers, shaper);
  return exportSvg(design, options, true);
}
const errorOf = (text: string): string => {
  try {
    parseImport(text);
  } catch (e) {
    return e instanceof ImportError ? e.code : String(e);
  }
  return "no error";
};

describe("editable SVG", () => {
  it("is well-formed XML with the design in a namespaced element", async () => {
    const doc = new DOMParser().parseFromString(await editable(), "image/svg+xml");
    expect(doc.querySelector("parsererror")).toBeNull();
    const el = doc.getElementsByTagNameNS(PW_NAMESPACE, "design")[0];
    expect(JSON.parse(el?.textContent ?? "")).toEqual(sampleDesign());
    expect(doc.documentElement.getAttribute("height")).toBe("100mm");
  });
  it("round-trips to an identical design", async () => {
    const back = parseImport(await editable());
    expect(back).toEqual({ kind: "design", design: sampleDesign() });
  });
  it("survives an editor that rewrites CDATA as escaped text", async () => {
    const text = (await editable()).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/, (_, json: string) => json.replace(/&/g, "&amp;").replace(/"/g, "&quot;"));
    expect(parseImport(text)).toEqual({ kind: "design", design: sampleDesign() });
  });
  it("leaves the metadata out when asked", async () => {
    const design = sampleDesign();
    await ensureFonts(design.layers, shaper);
    const plain = exportSvg(design, options, false);
    expect(extractDesignJson(plain)).toBeNull();
    expect(errorOf(plain)).toBe("not-editable");
  });
});

describe("import", () => {
  it("explains what is wrong", () => {
    expect(errorOf("hello")).toBe("not-recognised");
    expect(errorOf("[]")).toBe("not-recognised");
    expect(errorOf("null")).toBe("not-recognised");
    expect(errorOf('{"format":"platewright-other","version":1}')).toBe("not-recognised");
    expect(errorOf('{"format":"platewright-design","version":2}')).toBe("newer-version");
    expect(errorOf('{"format":"platewright-design","version":1}')).toBe("invalid");
  });
  it("rejects values outside the schema", () => {
    const bad = (change: (d: ReturnType<typeof sampleDesign>) => void) => {
      const d = sampleDesign();
      change(d);
      return validateDesign(d).ok;
    };
    expect(bad(() => {})).toBe(true);
    expect(bad((d) => Object.assign(d.layers[0]!, { fill: "red" }))).toBe(false);
    expect(bad((d) => Object.assign(d.layers[6]!, { href: "https://example.com/a.png" }))).toBe(false);
    expect(bad((d) => Object.assign(d.layers[6]!, { href: "data:image/svg+xml;base64,AAAA" }))).toBe(false);
    expect(bad((d) => Object.assign(d.layers[0]!, { surprise: 1 }))).toBe(false);
    expect(bad((d) => Object.assign(d.layers[0]!, { type: "video" }))).toBe(false);
    expect(bad((d) => Object.assign(d.plate, { width: -5 }))).toBe(false);
  });
  it("sanitises artwork and replaces unknown fonts", () => {
    const d = sampleDesign();
    Object.assign(d.layers[5]!, { markup: '<script>alert(1)</script><rect width="1" height="1" onclick="x()"/>' });
    Object.assign(d.layers[2]!, { font: "gone" });
    const back = parseImport(JSON.stringify(d));
    if (back.kind !== "design") throw new Error("expected a design");
    expect(back.design.layers[5]).toMatchObject({ markup: '<rect width="1" height="1"/>' });
    expect(back.design.layers[2]).toMatchObject({ font: "barlow-condensed" });
  });
  it("reads a collection backup back unchanged", () => {
    const c = makeCollection([sampleDesign()], [templateFromDesign(sampleDesign(), "Mine")]);
    expect(parseImport(JSON.stringify(c))).toEqual({ kind: "collection", collection: c });
  });
  it("does not change markup that is already clean", () => {
    const art = sampleDesign().layers[5]!;
    if (art.type === "svg") expect(cleanMarkup(art.markup)).toBe(art.markup);
  });
});

describe("PNG", () => {
  it("has the physical pixel size", () => {
    expect(pixelSize(520, 110, 300)).toEqual({ width: 6142, height: 1299 });
    expect(pixelSize(25.4, 50.8, 150)).toEqual({ width: 150, height: 300 });
  });
  it("suggests the highest lower resolution that fits", () => {
    const below = (area: number) => (w: number, h: number) => w * h <= area;
    const best = (dpi: number, area: number) => largestDpi(520, 110, dpi, [150, 300, 600], below(area));
    expect(best(600, 16.7e6)).toBe(300);
    expect(best(600, 3e6)).toBe(150);
    expect(best(300, 16.7e6)).toBe(150); // never the one that has just failed
    expect(best(600, 1e6)).toBeNull();
    expect(best(150, 1e9)).toBeNull();
  });
  it("puts the pixel size on the root element, whatever is there already", async () => {
    const root = (svg: string) => new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
    for (const svg of [await renderNode(sampleDesign()), await renderNode(sampleDesign(), { physicalSize: true }), exportSvg(sampleDesign(), options, true).trim()]) {
      const el = root(withPixelSize(svg, 640, 320));
      expect(el.nodeName).toBe("svg");
      expect(["width", "height", "preserveAspectRatio", "viewBox"].map((a) => el.getAttribute(a))).toEqual(["640", "320", "none", "0 0 200 100"]);
    }
    expect(withPixelSize(`<svg width='5' data-width="7" height="1mm"><rect width="3"/></svg>`, 1, 2)).toBe('<svg width="1" height="2" preserveAspectRatio="none" data-width="7"><rect width="3"/></svg>');
  });
  it("carries exactly one correct pHYs chunk and stays readable", async () => {
    const raw = new Resvg(await renderNode(sampleDesign())).render().asPng();
    const png = withResolution(withResolution(new Uint8Array(raw), 72), 300);
    const chunks = [...pngChunks(png)];
    expect(chunks.map((c) => c.type).slice(0, 2)).toEqual(["IHDR", "pHYs"]);
    const phys = chunks.filter((c) => c.type === "pHYs");
    expect(phys).toHaveLength(1);
    const view = new DataView(phys[0]!.data.buffer, phys[0]!.data.byteOffset);
    expect([view.getUint32(0), view.getUint32(4), view.getUint8(8)]).toEqual([11811, 11811, 1]);
    // A decoder that checks CRCs accepts the file.
    const href = `data:image/png;base64,${Buffer.from(png).toString("base64")}`;
    const again = new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="10" height="5"><image href="${href}" width="10" height="5"/></svg>`).render();
    expect([...again.pixels].some((v) => v > 0)).toBe(true);
  });
});

describe("file names", () => {
  it("are safe on every system and keep other scripts", () => {
    expect(safeFileName('China · "A/B": 京?')).toBe("China A B 京");
    expect(safeFileName("../..")).toBe("plate");
    expect(safeFileName("")).toBe("plate");
  });
});
