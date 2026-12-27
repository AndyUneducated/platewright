// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { createStore, get, keys, set } from "idb-keyval";
import { beforeEach, describe, expect, it } from "vitest";
import { looksLikeDesign, looksLikeTemplate } from "../../src/model/precheck";
import { templateFromDesign } from "../../src/model/ops";
import type { Layer, TextLayer } from "../../src/model/types";
import { loadLayerFonts } from "../../src/state/fonts";
import { useLibrary } from "../../src/state/library";
import { loadDraft, saveDraft, setDraftAside } from "../../src/storage/db";
import type { TextShaper } from "../../src/text/shaper";
import { readTemplates } from "../../scripts/lib/node";
import { sampleDesign } from "./helpers";

const items = createStore("platewright", "items");

describe("the quick check of stored documents", () => {
  it("accepts what the app writes", () => {
    expect(looksLikeDesign(sampleDesign())).toBe(true);
    expect(looksLikeTemplate(templateFromDesign(sampleDesign(), "Mine"))).toBe(true);
    for (const t of readTemplates()) expect(looksLikeTemplate(t), t.id).toBe(true);
  });
  it("refuses what the renderer or the interface would trip over", () => {
    const damaged = (change: (d: Record<string, unknown> & { layers: Layer[] }) => void) => {
      const d = sampleDesign();
      change(d as never);
      return looksLikeDesign(d);
    };
    expect(damaged(() => {})).toBe(true);
    for (const value of [undefined, null, 5, "x", [], {}]) expect(looksLikeDesign(value)).toBe(false);
    expect(damaged((d) => Object.assign(d, { version: 2 }))).toBe(false);
    expect(damaged((d) => Object.assign(d, { layers: undefined }))).toBe(false);
    expect(damaged((d) => Object.assign(d, { plate: null }))).toBe(false);
    expect(damaged((d) => Object.assign(d, { plate: { width: NaN, height: 5, cornerRadius: 1 } }))).toBe(false);
    expect(damaged((d) => (d.layers[1] = null as never))).toBe(false);
    for (const [i, bad] of [[2, { text: undefined }], [2, { fill: undefined }], [2, { features: "tnum" }], [4, { fill: { type: "linear", angle: 0 } }], [5, { markup: 3 }], [5, { viewBox: null }], [0, { type: "toString" }], [3, { colors: { a: 1 } }]] as const) {
      expect(damaged((d) => Object.assign(d.layers[i]!, bad)), JSON.stringify(bad)).toBe(false);
    }
    const template = templateFromDesign(sampleDesign(), "Mine");
    expect(looksLikeTemplate({ ...template, country: "nowhere" })).toBe(false);
    expect(looksLikeTemplate({ ...template, serial: undefined })).toBe(false);
    const withSerial = (serial: object) => looksLikeTemplate({ ...template, serial: { ...template.serial, ...serial } });
    const mirrored = (mirror: unknown) => withSerial({ segments: [{ layer: "a", pattern: "", sample: "", mirror }] });
    expect(withSerial({ digits: "123", check: "sg" }) && mirrored({ of: "b", numerals: "arab", letters: { A: "ا" }, separator: " ", run: 1 })).toBe(true);
    expect([withSerial({ digits: 1 }), withSerial({ check: "toString" }), mirrored(null), mirrored({}), mirrored({ of: "b", numerals: "x" }), mirrored({ of: "b", letters: { A: 1 } })]).not.toContain(true);
  });
});

describe("damaged storage", () => {
  beforeEach(() => new Promise<void>((resolve) => {
    void items("readwrite", (s) => { s.clear(); s.transaction.oncomplete = () => resolve(); });
  }));
  it("keeps damaged items but leaves them out of the lists", async () => {
    await useLibrary.getState().putDesigns([sampleDesign()]);
    await set("design:broken", { format: "platewright-design" }, items);
    // Passes the quick check and fails the schema.
    await set("design:odd", { ...sampleDesign(), id: "odd", surprise: 1 }, items);
    await set("design:font", { ...sampleDesign(), id: "font", layers: [{ ...sampleDesign().layers[2], font: "gone" }] }, items);
    await set("template:broken", null, items);
    await useLibrary.getState().load();
    expect(useLibrary.getState().designs).toHaveLength(3);
    expect(useLibrary.getState().damaged).toBe(2);
    await useLibrary.getState().verify();
    expect(useLibrary.getState().designs.map((d) => d.id).sort()).toEqual([sampleDesign().id, "font"]);
    expect(useLibrary.getState().designs.find((d) => d.id === "font")?.layers[0]).toMatchObject({ font: "barlow-condensed" });
    expect(useLibrary.getState().damaged).toBe(3);
    expect(await keys(items)).toEqual(expect.arrayContaining(["design:broken", "design:odd", "template:broken"]));
  });
  it("moves a draft aside without losing it", async () => {
    await saveDraft({ design: sampleDesign() });
    await setDraftAside();
    expect(await loadDraft()).toBeUndefined();
    const key = (await keys<string>(items)).find((k) => k.startsWith("damaged-draft:"))!;
    expect(await get(key, items)).toEqual({ design: sampleDesign() });
    await setDraftAside(); // nothing there: nothing to do
    expect(await keys(items)).toHaveLength(1);
  });
});

describe("font failures", () => {
  it("are reported once per font until it loads", async () => {
    const offline = new Set<string>(["rye"]);
    const shaper = { ensure: (_: string, font: string) => (offline.has(font) ? Promise.reject(new Error("offline")) : Promise.resolve()) } as unknown as TextShaper;
    const text = (font: string, visible = true) => ({ ...sampleDesign().layers[2], font, visible }) as TextLayer;
    expect(await loadLayerFonts([text("overpass"), text("rye", false)], shaper)).toBe(false);
    expect(await loadLayerFonts([text("rye")], shaper)).toBe(true);
    expect(await loadLayerFonts([text("rye")], shaper)).toBe(false);
    offline.add("cinzel");
    expect(await loadLayerFonts([text("rye"), text("cinzel")], shaper)).toBe(true);
    offline.delete("rye");
    expect(await loadLayerFonts([text("rye")], shaper)).toBe(false);
    offline.add("rye");
    expect(await loadLayerFonts([text("rye")], shaper)).toBe(true);
  });
});
