/** Built-in and personal templates behind one interface. Built-in layers load one file at a time. */

import { subdivisionNames, templateIndex } from "virtual:template-index";
import { loadTwice } from "../load";
import { moreSubdivisions } from "./subdivisions";
import { BLANK_COUNTRIES, FICTIONAL_COUNTRIES, PSEUDO_COUNTRIES, type LocalText, type Plate, type Template } from "../model/types";

export type Group = "blank" | "asia" | "europe" | "north-america" | "south-america" | "africa" | "oceania" | "fictional" | "mine";

/** Display order of the groups and filter chips. */
export const GROUPS: Group[] = ["blank", "asia", "europe", "north-america", "south-america", "africa", "oceania", "fictional"];

/** What the index holds. Notes and sources are long and stay in the template files. */
export type TemplateMeta = Omit<Template, "design" | "format" | "version" | "sources" | "notes"> & { continent: Group; path: string; plate: Plate };

const files = import.meta.glob<Template>("/templates/*/*/*.json", { import: "default" });
const loaded = new Map<string, Promise<Template>>();

/** In group order, so the blank plates come first. */
export const builtIn: TemplateMeta[] = [...templateIndex].sort((a, b) => GROUPS.indexOf(a.continent) - GROUPS.indexOf(b.continent));

export function personalMeta(template: Template): TemplateMeta {
  const { design, format: _format, version: _version, sources: _sources, notes: _notes, ...meta } = template;
  return { ...meta, continent: "mine", path: "", plate: design.plate };
}

export function loadTemplate(meta: TemplateMeta, personal: Template[]): Promise<Template> {
  if (meta.continent === "mine") {
    const own = personal.find((t) => t.id === meta.id);
    return own ? Promise.resolve(own) : Promise.reject(new Error(`Template ${meta.id} not found`));
  }
  let task = loaded.get(meta.path);
  if (!task) {
    const load = files[`/templates/${meta.path}`];
    if (!load) return Promise.reject(new Error(`Template ${meta.id} not found`));
    task = loadTwice(load);
    task.catch(() => loaded.delete(meta.path)); // allow a retry after a network error
    loaded.set(meta.path, task);
  }
  return task;
}

const PSEUDO_NAMES: Record<string, LocalText> = {
  XB: { en: "Standard sizes", zh: "标准尺寸" },
  XR: { en: "From real plates", zh: "取自真实车牌" },
  XV: { en: "From invented plates", zh: "取自虚构车牌" },
  XF: { en: "Invented lands", zh: "虚构国度" },
  XW: { en: "Homeworld (World Atlas)", zh: "Homeworld（世界地图）" },
};

const regions = new Map<string, Intl.DisplayNames>();

export function countryName(code: string, language: "en" | "zh"): string {
  const pseudo = PSEUDO_NAMES[code];
  if (pseudo) return pseudo[language];
  let names = regions.get(language);
  if (!names) regions.set(language, (names = new Intl.DisplayNames([language === "zh" ? "zh-Hans" : "en"], { type: "region" })));
  return (names.of(code) ?? code).replace(" SAR China", "");
}

export function subdivisionName(code: string): LocalText {
  return subdivisionNames[code] ?? moreSubdivisions[code] ?? { en: code, zh: code };
}

/** For comparing what was typed: without accents and capitals. */
export const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const haystacks = new WeakMap<TemplateMeta, string>();

