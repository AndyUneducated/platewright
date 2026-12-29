// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { hasUnsavedChanges, isSaved } from "../../src/model/changes";
import { copyDesign, designFromTemplate, setText } from "../../src/model/ops";
import type { Design } from "../../src/model/types";
import { useEditor } from "../../src/state/editor";
import { sampleDesign, sampleTemplate } from "./helpers";

const editor = () => useEditor.getState();
const present = () => editor().history!.present;
const type = (text: string) => {
  vi.advanceTimersByTime(1000); // each edit is an undo step of its own
  editor().apply((d) => setText(d, "serial", text), "serial:text");
};
const fresh = () => designFromTemplate(sampleTemplate(), "House");

describe("unsaved changes", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    editor().reset(fresh());
    return () => vi.useRealTimers();
  });

  it("a template that was only opened has none, although it is not in the collection", () => {
    expect(isSaved(present(), [])).toBe(false);
    expect(hasUnsavedChanges(present(), [])).toBe(false);
  });
  it("an edit makes some, and undoing it takes them away", () => {
    type("A");
    type("AB");
    expect(hasUnsavedChanges(present(), [])).toBe(true);
    editor().undo();
    expect(hasUnsavedChanges(present(), [])).toBe(true);
    editor().undo();
    expect(hasUnsavedChanges(present(), [])).toBe(false);
    editor().redo();
    expect(hasUnsavedChanges(present(), [])).toBe(true);
  });
  it("after a save it is the saved state that counts", () => {
    type("A");
    const collection = [present()];
    expect(isSaved(present(), collection)).toBe(true);
    expect(hasUnsavedChanges(present(), collection)).toBe(false);
    type("AB");
    expect(hasUnsavedChanges(present(), collection)).toBe(true);
    editor().undo();
    expect(hasUnsavedChanges(present(), collection)).toBe(false);
    editor().undo(); // before the save: not what the collection has
    expect(hasUnsavedChanges(present(), collection)).toBe(true);
  });
  it("holds for each design when undo leads from one to another", () => {
    type("A");
    const other = copyDesign(sampleDesign());
    editor().open(other);
    expect(hasUnsavedChanges(present(), [other])).toBe(false);
    editor().undo();
    expect(hasUnsavedChanges(present(), [other])).toBe(true);
  });
  it("a plate made from one of the collection has none until it is edited, whatever happens to that one", () => {
    type("A");
    const stored = present();
    editor().open(copyDesign(stored));
    expect(present()).toMatchObject({ name: stored.name, layers: stored.layers });
    expect(present().id).not.toBe(stored.id);
    expect([isSaved(present(), [stored]), hasUnsavedChanges(present(), [stored])]).toEqual([false, false]);
    type("AB");
    expect(hasUnsavedChanges(present(), [stored])).toBe(true);
    expect(hasUnsavedChanges(present(), [stored, present()])).toBe(false);
  });
  it("survives storage, where only the design itself is kept", () => {
    const reload = (d: Design) => JSON.parse(JSON.stringify(d)) as Design;
    expect(hasUnsavedChanges(reload(present()), [])).toBe(false);
    type("A");
    const collection = [reload(present())];
    expect(hasUnsavedChanges(reload(present()), [])).toBe(true);
    expect(hasUnsavedChanges(reload(present()), collection)).toBe(false);
  });
  it("a changed design that was deleted from the collection has some again", () => {
    type("A");
    expect(hasUnsavedChanges(present(), [])).toBe(true);
  });
});
