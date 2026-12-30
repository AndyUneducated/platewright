/** The address: "#/design", "#/mine", and "#/templates" with the path of a node of the catalogue. */

import { useSyncExternalStore } from "react";

export type View = "design" | "templates" | "mine";

const TEMPLATES = "#/templates";
/** What the address of the Mine page was called at first. Old links keep working. */
const OLD_MINE = "#/saved";

export const templatesUrl = (path: string) => (path ? `${TEMPLATES}/${path}` : TEMPLATES);
const readHash = () => location.hash;

const subscribe = (run: () => void) => {
  const onChange = () => {
    if (location.hash === OLD_MINE) history.replaceState(history.state, "", "#/mine");
    run();
  };
  onChange();
  addEventListener("hashchange", onChange);
  return () => removeEventListener("hashchange", onChange);
};

export function useRoute(): { view: View; path: string; hash: string } {
  const hash = useSyncExternalStore(subscribe, readHash);
  if (hash === TEMPLATES || hash.startsWith(`${TEMPLATES}/`)) return { view: "templates", path: hash.slice(TEMPLATES.length + 1).toLowerCase().replace(/\/+$/, ""), hash };
  return { view: hash === "#/mine" || hash === OLD_MINE ? "mine" : "design", path: "", hash };
}

/** Changes the address without a new entry in the browser's history, which reports no change by itself. */
export function replaceHash(hash: string) {
  history.replaceState(history.state, "", hash);
  dispatchEvent(new HashChangeEvent("hashchange"));
}
