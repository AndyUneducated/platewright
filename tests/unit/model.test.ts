import { describe, expect, it } from "vitest";
import { hitsLayer, layerBox, resizeBox, rotatedBounds } from "../../src/model/geometry";
import { createHistory, HISTORY_LIMIT, push, redo, undo } from "../../src/model/history";
import {
  addLayer, designFromTemplate, duplicateLayer, editText, findLayer, moveLayer, randomSerial, removeLayer, reorderLayer, resizeLayer, resizePlate,
  setRoleVisible, setText, templateFromDesign, updateLayer, wrongCheck,
} from "../../src/model/ops";
import { defaultPart, newShapeElement, newTextElement, TOGGLE_ROLES, togglePart } from "../../src/model/parts";
import { CHECKS } from "../../src/model/check";
import { matchesPattern, mirrorText, NUMERALS, randomText, sampleSerial, segmentsOf } from "../../src/model/serial";
import { validateDesign, validateTemplate } from "../../src/model/schema";
import { makeCollection, planMerge } from "../../src/model/collection";
import templateSchema from "../../src/model/schemas/template.schema.json";
import type { Design, TextLayer } from "../../src/model/types";
import { sampleDesign } from "./helpers";

function frozen(): Design {
  const freeze = (o: unknown): unknown => {
    if (o && typeof o === "object") Object.values(Object.freeze(o)).forEach(freeze);
    return o;
  };
  return freeze(sampleDesign()) as Design;
}
const ids = (d: Design) => d.layers.map((l) => l.id);

