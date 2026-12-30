/** The shelves a real country is divided into, from the `category` and `era` that every template has, and those of a collection with scenes. */

import { SCENES, type Category, type LocalText, type Scene, type Template } from "../model/types";

export const CLASSES = ["current", "official", "military", "diplomatic", "temporary", "historic"] as const;
export type PlateClass = (typeof CLASSES)[number];

/** What the rules need to know of a template. */
export interface Classed {
  id: string;
  category: Category;
  era?: string;
}

const CLASS_OF: Record<Category, PlateClass> = {
  passenger: "current",
  commercial: "current",
  motorcycle: "current",
  electric: "current",
  other: "current",
  police: "official",
  government: "official",
  military: "military",
  diplomatic: "diplomatic",
  temporary: "temporary",
  historic: "historic",
};
/** Order within a shelf: that of the shelves, and of the entries above. */
const CATEGORY_ORDER = Object.keys(CLASS_OF) as Category[];

export interface Era {
  /** The first year that is mentioned: the beginning, or for "until 2022" the end. */
  from?: number;
  /** Whether plates of this kind are no longer issued. */
  ended: boolean;
  /** False for a bare year, "2016", or anything else that does not say whether the plate is still issued. It then counts as current, and `npm run validate` warns. */
  clear: boolean;
}

/**
 * `era` is written for people: "2011-present", "1996-", "c. 1995-c. 2012", "until October 2026",
 * "1970s", "current in 2025", "2022-2022" for a plate of one year, "1998-2009 (stickers until 2012)".
 * What stands in brackets is a remark. docs/TEMPLATE_FORMAT.md lists the forms.
 */
export function readEra(era: string | undefined): Era {
  if (era === undefined) return { ended: false, clear: true };
  const year = /\d{4}/.exec(era);
  const from = year ? { from: Number(year[0]) } : {};
  const main = era.replace(/\(.*?\)/g, "").trim();
  if (/present|current|series$/.test(era) || main.endsWith("-")) return { ...from, ended: false, clear: true };
  // An end that is named, or a decade: "1970s" is over.
  // And "1998-?": over, in a year nobody has found.
  if (/until|\d{4}s?\s*-.*\d{4}|\d{4}s$|\d{4}\s*-\s*\?$/.test(main)) return { ...from, ended: true, clear: true };
  return { ...from, ended: false, clear: false };
}

export function classOf({ category, era }: Classed): PlateClass {
  return readEra(era).ended ? "historic" : CLASS_OF[category];
}

/** The ordinary plate of a place, by the name the coverage plan gives it. */
const isStandard = (t: Classed) => t.category === "passenger" && t.id.endsWith("-standard");

/** All plates by class, without empty classes. `compare` orders names. */
export function byClass<T extends Classed & { names: LocalText }>(list: T[], language: "en" | "zh", compare: (a: string, b: string) => number): { id: PlateClass; metas: T[] }[] {
  const groups = Map.groupBy(list, classOf);
  const byName = (a: T, b: T) => compare(a.names[language], b.names[language]);
  const since = (t: T) => readEra(t.era).from ?? Infinity;
  const usual = (a: T, b: T) => Number(isStandard(b)) - Number(isStandard(a)) || CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) || byName(a, b);
  // Infinity minus itself is no number.
  const byAge = (a: T, b: T) => (since(a) === since(b) ? byName(a, b) : since(a) - since(b));
  return CLASSES.flatMap((id) => {
    const metas = groups.get(id);
    return metas ? [{ id, metas: metas.sort(id === "historic" ? byAge : usual) }] : [];
  });
}

/** All plates by scene, in the order of the scenes and by name, without empty scenes. */
export function byScene<T extends { scene?: Scene; names: LocalText }>(list: T[], language: "en" | "zh", compare: (a: string, b: string) => number): { id: Scene; metas: T[] }[] {
  const groups = Map.groupBy(list, (t) => t.scene);
  return SCENES.flatMap((id) => {
    const metas = groups.get(id);
    return metas ? [{ id, metas: metas.sort((a, b) => compare(a.names[language], b.names[language])) }] : [];
  });
}

/** Plates by setting, the largest first, then by name. Each keeps the order it had. */
export function bySetting<T extends Pick<Template, "setting">>(list: T[], language: "en" | "zh", compare: (a: string, b: string) => number): { id: string; names: LocalText; metas: T[] }[] {
  const groups = Map.groupBy(list.filter((t) => t.setting), (t) => t.setting!.id);
  return [...groups]
    .map(([id, metas]) => ({ id, names: metas[0]!.setting!.names, metas }))
    .sort((a, b) => b.metas.length - a.metas.length || compare(a.names[language], b.names[language]));
}
