/** Default layers for parts a design does not have yet, and factories for free elements. */

import { round } from "./geometry";
import { newId } from "./ids";
import type { Design, Layer, Plate, Role, TextLayer } from "./types";

/** Roles that appear as switches in the Parts panel, in display order. */
export const TOGGLE_ROLES: Role[] = [
  "border",
  "band-left",
  "band-right",
  "legend-top",
  "legend-bottom",
  "serial-2",
  "art",
  "emblem",
  "sticker",
  "bolt",
];

/** The colour the design uses for its characters, so new parts match it. */
export function inkColor(design: Design): string {
  const serial = design.layers.find((l) => l.role === "serial" && l.type === "text") as TextLayer | undefined;
  return typeof serial?.fill === "string" ? serial.fill : "#111111";
}

function text(plate: Plate, role: Role, value: string, y: number, size: number, fill: string): TextLayer {
  const inset = plate.width * 0.12;
  return {
    id: newId(),
    role,
    type: "text",
    visible: true,
    x: round(inset),
    y: round(y),
    width: round(plate.width - inset * 2),
    size: round(size),
    text: value,
    font: "barlow-condensed",
    align: "middle",
    letterSpacing: round(size * 0.08),
    fit: "squeeze",
    fill,
  };
}

/** Layers to insert when a part is switched on for the first time. */
export function defaultPart(design: Design, role: Role): Layer[] {
  const { width: w, height: h, cornerRadius } = design.plate;
  const ink = inkColor(design);
  const base = { visible: true, role };
  switch (role) {
    case "base":
      return [{ ...base, id: newId(), type: "rect", x: 0, y: 0, width: w, height: h, fill: "#FFFFFF" }];
    case "border": {
      const inset = 4;
      return [
        { ...base, id: newId(), type: "rect", x: inset, y: inset, width: w - inset * 2, height: h - inset * 2, radius: Math.max(0, cornerRadius - inset / 2), stroke: ink, strokeWidth: 2.5 },
      ];
    }
    case "band-left":
    case "band-right": {
      const bw = round(Math.min(w * 0.12, h * 0.42));
      const x = role === "band-left" ? 0 : w - bw;
      return [
        { ...base, id: newId(), type: "rect", x, y: 0, width: bw, height: h, fill: "#003399" },
        { ...text(design.plate, role, "ABC", h * 0.68, Math.min(h * 0.18, bw * 0.45), "#FFFFFF"), x: round(x + 2), width: round(bw - 4), letterSpacing: 0 },
      ];
    }
    case "legend-top":
      return [text(design.plate, role, "TOP TEXT", h * 0.07, h * 0.1, ink)];
    case "legend-bottom":
      return [text(design.plate, role, "BOTTOM TEXT", h * 0.86, h * 0.08, ink)];
    case "serial":
      return [text(design.plate, role, "ABC 123", h * 0.24, h * 0.55, ink)];
    case "serial-2":
      return [text(design.plate, role, "12", h * 0.08, h * 0.2, ink)];
    case "art":
      return [{ ...base, id: newId(), type: "rect", x: 0, y: round(h * 0.7), width: w, height: round(h * 0.3), fill: { type: "linear", angle: 90, stops: [{ offset: 0, color: "#3A7BD500" }, { offset: 1, color: "#3A7BD5" }] } }];
    case "emblem": {
      const s = round(h * 0.2);
      return [{ ...base, id: newId(), type: "asset", asset: "star", x: round((w - s) / 2), y: round(h * 0.4), width: s, height: s, colors: { fill: ink } }];
    }
    case "sticker": {
      const s = round(Math.min(26, h * 0.2));
      return [{ ...base, id: newId(), type: "rect", x: round(w - s - w * 0.09), y: round(h * 0.06), width: s, height: s, radius: 2, fill: "#D7263D" }];
    }
    case "bolt": {
      const d = 8;
      const mx = w * 0.09;
      const my = h > 125 ? h * 0.11 : h * 0.5;
      const ys = h > 125 ? [my, h - my] : [my];
      return ys.flatMap((y) =>
        [mx, w - mx].map((x): Layer => ({ ...base, id: newId(), type: "asset", asset: "bolt", x: round(x - d / 2), y: round(y - d / 2), width: d, height: d })),
      );
    }
  }
}

/** Where a new part goes in the bottom-to-top order: bands and borders below text, hardware on top. */
export function insertIndex(design: Design, role: Role): number {
  const order: Role[] = ["base", "art", "band-left", "band-right", "border", "legend-top", "legend-bottom", "serial-2", "serial", "emblem", "sticker", "bolt"];
  const rank = order.indexOf(role);
  let index = 0;
  design.layers.forEach((l, i) => {
    if (l.role && order.indexOf(l.role) <= rank) index = i + 1;
  });
  return index;
}

/** Turns a part on or off, creating it when the design has none. */
export function togglePart(design: Design, role: Role, on: boolean): Design {
  if (design.layers.some((l) => l.role === role)) {
    return { ...design, layers: design.layers.map((l) => (l.role === role ? { ...l, visible: on } : l)) };
  }
  if (!on) return design;
  const layers = [...design.layers];
  layers.splice(insertIndex(design, role), 0, ...defaultPart(design, role));
  return { ...design, layers };
}

export function newTextElement(design: Design, value: string): TextLayer {
  const { width: w, height: h } = design.plate;
  const size = round(h * 0.16);
  const width = round(w * 0.4);
  return {
    id: newId(),
    type: "text",
    visible: true,
    x: round((w - width) / 2),
    y: round((h - size) / 2),
    width,
    size,
    text: value,
    font: "barlow-condensed",
    align: "middle",
    fit: "squeeze",
    fill: inkColor(design),
  };
}

export function newShapeElement(design: Design, shape: "rect" | "ellipse"): Layer {
  const { width: w, height: h } = design.plate;
  const s = round(h * 0.3);
  return { id: newId(), type: shape, visible: true, x: round((w - s) / 2), y: round((h - s) / 2), width: s, height: s, fill: "#D7263D" };
}

/** An image scaled to fit inside half of the plate, centred. */
export function newImageElement(design: Design, href: string, pixelWidth: number, pixelHeight: number): Layer {
  const box = fitInside(design.plate, pixelWidth, pixelHeight);
  return { id: newId(), type: "image", visible: true, ...box, href };
}

export function fitInside(plate: Plate, width: number, height: number) {
  const k = Math.min((plate.width * 0.5) / width, (plate.height * 0.5) / height);
  const w = round(width * k);
  const h = round(height * k);
  return { x: round((plate.width - w) / 2), y: round((plate.height - h) / 2), width: w, height: h };
}
