/** Thumbnails of the built-in templates, drawn at build time. Used by vite-plugins.ts. */

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { Template } from "../../src/model/types";
import type { AssetLibrary } from "../../src/render/assets";
import { assets, loadAssets, renderNode, TEMPLATES_DIR, type TemplateFile } from "./node";

export { readTemplateFiles } from "./node";

const draw = (template: Template, library: AssetLibrary = assets) => renderNode(template.design, { assets: library });

/** Draws every template. One that cannot be drawn is reported and left out; the page then draws it itself. */
export async function renderThumbs(files: TemplateFile[], warn: (message: string) => void): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const { file, json, error } of files) {
    try {
      if (error) throw new Error(error);
      const template = json as Template;
      out.set(template.id, await draw(template));
    } catch (e) {
      warn(`no thumbnail for templates/${file}: ${(e as Error).message}`);
    }
  }
  return out;
}

/** Draws thumbnails on request, again only when the template or an asset has changed. */
export class ThumbCache {
  private readonly files = new Map<string, string>();
  private readonly drawn = new Map<string, { stamp: string; svg: string }>();
  private library = { stamp: 0, assets };

  async get(id: string): Promise<string | undefined> {
    const file = this.find(id);
    if (!file) return undefined;
    const library = this.freshAssets();
    const stamp = `${statSync(file).mtimeMs}:${library.stamp}`;
    const known = this.drawn.get(id);
    if (known?.stamp === stamp) return known.svg;
    const svg = await draw(JSON.parse(readFileSync(file, "utf8")) as Template, library.assets);
    this.drawn.set(id, { stamp, svg });
    return svg;
  }

  /** Files are named after their id, so finding one needs no reading. */
  private find(id: string): string | undefined {
    const known = this.files.get(id);
    if (known && statSync(known, { throwIfNoEntry: false })) return known;
    this.files.clear();
    for (const entry of readdirSync(TEMPLATES_DIR, { recursive: true, encoding: "utf8" })) {
      if (entry.endsWith(".json") && !entry.startsWith("_")) this.files.set(path.basename(entry, ".json"), path.join(TEMPLATES_DIR, entry));
    }
    return this.files.get(id);
  }

  private freshAssets() {
    const dir = path.join(TEMPLATES_DIR, "_assets");
    const stamp = Math.max(...readdirSync(dir).map((f) => statSync(path.join(dir, f)).mtimeMs));
    if (stamp !== this.library.stamp) this.library = { stamp, assets: loadAssets() };
    return this.library;
  }
}
