/** Built-in and personal templates behind one interface. Built-in layers load one file at a time. */

import { subdivisionNames, templateIndex } from "virtual:template-index";
import { loadTwice } from "../load";
import type { LocalText, Plate, Template } from "../model/types";

export type Group = "blank" | "asia" | "europe" | "north-america" | "south-america" | "africa" | "oceania" | "fictional" | "mine";

/** Display order of the groups and filter chips. */
export const GROUPS: Group[] = ["blank", "asia", "europe", "north-america", "south-america", "africa", "oceania", "fictional"];

/** What the index holds. Notes and sources are long and stay in the template files. */
export type TemplateMeta = Omit<Template, "design" | "format" | "version" | "sources" | "notes"> & { continent: Group; path: string; plate: Plate };

const files = import.meta.glob<Template>("/templates/*/*/*.json", { import: "default" });
const loaded = new Map<string, Promise<Template>>();

/** In group order, so the blank plates come first. */
export const builtIn: TemplateMeta[] = [...templateIndex].sort((a, b) => GROUPS.indexOf(a.continent) - GROUPS.indexOf(b.continent));
export { subdivisionNames };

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

const regions = new Map<string, Intl.DisplayNames>();

export function countryName(code: string, language: "en" | "zh"): string {
  if (code === "XB") return language === "zh" ? "空白" : "Blank";
  if (code === "XF") return language === "zh" ? "虚构" : "Fictional";
  let names = regions.get(language);
  if (!names) regions.set(language, (names = new Intl.DisplayNames([language === "zh" ? "zh-Hans" : "en"], { type: "region" })));
  return (names.of(code) ?? code).replace(" SAR China", "");
}

export function subdivisionName(code: string): LocalText {
  return subdivisionNames[code] ?? { en: code, zh: code };
}

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const haystacks = new WeakMap<TemplateMeta, string>();

function haystack(t: TemplateMeta): string {
  let text = haystacks.get(t);
  if (text === undefined) {
    const place = t.subdivision ? subdivisionName(t.subdivision) : undefined;
    text = fold(
      [t.id, t.names.en, t.names.zh, t.country, countryName(t.country, "en"), countryName(t.country, "zh"), t.subdivision, place?.en, place?.zh, t.category].filter(Boolean).join(" "),
    );
    haystacks.set(t, text);
  }
  return text;
}

export interface TemplateFilter {
  query?: string;
  group?: Group | "all";
  fidelity?: string;
  category?: string;
}

/** Every word of the query must appear somewhere in the names, places or codes. */
export function filterTemplates(list: TemplateMeta[], { query = "", group = "all", fidelity = "all", category = "all" }: TemplateFilter): TemplateMeta[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return list.filter(
    (t) =>
      (group === "all" || t.continent === group) &&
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
      .sort((a, b) => compare(a.name, b.name));
    return [{ group, count: items.length, countries }];
  });
}

/** Where the build puts the picture of a built-in template. */
export const thumbUrl = (id: string) => `${import.meta.env.BASE_URL}thumbs/${id}.svg`;
