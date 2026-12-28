// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { safeFileName } from "../../src/export";
import { ImportError, parseImport } from "../../src/export/import";
import { exportSvg } from "../../src/export/svg";
import { LoadError, loadTwice } from "../../src/load";
import { planMerge } from "../../src/model/collection";
import { clip, MAX_LAYERS, MAX_TEXT, withinLimits } from "../../src/model/limits";
import { localName, numbered, shorten } from "../../src/model/names";
import { parseNumber, readNumber } from "../../src/model/numbers";
import { addLayer, designFromTemplate, duplicateDesign, duplicateLayer, editText, findLayer, moveLayer, removeLayer, resizeLayer, resizePlate, setText, templateFromDesign, updateLayer } from "../../src/model/ops";
import { fitInside, togglePart, TOGGLE_ROLES } from "../../src/model/parts";
import { validateDesign } from "../../src/model/schema";
import type { Design, Layer, TextLayer } from "../../src/model/types";
import { cleanDesign } from "../../src/render/clean";
import { useEditor } from "../../src/state/editor";
import { loadDraft, saveDraft, saveDraftAtOnce } from "../../src/storage/db";
import { useLibrary } from "../../src/state/library";
import { useToasts } from "../../src/state/ui";
import { FontStore } from "../../src/fonts/store";
import { HarfBuzzShaper } from "../../src/text/harfbuzz-shaper";
import { LEGIBLE, textProblems } from "../../src/text/problems";
import { ensureFonts, shapeLayer } from "../../src/text/shaper";
import { assets, nodeFontSource, readTemplates, renderNode, shaper } from "../../scripts/lib/node";
import { sampleDesign } from "./helpers";

const serialOf = (d: Design) => findLayer(d, "serial") as TextLayer;

describe("numbers as people type them", () => {
  it("are read with a point, a comma and full-width characters", () => {
    for (const [text, n] of [["12.5", 12.5], ["12,5", 12.5], [" 7 ", 7], ["-3", -3], ["\u22123", -3], [".5", 0.5], ["5.", 5], ["1e3", 1000], ["１２．５", 12.5], ["+4", 4]] as const) expect(parseNumber(text), text).toBe(n);
    for (const text of ["", " ", "-", "abc", "12abc", "0x10", "Infinity", "NaN", "1e999", "1,234.5", "1 2"]) expect(parseNumber(text), text).toBeNull();
  });
  it("become the nearest allowed one, and say why", () => {
    expect(readNumber("1e9", 10, 2000)).toEqual({ value: 2000, problem: "range", unfinished: false });
    expect(readNumber("-5", 10, 2000)).toEqual({ value: 10, problem: "range", unfinished: false });
    expect(readNumber("5", 10, 2000)).toEqual({ value: 10, problem: "range", unfinished: true });
    expect(readNumber("520", 10, 2000)).toEqual({ value: 520, unfinished: false });
    expect(readNumber("wide", 10, 2000)).toEqual({ value: null, problem: "invalid", unfinished: false });
    for (const text of ["", "-", ".", "-.", "1e"]) expect(readNumber(text, -5, 5), text).toMatchObject({ value: null, unfinished: true });
  });
});