describe("editing operations", () => {
  it("never mutate their input", () => {
    const d = frozen();
    expect(() => {
      addLayer(d, newShapeElement(d, "rect"));
      removeLayer(d, "dot");
      moveLayer(d, "dot", 5, 5);
      reorderLayer(d, "dot", 1);
      duplicateLayer(d, "dot");
      resizePlate(d, { width: 400, height: 100, cornerRadius: 4 });
      setText(d, "serial", "X");
      togglePart(d, "legend-top", true);
    }).not.toThrow();
  });

  it("adds, removes, moves and updates", () => {
    const d = sampleDesign();
    const el = newTextElement(d, "HI");
    expect(ids(addLayer(d, el)).at(-1)).toBe(el.id);
    expect(ids(removeLayer(d, "dot"))).not.toContain("dot");
    expect(findLayer(moveLayer(d, "dot", 1.5, -2), "dot")).toMatchObject({ x: 151.5, y: 68 });
    expect(findLayer(setText(d, "serial", "NEW"), "serial")).toMatchObject({ text: "NEW" });
    expect(setText(d, "dot", "NEW")).toBe(d);
  });

  it("removes a property when a patch sets it to undefined, and protects id and type", () => {
    const l = findLayer(updateLayer(sampleDesign(), "dot", { rotation: undefined, id: "x", type: "rect" } as never), "dot");
    expect(l).toBeDefined();
    expect(l).not.toHaveProperty("rotation");
    expect(l?.type).toBe("ellipse");
  });

  it("reorders within bounds", () => {
    const d = sampleDesign();
    expect(ids(reorderLayer(d, "dot", 1))[1]).toBe("dot");
    expect(ids(reorderLayer(d, "dot", 99)).at(-1)).toBe("dot");
    expect(reorderLayer(d, "nope", 1)).toBe(d);
  });

  it("duplicates a part as a free element above the original", () => {
    const { design, id } = duplicateLayer(sampleDesign(), "border");
    const i = ids(design).indexOf(id as string);
    expect(ids(design)[i - 1]).toBe("border");
    expect(design.layers[i]).not.toHaveProperty("role");
  });

  it("resizes text by character height and keeps its tracking in proportion", () => {
    const l = findLayer(resizeLayer(sampleDesign(), "serial", { x: 10, y: 20, width: 90, height: 30 }), "serial");
    expect(l).toMatchObject({ size: 30, width: 90, letterSpacing: 1 });
  });

  it("scales word spacing like letter spacing, and leaves it out when there is none", () => {
    const d = updateLayer(sampleDesign(), "serial", { wordSpacing: -4 });
    expect(validateDesign(d)).toMatchObject({ ok: true });
    expect(findLayer(resizeLayer(d, "serial", { x: 10, y: 20, width: 90, height: 30 }), "serial")).toMatchObject({ letterSpacing: 1, wordSpacing: -2 });
    expect(findLayer(resizePlate(d, { width: 400, height: 300, cornerRadius: 8 }), "serial")).toMatchObject({ letterSpacing: 4, wordSpacing: -8 });
    expect(findLayer(resizePlate(sampleDesign(), { width: 400, height: 300, cornerRadius: 8 }), "serial")).not.toHaveProperty("wordSpacing");
  });

  it("resizes the plate and everything on it, but not the bolts", () => {
    const d = resizePlate(sampleDesign(), { width: 400, height: 200, cornerRadius: 8 });
    expect(findLayer(d, "base")).toMatchObject({ width: 400, height: 200 });
    expect(findLayer(d, "serial")).toMatchObject({ x: 20, y: 40, width: 360, size: 120 });
    expect(findLayer(d, "bolt")).toMatchObject({ width: 8, height: 8, x: 14, y: 14 });
    expect(validateDesign(d)).toMatchObject({ ok: true });
  });

  it("toggles existing parts and creates missing ones", () => {
    const d = sampleDesign();
    expect(findLayer(setRoleVisible(d, "border", false), "border")?.visible).toBe(false);
    expect(togglePart(d, "sticker", false)).toBe(d);
    for (const role of TOGGLE_ROLES) {
      const on = togglePart(d, role, true);
      expect(on.layers.some((l) => l.role === role && l.visible)).toBe(true);
      expect(on.layers[0]?.id).toBe("base");
      expect(validateDesign(on)).toMatchObject({ ok: true });
      expect(togglePart(on, role, false).layers.some((l) => l.role === role && l.visible)).toBe(false);
    }
    expect(defaultPart(d, "base")).toHaveLength(1);
  });

  it("copies a template instead of editing it, and turns a design into a valid template", () => {
    const template = templateFromDesign(sampleDesign(), "Mine");
    expect(validateTemplate(template)).toMatchObject({ ok: true });
    const before = JSON.stringify(template);
    const copy = designFromTemplate(template, "Copy");
    (copy.layers[2] as { text: string }).text = "CHANGED";
    copy.plate.width = 1;
    expect(JSON.stringify(template)).toBe(before);
    expect(copy.templateId).toBe(template.id);
  });
});

describe("geometry", () => {
  const box = { x: 10, y: 10, width: 40, height: 20 };
  it("keeps the opposite corner fixed", () => {
    expect(resizeBox(box, 0, "se", 10, 5, false)).toEqual({ x: 10, y: 10, width: 50, height: 25 });
    const nw = resizeBox(box, 0, "nw", 10, 5, false);
    expect([nw.x + nw.width, nw.y + nw.height]).toEqual([50, 30]);
    expect(resizeBox(box, 0, "e", 1000, 1000, false)).toMatchObject({ height: 20 });
  });
  it("keeps the opposite edge fixed on a rotated layer", () => {
    // Rotated by 90 degrees the "e" handle points down the page.
    const r = resizeBox(box, 90, "e", 0, 10, false);
    expect(r.width).toBeCloseTo(50);
    expect(r.x + r.width / 2).toBeCloseTo(30);
    expect(r.y + r.height / 2).toBeCloseTo(25);
  });
  it("keeps proportions and never collapses", () => {
    const r = resizeBox(box, 0, "se", 40, 0, true);
    expect(r.width / r.height).toBeCloseTo(2);
    expect(resizeBox(box, 0, "se", -500, -500, false).width).toBeGreaterThan(0);
  });
  it("hits filled shapes inside and unfilled ones only near the outline", () => {
    const d = sampleDesign();
    const border = findLayer(d, "border")!;
    expect(hitsLayer(border, { x: 100, y: 50 }, 1)).toBe(false);
    expect(hitsLayer(border, { x: 4, y: 50 }, 1)).toBe(true);
    expect(hitsLayer(findLayer(d, "serial")!, { x: 100, y: 50 }, 1)).toBe(true);
  });
  it("measures rotated layers", () => {
    const l = { ...findLayer(sampleDesign(), "dot")!, rotation: 90 };
    const b = rotatedBounds(l);
    expect(b.width).toBeCloseTo(layerBox(l).height);
  });
});

