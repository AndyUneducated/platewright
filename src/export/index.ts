/** One entry point for every export of a design. */

import { loadTwice } from "../load";
import type { Design } from "../model/types";
import { isPlateOpaque, renderDesign, type RenderOptions } from "../render/render";
import { ensureFonts } from "../text/shaper";
import { exportSvg } from "./svg";
import { canvasFits, largestDpi, pixelSize, PngTooLargeError, rasterize } from "./png";

export type ExportFormat = "svg" | "png" | "pdf";
export const DPIS = [150, 300, 600] as const;

export interface ExportSettings {
  format: ExportFormat;
  dpi: (typeof DPIS)[number];
  transparent: boolean;
  editable: boolean;
}

/** A file name that every operating system accepts. Letters of any script are kept. */
export function safeFileName(name: string): string {
  const clean = name.replace(/[^\p{L}\p{N}\p{M}._ -]+/gu, " ").replace(/\s+/g, " ").trim().replace(/^\.+|\.+$/g, "");
  return [...clean].slice(0, 80).join("").trim() || "plate";
}

export async function exportDesign(design: Design, settings: ExportSettings, options: RenderOptions): Promise<{ blob: Blob; fileName: string }> {
  // Never export a drawing with stand-in blocks: this rejects when a font cannot be loaded.
  await ensureFonts(design.layers.filter((l) => l.visible), options.shaper);
  const name = safeFileName(design.name);
  const { width, height } = design.plate;
  switch (settings.format) {
    case "svg": {
      const svg = exportSvg(design, options, settings.editable);
      return { blob: new Blob([svg], { type: "image/svg+xml" }), fileName: `${name}${settings.editable ? ".plate" : ""}.svg` };
    }
    case "png": {
      const px = pixelSize(width, height, settings.dpi);
      const tooLarge = () => new PngTooLargeError(settings.dpi, largestDpi(width, height, settings.dpi, DPIS));
      if (!canvasFits(px.width, px.height)) throw tooLarge();
      const svg = renderDesign(design, settings.transparent ? options : { ...options, background: "#FFFFFF" });
      const png = await rasterize(svg, px.width, px.height, settings.dpi, !settings.transparent || isPlateOpaque(design));
      if (!png) throw tooLarge();
      return { blob: new Blob([png], { type: "image/png" }), fileName: `${name}.png` };
    }
    case "pdf": {
      const { svgToPdf } = await loadTwice(() => import("./pdf"));
      return { blob: new Blob([await svgToPdf(renderDesign(design, options), width, height, design.name)], { type: "application/pdf" }), fileName: `${name}.pdf` };
    }
  }
}

export function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  // Safari still reads the URL shortly after the click.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
