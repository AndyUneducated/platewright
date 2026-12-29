/** Small pieces of interface state: panels, export settings, dialogs and messages. */

import { create } from "zustand";
import type { ExportSettings } from "../export";
import type { Place } from "../templates/library";

export type PhoneTab = "templates" | "text" | "style" | "parts" | "export";

interface UiState {
  tab: PhoneTab;
  setTab(tab: PhoneTab): void;
  /** Where the template lists look. Both lists share it, until the page is closed. */
  place: Place;
  setPlace(place: Place): void;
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
  setPlace: (place) => set({ place }),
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
  cancelLabel?: string;
  danger?: boolean;
  resolve(value: string | null): void;
}

export const useDialog = create<{ request: DialogRequest | null }>()(() => ({ request: null }));

type DialogOptions = Omit<DialogRequest, "resolve">;

function ask(options: DialogOptions): Promise<string | null> {
  useDialog.getState().request?.resolve(null);
  return new Promise((resolve) => {
    useDialog.setState({
      request: {
        ...options,
        resolve(value) {
          useDialog.setState({ request: null });
          resolve(value);
        },
      },
    });
  });
}

export const confirmDialog = async (options: Omit<DialogOptions, "input">) => (await ask(options)) !== null;
export const promptDialog = async (options: DialogOptions & { input: string }) => (await ask(options))?.trim() || null;
