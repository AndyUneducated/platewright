/**
 * The HarfBuzz engine (WebAssembly, about 440 kB). It is fetched together with the first font,
 * so the page itself appears without waiting for it.
 */

import { loadTwice } from "../load";

export type HarfBuzz = typeof import("harfbuzzjs");

let engine: HarfBuzz | null = null;
let loading: Promise<HarfBuzz> | null = null;

export function loadHarfBuzz(): Promise<HarfBuzz> {
  loading ??= loadTwice(() => import("harfbuzzjs")).then(
    (hb) => (engine = hb),
    (error: unknown) => {
      loading = null; // allow a retry after a network error
      throw error;
    },
  );
  return loading;
}

/** The engine, once a font has been loaded. */
export function harfBuzz(): HarfBuzz {
  if (!engine) throw new Error("HarfBuzz is not loaded");
  return engine;
}
