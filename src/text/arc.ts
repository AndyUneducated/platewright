/** Bends shaped text along a circular arc. Every letter is turned, none is distorted. */

import type { ShapedText } from "./shaper";

const round = (n: number) => Math.round(n * 1000) / 1000;

export interface BentText {
  d: string;
  /** Centres of the inline symbols on the baseline, with their turn in degrees. */
  inlines: { x: number; y: number; angle: number; width: number }[];
}

/**
 * The baseline runs through (0, size), (width / 2, size - rise) and (width, size), moved down by
 * `rise` so that its middle stays on the layer's baseline. A negative rise bends the other way.
 *
 * @param offset distance from the left end of the arc to the start of the text, in mm
 * @param scale horizontal squeeze applied to the text before it is bent
 */
export function bendText(shaped: ShapedText, size: number, width: number, rise: number, offset: number, scale: number): BentText {
  // More than a half circle cannot be described by a rise.
  const limit = width / 2;
  const sagitta = Math.max(-limit, Math.min(limit, rise));
  const radius = (limit * limit + sagitta * sagitta) / (2 * sagitta);
  const place = (centre: number) => {
    const angle = (centre - width / 2) / radius;
    return { angle, x: width / 2 + radius * Math.sin(angle), y: size + radius * (1 - Math.cos(angle)) };
  };
  const d = shaped.pieces
    .map((piece) => {
      const centre = offset + (piece.x + piece.width / 2) * scale;
      const at = place(centre);
      const cos = Math.cos(at.angle);
      const sin = Math.sin(at.angle);
      return piece.d.replace(/(-?[\d.]+(?:e-?\d+)?) (-?[\d.]+(?:e-?\d+)?)/g, (_, px: string, py: string) => {
        const x = offset + Number(px) * scale - centre;
        const y = Number(py) - size;
        return `${round(at.x + x * cos - y * sin)} ${round(at.y + x * sin + y * cos)}`;
      });
    })
    .join("");
  const inlines = shaped.inlines.map((item) => {
    const at = place(offset + (item.x + item.width / 2) * scale);
    return { x: at.x, y: at.y, angle: (at.angle * 180) / Math.PI, width: item.width * scale };
  });
  return { d, inlines };
}