describe("history", () => {
  it("undoes, redoes and drops the future on a new edit", () => {
    let h = push(push(createHistory(1), 2), 3);
    h = undo(undo(h));
    expect(h.present).toBe(1);
    expect(undo(h)).toBe(h);
    h = redo(h);
    expect(h.present).toBe(2);
    h = push(h, 9);
    expect(redo(h)).toBe(h);
    expect(undo(h).present).toBe(2);
  });
  it("is capped", () => {
    let h = createHistory(0);
    for (let i = 1; i <= HISTORY_LIMIT + 50; i++) h = push(h, i);
    expect(h.past).toHaveLength(HISTORY_LIMIT);
    expect(h.past[0]).toBe(50);
  });
});

describe("serial patterns", () => {
  it("samples what it matches", () => {
    for (const p of ["HL·XXXXX", "LLNN LLL", "LL-NNN-LL", "NNNLLLN", "\\N\\L N", ""]) {
      for (let i = 0; i < 20; i++) expect(matchesPattern(p, sampleSerial(p))).toBe(true);
    }
  });
  it("keeps literals and rejects other shapes", () => {
    expect(sampleSerial("\\N-A")).toBe("N-A");
    expect(matchesPattern("LL-NN", "AB-1C")).toBe(false);
  });
  it("uses the letters a template allows", () => {
    const letters = "АВЕКМНОРСТУХ";
    for (let i = 0; i < 20; i++) expect(sampleSerial("LX", "", Math.random, letters)).toMatch(/^[АВЕКМНОРСТУХ][АВЕКМНОРСТУХ\d]$/);
    expect(matchesPattern("LNN", "Д12", { letters })).toBe(false);
    // The set may also hold letters without capitals.
    expect(matchesPattern("NN L", "12 가")).toBe(false);
    expect(matchesPattern("NN L", "12 가", { letters: "가나다" })).toBe(true);
    expect(randomText({ pattern: "L", sample: "A", letters: "Z" }, "A")).toBe("Z");
    expect(segmentsOf({ pattern: "", sample: "", hint: { en: "", zh: "" }, letters: "AB", segments: [{ layer: "a", pattern: "L", sample: "A" }, { layer: "b", pattern: "L", sample: "C", letters: "C" }] }).map((s) => s.letters)).toEqual(["AB", "C"]);
  });
  it("uses the numerals of the sample", () => {
    expect(sampleSerial("NNNN", "١٢٣٤")).toMatch(/^[٠-٩]{4}$/);
    expect(sampleSerial("NN", "12", () => 0.9999)).toBe("99");
    // X draws its digits from the same numerals as N, and a text with two kinds of digits does not match.
    expect(sampleSerial("XX", "١٢", () => 0.9999, "ب")).toBe("٩٩");
    for (let i = 0; i < 40; i++) {
      const text = sampleSerial("NX", "١٢", Math.random, "ب");
      expect(text).toMatch(/^[٠-٩][ب٠-٩]$/);
      expect(matchesPattern("NX", text, { letters: "ب" })).toBe(true);
    }
    expect(matchesPattern("NN", "1٢")).toBe(false);
    expect(matchesPattern("NX", "١2")).toBe(false);
  });
});

