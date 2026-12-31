/**
 * The Templates page as data: the tree of places, the shelves of each node, and the addresses of
 * both. Nothing here knows how it is drawn.
 */

import type { MessageKey } from "../i18n";
import { FORMAT_COUNTRY, SCENES, type Series } from "../model/types";
import { byFormat } from "./blank";
import { byClass, byScene, bySetting } from "./classes";
import { countryName } from "./countries";
import { collatorOf, collectionOrder, fold, GROUPS, hasCollections, NATIONAL, subdivisionName, subdivisionOrder, type Group, type Place, type TemplateMeta } from "./library";

type Language = "en" | "zh";
/** A name from the data, or a word of the interface. */
type Word = { text: string } | { key: MessageKey };
/** One of these, or a place within another: "Land · Cities". */
export type Label = Word | { parts: [Word, Word] };

/** What a label says, with the words of the interface from `t`. */
export function labelText(label: Label, t: (key: MessageKey) => string): string {
  if ("parts" in label) return label.parts.map((part) => labelText(part, t)).join(" · ");
  return "key" in label ? t(label.key) : label.text;
}

export interface CatalogueNode {
  /** Its address below #/templates/, for example "north-america/us/us-tx". */
  path: string;
  /** "sets" are all sets of a country. A "family" is one group of them, where a country has several. */
  kind: "mine" | "group" | "country" | "sets" | "family" | "subdivision";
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
  if (inSets.length > 0) {
    const sets: CatalogueNode = { path: `${path}/${SETS}`, kind: "sets", label: { key: "catalogue.sets" }, group, country, parent: node, children: [], metas: inSets };
    const families = [...Map.groupBy(inSets, (m) => m.series!.family.id).values()].sort((a, b) => byOrder(a[0]!.series!.family, b[0]!.series!.family));
    if (families.length > 1) {
      sets.children = families.map((list) => {
        const { id, names } = list[0]!.series!.family;
        return { path: `${sets.path}/${id}`, kind: "family", label: { text: names[language] }, group, country, parent: sets, children: [], metas: list };
      });
    }
    node.children.push(sets);
  }
  if (metas.some((m) => m.subdivision)) {
    const order = subdivisionOrder(country, language);
    const places = [...Map.groupBy(metas, (m) => m.subdivision ?? NATIONAL)].sort(([a], [b]) => order(a, b));
    for (const [code, list] of places) {
      const label: Label = code === NATIONAL ? { key: "catalogue.national" } : { text: subdivisionName(code)[language] };
      node.children.push({ path: `${path}/${code.toLowerCase()}`, kind: "subdivision", label, group, country, subdivision: code, parent: node, children: [], metas: list });
    }
  }
  return node;
}

/** Whether the page of a node shows whole sets, by format or by place: the sets of one family. */
export const showsSets = (node: CatalogueNode): boolean => node.kind === "family" || (node.kind === "sets" && node.children.length === 0);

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
  /** On a shelf gathered from several small ones: the class, scene, setting or country the plate would have stood under. */
  under?: Label;
}

/** What stands below a plate. On a gathered shelf it starts with what it would have stood under, once. */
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
/** A scene with more plates than this is divided by setting. */
export const WHOLE_SCENE = 30;
/** Members of a family up to this number are the columns of all its sets. */
export const SHARED_COLUMNS = 12;

interface View {
  language: Language;
  setsBy: SetsBy;
}