describe("limits while editing", () => {
  it("cut text without breaking a character", () => {
    expect(clip("ABC", 2)).toBe("AB");
    expect(clip("A😀", 2)).toBe("A");
    expect(clip("A😀", 3)).toBe("A😀");
  });
  it("leave an ordinary design alone", () => {
    const d = sampleDesign();
    expect(withinLimits(d)).toBe(d);
    for (const t of readTemplates()) {
      const copy = designFromTemplate(t, t.names.en);
      expect(withinLimits(copy), t.id).toBe(copy);
    }
  });
  it("hold for a text that grows in its second script", () => {
    const serial = { pattern: "", sample: "", hint: { en: "", zh: "" }, segments: [{ layer: "serial", pattern: "", sample: "" }, { layer: "second", pattern: "", sample: "", mirror: { of: "serial", letters: { B: "هـ" }, separator: " " } }] };
    const d = { ...sampleDesign(), layers: [serialOf(sampleDesign()), { ...serialOf(sampleDesign()), id: "second", role: "serial-2" as const }] };
    const edited = editText(d, "serial", "B".repeat(MAX_TEXT), serial);
    expect(validateDesign(edited).ok).toBe(false);
    expect(validateDesign(withinLimits(edited))).toMatchObject({ ok: true });
  });
  it("hold for names", () => {
    const long = "x".repeat(200);
    expect(validateDesign(duplicateDesign({ ...sampleDesign(), name: long }, `${long} copy`))).toMatchObject({ ok: true });
    expect(validateDesign(designFromTemplate(templateFromDesign(sampleDesign(), "y".repeat(300)), "y".repeat(300)))).toMatchObject({ ok: true });
  });
  it("hold after any series of edits, so that no design is taken for damaged later", () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)] as T;
    const far = () => (random() - 0.5) * 30_000;
    const editor = useEditor.getState();
    editor.reset(setText(sampleDesign(), "serial", "AB"));
    for (let i = 0; i < 1500; i++) {
      const design = useEditor.getState().history!.present;
      const layer = pick(design.layers);
      const { plate } = design;
      editor.apply(pick<(d: Design) => Design>([
        (d) => moveLayer(d, layer.id, far(), far()),
        (d) => resizeLayer(d, layer.id, { x: far(), y: far(), width: Math.abs(far()), height: Math.abs(far()) }),
        (d) => resizeLayer(d, layer.id, { x: 0, y: 0, width: 0, height: 0 }),
        (d) => resizePlate(d, { ...plate, width: pick([10, 2000]) }),
        (d) => resizePlate(d, { ...plate, height: pick([10, 2000]) }),
        (d) => (d.layers.length < 40 ? duplicateLayer(d, layer.id).design : removeLayer(d, layer.id)),
        (d) => togglePart(d, pick(TOGGLE_ROLES), random() < 0.5),
        (d) => updateLayer(d, layer.id, layer.type === "text" ? { letterSpacing: 400, arc: -2000, wordSpacing: 300 } : {}),
      ]));
      const result = validateDesign(useEditor.getState().history!.present);
      if (!result.ok) throw new Error(`step ${i}: ${result.error}`);
    }
  });
  it("hold for pictures of an extreme shape", () => {
    const d = sampleDesign();
    const thin: Layer = { id: "thin", type: "svg", visible: true, ...fitInside(d.plate, 1e9, 1), viewBox: [0, 0, 1e9, 1], markup: "" };
    expect(validateDesign(withinLimits(addLayer(d, thin)))).toMatchObject({ ok: true });
  });
  it("refuse one layer too many, with a message", () => {
    const dot = findLayer(sampleDesign(), "dot")!;
    const full = { ...sampleDesign(), layers: Array.from({ length: MAX_LAYERS }, (_, i) => ({ ...dot, id: `l${i}` })) };
    useEditor.getState().reset(full);
    useEditor.getState().apply((d) => addLayer(d, dot));
    expect(useEditor.getState().history!.present).toBe(full);
    expect(useToasts.getState().toasts.at(-1)?.text).toContain("2000 layers");
    useEditor.getState().apply((d) => removeLayer(d, "l0"));
    expect(useEditor.getState().history!.present.layers).toHaveLength(MAX_LAYERS - 1);
  });
});

describe("undo", () => {
  it("survives 500 steps and the ends of the history", () => {
    const editor = useEditor.getState();
    editor.reset(sampleDesign());
    editor.undo();
    editor.redo();
    for (let i = 0; i < 500; i++) editor.apply((d) => setText(d, "serial", String(i)));
    for (let i = 0; i < 600; i++) editor.undo();
    expect(serialOf(useEditor.getState().history!.present).text).toBe("399");
    for (let i = 0; i < 600; i++) editor.redo();
    expect(serialOf(useEditor.getState().history!.present).text).toBe("499");
  });
});