describe("new text properties and serial segments", () => {
  const lettering = { scaleX: 1.2, skew: 10, arc: 6, features: ["tnum"], inline: { asset: "star", width: 10, height: 8, colors: { fill: "#112233" } } };
  const withText = () => {
    const d = sampleDesign();
    Object.assign(findLayer(d, "serial")!, lettering);
    return d;
  };
  it("are accepted by the schema, with limits", () => {
    expect(validateDesign(withText())).toMatchObject({ ok: true });
    for (const bad of [{ scaleX: 0 }, { skew: 80 }, { features: ["no"] }, { inline: { asset: "star" } }, { inline: { asset: "../x", width: 1, height: 1 } }]) {
      const d = withText();
      Object.assign(findLayer(d, "serial")!, bad);
      expect(validateDesign(d).ok, JSON.stringify(bad)).toBe(false);
    }
  });
  it("follow the character height when a layer or the plate is resized", () => {
    expect(findLayer(resizeLayer(withText(), "serial", { x: 0, y: 0, width: 180, height: 30 }), "serial")).toMatchObject({ arc: 3, inline: { width: 5, height: 4 } });
    expect(findLayer(resizePlate(withText(), { width: 400, height: 200, cornerRadius: 8 }), "serial")).toMatchObject({ arc: 12, inline: { width: 20, height: 16 } });
  });
  it("keep the inline symbol in random text unless the user deleted it", () => {
    const format = { pattern: "LL\uFFFCNN", sample: "AB\uFFFC12" };
    expect(randomText(format, "XY\uFFFC99")).toMatch(/^[A-Z]{2}\uFFFC\d{2}$/);
    expect(randomText(format, "XY99")).toMatch(/^[A-Z]{2}\d{2}$/);
    expect(randomText(format, "")).toContain("\uFFFC");
  });
  it("go into a personal template while their layers exist", () => {
    const d = setText(sampleDesign(), "serial", "77");
    const origin = { ...templateFromDesign(d, "A"), serial: { pattern: "L NN", sample: "A 12", hint: { en: "x", zh: "x" }, segments: [{ layer: "gone", pattern: "L", sample: "A" }, { layer: "serial", pattern: "NN", sample: "12" }] } };
    const t = templateFromDesign(d, "B", origin);
    expect(t.serial.segments).toEqual([{ layer: "serial", pattern: "NN", sample: "77" }]);
    expect(validateTemplate(t)).toMatchObject({ ok: true });
  });
});

describe("restricted digits", () => {
  it("are given in Western form and used in the numerals of the sample", () => {
    expect(sampleSerial("NN", "", () => 0, "A", "123")).toBe("11");
    for (let i = 0; i < 40; i++) {
      const text = sampleSerial("NNX", "١٢٣", Math.random, "ب", "123456789");
      expect(text).not.toContain("٠");
      expect(matchesPattern("NNX", text, { letters: "ب", digits: "123456789" })).toBe(true);
    }
    expect(matchesPattern("NN", "١٠", { digits: "123456789" })).toBe(false);
    expect(matchesPattern("NN", "10", { digits: "123456789" })).toBe(false);
  });
});

