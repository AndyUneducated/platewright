/** Pure editing operations. Every function returns a new Design and never mutates its input. */

import { layerBox, round, MIN_SIZE, type Box } from "./geometry";
import { newId } from "./ids";
import { clip, MAX_NAME } from "./limits";
import { CHECKS, isCheckId } from "./check";
import { mirrorText, PLACEHOLDER, randomText, segmentsOf, type SerialPart } from "./serial";
import type { AssetLayer, Design, ImageLayer, Layer, Plate, RectLayer, Role, SerialFormat, SvgLayer, Template, TextLayer } from "./types";

/** A partial change to a layer. The id and type of a layer never change. */
type Changes<L extends Layer> = Partial<Omit<L, "id" | "type">>;
export type LayerPatch = Changes<TextLayer> & Changes<RectLayer> & Changes<AssetLayer> & Changes<SvgLayer> & Changes<ImageLayer>;

function withLayers(design: Design, layers: Layer[]): Design {
  return { ...design, layers };
}

export function findLayer(design: Design, id: string | null): Layer | undefined {
  return id === null ? undefined : design.layers.find((l) => l.id === id);
}

export function touch(design: Design, now = new Date()): Design {
  return { ...design, updatedAt: now.toISOString() };
}

/** Adds a layer on top, or at the given index. */
export function addLayer(design: Design, layer: Layer, index = design.layers.length): Design {
  const layers = [...design.layers];
  layers.splice(index, 0, layer);
  return withLayers(design, layers);
}

export function removeLayer(design: Design, id: string): Design {
  return withLayers(design, design.layers.filter((l) => l.id !== id));
}

/** Applies a patch. A key set to undefined removes that property. */
export function updateLayer(design: Design, id: string, patch: LayerPatch): Design {
  return withLayers(
    design,
    design.layers.map((l) => {
      if (l.id !== id) return l;
      const next: Record<string, unknown> = { ...l, ...patch, id: l.id, type: l.type };
      for (const key of Object.keys(next)) if (next[key] === undefined) delete next[key];
      return next as unknown as Layer;
    }),
  );
}

export function moveLayer(design: Design, id: string, dx: number, dy: number): Design {
  const layer = findLayer(design, id);
  return layer ? updateLayer(design, id, { x: round(layer.x + dx), y: round(layer.y + dy) }) : design;
}

/** Fits a layer to a new box. For text the box height is the character height. */
export function resizeLayer(design: Design, id: string, box: Box): Design {
  const layer = findLayer(design, id);
  if (!layer) return design;
  const width = round(Math.max(MIN_SIZE, box.width));
  const height = round(Math.max(MIN_SIZE, box.height));
  const position = { x: round(box.x), y: round(box.y) };
  if (layer.type === "text") {
    // Spacing follows the character height so the text keeps its look.
    const k = height / layer.size;
    return updateLayer(design, id, { ...position, width, size: height, ...scaleSpacing(layer, k), ...scaleLettering(layer, k) });
  }
  return updateLayer(design, id, { ...position, width, height });
}

/** Letter and word spacing. Only properties the layer has are returned. */
function scaleSpacing({ letterSpacing, wordSpacing }: TextLayer, k: number): Pick<TextLayer, "letterSpacing" | "wordSpacing"> {
  return {
    ...(letterSpacing ? { letterSpacing: round(letterSpacing * k) } : {}),
    ...(wordSpacing ? { wordSpacing: round(wordSpacing * k) } : {}),
  };
}

/** The arc and the inline symbol of a text follow its character height. */
function scaleLettering({ arc, inline }: TextLayer, k: number): Pick<TextLayer, "arc" | "inline"> {
  return {
    ...(arc ? { arc: round(arc * k) } : {}),
    ...(inline ? { inline: { ...inline, width: round(inline.width * k), height: round(inline.height * k) } } : {}),
  };
}

/** Moves a layer to an absolute index in the bottom-to-top order. */
export function reorderLayer(design: Design, id: string, toIndex: number): Design {
  const from = design.layers.findIndex((l) => l.id === id);
  if (from < 0) return design;
  const to = Math.max(0, Math.min(design.layers.length - 1, toIndex));
  if (from === to) return design;
  const layers = [...design.layers];
  const [layer] = layers.splice(from, 1);
  layers.splice(to, 0, layer as Layer);
  return withLayers(design, layers);
}

/** Copies a layer as a free element just above the original. Returns the new layer's id. */
export function duplicateLayer(design: Design, id: string, offset = 4): { design: Design; id: string | null } {
  const index = design.layers.findIndex((l) => l.id === id);
  const source = design.layers[index];
  if (!source) return { design, id: null };
  const copy: Layer = { ...structuredClone(source), id: newId(), x: round(source.x + offset), y: round(source.y + offset) };
  delete copy.role;
  delete copy.locked;
  return { design: addLayer(design, copy, index + 1), id: copy.id };
}

export function setText(design: Design, id: string, text: string): Design {
  return findLayer(design, id)?.type === "text" ? updateLayer(design, id, { text }) : design;
}

/** Changes the text of a layer, and of the layers that repeat it in another script. */
export function editText(design: Design, id: string, text: string, serial?: SerialFormat): Design {
  return (serial?.segments ?? []).reduce(
    (d, { layer, mirror }) => (mirror?.of === id ? setText(d, layer, mirrorText(mirror, text)) : d),
    setText(design, id, text),
  );
}

