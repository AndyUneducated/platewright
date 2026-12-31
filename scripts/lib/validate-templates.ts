/** Checks every template file. Used by `npm run validate` and by the unit tests. */

import { isFontId } from "../../src/fonts/registry";
import { layerBox, rotatedBounds } from "../../src/model/geometry";
import { validateTemplate } from "../../src/model/schema";
import { wrongCheck } from "../../src/model/ops";
import { matchesPattern, LETTERS as DEFAULT_LETTERS, mirrorText, PLACEHOLDER, sampleSerial, segmentsOf, type SerialPart } from "../../src/model/serial";
import { CHECKS, type CheckId } from "../../src/model/check";
import { BLANK_COUNTRIES, FICTIONAL_COUNTRIES, FORMAT_COUNTRY, PSEUDO_COUNTRIES, SCENE_COUNTRIES, STYLE_COUNTRY, type Design, type Layer, type PlateFormat, type Series, type Template } from "../../src/model/types";
import { sanitizeSvg } from "../../src/render/sanitize";
import { readEra } from "../../src/templates/classes";
import { ensureFonts, shapeLayer } from "../../src/text/shaper";
import { assets, shaper, type TemplateFile } from "./node";
import { folderFor, isReal, subdivisionsOf, type Plan } from "./plan";

export interface Problem {
  file: string;
  level: "error" | "warning";
  message: string;
}

/** How far a part may stick out of the plate, in mm. Artwork may bleed because the plate clips it. */
const BLEED = 0.5;

export async function validateTemplates(files: TemplateFile[], plan: Plan, now = new Date()): Promise<Problem[]> {
  const problems: Problem[] = [];
  const ids = new Map<string, string>();
  const inSeries: SeriesEntry[] = [];
  const settings: SettingEntry[] = [];
  const formats: FormatEntry[] = [];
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
    checkVerified(template, now, add);
    checkLayers(template, add);
    await checkText(template, add);
    if (template.series) inSeries.push({ template, series: template.series, add });
    if (template.setting) settings.push({ template, setting: template.setting, add });
    if (template.plateFormat) formats.push({ template, plateFormat: template.plateFormat, add });
  }
  checkSeries(inSeries);
  checkSettings(settings);
  checkFormats(formats);
  return problems;
}

type Add = (message: string, level?: Problem["level"]) => void;

interface SeriesEntry {
  template: Template;
  series: Series;
  add: Add;
}

/** What the templates of a series have to agree on. The first one read of a family, series or member sets the measure. */
function checkSeries(entries: SeriesEntry[]) {
  const first = new Map<string, SeriesEntry>();
  /** Compares with the first entry of the same key, which becomes this one when there is none. */
  const against = (key: string, entry: SeriesEntry) => {
    const known = first.get(key);
    if (!known) first.set(key, entry);
    return known;
  };
  const same = (a: Pick<Series, "order" | "names">, b: Pick<Series, "order" | "names">) => a.order === b.order && a.names.en === b.names.en && a.names.zh === b.names.zh;
  for (const entry of entries) {
    const { template, series, add } = entry;
    const { family, id, member } = series;
    const head = against(`family ${family.id}`, entry);
    if (head && head.template.country !== template.country) add(`series family "${family.id}" is in two countries: ${head.template.id} belongs to ${head.template.country}`);
    if (head && !same(head.series.family, family)) add(`series family "${family.id}" has another order or other names in ${head.template.id}`);
    const leader = against(`series ${id}`, entry);
    if (leader && leader.series.family.id !== family.id) add(`series "${id}" is in two families: ${leader.template.id} belongs to "${leader.series.family.id}"`);
    if (leader && !same(leader.series, series)) add(`series "${id}" has another order or other names in ${leader.template.id}`);
    const rival = against(`order ${family.id} ${series.order}`, entry);
    if (rival && rival.series.id !== id) add(`series "${id}" has the same order as "${rival.series.id}" in the family "${family.id}": ${series.order}`);
    const twin = against(`plate ${id} ${member.id}`, entry);
    if (twin) add(`series "${id}" already has the member "${member.id}": ${twin.template.id}`);
    const namesake = against(`member ${family.id} ${member.id}`, entry);
    if (namesake && !same(namesake.series.member, member)) add(`the series member "${member.id}" has another order or other names in ${namesake.template.id}`);
  }
}

interface SettingEntry {
  template: Template;
  setting: NonNullable<Template["setting"]>;
  add: Add;
}

