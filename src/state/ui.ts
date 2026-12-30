/** Small pieces of interface state: panels, export settings, dialogs and messages. */

import { create } from "zustand";
import type { ExportSettings } from "../export";
import type { SetsBy } from "../templates/catalogue";
import type { Place } from "../templates/library";

export type PhoneTab = "templates" | "text" | "style" | "parts" | "export";

export interface CatalogueState {
  /** Address of the node shown last. Null when the editor's list has been set to another place since. */
  node: string | null;
  /** Addresses of the open branches of the tree. */
  branches: string[];
  /** Ids of the open shelves, by the address of the node they are on. */
  shelves: Record<string, string[]>;
  setsBy: SetsBy;
  /** How far the page of each node is scrolled, and the tree. */
  scroll: Record<string, number>;
}

interface UiState {
  tab: PhoneTab;
  setTab(tab: PhoneTab): void;
  /** Where the list beside the editor looks. The Templates page sets it too, and starts from it. Until the page is closed. */
  place: Place;
  setPlace(place: Place): void;
  /** The Templates page, until the page is closed. */
  catalogue: CatalogueState;
  setCatalogue(patch: Partial<CatalogueState>): void;
  /** Set when the draft or the first plate has been opened, or could not be. */
  started: boolean;
  exportSettings: ExportSettings;
  /** Name of the template that is being loaded. */
  opening: string | null;
  setExport(patch: Partial<ExportSettings>): void;
}

export const useUi = create<UiState>()((set) => ({
  tab: "templates",
  setTab: (tab) => set({ tab }),
  opening: null,
  place: { group: "all", country: "all", subdivision: "all" },
  setPlace: (place) => set((s) => ({ place, catalogue: { ...s.catalogue, node: null } })),
  catalogue: { node: null, branches: [], shelves: {}, setsBy: "format", scroll: {} },
  setCatalogue: (patch) => set((s) => ({ catalogue: { ...s.catalogue, ...patch } })),
  started: false,
  exportSettings: { format: "svg", dpi: 300, transparent: true, editable: true },
  setExport: (patch) => set((s) => ({ exportSettings: { ...s.exportSettings, ...patch } })),
}));

export interface Toast {
  id: number;
  text: string;
  kind: "info" | "error";
  action?: { label: string; run: () => void };
  /** Stays until it is dismissed: the app cannot go on without the action. */
  stay?: boolean;
}

export const useToasts = create<{ toasts: Toast[] }>()(() => ({ toasts: [] }));
let nextToast = 1;

export function dismissToast(id: number) {
  useToasts.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
}

export function toast(text: string, options: Partial<Pick<Toast, "kind" | "action" | "stay">> = {}) {
  const id = nextToast++;
  const entry: Toast = { id, text, kind: options.kind ?? "info", ...(options.action ? { action: options.action } : {}), ...(options.stay ? { stay: true } : {}) };
  // The same message twice in a row would only stack up.
  useToasts.setState((s) => ({ toasts: [...s.toasts.filter((t) => t.text !== text), entry].slice(-3) }));
  if (!entry.stay) setTimeout(() => dismissToast(id), entry.kind === "error" || entry.action ? 7000 : 3500);
}

export interface DialogRequest {
  title: string;
  message?: string;
  /** Present for a text prompt. */
  input?: string;
  confirmLabel: string;
  /** Present for a choice of two ways to go on. Such a dialog starts on the first, and a click outside cancels it. */
  otherLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  resolve(answer: DialogAnswer): void;
}

/** Null when cancelled. `value` is the text of a prompt. */
type DialogAnswer = { button: "confirm" | "other"; value: string } | null;

export const useDialog = create<{ request: DialogRequest | null }>()(() => ({ request: null }));

type DialogOptions = Omit<DialogRequest, "resolve">;

function ask(options: DialogOptions): Promise<DialogAnswer> {
  useDialog.getState().request?.resolve(null);
  return new Promise((resolve) => {
    useDialog.setState({
      request: {
        ...options,
        resolve(answer) {
          useDialog.setState({ request: null });
          resolve(answer);
        },
      },
    });
  });
}

export const confirmDialog = async (options: Omit<DialogOptions, "input" | "otherLabel">) => (await ask(options)) !== null;
export const promptDialog = async (options: Omit<DialogOptions, "otherLabel"> & { input: string }) => (await ask(options))?.value.trim() || null;
export const chooseDialog = async (options: Omit<DialogOptions, "input"> & { otherLabel: string }) => (await ask(options))?.button ?? null;
