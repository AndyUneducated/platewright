/**
 * The Templates page as data: the tree of places, the shelves of each node, and the addresses of
 * both. Nothing here knows how it is drawn.
 */

import type { MessageKey } from "../i18n";
import type { Series } from "../model/types";
import { byClass } from "./classes";
import { countryName } from "./countries";
import { collatorOf, collectionOrder, fold, GROUPS, hasCollections, NATIONAL, subdivisionName, type Group, type Place, type TemplateMeta } from "./library";

type Language = "en" | "zh";
/** A name from the data, or a word of the interface. */
export type Label = { text: string } | { key: MessageKey };

export interface CatalogueNode {
  /** Its address below #/templates/, for example "north-america/us/us-tx". */
  path: string;
  kind: "mine" | "group" | "country" | "sets" | "subdivision";
  label: Label;
  group: Group | "mine";
  /** Code of the country or collection. */
  country?: string;
  /** Whether the country has a flag. */
  flag?: boolean;
  /** An ISO 3166-2 code, or NATIONAL. */
  subdivision?: string;
  parent: CatalogueNode | null;
  children: CatalogueNode[];
  /** Everything the node leads to. */
  metas: TemplateMeta[];
}

export const SETS = "sets";
export const MINE_NODE: CatalogueNode = { path: "mine", kind: "mine", label: { key: "group.mine" }, group: "mine", parent: null, children: [], metas: [] };

const isCollection = (code: string) => collectionOrder(code) >= 0;

/** Groups, their countries or collections by name, and under those their sets and subdivisions. */
export function buildCatalogue(all: TemplateMeta[], language: Language): CatalogueNode[] {
  const { compare } = collatorOf(language);
  const groups = Map.groupBy(all, (m) => m.continent);
  return GROUPS.flatMap((group) => {
    const metas = groups.get(group);
    if (!metas) return [];
    const node: CatalogueNode = { path: group, kind: "group", label: { key: `group.${group}` }, group, parent: null, children: [], metas };
    node.children = [...Map.groupBy(metas, (m) => m.country)]
      .map(([code, list]) => ({ code, list, name: countryName(code, language) }))
      .sort((a, b) => (hasCollections(group) ? collectionOrder(a.code) - collectionOrder(b.code) : compare(a.name, b.name)))
      .map(({ code, list, name }) => countryNode(node, group, code, name, list, language));
    return [node];
  });
}

function countryNode(parent: CatalogueNode, group: Group, country: string, name: string, metas: TemplateMeta[], language: Language): CatalogueNode {
  const path = `${parent.path}/${country.toLowerCase()}`;
  const node: CatalogueNode = { path, kind: "country", label: { text: name }, group, country, flag: !isCollection(country), parent, children: [], metas };
  const inSets = metas.filter((m) => m.series);
  if (inSets.length > 0) node.children.push({ path: `${path}/${SETS}`, kind: "sets", label: { key: "catalogue.sets" }, group, country, parent: node, children: [], metas: inSets });
  if (metas.some((m) => m.subdivision)) {
    const { compare } = collatorOf(language);
    const places = [...Map.groupBy(metas, (m) => m.subdivision ?? NATIONAL)]
      // Without a name, the national plates come first.
      .map(([code, list]) => ({ code, list, name: code === NATIONAL ? "" : subdivisionName(code)[language] }))
      .sort((a, b) => compare(a.name, b.name));
    for (const p of places) {
      const label: Label = p.code === NATIONAL ? { key: "catalogue.national" } : { text: p.name };
      node.children.push({ path: `${path}/${p.code.toLowerCase()}`, kind: "subdivision", label, group, country, subdivision: p.code, parent: node, children: [], metas: p.list });
    }
  }
  return node;
}

/** Every node of the tree, in the order in which an open tree shows them. */
export const flatten = (nodes: CatalogueNode[]): CatalogueNode[] => nodes.flatMap((n) => [n, ...flatten(n.children)]);

/** From the group down to the node itself. */
export const trail = (node: CatalogueNode): CatalogueNode[] => (node.parent ? [...trail(node.parent), node] : [node]);

/** The node of an address, or the nearest one above it that exists. */
export function nodeAt(nodes: ReadonlyMap<string, CatalogueNode>, path: string): CatalogueNode | undefined {
  for (let p = path; p; p = p.slice(0, Math.max(0, p.lastIndexOf("/")))) {
    const node = nodes.get(p);
    if (node) return node;
  }
  return undefined;
}

