/** The design being edited, its undo history and the selection. */

import { create } from "zustand";
import { createHistory, push, redo, undo, type History } from "../model/history";
import { MAX_LAYERS, withinLimits } from "../model/limits";
import { touch } from "../model/ops";
import type { Design } from "../model/types";
import { t } from "../i18n";
import { toast } from "./ui";

/** Edits with the same key within this time become one undo step, for example typing a word. */
const COALESCE_MS = 900;

interface EditorState {
  history: History<Design> | null;
  /** A drag in progress: shown on the canvas, recorded only when it ends. */
  preview: Design | null;
  selectedId: string | null;
  lastEdit: { key: string; at: number } | null;
  /** Replaces the design as an undoable step, so choosing a template by accident loses nothing. */
  open(design: Design): void;
  /** Starts over with a fresh history. */
  reset(design: Design): void;
  apply(edit: (design: Design) => Design, coalesceKey?: string): void;
  setPreview(design: Design | null): void;
  commitPreview(): void;
  select(id: string | null): void;
  undo(): void;
  redo(): void;
}

const keepSelection = (id: string | null, design: Design) => (design.layers.some((l) => l.id === id) ? id : null);

export const useEditor = create<EditorState>()((set, get) => ({
  history: null,
  preview: null,
  selectedId: null,
  lastEdit: null,
  open(design) {
    const { history } = get();
    set({ history: history ? push(history, design) : createHistory(design), preview: null, selectedId: null, lastEdit: null });
  },
  reset(design) {
    set({ history: createHistory(design), preview: null, selectedId: null, lastEdit: null });
  },
  apply(edit, coalesceKey) {
    const { history, lastEdit, selectedId } = get();
    if (!history) return;
    const edited = edit(history.present);
    if (edited === history.present) return;
    if (edited.layers.length > MAX_LAYERS && edited.layers.length > history.present.layers.length) {
      toast(t("own.tooMany", { limit: MAX_LAYERS }), { kind: "error" });
      return;
    }
    const design = touch(withinLimits(edited));
    const now = Date.now();
    const merge = coalesceKey !== undefined && lastEdit?.key === coalesceKey && now - lastEdit.at < COALESCE_MS;
    set({
      history: merge ? { ...history, present: design, future: [] } : push(history, design),
      preview: null,
      selectedId: keepSelection(selectedId, design),
      lastEdit: coalesceKey === undefined ? null : { key: coalesceKey, at: now },
    });
  },
  setPreview: (preview) => set({ preview: preview && withinLimits(preview) }),
  commitPreview() {
    const { history, preview } = get();
    if (!history || !preview) return;
    set({ history: push(history, touch(preview)), preview: null, lastEdit: null });
  },
  select: (selectedId) => set({ selectedId, lastEdit: null }),
  undo() {
    const { history, selectedId } = get();
    if (!history) return;
    const next = undo(history);
    set({ history: next, preview: null, lastEdit: null, selectedId: keepSelection(selectedId, next.present) });
  },
  redo() {
    const { history, selectedId } = get();
    if (!history) return;
    const next = redo(history);
    set({ history: next, preview: null, lastEdit: null, selectedId: keepSelection(selectedId, next.present) });
  },
}));

/** What the canvas shows: the drag in progress, or the current design. */
export const useDesign = () => useEditor((s) => s.preview ?? s.history?.present ?? null);
