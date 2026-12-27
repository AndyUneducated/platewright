/** The renderer wired up for Node: fonts from node_modules, templates and assets from disk. */

import { readFile } from "node:fs/promises";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Template } from "../../src/model/types";
import { FontStore, type FontSource } from "../../src/fonts/store";
import { AssetLibrary } from "../../src/render/assets";
import { renderDesign, type Drawable, type RenderOptions } from "../../src/render/render";
import { OpenTypeShaper } from "../../src/text/opentype-shaper";
import { ensureFonts } from "../../src/text/shaper";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const TEMPLATES_DIR = path.join(ROOT, "templates");

export const nodeFontSource: FontSource = {
  async ranges(pkg) {
    return JSON.parse(await readFile(path.join(ROOT, "node_modules/@fontsource", pkg, "unicode.json"), "utf8"));
  },
  async file(pkg, name) {
    const bytes = await readFile(path.join(ROOT, "node_modules/@fontsource", pkg, "files", name));
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) as ArrayBuffer;
  },
};

export function loadAssets(): AssetLibrary {
  const dir = path.join(TEMPLATES_DIR, "_assets");
  const files = readdirSync(dir).filter((f) => f.endsWith(".svg"));
  return new AssetLibrary(Object.fromEntries(files.map((f) => [f.slice(0, -4), readFileSync(path.join(dir, f), "utf8")])));
}

export const shaper = new OpenTypeShaper(new FontStore(nodeFontSource));
export const assets = loadAssets();

export async function renderNode(design: Drawable, options: Partial<RenderOptions> = {}): Promise<string> {
  await ensureFonts(design.layers, shaper);
  return renderDesign(design, { shaper, assets, ...options });
}

export interface TemplateFile {
  /** Path relative to templates/, with forward slashes. */
  file: string;
  /** Undefined when the file is not valid JSON. */
  json: unknown;
  error?: string;
}

/** Every template file: templates/<continent>/<country>/<id>.json. Folders starting with "_" are skipped. */
export function readTemplateFiles(): TemplateFile[] {
  const out: TemplateFile[] = [];
  const walk = (dir: string) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name.startsWith("_") || entry.name.startsWith(".")) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".json")) {
        const file = path.relative(TEMPLATES_DIR, full).split(path.sep).join("/");
        try {
          out.push({ file, json: JSON.parse(readFileSync(full, "utf8")) });
        } catch (e) {
          out.push({ file, json: undefined, error: (e as Error).message });
        }
      }
    }
  };
  walk(TEMPLATES_DIR);
  return out;
}

export function readTemplates(): Template[] {
  return readTemplateFiles().map((f) => {
    if (f.error) throw new Error(`${f.file}: ${f.error}`);
    return f.json as Template;
  });
}