/** A setting has the same names everywhere, and belongs to one scene within an era. The first template read sets the measure. */
function checkSettings(entries: SettingEntry[]) {
  const named = new Map<string, SettingEntry>();
  const placed = new Map<string, SettingEntry>();
  for (const entry of entries) {
    const { template: t, setting: { id, names }, add } = entry;
    const namesake = named.get(id) ?? entry;
    named.set(id, namesake);
    if (namesake.setting.names.en !== names.en || namesake.setting.names.zh !== names.zh) add(`setting "${id}" has other names in ${namesake.template.id}`);
    const key = `${t.country} ${t.subdivision} ${id}`;
    const neighbour = placed.get(key) ?? entry;
    placed.set(key, neighbour);
    if (neighbour.template.scene !== t.scene) add(`setting "${id}" belongs to the scene "${neighbour.template.scene}" in ${neighbour.template.id} of the same era`);
  }
}

interface FormatEntry {
  template: Template;
  plateFormat: PlateFormat;
  add: Add;
}

/** The region of a blank plate: "EU" for "XS-EU" and "XR-EU". */
const regionOf = (t: Template) => t.subdivision?.slice(3);

/** A standard format is a neutral and a coloured plate of one size in one region, with one place there. Real styles follow a format that exists. */
function checkFormats(entries: FormatEntry[]) {
  const heads = new Map<string, FormatEntry>();
  const plates = new Map<string, FormatEntry>();
  const places = new Map<string, FormatEntry>();
  const same = (a: PlateFormat, b: PlateFormat) => a.order === b.order && a.names.en === b.names.en && a.names.zh === b.names.zh;
  for (const entry of entries.filter((e) => e.template.country === FORMAT_COUNTRY)) {
    const { template: t, plateFormat: { id, kind, order }, add } = entry;
    const head = heads.get(id) ?? entry;
    heads.set(id, head);
    if (!same(head.plateFormat, entry.plateFormat)) add(`format "${id}" has another order or other names in ${head.template.id}`);
    if (head.template.subdivision !== t.subdivision) add(`format "${id}" is in ${head.template.subdivision} in ${head.template.id}`);
    const [a, b] = [head.template.design.plate, t.design.plate];
    if (a.width !== b.width || a.height !== b.height) add(`format "${id}" has another size in ${head.template.id}`);
    const twin = plates.get(`${id} ${kind}`);
    if (twin) add(`format "${id}" already has a ${kind} plate: ${twin.template.id}`);
    plates.set(`${id} ${kind}`, entry);
    const place = `${t.subdivision} ${order}`;
    const rival = places.get(place) ?? entry;
    places.set(place, rival);
    if (rival.plateFormat.id !== id) add(`format "${id}" has the same order as "${rival.plateFormat.id}" in ${t.subdivision}: ${order}`);
  }
  for (const { plateFormat: { id }, add } of heads.values()) {
    for (const kind of ["neutral", "coloured"]) if (!plates.has(`${id} ${kind}`)) add(`format "${id}" has no ${kind} plate`);
  }
  for (const { template: t, plateFormat, add } of entries.filter((e) => e.template.country === STYLE_COUNTRY)) {
    const head = heads.get(plateFormat.id);
    if (!head) add(`there is no format "${plateFormat.id}" in ${FORMAT_COUNTRY}`);
    else if (!same(head.plateFormat, plateFormat)) add(`format "${plateFormat.id}" has another order or other names in ${head.template.id}`);
    else if (regionOf(head.template) !== regionOf(t)) add(`format "${plateFormat.id}" is in ${head.template.subdivision}, not in the region of ${t.subdivision}`);
  }
}

function checkPlace(t: Template, file: string, plan: Plan, add: Add) {
  const folder = folderFor(t.country, plan);
  if (!folder) add(`country "${t.country}" is not in templates/_coverage/plan.json`);
  else if (file !== `${folder}/${t.id}.json`) add(`file must be templates/${folder}/${t.id}.json`);
  if (!BLANK_COUNTRIES.includes(t.country) && !t.id.startsWith(`${t.country.toLowerCase()}-`)) add(`id must start with "${t.country.toLowerCase()}-"`);
  for (const field of ["subdivision", "scene", "setting"] as const) {
    if (SCENE_COUNTRIES.includes(t.country) && !t[field]) add(`a plate of ${t.country} needs a ${field}`);
  }
  for (const field of ["scene", "setting"] as const) {
    if (!SCENE_COUNTRIES.includes(t.country) && t[field]) add(`only plates of ${SCENE_COUNTRIES.join(", ")} have a ${field}`);
  }
  if (BLANK_COUNTRIES.includes(t.country) && !t.subdivision) add(`a blank plate needs a subdivision, its group in ${t.country}`);
  if (t.country === FORMAT_COUNTRY && !t.plateFormat) add(`a plate of ${FORMAT_COUNTRY} needs a plateFormat`);
  if (t.plateFormat) {
    const { kind } = t.plateFormat;
    if (t.country !== FORMAT_COUNTRY && t.country !== STYLE_COUNTRY) add(`only plates of ${FORMAT_COUNTRY} and ${STYLE_COUNTRY} have a plateFormat`);
    else if ((kind === "style") !== (t.country === STYLE_COUNTRY)) add(`plateFormat.kind is "style" in ${STYLE_COUNTRY}, "neutral" or "coloured" in ${FORMAT_COUNTRY}`);
  }
  if (t.subdivision) {
    if (!t.subdivision.startsWith(`${t.country}-`)) add(`subdivision "${t.subdivision}" does not belong to ${t.country}`);
    const known = subdivisionsOf(t.country, plan);
    if (known && !known.some((s) => s.code === t.subdivision)) add(`subdivision "${t.subdivision}" is not in ${PSEUDO_COUNTRIES.includes(t.country) ? "src/templates/subdivisions.ts" : "the coverage plan"}`);
  }
}