/** The shelves of a node. `metas` is what a search or filter leaves of its plates. */
export function shelvesOf(node: CatalogueNode, metas: TemplateMeta[], { language, setsBy }: View): Shelf[] {
  if (metas.length === 0) return [];
  if (showsSets(node)) return seriesShelves(metas, setsBy, language, node.metas);
  const { compare } = collatorOf(language);
  const caption = captions(node, language);
  const shelf = (id: string, title: Label, list: TemplateMeta[], more: Partial<Shelf> = {}, within?: string): Shelf => ({ id, title, count: list.length, cells: list.map((meta) => ({ meta, caption: caption(meta, within) || meta.names[language] })), ...more });
  if (node.kind === "sets") return familyShelves(node, metas, (family, list) => shelf(family.path, family.label, list, { path: family.path }));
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
  // By scene where the plates have scenes, else by class. A collection without scenes is not divided.
  const scenes = node.metas.every((m) => m.scene);
  const divided = (scenes || !isCollection(node.country as string)) && node.metas.length > UNDIVIDED;
  const shelves = divided
    ? scenes
      ? gatherSmall(byScene(singles, language, compare).map((s) => shelf(s.id, { key: `scene.${s.id}` }, s.metas, {}, node.subdivision))).flatMap((s) => bySettings(s, language))
      : gatherSmall(byClass(singles, language, compare).map((c) => shelf(c.id, { key: `class.${c.id}` }, c.metas, {}, node.subdivision)))
    : singles.length > 0 ? [shelf("all", all, inOrder(singles, language), {}, node.subdivision)] : [];
  const sets = (node.kind === "country" ? node : node.parent)?.children.find((c) => c.kind === "sets");
  if (!sets || inSets.length === 0) return shelves;
  // A single family needs no name here. Its shelf still leads to its own page.
  return [...shelves, ...familyShelves(sets, inSets, (family, list, only) => shelf(family.path, only ? sets.label : family.label, list, { path: family.path }, node.subdivision))];
}

/** One shelf for each family with some of `metas`, set after set. */
function familyShelves(sets: CatalogueNode, metas: TemplateMeta[], shelf: (family: CatalogueNode, list: TemplateMeta[], only: boolean) => Shelf): Shelf[] {
  const wanted = new Set(metas);
  return (sets.children.length > 0 ? sets.children : [sets])
    .map((family) => ({ family, list: family.metas.filter((m) => wanted.has(m)).sort((a, b) => bySet(a) - bySet(b)) }))
    .filter(({ list }) => list.length > 0)
    .map(({ family, list }, _, all) => shelf(family, list, all.length === 1));
}

/** The shelf of a scene, or one for each of its settings when it is long. The small ones share the last. */
function bySettings(scene: Shelf, language: Language): Shelf[] {
  if (scene.count <= WHOLE_SCENE || !("key" in scene.title)) return [scene];
  const { title } = scene;
  const cells = new Map(scene.cells.map((c) => [c.meta, c]));
  const settings = bySetting(scene.cells.flatMap((c) => c.meta ?? []), language, collatorOf(language).compare)
    .map((s) => ({ ...s, cells: s.metas.map((m) => cells.get(m) as Cell) }));
  const shelves = settings.filter((s) => s.cells.length >= SHELF_FROM)
    .map((s): Shelf => ({ id: `${scene.id}/${s.id}`, title: { parts: [title, { text: s.names[language] }] }, cells: s.cells, count: s.cells.length }));
  const few: Cell[] = settings.filter((s) => s.cells.length < SHELF_FROM).flatMap((s) => s.cells.map((c) => ({ ...c, under: { text: s.names[language] } })));
  // The validator asks for a setting, but a plate without one must not disappear.
  few.push(...scene.cells.filter((c) => !c.meta?.setting));
  return few.length > 0 ? [...shelves, { id: `other/${scene.id}`, title: { parts: [title, { key: "shelf.other" }] }, cells: few, count: few.length }] : shelves;
}

/** Two and more small classes or scenes become one shelf at the end. A single one stays: gathering it would only hide its name. */
function gatherSmall(shelves: Shelf[]): Shelf[] {
  const few = shelves.filter((s) => s.count < SHELF_FROM);
  if (few.length < 2) return shelves;
  const cells = few.flatMap((s) => s.cells.map((c) => ({ ...c, under: s.title })));
  return [...shelves.filter((s) => !few.includes(s)), { id: "other", title: { key: "shelf.other" }, cells, count: cells.length }];
}

type Ordered = Pick<Series, "id" | "order">;
const byOrder = (a: Ordered, b: Ordered) => a.order - b.order || (a.id < b.id ? -1 : 1);
/** Sorts plates by family, set and member; those without a set come first. */
const bySet = ({ series: s }: TemplateMeta) => (s ? (s.family.order * 1000 + s.order) * 1000 + s.member.order : 0);

