import { describe, expect, it } from "vitest";
import { hitsLayer, layerBox, resizeBox, rotatedBounds } from "../../src/model/geometry";
import { createHistory, HISTORY_LIMIT, push, redo, undo } from "../../src/model/history";
import {
  addLayer, designFromTemplate, duplicateLayer, findLayer, moveLayer, removeLayer, reorderLayer, resizeLayer, resizePlate,
  setRoleVisible, setText, templateFromDesign, updateLayer,
} from "../../src/model/ops";
import { defaultPart, newShapeElement, newTextElement, TOGGLE_ROLES, togglePart } from "../../src/model/parts";
import { matchesPattern, sampleSerial } from "../../src/model/serial";
import { validateDesign, validateTemplate } from "../../src/model/schema";
import { makeCollection, planMerge } from "../../src/model/collection";
import type { Design } from "../../src/model/types";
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
  it("uses the numerals of the sample", () => {
    expect(sampleSerial("NNNN", "١٢٣٤")).toMatch(/^[٠-٩]{4}$/);
    expect(sampleSerial("NN", "12", () => 0.9999)).toBe("99");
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