describe("names", () => {
  it("come in the language of the interface", () => {
    expect(localName("Province / 省份", "en")).toBe("Province");
    expect(localName("Province / 省份", "zh")).toBe("省份");
    expect(localName("省份 / Province", "en")).toBe("Province");
    for (const name of ["Front / rear", "A / 省 / B", "Badge", "", " / "]) expect(localName(name, "zh")).toBe(name);
  });
  it("are short in messages", () => {
    expect(shorten("Brazil · Mercosur")).toBe("Brazil · Mercosur");
    expect(shorten("😀".repeat(60))).toBe(`${"😀".repeat(39)}…`);
  });
  it("are told apart by a number", () => {
    expect(numbered(["A", "B", "A", "A"])).toEqual(["A 1", "B", "A 2", "A 3"]);
  });
});

describe("what is wrong with a text", () => {
  const plate = { width: 440, height: 140, cornerRadius: 10 };
  const problems = async (patch: Partial<TextLayer>) => {
    const layer = { ...serialOf(sampleDesign()), ...patch };
    await ensureFonts([layer], shaper);
    return textProblems(layer, plate, shapeLayer(shaper, layer));
  };
  it("is nothing for an ordinary, an empty and a blank one", async () => {
    for (const text of ["AB 12", "", "   ", "A", "京A·12345", "ABC١٢٣", "e\u0301"]) expect(await problems({ text }), text).toEqual({ squeezed: false, cutOff: false, missing: [] });
  });
  it("is too many characters, squeezed or cut off", async () => {
    expect(await problems({ text: "W".repeat(72) })).toMatchObject({ squeezed: true, cutOff: false });
    expect(await problems({ text: "W".repeat(72), fit: "none" })).toMatchObject({ squeezed: false, cutOff: true });
  });
  it("is a character that no font has, named so that it can be recognised", async () => {
    expect((await problems({ text: "A😀B😀" })).missing).toEqual(["😀"]);
    expect((await problems({ text: "A\u0007" })).missing).toEqual(["U+0007"]);
    expect((await problems({ text: "A\uD83D" })).missing).toEqual(["U+D83D"]);
  });
  it("is known as soon as it is clear that no font has a character", async () => {
    // A new store: at first nothing is loaded, not even which characters the fonts have.
    const fresh = new HarfBuzzShaper(new FontStore(nodeFontSource));
    const shape = () => fresh.shape("😀", "barlow-condensed", 60, 0);
    expect(shape()).toMatchObject({ pending: true, missing: [] });
    await fresh.ensure("😀", "barlow-condensed");
    expect(shape()).toMatchObject({ pending: false, missing: ["😀"] });
  });
  it("is nothing on any template", async () => {
    for (const t of readTemplates()) {
      const layers = t.design.layers.filter((l): l is TextLayer => l.type === "text" && l.visible);
      await ensureFonts(layers, shaper);
      for (const l of layers) expect(textProblems(l, t.design.plate, shapeLayer(shaper, l)), `${t.id}/${l.id}`).toEqual({ squeezed: false, cutOff: false, missing: [] });
    }
    expect(LEGIBLE).toBeLessThan(0.69);
  });
});

