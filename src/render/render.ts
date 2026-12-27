/**
 * renderDesign: the only code that draws plates. The canvas, thumbnails, every export and the
 * command line all use its output, so they cannot differ.
 */

import { layerBox, round } from "../model/geometry";
import type { Design, Layer, Paint, RectLayer, TextLayer } from "../model/types";
import { bendText } from "../text/arc";
import { shapeLayer, type TextShaper } from "../text/shaper";
import { renderAsset, type AssetLibrary } from "./assets";
import { escapeXml, sanitizeSvg, serializeSvg } from "./sanitize";

export interface RenderOptions {
  shaper: TextShaper;
  assets: AssetLibrary;
  /** Prefix for ids, needed when several drawings share one HTML document. */
  idPrefix?: string;
  /** Adds width and height in mm, for files. Without it only the viewBox is written. */
  physicalSize?: boolean;
  /** Paints this colour behind the plate, visible outside its rounded corners. */
  background?: string;
  /** Raw XML placed first inside the root element. Used for <metadata>. */
  prologue?: string;
}

/** The parts of a design that affect the drawing. Templates can be rendered directly. */
export type Drawable = Pick<Design, "plate" | "layers">;

const n = (value: number) => String(round(value));

/** Splits #RRGGBBAA into an SVG 1.1 colour and an opacity. Anything malformed becomes black. */
export function splitColor(color: string): { color: string; opacity: number } {
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(color);
  if (!m) return { color: "#000000", opacity: 1 };
  return { color: `#${m[1]}`, opacity: m[2] ? round(parseInt(m[2], 16) / 255) : 1 };
}

/** The base layer that colours the plate, if there is one, and the colour. */
function plateFill(design: Drawable): { base: RectLayer | undefined; fill: Paint } {
  const base = design.layers.find((l): l is RectLayer => l.role === "base" && l.type === "rect" && l.visible);
  return { base, fill: base?.fill || "#FFFFFF" };
}

/** Whether nothing behind the plate shines through it. */
export function isPlateOpaque(design: Drawable): boolean {
  const { base, fill } = plateFill(design);
  const colors = typeof fill === "string" ? [fill] : fill.stops.map((s) => s.color);
  return (base?.opacity ?? 1) === 1 && colors.length > 0 && colors.every((c) => splitColor(c).opacity === 1);
}

class Drawing {
  private readonly defs: string[] = [];

  constructor(private readonly options: RenderOptions, private readonly prefix: string) {}