/** The parts of the registration whose layers the design still has; otherwise the serial layer, if there is one. */
export function serialParts(design: Design, serial: SerialFormat): { part: SerialPart; layer: TextLayer }[] {
  const texts = design.layers.filter((l) => l.type === "text");
  const parts = segmentsOf(serial).flatMap((part) => {
    const layer = texts.find((l) => l.id === part.layer);
    return layer ? [{ part, layer }] : [];
  });
  const main = texts.find((l) => l.role === "serial");
  if (parts.length > 0 || !main) return parts;
  const { pattern, sample, letters, digits, check } = serial;
  return [{ part: { layer: main.id, pattern, sample, letters, digits, check }, layer: main }];
}

/** The right check character when the registration ends in a wrong one; null when all is well or there is no rule. */
export function wrongCheck(design: Design, serial: SerialFormat): string | null {
  if (!isCheckId(serial.check)) return null;
  const parts = serialParts(design, serial).filter(({ part }) => !part.mirror);
  const registration = parts.map(({ layer }) => layer.text).join("").replaceAll(PLACEHOLDER, "").replace(/\s/g, "").toUpperCase();
  const right = CHECKS[serial.check](registration);
  return right === null || registration.endsWith(right) ? null : right;
}

/** Fills the registration at random, with a valid check character, and then the segments that repeat it. */
export function randomSerial(design: Design, serial: SerialFormat, random?: () => number): Design {
  const parts = serialParts(design, serial).filter(({ part }) => part.pattern && !part.mirror);
  const filled = parts.reduce((d, { part, layer }) => editText(d, layer.id, randomText(part, layer.text, random), serial), design);
  const right = wrongCheck(filled, serial);
  const last = findLayer(filled, parts.at(-1)?.layer.id ?? null);
  return right !== null && last?.type === "text" ? editText(filled, last.id, last.text.replace(/\p{L}(\P{L}*)$/u, `${right}$1`), serial) : filled;
}

/** Shows or hides every layer with the given role. */
export function setRoleVisible(design: Design, role: Role, visible: boolean): Design {
  return withLayers(design, design.layers.map((l) => (l.role === role ? { ...l, visible } : l)));
}

export function updateRole(design: Design, role: Role, patch: LayerPatch): Design {
  return design.layers.filter((l) => l.role === role).reduce((d, l) => updateLayer(d, l.id, patch), design);
}

/** Changes the physical size of the plate and scales every layer with it. */
export function resizePlate(design: Design, plate: Plate): Design {
  const kx = plate.width / design.plate.width;
  const ky = plate.height / design.plate.height;
  const k = Math.min(kx, ky);
  const layers = design.layers.map((l): Layer => {
    const box = layerBox(l);
    if (l.role === "bolt" || l.role === "sticker") {
      // Keep hardware its real size; only its position follows the plate.
      return {
        ...l,
        x: round((box.x + box.width / 2) * kx - box.width / 2),
        y: round((box.y + box.height / 2) * ky - box.height / 2),
      };
    }
    const moved = { ...l, x: round(l.x * kx), y: round(l.y * ky), width: round(l.width * kx) };
    if (moved.type !== "text") return { ...moved, height: round(box.height * ky) } as Layer;
    const size = round(moved.size * ky);
    return { ...moved, size, ...scaleSpacing(moved, k), ...scaleLettering(moved, ky) };
  });
  return { ...design, plate: { ...plate }, layers };
}

/** A new editable design copied from a template. The template is not touched. */
export function designFromTemplate(template: Template, name: string, now = new Date()): Design {
  return {
    format: "platewright-design",
    version: 1,
    id: newId(),
    name: clip(name, MAX_NAME),
    templateId: template.id,
    plate: structuredClone(template.design.plate),
    layers: structuredClone(template.design.layers),
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
}

/** A personal template made from a design. Metadata comes from the template it started from, if known. */
export function templateFromDesign(design: Design, name: string, origin?: Omit<Template, "design" | "sources" | "notes">): Template {
  const serial = design.layers.find((l) => l.role === "serial" && l.type === "text");
  const textOf = (id: string) => {
    const layer = findLayer(design, id);
    return layer?.type === "text" ? layer.text : undefined;
  };
  // Segments survive as long as their layers do.
  const segments = (origin?.serial.segments ?? []).flatMap((s) => {
    const text = textOf(s.layer);
    if (text === undefined) return [];
    const { mirror, ...rest } = s;
    return [{ ...rest, ...(mirror && textOf(mirror.of) !== undefined ? { mirror } : {}), sample: text }];
  });
  const own = segments.filter((s) => !s.mirror);
  const sample = own.length > 0 ? own.map((s) => s.sample).join(" ") : serial?.type === "text" ? serial.text : "";
  return {
    format: "platewright-template",
    version: 1,
    id: `my-${newId()}`,
    names: { en: name, zh: name },
    country: origin?.country ?? "XB",
    ...(origin?.subdivision ? { subdivision: origin.subdivision } : {}),
    category: origin?.category ?? "other",
    fidelity: "fictional",
    serial: {
      pattern: origin?.serial.pattern ?? "",
      sample,
      hint: origin?.serial.hint ?? { en: "Anything goes", zh: "随意填写" },
      ...(origin?.serial.letters ? { letters: origin.serial.letters } : {}),
      ...(origin?.serial.digits ? { digits: origin.serial.digits } : {}),
      ...(origin?.serial.check ? { check: origin.serial.check } : {}),
      ...(segments.length > 0 ? { segments } : {}),
    },
    sources: [],
    design: { plate: structuredClone(design.plate), layers: structuredClone(design.layers) },
  };
}

export function duplicateDesign(design: Design, name: string, now = new Date()): Design {
  return { ...structuredClone(design), id: newId(), name: clip(name, MAX_NAME), createdAt: now.toISOString(), updatedAt: now.toISOString() };
}
