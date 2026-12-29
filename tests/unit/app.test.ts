// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { en } from "../../src/i18n/en";
import { zh } from "../../src/i18n/zh";
import { translate } from "../../src/i18n";
import { ROLES } from "../../src/model/types";
import { moveLayer, setText, templateFromDesign } from "../../src/model/ops";
import { useEditor } from "../../src/state/editor";
import { useLibrary } from "../../src/state/library";
import { useSettings } from "../../src/state/settings";
import { loadDraft, saveDraft, saveSettings } from "../../src/storage/db";
import { sampleDesign } from "./helpers";

describe("translations", () => {
  it("have the same keys and the same placeholders", () => {
    expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort());
    const holes = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      expect(holes(zh[key]), key).toEqual(holes(en[key]));
      expect(zh[key].trim(), key).not.toBe("");
    }
  });
  it("cover every role", () => {
    for (const role of ROLES) expect(en).toHaveProperty([`role.${role}`]);
    expect(translate("zh", "canvas.width", { n: 5 })).toBe("5 mm");
  });
});

describe("editor state", () => {
  const editor = () => useEditor.getState();
  const present = () => editor().history!.present;
  beforeEach(() => editor().reset(sampleDesign()));

  it("joins quick edits of the same kind into one undo step", () => {
    vi.useFakeTimers();
    for (const text of ["A", "AB", "ABC"]) editor().apply((d) => setText(d, "serial", text), "serial:text");
    vi.advanceTimersByTime(2000);
    editor().apply((d) => setText(d, "serial", "ABCD"), "serial:text");
    vi.useRealTimers();
    editor().undo();
    expect(present().layers[2]).toMatchObject({ text: "ABC" });
    editor().undo();
    expect(present()).toEqual(sampleDesign());
  });
  it("records a drag once and can cancel it", () => {
    editor().setPreview(moveLayer(present(), "dot", 1, 0));
    editor().setPreview(null);
    editor().commitPreview();
    expect(editor().history!.past).toHaveLength(0);
    editor().setPreview(moveLayer(present(), "dot", 5, 0));
    editor().commitPreview();
    expect(editor().history!.past).toHaveLength(1);
    expect(present().layers[4]!.x).toBe(155);
  });
  it("opening another design can be undone, and the selection follows", () => {
    editor().select("dot");
    editor().open({ ...sampleDesign(), id: "other", layers: [] });
    expect(editor().selectedId).toBeNull();
    editor().undo();
    expect(present().id).toBe(sampleDesign().id);
  });
});

describe("storage", () => {
  it("keeps designs, templates, settings and the draft", async () => {
    const lib = useLibrary.getState();
    await lib.putDesigns([sampleDesign(), { ...sampleDesign(), id: "b", updatedAt: "2026-05-01T00:00:00.000Z" }]);
    await lib.putTemplates([templateFromDesign(sampleDesign(), "Mine")]);
    await saveDraft({ design: sampleDesign() });
    useLibrary.setState({ designs: [], templates: [] });
    await useLibrary.getState().load();
    expect(useLibrary.getState().designs.map((d) => d.id)).toEqual(["b", sampleDesign().id]);
    expect(useLibrary.getState().templates).toHaveLength(1);
    expect(await loadDraft()).toEqual({ design: sampleDesign() });
    await useLibrary.getState().removeDesign("b");
    await useLibrary.getState().load();
    expect(useLibrary.getState().designs).toHaveLength(1);
  });
  it("follows the system on the first visit and remembers a choice", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    vi.spyOn(navigator, "languages", "get").mockReturnValue(["zh-CN"]);
    await useSettings.getState().load();
    expect(useSettings.getState()).toMatchObject({ theme: "night", language: "zh" });
    useSettings.getState().setTheme("cream");
    useSettings.getState().setLanguage("en");
    await new Promise((r) => setTimeout(r, 50));
    useSettings.setState({ theme: "white", language: "zh" });
    await useSettings.getState().load();
    expect(useSettings.getState()).toMatchObject({ theme: "cream", language: "en" });
  });
  it("remembers collapsed sections, and ignores nonsense in their place", async () => {
    const { setCollapsed, load } = useSettings.getState();
    setCollapsed("plate", true);
    setCollapsed("parts", true);
    setCollapsed("plate", true);
    setCollapsed("parts", false);
    await new Promise((r) => setTimeout(r, 50));
    useSettings.setState({ collapsed: [] });
    await load();
    expect(useSettings.getState().collapsed).toEqual(["plate"]);
    for (const [stored, read] of [["plate", []], [[1, "own", null], ["own"]], [undefined, []]] as const) {
      await saveSettings({ theme: "cream", collapsed: stored as unknown as string[] });
      await load();
      expect(useSettings.getState().collapsed).toEqual(read);
    }
  });
});
