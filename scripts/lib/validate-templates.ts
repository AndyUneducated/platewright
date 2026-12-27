/** Checks every template file. Used by `npm run validate` and by the unit tests. */

import { isFontId } from "../../src/fonts/registry";
import { layerBox, rotatedBounds } from "../../src/model/geometry";
import { validateTemplate } from "../../src/model/schema";
import { matchesPattern } from "../../src/model/serial";
import type { Template } from "../../src/model/types";
import { sanitizeSvg } from "../../src/render/sanitize";
import { ensureFonts } from "../../src/text/shaper";
import { assets, shaper, type TemplateFile } from "./node";
import { folderFor, type Plan } from "./plan";

export interface Problem {
  file: string;
  level: "error" | "warning";
  message: string;
}

/** How far a part may stick out of the plate, in mm. Artwork may bleed because the plate clips it. */
const BLEED = 0.5;

export async function validateTemplates(files: TemplateFile[], plan: Plan): Promise<Problem[]> {
  const problems: Problem[] = [];
  const ids = new Map<string, string>();
  for (const { file, json, error } of files) {
    const add = (message: string, level: Problem["level"] = "error") => problems.push({ file, level, message });
    if (error) {
      add(`not valid JSON: ${error}`);
      continue;
    }
    const result = validateTemplate(json);
    if (!result.ok) {
      add(`schema: ${result.error}`);
      continue;
    }
    const template = result.value;
    const other = ids.get(template.id);
    if (other) add(`id "${template.id}" is already used by ${other}`);
    ids.set(template.id, file);
    checkPlace(template, file, plan, add);
    checkMetadata(template, add);
    checkLayers(template, add);
    await checkText(template, add);
  }
  return problems;
}

type Add = (message: string, level?: Problem["level"]) => void;

function checkPlace(t: Template, file: string, plan: Plan, add: Add) {
  const folder = folderFor(t.country, plan);
  if (!folder) add(`country "${t.country}" is not in templates/_coverage/plan.json`);
  else if (file !== `${folder}/${t.id}.json`) add(`file must be templates/${folder}/${t.id}.json`);
  if (!["XF", "XB"].includes(t.country) && !t.id.startsWith(`${t.country.toLowerCase()}-`)) add(`id must start with "${t.country.toLowerCase()}-"`);
  if (t.subdivision) {
    if (!t.subdivision.startsWith(`${t.country}-`)) add(`subdivision "${t.subdivision}" does not belong to ${t.country}`);
    const known = plan.countries.find((c) => c.code === t.country)?.subdivisions;
    if (known && !known.some((s) => s.code === t.subdivision)) add(`subdivision "${t.subdivision}" is not in the coverage plan`);
  }
}

function checkMetadata(t: Template, add: Add) {
  if ((t.country === "XF") !== (t.fidelity === "fictional")) add(`fidelity "fictional" and country "XF" go together`);
  if ((t.country === "XB") !== (t.fidelity === "blank")) add(`fidelity "blank" and country "XB" go together`);
  const real = t.fidelity === "faithful" || t.fidelity === "likeness";
  if (real && t.sources.length === 0) add("a real plate needs at least one source URL");
  if (real && !t.notes) add("a real plate needs notes that say what is approximated");
  if (t.notes?.startsWith("TODO")) add("notes still hold the scaffold's TODO text");
  if (!/\p{Script=Han}/u.test(t.names.zh)) add("names.zh has no Chinese characters", "warning");
  if (t.serial.pattern && !matchesPattern(t.serial.pattern, t.serial.sample)) add(`serial.sample "${t.serial.sample}" does not match the pattern "${t.serial.pattern}"`);
}

function checkLayers(t: Template, add: Add) {
  const { plate, layers } = t.design;
  const seen = new Set<string>();
  for (const layer of layers) {
    const label = `layer "${layer.id}"`;
    if (seen.has(layer.id)) add(`${label}: duplicate layer id`);
    seen.add(layer.id);
    if (!layer.role) add(`${label}: template layers need a role`);
    if (layer.type === "svg") {
      const { removed, nodes } = sanitizeSvg(layer.markup);
      for (const r of new Set(removed)) add(`${label}: forbidden markup, ${r}`);
      if (nodes.length === 0) add(`${label}: markup is empty`);
      const [, , vw, vh] = layer.viewBox;
      if (!(vw > 0 && vh > 0)) add(`${label}: viewBox needs a positive width and height`);
      else if (Math.abs(vw / vh / (layer.width / layer.height) - 1) > 0.02) add(`${label}: viewBox and box have different proportions, the artwork is stretched`, "warning");
    }
    if (layer.type === "asset") {
      const asset = assets.get(layer.asset);
      if (!asset) add(`${label}: unknown asset "${layer.asset}" (known: ${assets.names().join(", ")})`);
      for (const c of Object.keys(layer.colors ?? {})) if (asset && !asset.colors[c]) add(`${label}: asset "${layer.asset}" has no colour named "${c}"`);
    }
    if (layer.type === "text" && !isFontId(layer.font)) add(`${label}: unknown font "${layer.font}"`);
    const b = rotatedBounds(layer);
    const outside = b.x < -BLEED || b.y < -BLEED || b.x + b.width > plate.width + BLEED || b.y + b.height > plate.height + BLEED;
    if (outside && layer.role !== "art") add(`${label}: reaches outside the plate (${plate.width} x ${plate.height} mm)`);
    if (b.x >= plate.width || b.y >= plate.height || b.x + b.width <= 0 || b.y + b.height <= 0) add(`${label}: completely outside the plate`);
  }
  const bases = layers.filter((l) => l.role === "base");
  const base = bases[0];
  if (bases.length !== 1 || base !== layers[0] || base?.type !== "rect") add(`the first layer, and only that one, must be a rect with role "base"`);
  else {
    const b = layerBox(base);
    if (b.x !== 0 || b.y !== 0 || b.width !== plate.width || b.height !== plate.height) add(`the base layer must cover the whole plate`);
  }
  const serials = layers.filter((l) => l.role === "serial");
  const serial = serials[0];
  if (serials.length !== 1 || serial?.type !== "text") add(`exactly one text layer must have the role "serial"`);
  else if (serial.text !== t.serial.sample) add(`the serial layer must show serial.sample ("${t.serial.sample}")`);
}

async function checkText(t: Template, add: Add) {
  await ensureFonts(t.design.layers, shaper);
  for (const layer of t.design.layers) {
    if (layer.type !== "text") continue;
    const label = `layer "${layer.id}"`;
    const { width, missing } = shaper.shape(layer.text, layer.font, layer.size, layer.letterSpacing ?? 0);
    if (missing.length > 0) add(`${label}: no bundled font can draw ${missing.map((c) => `"${c}"`).join(", ")}`);
    const ratio = width / layer.width;
    if (layer.fit !== "squeeze" && ratio > 1.005) add(`${label}: text is ${width.toFixed(1)} mm wide but the box is ${layer.width} mm; widen it, or use "fit": "squeeze"`);
    if (layer.fit === "squeeze" && ratio > 1.45) add(`${label}: text is squeezed to ${Math.round(100 / ratio)}% of its width; pick a narrower font`, "warning");
  }
}