function checkMetadata(t: Template, add: Add) {
  if (FICTIONAL_COUNTRIES.includes(t.country) !== (t.fidelity === "fictional")) add(`fidelity "fictional" and the countries ${FICTIONAL_COUNTRIES.join(", ")} go together`);
  if (BLANK_COUNTRIES.includes(t.country) !== (t.fidelity === "blank")) add(`fidelity "blank" and the countries ${BLANK_COUNTRIES.join(", ")} go together`);
  const real = isReal(t);
  if (real && t.sources.length === 0) add("a real plate needs at least one source URL");
  if (real && !t.notes) add("a real plate needs notes that say what is approximated");
  if (t.country === FORMAT_COUNTRY) {
    // A format of a region exists somewhere; one of the general group is our own proposal.
    if ((regionOf(t) === "GE") !== (t.sources.length === 0)) add(`a format of a region needs sources, and one of ${FORMAT_COUNTRY}-GE, a proposal of our own, has none`);
    if (!t.notes) add("a standard format needs notes that say where its size and structure come from");
  }
  if (!readEra(t.era).clear) add(`era "${t.era}" does not say whether the plate is still issued; write "2016-present", "2016-2022", "2016-2016" for a plate of one year, or another form of docs/TEMPLATE_FORMAT.md`, "warning");
  if (t.notes?.startsWith("TODO")) add("notes still hold the scaffold's TODO text");
  if (!/\p{Script=Han}/u.test(t.names.zh)) add("names.zh has no Chinese characters", "warning");
  if (t.serial.pattern && !matchesPattern(t.serial.pattern, t.serial.sample, t.serial)) add(`serial.sample "${t.serial.sample}" does not match the pattern "${t.serial.pattern}"${t.serial.letters ? ` with the letters ${t.serial.letters}` : ""}${t.serial.digits ? ` with the digits ${t.serial.digits}` : ""}`);
}

function checkVerified(t: Template, now: Date, add: Add) {
  if (t.verified === undefined) return;
  if (t.sources.length === 0) add("verified needs at least one source URL to have been checked against");
  const day = new Date(`${t.verified}T00:00:00Z`);
  // Date rolls 02-30 over into March, or refuses it.
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== t.verified) return add(`verified "${t.verified}" is not a date`);
  // Today, wherever the author is: the first time zone is 14 hours ahead of UTC.
  if (day.getTime() > now.getTime() + 14 * 3_600_000) add(`verified "${t.verified}" is in the future`);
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
    if (layer.type === "asset") checkAsset(layer, label, add);
    if (layer.type === "text") {
      if (layer.inline) checkAsset(layer.inline, label, add);
      if (layer.text.includes(PLACEHOLDER) && !layer.inline) add(`${label}: the text contains U+FFFC but the layer has no "inline" symbol`);
      if (layer.inline && !layer.text.includes(PLACEHOLDER)) add(`${label}: "inline" is set but the text has no U+FFFC to show it`);
    }
    if (layer.type === "text" && !isFontId(layer.font)) add(`${label}: unknown font "${layer.font}"`);
    const b = drawnBounds(layer);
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
  else if (t.serial.segments) checkSegments(t, add);
  else if (serial.text !== t.serial.sample) add(`the serial layer must show serial.sample ("${t.serial.sample}")`);
  if (t.serial.check) checkLetter(t, add);
}

