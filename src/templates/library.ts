/** The built-in templates: their index, which is fetched after the start, their files, which load one at a time, and finding one by place and name. */

import { loadTwice } from "../load";
import { byBlankGroup } from "./blank";
import { countryNames, countryWords } from "./countries";
import { GROUPS, type Group } from "./groups";
import { moreSubdivisions, ORDERED } from "./subdivisions";
import { BLANK_COUNTRIES, FICTIONAL_COUNTRIES, PSEUDO_COUNTRIES, type Design, type LocalText, type Plate, type Template } from "../model/types";

export { GROUPS, type Group };

/** What the index holds: what a list shows, sorts by or finds a template by. The rest stays in the template files. */
export type TemplateMeta = Omit<Template, "design" | "format" | "version" | "sources" | "notes" | "serial" | "verified"> & {
  continent: Group;
  path: string;
  plate: Plate;
  /** Set when the background shows through the plate. */
  clear?: true;
};

export interface Library {
  /** In group order, so the blank plates come first; those by collection, group and format. */
  list: TemplateMeta[];
  byId: ReadonlyMap<string, TemplateMeta>;
  files: Record<string, () => Promise<Template>>;
}

let library: Promise<Library> | undefined;
/** Those of the coverage plan. They arrive with the index, and nothing asks for one before. */
let planNames: Record<string, LocalText> = {};

/**
 * Fetches the index. It grows with every template, so it is not part of the first download: the
 * editor draws its plate without it, and asks for it when that is done.
 */
export function loadLibrary(): Promise<Library> {
  if (!library) {
    library = loadTwice(() => import("./files")).then(({ templateIndex, subdivisionNames, files }) => {
      planNames = subdivisionNames;
      const list = [...templateIndex].sort((a, b) => GROUPS.indexOf(a.continent) - GROUPS.indexOf(b.continent) || (a.continent === "blank" ? byBlankGroup(a, b) : 0));
      return { list, byId: new Map(list.map((m) => [m.id, m])), files };
    });
    library.catch(() => (library = undefined)); // allow a retry after a network error
  }
  return library;
}

const loaded = new Map<string, Promise<Template>>();

export function loadTemplate(meta: TemplateMeta): Promise<Template> {
  let task = loaded.get(meta.path);
  if (!task) {
    task = loadLibrary().then(({ files }) => {
      const load = files[`/templates/${meta.path}`];
      if (!load) throw new Error(`Template ${meta.id} not found`);
      return loadTwice(load);
    });
    task.catch(() => loaded.delete(meta.path)); // allow a retry after a network error
    loaded.set(meta.path, task);
  }
  return task;
}

// A pattern without a wildcard: the build checks nothing here, a unit test does.
const first = import.meta.glob<Template>("/templates/asia/cn/cn-passenger-blue.json", { import: "default" });

/** The template a new visitor starts with. It is known by its path, so the first plate does not wait for the index. */
export function loadFirstTemplate(): Promise<Template> {
  const [load] = Object.values(first);
  return load ? loadTwice(load) : Promise.reject(new Error("The first template is missing"));
}

export function subdivisionName(code: string): LocalText {
  return planNames[code] ?? moreSubdivisions[code] ?? { en: code, zh: code };
}

/** For comparing what was typed: without accents and capitals, and with the apostrophe of the keyboard. */
export const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/’/g, "'").toLowerCase();
const haystacks = new WeakMap<TemplateMeta, string>();

function haystack(t: TemplateMeta): string {
  let text = haystacks.get(t);
  if (text === undefined) {
    const place = t.subdivision ? subdivisionName(t.subdivision) : undefined;
    text = fold(
      [t.id, t.names.en, t.names.zh, countryWords(t.country), t.subdivision, place?.en, place?.zh, t.category, t.plateFormat?.names.en, t.plateFormat?.names.zh, BLANK_COUNTRIES.includes(t.country) && "blank 空白", FICTIONAL_COUNTRIES.includes(t.country) && "fictional 虚构"].filter(Boolean).join(" "),
    );
    haystacks.set(t, text);
  }
  return text;
}

/** Stands for the plates of a country that belong to none of its subdivisions. */
export const NATIONAL = "national";

export interface TemplateFilter {
  query?: string;
  group?: Group | "all";
  country?: string;
  /** An ISO 3166-2 code, or NATIONAL. */
  subdivision?: string;
  fidelity?: string;
  category?: string;
}

const wordsOf = (query: string) => fold(query).split(/\s+/).filter(Boolean);

