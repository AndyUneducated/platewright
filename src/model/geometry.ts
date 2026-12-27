/** Boxes, hit testing and resizing. Pure geometry in plate millimetres. */

import type { Layer } from "./types";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Compass names of the eight resize handles. */
export type Handle = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw";
export const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

export const MIN_SIZE = 0.5;

export function round(value: number, decimals = 3): number {
  const f = 10 ** decimals;
  const r = Math.round(value * f) / f;
  return Object.is(r, -0) ? 0 : r;
}

/** The unrotated box of a layer. The height of a text layer is its character height. */
export function layerBox(layer: Layer): Box {
  return {
    x: layer.x,
    y: layer.y,
    width: layer.width,
    height: layer.type === "text" ? layer.size : layer.height,
  };
}

export function rotate(p: Point, degrees: number): Point {
  const a = (degrees * Math.PI) / 180;
  return { x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) };
}

export function center(box: Box): Point {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Bounding box of a layer after rotation. */
export function rotatedBounds(layer: Layer): Box {
  const box = layerBox(layer);
  if (!layer.rotation) return box;
  const c = center(box);
  const corners = [
    { x: -box.width / 2, y: -box.height / 2 },
    { x: box.width / 2, y: -box.height / 2 },
    { x: box.width / 2, y: box.height / 2 },
    { x: -box.width / 2, y: box.height / 2 },
  ].map((p) => rotate(p, layer.rotation ?? 0));
  const xs = corners.map((p) => p.x + c.x);
  const ys = corners.map((p) => p.y + c.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** True when the point is on the layer. Unfilled shapes only react near their outline. */
export function hitsLayer(layer: Layer, point: Point, tolerance: number): boolean {
  const box = layerBox(layer);
  const c = center(box);
  const local = rotate({ x: point.x - c.x, y: point.y - c.y }, -(layer.rotation ?? 0));
  const dx = Math.abs(local.x) - box.width / 2;
  const dy = Math.abs(local.y) - box.height / 2;
  if (dx > tolerance || dy > tolerance) return false;
  if ((layer.type === "rect" || layer.type === "ellipse") && !layer.fill) {
    const reach = (layer.strokeWidth ?? 0) / 2 + tolerance;
    if (layer.type === "rect") return dx > -reach || dy > -reach;
    const rx = box.width / 2;
    const ry = box.height / 2;
    const d = Math.hypot(local.x / rx, local.y / ry);
    return Math.abs(d - 1) * Math.min(rx, ry) <= reach;
  }
  return true;
}

/**
 * New box after dragging a handle by (dx, dy) plate millimetres. The opposite edge or
 * corner stays where it is on the plate, also when the layer is rotated.
 */
export function resizeBox(box: Box, rotation: number, handle: Handle, dx: number, dy: number, keepAspect: boolean): Box {
  const d = rotate({ x: dx, y: dy }, -rotation);
  const sx = handle.includes("e") ? 1 : handle.includes("w") ? -1 : 0;
  const sy = handle.includes("s") ? 1 : handle.includes("n") ? -1 : 0;
  let width = Math.max(MIN_SIZE, box.width + sx * d.x);
  let height = Math.max(MIN_SIZE, box.height + sy * d.y);
  if (keepAspect && sx !== 0 && sy !== 0) {
    const scale = Math.max(width / box.width, height / box.height, MIN_SIZE / Math.min(box.width, box.height));
    width = box.width * scale;
    height = box.height * scale;
  }
  // Keep the opposite point fixed: the centre moves by half the growth, in rotated axes.
  const shift = rotate({ x: (sx * (width - box.width)) / 2, y: (sy * (height - box.height)) / 2 }, rotation);
  const c = center(box);
  return { x: c.x + shift.x - width / 2, y: c.y + shift.y - height / 2, width, height };
}