/** Random replaces the last letter, so there must be one, and the sample must show the right one. */
function checkLetter(t: Template, add: Add) {
  const { check, pattern, sample, digits } = t.serial;
  const last = t.serial.segments ? segmentsOf(t.serial).find((s) => s.check)?.pattern : pattern;
  if (!last?.endsWith("L")) add(`check "${check}" needs a pattern that ends in L`);
  const right = wrongCheck({ ...t.design, serial: t.serial } as Design);
  if (right) add(`the check letter of "${sample}" should be ${right}`);
  // Any other last letter must be seen as wrong; otherwise the rule does not know this kind of registration.
  const readable = CHECKS[check as CheckId](sampleSerial(pattern, sample, () => 0, "A", digits).replace(/\s/g, ""));
  if (readable === null) add(`the rule "${check}" does not apply to registrations of the pattern "${pattern}"`);
}

function checkAsset({ asset: name, colors }: { asset: string; colors?: Record<string, string> }, label: string, add: Add) {
  const asset = assets.get(name);
  if (!asset) add(`${label}: unknown asset "${name}" (known: ${assets.names().join(", ")})`);
  for (const c of Object.keys(colors ?? {})) if (asset && !asset.colors[c]) add(`${label}: asset "${name}" has no colour named "${c}"`);
}

/** The box of a layer. The ends of bent text hang below it, or stand above it. */
function drawnBounds(layer: Layer) {
  if (layer.type !== "text" || !layer.arc) return rotatedBounds(layer);
  const y = Math.min(layer.y, layer.y + layer.arc);
  // A rectangle stands in for the taller text so that rotation is taken into account.
  return rotatedBounds({ ...layer, type: "rect", fill: undefined, y, height: layer.size + Math.abs(layer.arc) } as Layer);
}

/** A registration spread over several layers: each segment matches its layer, and together they are the sample. */
function checkSegments(t: Template, add: Add) {
  const segments = segmentsOf(t.serial);
  const bare = (s: string) => s.replace(/[\s\uFFFC]/gu, "");
  for (const s of segments) {
    const label = `serial segment "${s.layer}"`;
    const layer = t.design.layers.find((l) => l.id === s.layer);
    if (layer?.type !== "text") add(`${label}: there is no text layer with this id`);
    else if (layer.text !== s.sample) add(`${label}: the layer must show the segment's sample ("${s.sample}")`);
    if (s.pattern && !matchesPattern(s.pattern, s.sample, s)) add(`${label}: sample "${s.sample}" does not match the pattern "${s.pattern}"`);
    if (s.mirror) checkMirror(s, segments, label, add);
  }
  if (new Set(segments.map((s) => s.layer)).size !== segments.length) add("two serial segments name the same layer");
  if (!segments.some((s) => t.design.layers.some((l) => l.id === s.layer && l.role === "serial"))) add(`one serial segment must be the layer with the role "serial"`);
  if (bare(segments.filter((s) => !s.mirror).map((s) => s.sample).join("")) !== bare(t.serial.sample)) add(`serial.sample must be the samples of all segments in order, without mirrors; only spaces may differ`);
}

/** A segment that repeats another one shows exactly what the app would write there. */
function checkMirror({ pattern, sample, mirror }: SerialPart, segments: SerialPart[], label: string, add: Add) {
  if (!mirror) return;
  if (pattern) add(`${label}: a mirror needs an empty pattern, its text comes from "${mirror.of}"`);
  const source = segments.find((s) => s.layer === mirror.of);
  if (!source) return add(`${label}: mirror.of names no segment ("${mirror.of}")`);
  if (source.mirror) return add(`${label}: mirror.of must name a segment that is not a mirror itself`);
  const derived = mirrorText(mirror, source.sample);
  if (derived !== sample) add(`${label}: the sample must be what the mirror makes of "${source.sample}": "${derived}"`);
  if (!mirror.letters) return;
  const known = new Set(Object.keys(mirror.letters));
  const possible = /[LX]/.test(source.pattern.replace(/\\./gu, "")) ? [...(source.letters ?? DEFAULT_LETTERS)] : [];
  const missing = possible.filter((c) => !known.has(c));
  if (missing.length > 0) add(`${label}: mirror.letters lacks ${missing.join("")}, which "${source.layer}" can contain`);
}

async function checkText(t: Template, add: Add) {
  await ensureFonts(t.design.layers, shaper);
  for (const layer of t.design.layers) {
    if (layer.type !== "text") continue;
    const label = `layer "${layer.id}"`;
    const { width, missing } = shapeLayer(shaper, layer);
    if (missing.length > 0) add(`${label}: no bundled font can draw ${missing.map((c) => `"${c}"`).join(", ")}`);
    const ratio = width / layer.width;
    if (layer.fit !== "squeeze" && ratio > 1.005) add(`${label}: text is ${width.toFixed(1)} mm wide but the box is ${layer.width} mm; widen it, or use "fit": "squeeze"`);
    if (layer.fit === "squeeze" && ratio > 1.45) add(`${label}: text is squeezed to ${Math.round(100 / ratio)}% of its width; pick a narrower font`, "warning");
  }
}