  render(design: Drawable): string {
    const { width, height, cornerRadius } = design.plate;
    const radius = Math.max(0, Math.min(cornerRadius, width / 2, height / 2));
    const shape = `<rect x="0" y="0" width="${n(width)}" height="${n(height)}"${radius ? ` rx="${n(radius)}" ry="${n(radius)}"` : ""}`;
    const clip = `${this.prefix}plate`;
    this.defs.push(`<clipPath id="${clip}">${shape}/></clipPath>`);

    // The base layer gives the plate shape its fill, so it needs no rectangle of its own.
    const { base, fill } = plateFill(design);
    const opacity = base?.opacity !== undefined && base.opacity < 1 ? ` opacity="${n(base.opacity)}"` : "";
    const plate = `${shape}${this.paint("fill", fill, "base-fill")}${opacity}/>`;

    const body = design.layers.map((l, i) => (l === base || !l.visible ? "" : this.layer(l, i))).join("");
    const { physicalSize, background, prologue = "" } = this.options;
    const size = physicalSize ? ` width="${n(width)}mm" height="${n(height)}mm"` : "";
    const back = background ? `<rect x="0" y="0" width="${n(width)}" height="${n(height)}"${this.paint("fill", background, "back")}/>` : "";
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1"${size} viewBox="0 0 ${n(width)} ${n(height)}">` +
      `${prologue}<defs>${this.defs.join("")}</defs>${back}${plate}<g clip-path="url(#${clip})">${body}</g></svg>`
    );
  }

  /** Attributes for a fill or stroke. Gradients are added to <defs>. */
  private paint(attribute: "fill" | "stroke", paint: Paint | undefined, key: string): string {
    if (paint === undefined) return ` ${attribute}="none"`;
    if (typeof paint === "string") {
      const { color, opacity } = splitColor(paint);
      return ` ${attribute}="${color}"${opacity < 1 ? ` ${attribute}-opacity="${n(opacity)}"` : ""}`;
    }
    const id = `${this.prefix}${key}`;
    const a = (paint.angle * Math.PI) / 180;
    const dx = Math.cos(a) / 2;
    const dy = Math.sin(a) / 2;
    const stops = paint.stops
      .map((s) => {
        const { color, opacity } = splitColor(s.color);
        return `<stop offset="${n(s.offset)}" stop-color="${color}"${opacity < 1 ? ` stop-opacity="${n(opacity)}"` : ""}/>`;
      })
      .join("");
    this.defs.push(`<linearGradient id="${id}" x1="${n(0.5 - dx)}" y1="${n(0.5 - dy)}" x2="${n(0.5 + dx)}" y2="${n(0.5 + dy)}">${stops}</linearGradient>`);
    return ` ${attribute}="url(#${id})"`;
  }

  private stroke(layer: { stroke?: string; strokeWidth?: number }): string {
    if (!layer.stroke || !layer.strokeWidth) return "";
    return `${this.paint("stroke", layer.stroke, "")} stroke-width="${n(layer.strokeWidth)}"`;
  }

  private layer(layer: Layer, index: number): string {
    const box = layerBox(layer);
    const key = `l${index}`;
    let content: string;
    switch (layer.type) {
      case "rect": {
        const r = Math.min(layer.radius ?? 0, layer.width / 2, layer.height / 2);
        content = `<rect x="${n(layer.x)}" y="${n(layer.y)}" width="${n(layer.width)}" height="${n(layer.height)}"${r > 0 ? ` rx="${n(r)}" ry="${n(r)}"` : ""}${this.paint("fill", layer.fill, key)}${this.stroke(layer)}/>`;
        break;
      }
      case "ellipse":
        content = `<ellipse cx="${n(layer.x + layer.width / 2)}" cy="${n(layer.y + layer.height / 2)}" rx="${n(layer.width / 2)}" ry="${n(layer.height / 2)}"${this.paint("fill", layer.fill, key)}${this.stroke(layer)}/>`;
        break;
      case "text":
        content = this.text(layer, key);
        break;
      case "svg":
        content = this.fitted(layer, layer.viewBox, serializeSvg(sanitizeCached(layer.markup), `${this.prefix}${key}-`));
        break;
      case "asset": {
        const asset = this.options.assets.get(layer.asset);
        content = asset ? this.fitted(layer, asset.viewBox, renderAsset(asset, layer.colors, `${this.prefix}${key}-`)) : "";
        break;
      }
      case "image":
        content = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(layer.href)
          ? `<image x="${n(layer.x)}" y="${n(layer.y)}" width="${n(layer.width)}" height="${n(layer.height)}" preserveAspectRatio="none" xlink:href="${layer.href}"/>`
          : "";
        break;
    }
    if (!content) return "";
    const transform = layer.rotation ? ` transform="rotate(${n(layer.rotation)} ${n(box.x + box.width / 2)} ${n(box.y + box.height / 2)})"` : "";
    const opacity = layer.opacity !== undefined && layer.opacity < 1 ? ` opacity="${n(layer.opacity)}"` : "";
    return transform || opacity ? `<g${transform}${opacity}>${content}</g>` : content;
  }

  /** Stretches a viewBox onto the layer's box. */
  private fitted(layer: { x: number; y: number; width: number; height: number }, viewBox: readonly number[], inner: string): string {
    const [vx, vy, vw, vh] = viewBox as [number, number, number, number];
    if (!(vw > 0) || !(vh > 0)) return "";
    const kx = layer.width / vw;
    const ky = layer.height / vh;
    return `<g transform="translate(${n(layer.x)} ${n(layer.y)}) scale(${round(kx, 6)} ${round(ky, 6)})${vx || vy ? ` translate(${n(-vx)} ${n(-vy)})` : ""}">${inner}</g>`;
  }

  private text(layer: TextLayer, key: string): string {
    if (!layer.text.trim()) return "";
    const shaped = shapeLayer(this.options.shaper, layer);
    const { x, scale } = placeText(layer, shaped.width);
    const bent = layer.arc ? bendText(shaped, layer.size, layer.width, layer.arc, x - layer.x, scale) : null;
    const d = bent ? bent.d : shaped.d;
    const place = bent
      ? `translate(${n(layer.x)} ${n(layer.y)})`
      : `translate(${n(x)} ${n(layer.y)})${scale < 1 ? ` scale(${round(scale, 5)} 1)` : ""}`;
    // While a font is loading the shaper returns plain blocks; they are drawn faintly.
    const pending = shaped.pending ? ` opacity="0.25"` : "";
    const letters = d
      ? `<path transform="${place}"${this.paint("fill", layer.fill, key)}${this.stroke(layer)}${layer.stroke ? ` stroke-linejoin="round"` : ""}${pending} d="${escapeXml(d)}"/>`
      : "";
    const middle = layer.y + layer.size / 2;
    const symbols = bent
      ? bent.inlines.map((s, i) => {
          const [cx, cy] = [layer.x + s.x, layer.y + s.y];
          return `<g transform="rotate(${n(s.angle)} ${n(cx)} ${n(cy)})">${this.symbol(layer, cx, cy - layer.size / 2, s.width, `${key}-${i}-`)}</g>`;
        })
      : shaped.inlines.map((s, i) => this.symbol(layer, x + (s.x + s.width / 2) * scale, middle, s.width * scale, `${key}-${i}-`));
    return letters + symbols.join("");
  }

  /** The inline symbol of a text layer, centred on a point. */
  private symbol(layer: TextLayer, cx: number, cy: number, width: number, key: string): string {
    const asset = layer.inline && this.options.assets.get(layer.inline.asset);
    if (!layer.inline || !asset) return "";
    const { height, colors } = layer.inline;
    return this.fitted({ x: cx - width / 2, y: cy - height / 2, width, height }, asset.viewBox, renderAsset(asset, colors, `${this.prefix}${key}`));
  }
}

/** Horizontal position and squeeze factor of a text inside its layer. */
export function placeText(layer: TextLayer, textWidth: number): { x: number; scale: number; width: number } {
  const scale = layer.fit === "squeeze" && textWidth > layer.width ? layer.width / textWidth : 1;
  const width = textWidth * scale;
  const slack = layer.width - width;
  const x = layer.x + (layer.align === "start" ? 0 : layer.align === "end" ? slack : slack / 2);
  return { x, scale, width };
}

const cache = new Map<string, ReturnType<typeof sanitizeSvg>["nodes"]>();
function sanitizeCached(markup: string) {
  let nodes = cache.get(markup);
  if (!nodes) {
    nodes = sanitizeSvg(markup).nodes;
    if (cache.size > 200) cache.clear();
    cache.set(markup, nodes);
  }
  return nodes;
}

export function renderDesign(design: Drawable, options: RenderOptions): string {
  return new Drawing(options, options.idPrefix ?? "").render(design);
}
