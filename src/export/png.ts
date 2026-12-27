/** PNG export at a physical resolution. */

const MM_PER_INCH = 25.4;

export function pixelSize(widthMm: number, heightMm: number, dpi: number): { width: number; height: number } {
  return { width: Math.round((widthMm / MM_PER_INCH) * dpi), height: Math.round((heightMm / MM_PER_INCH) * dpi) };
}

let table: Uint32Array | undefined;
function crc32(bytes: Uint8Array): number {
  table ??= Uint32Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  let crc = 0xffffffff;
  for (const b of bytes) crc = (table[(crc ^ b) & 0xff] as number) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Walks the chunks of a PNG file. */
export function* pngChunks(png: Uint8Array): Generator<{ type: string; start: number; end: number; data: Uint8Array }> {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let at = 8;
  while (at + 12 <= png.length) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...png.subarray(at + 4, at + 8));
    yield { type, start: at, end: at + 12 + length, data: png.subarray(at + 8, at + 8 + length) };
    at += 12 + length;
  }
}

/** Writes the resolution into a PNG as a pHYs chunk, replacing one that is already there. */
export function withResolution(png: Uint8Array, dpi: number): Uint8Array<ArrayBuffer> {
  const perMetre = Math.round(dpi / (MM_PER_INCH / 1000));
  const chunk = new Uint8Array(21);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  view.setUint32(8, perMetre);
  view.setUint32(12, perMetre);
  chunk[16] = 1; // unit: metre
  view.setUint32(17, crc32(chunk.subarray(4, 17)));

  const parts: Uint8Array[] = [png.subarray(0, 8)];
  for (const c of pngChunks(png)) {
    if (c.type === "pHYs") continue;
    parts.push(png.subarray(c.start, c.end));
    if (c.type === "IHDR") parts.push(chunk);
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/**
 * Sizes that every supported browser can draw. iOS Safari allows 4096 x 4096 pixels of canvas
 * area in any shape and draws nothing, without an error, beyond that.
 */
const SAFE_AREA = 4096 * 4096;
const SAFE_SIDE = 8192;
/** Never tried: some browsers accept such a canvas and then run out of memory (4 bytes a pixel). */
const MAX_AREA = 128e6;
const MAX_SIDE = 16384;

/** Lets the end-to-end tests stand in for a small device. Nothing in the interface sets it. */
declare global {
  var __platewrightMaxCanvasArea: number | undefined;
}

/** Whether this device can draw a canvas of this size. Sizes that are not safe everywhere are tried out. */
export function canvasFits(width: number, height: number): boolean {
  const area = width * height;
  if (area > Math.min(MAX_AREA, globalThis.__platewrightMaxCanvasArea ?? Infinity) || Math.max(width, height) > MAX_SIDE) return false;
  if (area <= SAFE_AREA && Math.max(width, height) <= SAFE_SIDE) return true;
  const canvas = document.createElement("canvas");
  try {
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return false;
    context.fillRect(width - 1, height - 1, 1, 1);
    return alphaAt(context, width - 1, height - 1) > 0;
  } catch {
    return false;
  } finally {
    canvas.width = 0;
  }
}

const alphaAt = (context: CanvasRenderingContext2D, x: number, y: number) => context.getImageData(x, y, 1, 1).data[3] ?? 0;

/** The PNG is too large for this device. `best` is the highest resolution that works, if any. */
export class PngTooLargeError extends Error {
  constructor(readonly dpi: number, readonly best: number | null) {
    super(`PNG at ${dpi} DPI is too large for this device`);
  }
}

/** The highest of the given resolutions, below `dpi`, at which the plate fits on a canvas. */
export function largestDpi(widthMm: number, heightMm: number, dpi: number, choices: readonly number[], fits = canvasFits): number | null {
  const lower = choices.filter((d) => d < dpi).sort((a, b) => b - a);
  return lower.find((d) => {
    const px = pixelSize(widthMm, heightMm, d);
    return fits(px.width, px.height);
  }) ?? null;
}

/** Browsers need pixel sizes on the root element to scale the drawing sharply. Sizes that are there are replaced. */
export function withPixelSize(svg: string, width: number, height: number): string {
  return svg.replace(/<svg\b((?:[^>"']|"[^"]*"|'[^']*')*)>/, (_, attributes: string) => {
    const rest = attributes.replace(/\s(?:width|height|preserveAspectRatio)\s*=\s*(?:"[^"]*"|'[^']*')/g, "");
    return `<svg width="${width}" height="${height}" preserveAspectRatio="none"${rest}>`;
  });
}

/**
 * Draws an SVG on a canvas and returns PNG bytes, or null when the device failed to draw it.
 * `opaque` says that the plate covers everything behind it, so an empty canvas is a failure.
 * Browser only.
 */
export async function rasterize(svg: string, width: number, height: number, dpi: number, opaque: boolean): Promise<Uint8Array<ArrayBuffer> | null> {
  const url = URL.createObjectURL(new Blob([withPixelSize(svg, width, height)], { type: "image/svg+xml" }));
  const canvas = document.createElement("canvas");
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(image, 0, 0, width, height);
    if (opaque) {
      // The centre and the middle of each edge are inside the plate however round its corners are.
      const [right, bottom, x, y] = [width - 1, height - 1, width >> 1, height >> 1];
      const points = [[x, y], [Math.min(2, x), y], [Math.max(right - 2, x), y], [x, Math.min(2, y)], [x, Math.max(bottom - 2, y)]] as const;
      if (points.every(([px, py]) => alphaAt(context, px, py) === 0)) return null;
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    return blob && withResolution(new Uint8Array(await blob.arrayBuffer()), dpi);
  } finally {
    canvas.width = 0; // frees the memory at once on phones
    URL.revokeObjectURL(url);
  }
}