/** What the menus of the editor's list call the same place. They do not know sets. */
export const placeOf = ({ group, country = "all", subdivision = "all" }: CatalogueNode): Place => ({ group, country, subdivision });

export function pathOf({ group, country, subdivision }: Place): string {
  if (group === "all") return "";
  return [group, country, subdivision].filter((part, i) => i === 0 || part !== "all").join("/").toLowerCase();
}

/** A plate on a shelf, or the place of one that a series lacks. */
export interface Cell {
  meta: TemplateMeta | null;
  caption: string;
  /** On a shelf gathered from several small ones: the class or country the plate would have stood under. */
  under?: Label;
}

/** What stands below a plate. On a gathered shelf it starts with the class or country, once. */
export function captionOf({ caption, under }: Cell, labelOf: (label: Label) => string): string {
  if (!under) return caption;
  const head = labelOf(under);
  if (!caption) return head;
  return fold(caption).startsWith(fold(head)) ? caption : `${head} · ${caption}`;
}

export interface Shelf {
  /** Unique on the page. */
  id: string;
  title: Label;
  /** The node the shelf stands for, if it stands for one. */
  path?: string;
  /** Code of the country whose flag and code go with the title. */
  flag?: string;
  cells: Cell[];
  /** Plates, without the empty places. */
  count: number;
}

export type SetsBy = "format" | "place";

/** A country with no more plates than this is not divided. */
export const UNDIVIDED = 6;
/** Fewer plates than this make no shelf of their own when they can be gathered with others. */
export const SHELF_FROM = 3;

interface View {
  language: Language;
  setsBy: SetsBy;
}

/** The shelves of a node. `metas` is what a search or filter leaves of its plates. */
export function shelvesOf(node: CatalogueNode, metas: TemplateMeta[], { language, setsBy }: View): Shelf[] {
  if (metas.length === 0) return [];
  if (node.kind === "sets") return seriesShelves(metas, setsBy, language);
  const { compare } = collatorOf(language);
  const caption = captions(node, language);
  const shelf = (id: string, title: Label, list: TemplateMeta[], more: Partial<Shelf> = {}, within?: string): Shelf => ({ id, title, count: list.length, cells: list.map((meta) => ({ meta, caption: caption(meta, within) || meta.names[language] })), ...more });
  // One shelf for each node below.
  if (node.kind === "group" || node.children.some((c) => c.kind === "subdivision")) {
    const wanted = new Set(metas);
    return node.children.flatMap((child) => {
      const list = child.kind === "sets" ? [] : child.metas.filter((m) => wanted.has(m));
      const flag = child.flag ? { flag: child.country as string } : {};
      return list.length > 0 ? [shelf(child.path, child.label, inOrder(list, language), { path: child.path, ...flag }, child.subdivision)] : [];
    });
  }
  const singles = metas.filter((m) => !m.series);
  const inSets = metas.filter((m) => m.series);
  const all: Label = { key: "shelf.all" };
  const divided = !isCollection(node.country as string) && node.metas.length > UNDIVIDED;
  const shelves = divided
    ? gatherClasses(byClass(singles, language, compare).map((c) => shelf(c.id, { key: `class.${c.id}` }, c.metas, {}, node.subdivision)))
    : singles.length > 0 ? [shelf("all", all, inOrder(singles, language), {}, node.subdivision)] : [];
  if (inSets.length > 0) shelves.push(shelf(SETS, { key: "catalogue.sets" }, inOrder(inSets, language), { path: `${node.group}/${node.country!.toLowerCase()}/${SETS}` }, node.subdivision));
  return shelves;
}

/** Two and more small classes become one shelf at the end. A single one stays: gathering it would only hide its name. */
function gatherClasses(shelves: Shelf[]): Shelf[] {
  const few = shelves.filter((s) => s.count < SHELF_FROM);
  if (few.length < 2) return shelves;
  const cells = few.flatMap((s) => s.cells.map((c) => ({ ...c, under: s.title })));
  return [...shelves.filter((s) => !few.includes(s)), { id: "other", title: { key: "shelf.other" }, cells, count: cells.length }];
}

/** The plates of one place in a row: real ones by class, others by name, and sets at the end. */
function inOrder(list: TemplateMeta[], language: Language): TemplateMeta[] {
  const { compare } = collatorOf(language);
  if (list[0] && !isCollection(list[0].country)) return byClass(list, language, compare).flatMap((c) => c.metas);
  const place = (m: TemplateMeta) => (m.subdivision ? subdivisionName(m.subdivision)[language] : "");
  const set = (m: TemplateMeta) => (m.series ? m.series.order * 1000 + m.series.member.order : 0);
  return [...list].sort((a, b) => compare(place(a), place(b)) || set(a) - set(b) || compare(a.names[language], b.names[language]));
}

