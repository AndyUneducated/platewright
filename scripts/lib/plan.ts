/** The coverage plan: which plates the library must have. */

import { readFileSync } from "node:fs";
import path from "node:path";
import { BLANK_COUNTRIES, FICTIONAL_COUNTRIES, PSEUDO_COUNTRIES, type Category, type LocalText, type Template } from "../../src/model/types";
import { moreSubdivisions } from "../../src/templates/subdivisions";
import { TEMPLATES_DIR } from "./node";

export const CONTINENTS = ["africa", "asia", "europe", "north-america", "oceania", "south-america"] as const;
export type Continent = (typeof CONTINENTS)[number];

export interface PlanCountry {
  code: string;
  names: LocalText;
  /** Null only for territories that issue no plates. */
  continent: Continent | null;
  tier: 1 | 2 | 3;
  /** Milestone that fills this country in, see docs/ROADMAP.md. */
  milestone: string;
  /** False for territories without vehicle registration of their own; they need no template. */
  required: boolean;
  /** Every one of these needs at least one template. */
  subdivisions?: { code: string; names: LocalText }[];
  /** Vehicle classes that each need a template: the template's id is `<country>-<class id>`. */
  classes?: { id: string; names: LocalText; category: Category }[];
  note?: string;
}

export interface Plan {
  version: 1;
  countries: PlanCountry[];
}

export function readPlan(): Plan {
  return JSON.parse(readFileSync(path.join(TEMPLATES_DIR, "_coverage/plan.json"), "utf8")) as Plan;
}

/** Folder a template belongs in, relative to templates/. */
export function folderFor(country: string, plan: Plan): string | null {
  if (FICTIONAL_COUNTRIES.includes(country)) return `fictional/${country.toLowerCase()}`;
  if (BLANK_COUNTRIES.includes(country)) return `blank/${country.toLowerCase()}`;
  const entry = plan.countries.find((c) => c.code === country);
  return entry?.continent ? `${entry.continent}/${country.toLowerCase()}` : null;
}

/** The subdivisions a template of this country may name, or undefined when the plan does not list them. */
export function subdivisionsOf(country: string, plan: Plan): { code: string; names: LocalText }[] | undefined {
  if (!PSEUDO_COUNTRIES.includes(country)) return plan.countries.find((c) => c.code === country)?.subdivisions;
  return Object.entries(moreSubdivisions).flatMap(([code, names]) => (code.startsWith(`${country}-`) ? { code, names } : []));
}

export interface CountryCoverage {
  country: PlanCountry;
  count: number;
  required: number;
  done: number;
  missing: string[];
}

export function coverageOf(country: PlanCountry, templates: Template[]): CountryCoverage {
  const own = templates.filter((t) => t.country === country.code);
  const missing: string[] = [];
  let required = 0;
  for (const s of country.subdivisions ?? []) {
    required++;
    if (!own.some((t) => t.subdivision === s.code)) missing.push(`${s.names.en} (${s.code})`);
  }
  for (const c of country.classes ?? []) {
    required++;
    if (!own.some((t) => t.id === `${country.code.toLowerCase()}-${c.id}`)) missing.push(`${c.names.en} (${country.code.toLowerCase()}-${c.id})`);
  }
  if (required === 0 && country.required) {
    required = 1;
    if (own.length === 0) missing.push("one plate");
  }
  return { country, count: own.length, required, done: required - missing.length, missing };
}

/** How trustworthy the real templates are, see "Phase 2" in docs/ROADMAP.md. */
export interface Quality {
  /** Templates of real plates: not blank, not fictional. */
  real: number;
  /** Compared with their sources, property by property. */
  verified: number;
  faithful: number;
}

export const isReal = (t: Template) => t.fidelity === "faithful" || t.fidelity === "likeness";

export function qualityOf(templates: Template[]): Quality {
  const real = templates.filter(isReal);
  return { real: real.length, verified: real.filter((t) => t.verified).length, faithful: real.filter((t) => t.fidelity === "faithful").length };
}