/** The plates of one place in a row: real ones by class, others by scene if they have one, by format if they have one, and by name, and sets at the end. */
function inOrder(list: TemplateMeta[], language: Language): TemplateMeta[] {
  const { compare } = collatorOf(language);
  if (list[0] && !isCollection(list[0].country)) return byClass(list, language, compare).flatMap((c) => c.metas);
  const order = list[0] ? subdivisionOrder(list[0].country, language) : () => 0;
  const scene = (m: TemplateMeta) => (m.scene ? SCENES.indexOf(m.scene) : -1);
  return [...list].sort((a, b) => order(a.subdivision ?? NATIONAL, b.subdivision ?? NATIONAL) || bySet(a) - bySet(b) || scene(a) - scene(b) || byFormat(a, b) || compare(a.names[language], b.names[language]));
}

/**
 * The sets of one family: a shelf for each series with its members, or one for each member with its series.
 * By format, a family with few members has the same columns on all shelves, and what a series lacks leaves
 * its cell empty. Where the members are many, as with blocs of states that share only some of them, every
 * series has its own row without gaps. A shelf of a member only holds what there is.
 * `family` are all plates of the family, when `metas` is what a filter leaves of them.
 */
export function seriesShelves(metas: TemplateMeta[], by: SetsBy, language: Language, family = metas): Shelf[] {
  type Part = Pick<Series, "id" | "order" | "names">;
  const entries = metas.flatMap((meta) => (meta.series ? [{ meta, format: meta.series as Part, place: meta.series.member as Part }] : []));
  const [row, column] = by === "format" ? (["format", "place"] as const) : (["place", "format"] as const);
  const distinct = (of: "format" | "place") => [...new Map(entries.map((e) => [e[of].id, e[of]])).values()].sort(byOrder);
  const plates = new Map(entries.map((e) => [`${e[row].id} ${e[column].id}`, e.meta]));
  const columns = distinct(column);
  const shared = by === "format" && new Set(family.map((m) => m.series?.member.id)).size <= SHARED_COLUMNS;
  return distinct(row).map((r) => {
    const cells = columns.map((c): Cell => ({ meta: plates.get(`${r.id} ${c.id}`) ?? null, caption: c.names[language] })).filter((c) => shared || c.meta);
    return { id: `${by}:${r.id}`, title: { text: r.names[language] }, cells, count: cells.filter((c) => c.meta).length };
  });
}

/** Whether a page has the two plates of standard formats, which are to stand next to each other. */
export const showsPairs = (shelves: Shelf[]): boolean => shelves.some((s) => s.cells.some((c) => c.meta?.country === FORMAT_COUNTRY));

/** Cells of the longest set of a family: what a row has to hold to show each of its sets whole. */
export const longestSet = (family: TemplateMeta[]): number => Math.max(0, ...seriesShelves(family, "format", "en").map((s) => s.cells.length));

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
/** By the plates of a country, then by language, then by place. */
const heads = new WeakMap<TemplateMeta[], Partial<Record<Language, Map<string | undefined, string | null>>>>();

/** "China" for the plates of China, most of which are called "China · …"; null when there is no such word. */
function commonHead(country: TemplateMeta[], place: string | undefined, language: Language): string | null {
  let known = heads.get(country);
  if (!known) heads.set(country, (known = {}));
  // All places in one pass: a country can have as many places as it has plates.
  const byPlace = (known[language] ??= new Map(
    [...Map.groupBy(country, (m) => m.subdivision)].map(([code, metas]) => {
      const counts = new Map<string, number>();
      for (const m of metas) counts.set(headOf(m.names[language]), (counts.get(headOf(m.names[language])) ?? 0) + 1);
      const [first] = [...counts].sort((a, b) => b[1] - a[1]);
      return [code, first && first[1] * 2 >= metas.length ? first[0] : null];
    }),
  ));
  return byPlace.get(place) ?? null;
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