/**
 * One shelf for each series with a cell for each member, or the other way round. All shelves have
 * the same cells in the same order, so that columns line up; what a series lacks leaves its cell empty.
 */
export function seriesShelves(metas: TemplateMeta[], by: SetsBy, language: Language): Shelf[] {
  type Part = Pick<Series, "id" | "order" | "names">;
  const entries = metas.flatMap((meta) => (meta.series ? [{ meta, format: meta.series as Part, place: meta.series.member as Part }] : []));
  const [row, column] = by === "format" ? (["format", "place"] as const) : (["place", "format"] as const);
  const distinct = (of: "format" | "place") => [...new Map(entries.map((e) => [e[of].id, e[of]])).values()].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
  const plates = new Map(entries.map((e) => [`${e[row].id} ${e[column].id}`, e.meta]));
  const columns = distinct(column);
  return distinct(row).map((r) => {
    const cells = columns.map((c): Cell => ({ meta: plates.get(`${r.id} ${c.id}`) ?? null, caption: c.names[language] }));
    return { id: `${by}:${r.id}`, title: { text: r.names[language] }, cells, count: cells.filter((c) => c.meta).length };
  });
}

/** What a search finds: a shelf for each country with some plates, then one for each group with the plates of its other countries. */
export function resultShelves(nodes: CatalogueNode[], found: TemplateMeta[], language: Language): Shelf[] {
  const groups = Map.groupBy(found, (m) => m.continent);
  const own: Shelf[] = [];
  const gathered: Shelf[] = [];
  for (const group of nodes) {
    const shelves = shelvesOf(group, groups.get(group.group as Group) ?? [], { language, setsBy: "format" });
    own.push(...shelves.filter((s) => s.count >= SHELF_FROM));
    const caption = captions(group, language);
    const cells = shelves.filter((s) => s.count < SHELF_FROM).flatMap((s) =>
      s.cells.flatMap(({ meta }): Cell[] => {
        if (!meta) return [];
        const name = meta.names[language];
        // A plate that is only called like its country needs no more than that, unless it adds something: "Palestine (West Bank)".
        const own = caption(meta) || (fold(name).startsWith(fold(countryName(meta.country, language))) ? name : "");
        return [{ meta, caption: own, under: s.title }];
      }));
    if (cells.length > 0) gathered.push({ id: group.path, title: group.label, path: group.path, cells, count: cells.length });
  }
  return [...own, ...gathered];
}

const headOf = (name: string) => name.split(/\s*·\s*/, 1)[0] as string;
/** By the plates of a country, then by language and place. */
const heads = new WeakMap<TemplateMeta[], Map<string, string | null>>();

/** "China" for the plates of China, most of which are called "China · …"; null when there is no such word. */
function commonHead(country: TemplateMeta[], place: string | undefined, language: Language): string | null {
  let known = heads.get(country);
  if (!known) heads.set(country, (known = new Map()));
  const key = `${language} ${place}`;
  let head = known.get(key);
  if (head === undefined) {
    const names = country.filter((m) => m.subdivision === place).map((m) => headOf(m.names[language]));
    const counts = new Map<string, number>();
    for (const n of names) counts.set(n, (counts.get(n) ?? 0) + 1);
    const [first] = [...counts].sort((a, b) => b[1] - a[1]);
    known.set(key, (head = first && first[1] * 2 >= names.length ? first[0] : null));
  }
  return head;
}

/**
 * The name below a plate, without the place that the shelf already names: "Dealer" instead of
 * "Texas · Dealer" on the shelf of Texas, but not on that of the United States. Empty when nothing else is left.
 */
function captions(node: CatalogueNode, language: Language): (meta: TemplateMeta, within?: string) => string {
  const country = node.kind === "group" ? new Map(node.children.map((c) => [c.country, c.metas])) : undefined;
  const top = node.kind === "subdivision" ? (node.parent as CatalogueNode).metas : node.metas;
  return (meta, within) => {
    const name = meta.names[language];
    if (meta.series) return `${meta.series.member.names[language]} · ${meta.series.names[language]}`;
    if (meta.subdivision && meta.subdivision !== within) return name;
    const head = commonHead(country?.get(meta.country) ?? top, meta.subdivision, language);
    return head !== null && headOf(name) === head ? name.slice(head.length).replace(/^\s*·\s*/, "") : name;
  };
}
