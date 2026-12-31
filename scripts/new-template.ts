/**
 * npm run new-template -- <id> [--subdivision US-CA] [--from <template id>]
 * Creates templates/<continent>/<country>/<id>.json. The country is the first part of the id:
 * "us-ca-standard" is a United States plate; "xf-..." and "xw-..." (invented),
 * "blank-..." (a standard size), "xs-..." (a standard format), "xr-..." (blank, from a real plate) and "xv-..." (blank, from an invented one) go to those collections.
 */

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { BLANK_COUNTRIES, FICTIONAL_COUNTRIES, FORMAT_COUNTRY, SCENE_COUNTRIES, type Template } from "../src/model/types";
import { countryNames } from "../src/templates/countries";
import { readTemplates, ROOT, TEMPLATES_DIR } from "./lib/node";
import { folderFor, readPlan, subdivisionsOf } from "./lib/plan";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const args = process.argv.slice(2);
const option = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args.splice(i, 2)[1] : undefined;
};
const from = option("--from");
let subdivision = option("--subdivision")?.toUpperCase();
const id = args[0];
if (!id || !/^[a-z0-9]+(-[a-z0-9]+)+$/.test(id)) fail("Usage: npm run new-template -- <country>-<name> [--subdivision US-CA] [--from <template id>]");

const plan = readPlan();
const prefix = id.split("-")[0] as string;
const country = prefix === "blank" ? "XB" : prefix.toUpperCase();
const folder = folderFor(country, plan) ?? fail(`"${country}" is not a country in templates/_coverage/plan.json`);
const templates = readTemplates();
if (templates.some((t) => t.id === id)) fail(`Template ${id} already exists`);

const entry = plan.countries.find((c) => c.code === country);
const subdivisions = subdivisionsOf(country, plan);
if (!subdivision) {
  // "us-ca-standard" names its subdivision in the second part.
  const guess = `${country}-${id.split("-")[1]?.toUpperCase()}`;
  if (subdivisions?.some((s) => s.code === guess)) subdivision = guess;
}
const place = subdivisions?.find((s) => s.code === subdivision)?.names ?? (entry && countryNames(entry.code)) ?? { en: "New plate", zh: "新号牌" };
const fidelity = FICTIONAL_COUNTRIES.includes(country) ? "fictional" : BLANK_COUNTRIES.includes(country) ? "blank" : "likeness";

const source = from ? (templates.find((t) => t.id === from) ?? fail(`No template with id ${from}`)) : undefined;
const northAmerica = entry?.continent === "north-america";
const [width, height] = northAmerica ? [305, 152] : [520, 110];
const size = northAmerica ? 64 : 75;
const template: Template = {
  format: "platewright-template",
  version: 1,
  id,
  names: { en: `${place.en} · Standard`, zh: `${place.zh} · 普通` },
  country,
  ...(subdivision ? { subdivision } : {}),
  category: "passenger",
  fidelity,
  serial: source?.serial ?? { pattern: "LLL-NNNN", sample: "ABC-1234", hint: { en: "3 letters + 4 digits", zh: "3 位字母 + 4 位数字" } },
  sources: [],
  notes: "TODO: say which font stands in for the official one and what else is approximated.",
  design: source?.design ?? {
    plate: { width, height, cornerRadius: northAmerica ? 12 : 10 },
    layers: [
      { id: "base", role: "base", type: "rect", visible: true, x: 0, y: 0, width, height, fill: "#FFFFFF" },
      { id: "border", role: "border", type: "rect", visible: true, x: 4, y: 4, width: width - 8, height: height - 8, radius: 8, stroke: "#111111", strokeWidth: 2 },
      { id: "serial", role: "serial", type: "text", visible: true, x: 20, y: (height - size) / 2, width: width - 40, size, text: "ABC-1234", font: northAmerica ? "barlow-condensed" : "barlow-semi-condensed", align: "middle", letterSpacing: 3, fit: "squeeze", fill: "#111111" },
    ],
  },
};
if (fidelity === "fictional" || fidelity === "blank") delete template.notes;

const file = path.join(TEMPLATES_DIR, folder, `${id}.json`);
if (existsSync(file)) fail(`${path.relative(ROOT, file)} already exists`);
mkdirSync(path.dirname(file), { recursive: true });
writeFileSync(file, `${JSON.stringify(template, null, 2)}\n`);
console.log(`Created ${path.relative(ROOT, file)}`);
console.log(`Next: edit it, then run  npm run render -- ${id}  and  npm run validate`);
if (BLANK_COUNTRIES.includes(country)) console.log(`It fails validation until it has a "subdivision" (its group)${country === FORMAT_COUNTRY ? `, a "plateFormat" and "notes", and its format has both plates` : ""}, see docs/TEMPLATE_FORMAT.md.`);
if (SCENE_COUNTRIES.includes(country)) console.log(`It fails validation until it has a "subdivision" (its era), a "scene" and a "setting", see docs/TEMPLATE_FORMAT.md.`);
if (fidelity === "likeness") console.log(`It fails validation until "sources" lists the pages you consulted.`);
