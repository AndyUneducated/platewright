/** The renderer wired up for the browser. */

import type { FontSource } from "./fonts/store";
import { FontStore } from "./fonts/store";
import { AssetLibrary } from "./render/assets";
import { HarfBuzzShaper } from "./text/harfbuzz-shaper";

const fontUrl = (path: string) => `${import.meta.env.BASE_URL}fonts/${path}`;

async function fetchOk(path: string): Promise<Response> {
  const response = await fetch(fontUrl(path));
  if (!response.ok) throw new Error(`Font file ${path}: HTTP ${response.status}`);
  return response;
}

const source: FontSource = {
  ranges: async (pkg) => (await fetchOk(`${pkg}/unicode.json`)).json(),
  file: async (pkg, name) => (await fetchOk(`${pkg}/${name}`)).arrayBuffer(),
};

const assetFiles = import.meta.glob<string>("/templates/_assets/*.svg", { query: "?raw", import: "default", eager: true });

export const shaper = new HarfBuzzShaper(new FontStore(source));
export const assets = new AssetLibrary(
  Object.fromEntries(Object.entries(assetFiles).map(([path, text]) => [path.slice(path.lastIndexOf("/") + 1, -4), text])),
);
export const renderOptions = { shaper, assets };