/** Every word of the query must appear somewhere in the names, places or codes. */
export function filterTemplates(list: TemplateMeta[], { query = "", group = "all", country = "all", subdivision = "all", fidelity = "all", category = "all" }: TemplateFilter): TemplateMeta[] {
  const words = wordsOf(query);
  return list.filter(
    (t) =>
      (group === "all" || t.continent === group) &&
      (country === "all" || t.country === country) &&
      (subdivision === "all" || (t.subdivision ?? NATIONAL) === subdivision) &&
      (fidelity === "all" || t.fidelity === fidelity) &&
      (category === "all" || t.category === category) &&
      words.every((w) => haystack(t).includes(w)),
  );
}

/** The plates of the collection whose name contains every word of the query. */
export function filterDesigns(designs: Design[], query: string): Design[] {
  const words = wordsOf(query);
  return designs.filter((d) => words.every((w) => fold(d.name).includes(w)));
}

const collators = new Map<string, Intl.Collator>();
export const collatorOf = (language: string) => collators.get(language) ?? collators.set(language, new Intl.Collator(language)).get(language) as Intl.Collator;

/** Orders the subdivisions of one country: national plates first, then eras and groups in their own order, or places by name. */
export function subdivisionOrder(country: string, language: "en" | "zh"): (a: string, b: string) => number {
  const { compare } = collatorOf(language);
  const own = ORDERED[country] ?? [];
  // National plates have no name here.
  const nameOf = (code: string) => (code === NATIONAL ? "" : subdivisionName(code)[language]);
  return (a, b) => own.indexOf(a) - own.indexOf(b) || compare(nameOf(a), nameOf(b));
}

/** What the menus above the template list are set to. Every level is a value or "all". "mine" stands for the collection. */
export interface Place {
  group: Group | "mine" | "all";
  country: string;
  subdivision: string;
}

export const EVERYWHERE: Place = { group: "all", country: "all", subdivision: "all" };

export interface PlaceEntry {
  code: string;
  name: string;
  count: number;
  /** Words to find it by: the names in both languages, older ones of countries, and the code. */
  search: string;
}

/** Groups that consist of collections instead of countries: no flags, and an order of their own instead of by name. */
export const hasCollections = (group: Place["group"]) => group === "blank" || group === "fictional";
/** Place of a collection among the collections, -1 for a country. */
export const collectionOrder = (code: string) => PSEUDO_COUNTRIES.indexOf(code);

/**
 * The second and third menu for a place. `all` decides which entries there are, `found` (what
 * search and the other filters leave of it) their counts. An empty list means that there is no such
 * menu. A choice that does not exist is dropped from the returned place.
 */
export function placeMenus(all: TemplateMeta[], found: TemplateMeta[], wanted: Place, language: "en" | "zh"): { place: Place; countries: PlaceEntry[]; subdivisions: PlaceEntry[] } {
  const { group } = wanted;
  const inGroup = all.filter((t) => t.continent === group);
  if (inGroup.length === 0) return { place: EVERYWHERE, countries: [], subdivisions: [] };
  const { compare } = collatorOf(language);
  const entries = (list: TemplateMeta[], codeOf: (t: TemplateMeta) => string, namesOf: (code: string) => LocalText, wordsFor = (code: string) => `${namesOf(code).en} ${namesOf(code).zh} ${code}`): PlaceEntry[] => {
    const counts = new Map(list.map((t) => [codeOf(t), 0]));
    const ids = new Set(list);
    for (const t of found) if (ids.has(t)) counts.set(codeOf(t), (counts.get(codeOf(t)) ?? 0) + 1);
    return [...counts]
      .map(([code, count]) => ({ code, count, name: namesOf(code)[language], search: wordsFor(code) }))
      .sort((a, b) => compare(a.name, b.name));
  };
  const countries = entries(inGroup, (t) => t.country, countryNames, countryWords);
  if (hasCollections(group)) countries.sort((a, b) => collectionOrder(a.code) - collectionOrder(b.code));
  const country = countries.some((c) => c.code === wanted.country) ? wanted.country : "all";
  const inCountry = country === "all" ? [] : inGroup.filter((t) => t.country === country);
  const subdivisions = inCountry.some((t) => t.subdivision)
    ? entries(inCountry, (t) => t.subdivision ?? NATIONAL, (code) => (code === NATIONAL ? { en: "", zh: "" } : subdivisionName(code)))
    : [];
  const order = subdivisionOrder(country, language);
  subdivisions.sort((a, b) => order(a.code, b.code));
  const subdivision = country !== "all" && subdivisions.some((s) => s.code === wanted.subdivision) ? wanted.subdivision : "all";
  return { place: { group, country, subdivision }, countries, subdivisions };
}

/** Where the build puts the picture of a built-in template. */
export const thumbUrl = (id: string) => `${import.meta.env.BASE_URL}thumbs/${id}.svg`;