function haystack(t: TemplateMeta): string {
  let text = haystacks.get(t);
  if (text === undefined) {
    const place = t.subdivision ? subdivisionName(t.subdivision) : undefined;
    text = fold(
      [t.id, t.names.en, t.names.zh, t.country, countryName(t.country, "en"), countryName(t.country, "zh"), t.subdivision, place?.en, place?.zh, t.category, BLANK_COUNTRIES.includes(t.country) && "blank 空白", FICTIONAL_COUNTRIES.includes(t.country) && "fictional 虚构"].filter(Boolean).join(" "),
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

/** Every word of the query must appear somewhere in the names, places or codes. */
export function filterTemplates(list: TemplateMeta[], { query = "", group = "all", country = "all", subdivision = "all", fidelity = "all", category = "all" }: TemplateFilter): TemplateMeta[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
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

export interface CountrySection {
  code: string;
  name: string;
  metas: TemplateMeta[];
}

const collators = new Map<string, Intl.Collator>();
const collatorOf = (language: string) => collators.get(language) ?? collators.set(language, new Intl.Collator(language)).get(language) as Intl.Collator;

/** What the menus above the template list are set to. Every level is a value or "all". */
export interface Place {
  group: Group | "all";
  country: string;
  subdivision: string;
}

export const EVERYWHERE: Place = { group: "all", country: "all", subdivision: "all" };

export interface PlaceEntry {
  code: string;
  name: string;
  count: number;
  /** Other words to find it by: the name in both languages, and the code. */
  search: string;
}

/** Groups that consist of collections instead of countries: no flags, and an order of their own instead of by name. */
export const hasCollections = (group: Group | "all") => group === "blank" || group === "fictional";
const collectionOrder = (code: string) => PSEUDO_COUNTRIES.indexOf(code);

/**
 * The second and third menu for a place. `all` decides which entries there are, `found` (what
 * search and the other filters leave of it) their counts. An empty list means that there is no such
 * menu. A choice that does not exist any more, such as after a personal template was deleted, is
 * dropped from the returned place.
 */
export function placeMenus(all: TemplateMeta[], found: TemplateMeta[], wanted: Place, language: "en" | "zh"): { place: Place; countries: PlaceEntry[]; subdivisions: PlaceEntry[] } {
  const { group } = wanted;
  const inGroup = group === "all" ? [] : all.filter((t) => t.continent === group);
  if (inGroup.length === 0) return { place: EVERYWHERE, countries: [], subdivisions: [] };
  const { compare } = collatorOf(language);
  const entries = (list: TemplateMeta[], codeOf: (t: TemplateMeta) => string, namesOf: (code: string) => LocalText): PlaceEntry[] => {
    const counts = new Map(list.map((t) => [codeOf(t), 0]));
    const ids = new Set(list);
    for (const t of found) if (ids.has(t)) counts.set(codeOf(t), (counts.get(codeOf(t)) ?? 0) + 1);
    return [...counts]
      .map(([code, count]) => ({ code, count, name: namesOf(code)[language], search: `${namesOf(code).en} ${namesOf(code).zh} ${code}` }))
      .sort((a, b) => compare(a.name, b.name));
  };
  const countries = entries(inGroup, (t) => t.country, (code) => ({ en: countryName(code, "en"), zh: countryName(code, "zh") }));
  if (hasCollections(group)) countries.sort((a, b) => collectionOrder(a.code) - collectionOrder(b.code));
  const menu = group !== "mine" || countries.length > 1 ? countries : [];
  const country = countries.some((c) => c.code === wanted.country) ? wanted.country : "all";
  const inCountry = country === "all" ? [] : inGroup.filter((t) => t.country === country);
  const subdivisions = inCountry.some((t) => t.subdivision)
    ? entries(inCountry, (t) => t.subdivision ?? NATIONAL, (code) => (code === NATIONAL ? { en: "", zh: "" } : subdivisionName(code)))
    : [];
  // Without a name, the national plates come first.
  const subdivision = country !== "all" && subdivisions.some((s) => s.code === wanted.subdivision) ? wanted.subdivision : "all";
  return { place: { group, country, subdivision }, countries: menu, subdivisions };
}

/** The full-page browser: groups in display order, countries by name, national plates before subdivisions. */
export function groupTemplates(list: TemplateMeta[], language: "en" | "zh"): { group: Group; count: number; countries: CountrySection[] }[] {
  const { compare } = collatorOf(language);
  const place = (m: TemplateMeta) => (m.subdivision ? subdivisionName(m.subdivision)[language] : "");
  const groups = Map.groupBy(list, (m) => m.continent);
  return (["mine", ...GROUPS] as Group[]).flatMap((group) => {
    const items = groups.get(group);
    if (!items) return [];
    const countries = [...Map.groupBy(items, (m) => m.country)]
      .map(([code, metas]) => ({
        code,
        name: countryName(code, language),
        metas: metas.sort((a, b) => compare(place(a), place(b)) || compare(a.names[language], b.names[language])),
      }))
      .sort((a, b) => (hasCollections(group) ? collectionOrder(a.code) - collectionOrder(b.code) : compare(a.name, b.name)));
    return [{ group, count: items.length, countries }];
  });
}

/** Where the build puts the picture of a built-in template. */
export const thumbUrl = (id: string) => `${import.meta.env.BASE_URL}thumbs/${id}.svg`;
