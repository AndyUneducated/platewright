/** The renderer wired up for the browser. */

import harfBuzzFile from "harfbuzzjs/dist/harfbuzz.wasm?url";
import type { FontSource } from "./fonts/store";
import { FontStore } from "./fonts/store";
import { loadTwice } from "./load";
import { AssetLibrary } from "./render/assets";
import { HarfBuzzShaper } from "./text/harfbuzz-shaper";

/** Reads a whole file, so that a connection lost halfway counts as a failure too. */
const fetchFile = (url: string) =>
  loadTwice(async () => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    return response.arrayBuffer();
  });

const fontFile = (path: string) => fetchFile(`${import.meta.env.BASE_URL}fonts/${path}`);

const source: FontSource = {
  ranges: async (pkg) => JSON.parse(new TextDecoder().decode(await fontFile(`${pkg}/unicode.json`))),
  file: (pkg, name) => fontFile(`${pkg}/${name}`),
  // HarfBuzz fetches this file itself, but when that fails its module is broken until the page is
  // reloaded. Fetched here first, a failure can be repeated and HarfBuzz finds the file in the cache.
  engine: async () => void (await fetchFile(harfBuzzFile)),
};

const assetFiles = import.meta.glob<string>("/templates/_assets/*.svg", { query: "?raw", import: "default", eager: true });

export const shaper = new HarfBuzzShaper(new FontStore(source));
export const assets = new AssetLibrary(
  Object.fromEntries(Object.entries(assetFiles).map(([path, text]) => [path.slice(path.lastIndexOf("/") + 1, -4), text])),
);
export const renderOptions = { shaper, assets };
