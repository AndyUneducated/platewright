/**
 * The shared artwork library, templates/_assets/<name>.svg.
 *
 * An asset is a normal SVG file with a viewBox. Its root may carry
 * data-colors="star:#FFCC00 field:#003399": each entry names a colour that an asset layer can
 * replace through its `colors` property. Every use of that exact hex value is swapped.
 */

import { sanitizeSvg, serializeSvg, splitSvgDocument, type SvgNode } from "./sanitize";

export interface Asset {
  name: string;
  viewBox: [number, number, number, number];
  nodes: SvgNode[];
  /** Named colours and their defaults. */
  colors: Record<string, string>;
}

export class AssetLibrary {
  private readonly assets = new Map<string, Asset>();

  /** @param sources asset name to file contents */
  constructor(sources: Record<string, string>) {
    for (const [name, source] of Object.entries(sources)) this.assets.set(name, parseAsset(name, source));
  }

  get(name: string): Asset | undefined {
    return this.assets.get(name);
  }

  names(): string[] {
    return [...this.assets.keys()].sort();
  }
}

export function parseAsset(name: string, source: string): Asset {
  const doc = splitSvgDocument(source);
  if (!doc) throw new Error(`Asset ${name} is not an SVG file with a viewBox`);
  const colors: Record<string, string> = {};
  const declared = /data-colors\s*=\s*["']([^"']*)["']/.exec(doc.attrs)?.[1] ?? "";
  for (const entry of declared.split(/\s+/).filter(Boolean)) {
    const [key, value] = entry.split(":");
    if (key && value) colors[key] = value;
  }
  return { name, viewBox: doc.viewBox, nodes: sanitizeSvg(doc.markup).nodes, colors };
}

export function renderAsset(asset: Asset, colors: Record<string, string> | undefined, idPrefix: string): string {
  const swap = new Map<string, string>();
  for (const [key, value] of Object.entries(colors ?? {})) {
    const original = asset.colors[key];
    if (original && /^#[0-9a-f]{6}$/i.test(value)) swap.set(original.toLowerCase(), value);
  }
  const recolor = (nodes: SvgNode[]): SvgNode[] =>
    nodes.map((n) => ({
      ...n,
      attrs: Object.fromEntries(Object.entries(n.attrs).map(([k, v]) => [k, swap.get(v.toLowerCase()) ?? v])),
      children: recolor(n.children),
    }));
  return serializeSvg(swap.size > 0 ? recolor(asset.nodes) : asset.nodes, idPrefix);
}