describe("odd files", () => {
  const codeOf = (text: string) => {
    try {
      parseImport(text);
    } catch (e) {
      return e instanceof ImportError ? e.code : String(e);
    }
    return "no error";
  };
  it("that end too early are called incomplete", async () => {
    await renderNode(sampleDesign());
    const svg = exportSvg(sampleDesign(), { shaper, assets }, true);
    const json = JSON.stringify(sampleDesign());
    expect(codeOf(svg.slice(0, 900))).toBe("incomplete");
    expect(codeOf(json.slice(0, -40))).toBe("incomplete");
    expect(codeOf("{")).toBe("not-recognised");
    expect(codeOf("")).toBe("not-recognised");
    expect(codeOf(svg.replace(/<metadata>.*<\/metadata>/s, ""))).toBe("not-editable");
  });
  it("with an absurd plate or too many layers are refused", () => {
    expect(codeOf(JSON.stringify({ ...sampleDesign(), plate: { width: 1e9, height: 100, cornerRadius: 0 } }))).toBe("invalid");
    const dot = findLayer(sampleDesign(), "dot");
    expect(codeOf(JSON.stringify({ ...sampleDesign(), layers: Array(MAX_LAYERS + 1).fill(dot) }))).toBe("invalid");
  });
  it("whose layers share an id get ids of their own, the same every time", () => {
    const d = sampleDesign();
    const twice = { ...d, layers: [...d.layers, findLayer(d, "serial")!, { ...findLayer(d, "dot")!, id: "serial~2" }] };
    const ids = cleanDesign(twice).layers.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.slice(0, d.layers.length)).toEqual(d.layers.map((l) => l.id));
    expect(cleanDesign(twice)).toEqual(cleanDesign(twice));
    expect(cleanDesign(cleanDesign(twice))).toEqual(cleanDesign(twice));
  });
  it("that hold a design twice bring in the newer one", () => {
    const at = (updatedAt: string, name: string) => ({ ...sampleDesign(), updatedAt, name });
    const incoming = { designs: [at("2026-02-01T00:00:00Z", "old"), at("2026-03-01T00:00:00Z", "new"), at("2026-01-01T00:00:00Z", "oldest")], templates: [] };
    expect(planMerge({ designs: [], templates: [] }, incoming).designs.map((d) => d.name)).toEqual(["new"]);
  });
  it("get a name that keeps whole characters", () => {
    expect(safeFileName(`${"a".repeat(79)}𠮷𠮷`)).toBe(`${"a".repeat(79)}𠮷`);
    expect(safeFileName("😀 / \u202E..")).toBe("plate");
  });
});

describe("downloads", () => {
  it("are tried twice", async () => {
    let calls = 0;
    expect(await loadTwice(() => (++calls === 1 ? Promise.reject(new Error("lost")) : Promise.resolve("ok")), 0)).toBe("ok");
    const load = vi.fn(() => Promise.reject(new Error("gone")));
    await expect(loadTwice(load, 0)).rejects.toThrow(LoadError);
    expect(load).toHaveBeenCalledTimes(2);
  });
});

// Before any other test of storage: an open connection would not ask to be opened.
describe("a browser that stores nothing", () => {
  beforeEach(() => useLibrary.setState({ designs: [], templates: [], memoryOnly: false }));
  it("keeps the collection until the page is closed", async () => {
    const blocked = vi.spyOn(indexedDB, "open").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    try {
      await useLibrary.getState().load();
      expect(useLibrary.getState().memoryOnly).toBe(true);
      await useLibrary.getState().putDesigns([sampleDesign()]);
      expect(useLibrary.getState().designs).toHaveLength(1);
      await useLibrary.getState().removeDesign(sampleDesign().id);
      expect(useLibrary.getState().designs).toHaveLength(0);
      // Storage that works but is full is another matter: the list must not claim what is not there.
      useLibrary.setState({ memoryOnly: false });
      await expect(useLibrary.getState().putDesigns([sampleDesign()])).rejects.toThrow();
      expect(useLibrary.getState().designs).toHaveLength(0);
    } finally {
      blocked.mockRestore();
    }
  });
});

describe("the draft of a page that closes", () => {
  it("is read first, once, and gives way to a later one", async () => {
    const at = (name: string) => ({ design: { ...sampleDesign(), name } });
    await saveDraft(at("stored"));
    saveDraftAtOnce(at("closing"));
    expect(await loadDraft()).toEqual(at("closing"));
    expect(await loadDraft()).toEqual(at("stored"));
    // An older write that ends late does not remove it, its own does.
    const closing = at("closing");
    const older = saveDraft(at("older"));
    saveDraftAtOnce(closing);
    await older;
    expect(localStorage).toHaveLength(1);
    await saveDraft(closing);
    expect(localStorage).toHaveLength(0);
    expect(await loadDraft()).toEqual(closing);
  });
});