describe("mirrored segments", () => {
  const names = { en: "x", zh: "x" };
  const letters = { T: "ط", N: "ن", J: "ح", H: "هـ" };
  const serial = {
    pattern: "NNNN LLL", sample: "7653 TNJ", hint: names, letters: "TNJH",
    segments: [
      { layer: "serial", pattern: "NNNN", sample: "7653" },
      { layer: "letters", pattern: "LLL", sample: "TNJ" },
      { layer: "digits-ar", pattern: "", sample: "٧٦٥٣", mirror: { of: "serial", numerals: "arab" as const } },
      { layer: "letters-ar", pattern: "", sample: "ح ن ط", mirror: { of: "letters", letters, reverse: true, separator: " " } },
    ],
  };
  const design = () => {
    const d = sampleDesign();
    const main = findLayer(d, "serial") as TextLayer;
    return { ...d, layers: [{ ...main, text: "7653" }, ...serial.segments.slice(1).map((s) => ({ ...main, id: s.layer, role: "serial-2" as const, text: s.sample }))] };
  };
  const texts = (d: Design) => d.layers.map((l) => (l as TextLayer).text);

  it("write digits, letters and the order of another script", () => {
    expect(mirrorText({ of: "a", numerals: "arab" }, "7653")).toBe("٧٦٥٣");
    expect(mirrorText({ of: "a", numerals: "arabext" }, "٤56")).toBe("۴۵۶");
    expect(mirrorText({ of: "a", numerals: "latn" }, "٧٦")).toBe("76");
    expect(mirrorText({ of: "a" }, "76 A")).toBe("76 A");
    expect(mirrorText({ of: "a", letters, reverse: true, separator: " " }, "t N\uFFFCJ")).toBe("ح ن ط");
    expect(mirrorText({ of: "a", letters }, "TQ")).toBe("طQ");
    expect(mirrorText({ of: "a", letters }, "")).toBe("");
  });
  it("read whole codes, keep numbers together and pick one run", () => {
    expect(mirrorText({ of: "a", numerals: "arab", letters: { K: "ك", KH: "خ" }, reverse: true, separator: " " }, "17KH")).toBe("خ ١٧");
    const run = (n: number) => mirrorText({ of: "a", numerals: "arab", letters: { D: "ج" }, run: n }, "234D56");
    expect([1, 2, 3, 4].map(run)).toEqual(["٢٣٤", "ج", "٥٦", ""]);
  });
  it("follow the text they repeat, but not the other way round", () => {
    const typed = editText(design(), "letters", "HJ", serial);
    expect(texts(typed)).toEqual(["7653", "HJ", "٧٦٥٣", "ح هـ"]);
    expect(texts(editText(typed, "letters-ar", "ن", serial))).toEqual(["7653", "HJ", "٧٦٥٣", "ن"]);
    expect(texts(editText(typed, "serial", "12"))).toEqual(["12", "HJ", "٧٦٥٣", "ح هـ"]);
  });
  it("are derived from the random text", () => {
    for (let i = 0; i < 20; i++) {
      const [digits, latin, digitsAr, lettersAr] = texts(randomSerial(design(), serial)) as [string, string, string, string];
      expect(matchesPattern("NNNN", digits)).toBe(true);
      expect(digitsAr).toBe(mirrorText({ of: "", numerals: "arab" }, digits));
      expect(lettersAr).toBe([...latin].reverse().map((c) => letters[c as keyof typeof letters]).join(" "));
    }
  });
  it("survive in a personal template while their source does", () => {
    const origin = { ...templateFromDesign(design(), "A"), serial };
    const kept = templateFromDesign(design(), "B", origin);
    expect(kept.serial).toMatchObject({ sample: "7653 TNJ", segments: serial.segments });
    expect(validateTemplate(kept)).toMatchObject({ ok: true });
    const cut = templateFromDesign(removeLayer(design(), "letters"), "C", origin);
    expect(cut.serial.segments!.at(-1)).toEqual({ layer: "letters-ar", pattern: "", sample: "ح ن ط" });
    expect(cut.serial.segments![1]).toHaveProperty("mirror");
  });
});

