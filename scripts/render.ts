/**
 * npm run render -- <id> [<id>...]     one PNG per template in out/render/,
 *                                      and _sheet.png when there are several
 * npm run render -- --country us       every template of a country, plus a contact sheet
 * npm run render -- --all              everything, plus one contact sheet per country
 */

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";
import type { Template } from "../src/model/types";
import { readTemplates, renderNode, ROOT, shaper } from "./lib/node";

const OUT = path.join(ROOT, "out/render");
/** Pixels per millimetre in single renders; about 100 DPI. */
const SCALE = 4;

const toPng = (svg: string, width: number) => new Resvg(svg, { fitTo: { mode: "width", value: Math.round(width) } }).render().asPng();

async function renderOne(t: Template) {
  const file = path.join(OUT, `${t.id}.png`);
  writeFileSync(file, toPng(await renderNode(t.design), t.design.plate.width * SCALE));
  console.log(path.relative(ROOT, file));
}

/** All plates of a country on one page, at a common scale, with their ids. */
async function contactSheet(country: string, templates: Template[]) {
  const columns = Math.min(4, templates.length);
  const cellW = Math.max(...templates.map((t) => t.design.plate.width)) + 24;
  const cellH = Math.max(...templates.map((t) => t.design.plate.height)) + 44;
  let body = "";
  for (const [i, t] of templates.entries()) {
    const x = (i % columns) * cellW + 12;
    const y = Math.floor(i / columns) * cellH + 12;
    const { width, height } = t.design.plate;
    const svg = await renderNode(t.design, { idPrefix: `s${i}-` });
    body += svg.replace("<svg ", `<svg x="${x}" y="${y}" width="${width}" height="${height}" `);
    await shaper.ensure(t.id, "noto-sans");
    const label = shaper.shape(t.id, "noto-sans", 7, 0);
    body += `<path transform="translate(${x} ${y + height + 8})" fill="#222" d="${label.d}"/>`;
  }
  const w = columns * cellW;
  const h = Math.ceil(templates.length / columns) * cellH;
  const sheet = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#B9BDC4"/>${body}</svg>`;
  const file = path.join(OUT, `_sheet${country && `-${country.toLowerCase()}`}.png`);
  writeFileSync(file, toPng(sheet, Math.min(2000, w * 2)));
  console.log(path.relative(ROOT, file));
}

const args = process.argv.slice(2);
const templates = readTemplates();
const all = args.includes("--all");
const at = args.indexOf("--country");
const country = at >= 0 ? args[at + 1]?.toUpperCase() : undefined;
const ids = args.filter((a, i) => !a.startsWith("--") && (at < 0 || i !== at + 1));
if (!all && !country && ids.length === 0) {
  console.error("Usage: npm run render -- <id> [<id>...] | --country <code> | --all");
  process.exit(1);
}
const unknown = ids.filter((id) => !templates.some((t) => t.id === id));
if (unknown.length > 0) {
  console.error(`No template with id: ${unknown.join(", ")}`);
  process.exit(1);
}
const chosen = templates.filter((t) => all || t.country === country || ids.includes(t.id));
if (chosen.length === 0) {
  console.error(`No templates for country ${country}`);
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });
for (const t of chosen) await renderOne(t);
if (all || country) {
  for (const [code, group] of Map.groupBy(chosen, (t) => t.country)) await contactSheet(code, group);
} else if (chosen.length > 1) await contactSheet("", chosen);