describe("check letters", () => {
  const serial = { pattern: "SLL NNNN L", sample: "SNB 4827 D", letters: "BCD", check: "sg" as const, hint: { en: "x", zh: "x" } };
  const withText = (text: string) => setText(sampleDesign(), "serial", text);

  it("follow the Singapore rule", () => {
    // SBS 9889 U is the worked example of Wikipedia; the others are named on photographs of real plates in Wikimedia Commons.
    const plates = "SBS9889U EP369T EF5841R SJG5465D SFB169R SDX7H SCN5069K SCF6045P SDN7484U SBS6216G SDD6781X SHC7009U SBW6120C SFT8515C GBF307K YN1219K SLR5791E SLU5037J SNB9538E";
    for (const plate of plates.split(" ")) expect(CHECKS.sg(plate), plate).toBe(plate.at(-1));
    // One prefix letter counts as the second one: 5 x 4 + 1 x 2 = 22, remainder 3. Short numbers are padded.
    expect(CHECKS.sg("E1A")).toBe("X");
    expect(CHECKS.sg("SBS9889A")).toBe("U");
    for (const other of ["", "SBS", "SBS9889", "ABCD1234A", "SBS12345A", "S B1A"]) expect(CHECKS.sg(other), other).toBeNull();
  });
  it("are reported only when they are wrong", () => {
    expect(wrongCheck(withText("SBS 9889 U"), serial)).toBeNull();
    expect(wrongCheck(withText("sbs 9889 u"), serial)).toBeNull();
    expect(wrongCheck(withText("SBS 9889 A"), serial)).toBe("U");
    expect(wrongCheck(withText("HELLO"), serial)).toBeNull();
    expect(wrongCheck(withText("SBS 9889 A"), { ...serial, check: undefined })).toBeNull();
  });
  it("are right in random texts, also outside the template's letters and across layers", () => {
    for (let i = 0; i < 50; i++) {
      const d = randomSerial(withText("SNB 4827 D"), serial);
      const { text } = findLayer(d, "serial") as TextLayer;
      expect(wrongCheck(d, serial)).toBeNull();
      expect(text).toMatch(/^S[BCD]{2} \d{4} [A-Z]$/);
      expect(matchesPattern(serial.pattern, text, serial)).toBe(true);
    }
    const split = { ...serial, segments: [{ layer: "prefix", pattern: "SLL", sample: "SNB" }, { layer: "serial", pattern: "NNNN L", sample: "4827 D" }] };
    const main = findLayer(sampleDesign(), "serial") as TextLayer;
    const two = { ...sampleDesign(), layers: [{ ...main, id: "prefix", role: "serial-2" as const, text: "SNB" }, { ...main, text: "4827 D" }] };
    expect(wrongCheck(two, split)).toBeNull();
    expect(wrongCheck(editText(two, "prefix", "SNC", split), split)).not.toBeNull();
    for (let i = 0; i < 20; i++) expect(wrongCheck(randomSerial(two, split), split)).toBeNull();
    expect(segmentsOf(split).map((s) => s.check)).toEqual([undefined, "sg"]);
  });
  it("and numeral systems are the ones the schema knows", () => {
    const { check, segments } = templateSchema.properties.serial.properties;
    expect(check.enum).toEqual(Object.keys(CHECKS));
    expect(segments.items.properties.mirror.properties.numerals.enum).toEqual(Object.keys(NUMERALS));
  });
});

describe("merging a collection", () => {
  const at = (id: string, updatedAt: string) => ({ ...sampleDesign(), id, updatedAt });
  it("asks only about items that are newer here", () => {
    const local = { designs: [at("same", "2026-01-01T00:00:00Z"), at("old", "2026-01-01T00:00:00Z"), at("new", "2026-03-01T00:00:00Z")], templates: [] };
    const incoming = { designs: [at("same", "2026-01-01T00:00:00Z"), at("old", "2026-02-01T00:00:00Z"), at("new", "2026-02-01T00:00:00Z"), at("extra", "2026-02-01T00:00:00Z")], templates: [] };
    const plan = planMerge(local, incoming);
    expect(plan.designs.map((d) => d.id)).toEqual(["old", "extra"]);
    expect(plan.conflictingDesigns.map((d) => d.id)).toEqual(["new"]);
  });
  it("asks about templates that differ", () => {
    const t = templateFromDesign(sampleDesign(), "A");
    const plan = planMerge({ designs: [], templates: [t] }, { designs: [], templates: [{ ...t, names: { en: "B", zh: "B" } }, { ...t, id: "my-other" }] });
    expect(plan.conflictingTemplates).toHaveLength(1);
    expect(plan.templates.map((x) => x.id)).toEqual(["my-other"]);
    expect(makeCollection([], [t]).format).toBe("platewright-collection");
  });
});
