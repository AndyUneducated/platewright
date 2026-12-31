import { describe, expect, it } from "vitest";
import { translate } from "../../src/i18n";
import { buildCatalogue, captionOf, flatten, labelText, longestSet, nodeAt, pathOf, placeOf, resultShelves, seriesShelves, shelvesOf, showsPairs, showsSets, trail, SHELF_FROM, UNDIVIDED, WHOLE_SCENE, type CatalogueNode, type Label, type Shelf } from "../../src/templates/catalogue";
import { SCENES, type Scene } from "../../src/model/types";
import { ERAS } from "../../src/templates/subdivisions";
import { byClass, CLASSES, classOf, readEra } from "../../src/templates/classes";
import { EVERYWHERE, filterTemplates, loadLibrary, type TemplateMeta } from "../../src/templates/library";
import { gridFor } from "../../src/ui/grid";

const { list: builtIn } = await loadLibrary();

const { compare } = new Intl.Collator("en");
const tree = buildCatalogue(builtIn, "en");
const byPath = new Map(flatten(tree).map((n) => [n.path, n]));
const at = (path: string) => byPath.get(path)!;
const names = (nodes: CatalogueNode[]) => nodes.map((n) => ("text" in n.label ? n.label.text : "key" in n.label ? n.label.key : ""));
const view = { language: "en", setsBy: "format" } as const;
const shelves = (path: string, metas = at(path).metas) => shelvesOf(at(path), metas, view);
const labelIn = (language: "en" | "zh") => (label: Label) => labelText(label, (key) => translate(language, key));
const captionsOf = (shelf: Shelf, language: "en" | "zh" = "en") => shelf.cells.map((c) => captionOf(c, labelIn(language)));
const titlesOf = (list: Shelf[], language: "en" | "zh" = "en") => list.map((s) => labelIn(language)(s.title));
/** A template of a list made for a test, so that plates added to the library change nothing. */
const made = (id: string, more: Partial<TemplateMeta> = {}) => ({ id, names: { en: id, zh: id }, country: "JP", continent: "asia", category: "passenger", ...more }) as TemplateMeta;
/** The shelves of a node of a catalogue of such templates. */
const shelvesIn = (path: string, list: TemplateMeta[], metas?: TemplateMeta[], language: "en" | "zh" = "en") => {
  const node = flatten(buildCatalogue(list, language)).find((n) => n.path === path)!;
  return shelvesOf(node, metas ?? node.metas, { language, setsBy: "format" });
};
const ids = (list: { cells: { meta: TemplateMeta | null }[] }) => list.cells.map((c) => c.meta?.id);

describe("the era of a template", () => {
  it.each([
    [undefined, undefined, false, true],
    ["2011-present", 2011, false, true],
    ["c. 2010-present", 2010, false, true],
    ["October 2026-present", 2026, false, true],
    ["late 1990s-present", 1990, false, true],
    ["1996-", 1996, false, true],
    ["present", undefined, false, true],
    ["1996 series", 1996, false, true],
    ["current in 2025", 2025, false, true],
    ["2025 (current design)", 2025, false, true],
    ["1985-present (current serial format since 2025)", 1985, false, true],
    ["1992-2023", 1992, true, true],
    ["c. 1995-c. 2012", 1995, true, true],
    ["1994-2010s", 1994, true, true],
    ["1998-2009 (stickers until 2012)", 1998, true, true],
    ["until October 2026", 2026, true, true],
    ["until c. 1975", 1975, true, true],
    ["1970s", 1970, true, true],
    ["2022-2022", 2022, true, true],
    ["current in 2022", 2022, false, true],
    ["1998-?", 1998, true, true],
    ["c. 2000-?", 2000, true, true],
    ["2016", 2016, false, false],
    ["c. 2022", 2022, false, false],
  ])("%s", (era, from, ended, clear) => expect(readEra(era)).toEqual({ ...(from === undefined ? {} : { from }), ended, clear }));
  it("is unclear only for a bare year", () => {
    const unclear = builtIn.filter((m) => !readEra(m.era).clear);
    expect(unclear.every((m) => /^(c\. )?\d{4}$/.test(m.era!))).toBe(true);
    expect(unclear.map((m) => m.id)).toEqual([]);
  });
  it("puts dated plates that a later one replaced among the historic ones", () => {
    const classes = (...list: string[]) => list.map((id) => classOf(builtIn.find((m) => m.id === id)!));
    expect(new Set(classes("ca-nl-2022", "ca-nl-2024", "ca-on-2020", "ca-qc-1977", "pa-motorcycle", "pa-standard", "pa-taxi", "us-il-dealer"))).toEqual(new Set(["historic"]));
    expect(classes("us-interior-equipment", "ca-nl-standard")).toEqual(["current", "current"]);
  });
});

describe("classes of a real country", () => {
  const plate = (id: string, category: string, era?: string) => ({ id, category, era, names: { en: id, zh: id } }) as TemplateMeta;
  it("follow from category and era", () => {
    const of = (category: string, era?: string) => classOf(plate("x", category, era));
    for (const c of ["passenger", "commercial", "motorcycle", "electric", "other"]) expect(of(c), c).toBe("current");
    expect([of("police"), of("government"), of("military"), of("diplomatic"), of("temporary"), of("historic")]).toEqual(["official", "official", "military", "diplomatic", "temporary", "historic"]);
    expect([of("police", "1990-2005"), of("passenger", "1990-present"), of("historic", "1990-present")]).toEqual(["historic", "current", "historic"]);
  });
  it("begin with the standard plate, then go by category and name; historic ones by age", () => {
    const list = [
      plate("b-taxi", "commercial"), plate("a-other", "other"), plate("z-passenger", "passenger"), plate("m-standard", "passenger"), plate("a-taxi", "commercial"), plate("a-bike", "motorcycle"),
      plate("no-date", "historic"), plate("h-1990", "historic", "1990-2000"), plate("a-1990", "passenger", "1990-1999"), plate("z-1950", "historic", "c. 1950-1960"),
    ];
    expect(byClass(list, "en", compare).map((c) => [c.id, c.metas.map((m) => m.id)])).toEqual([
      ["current", ["m-standard", "z-passenger", "a-taxi", "b-taxi", "a-bike", "a-other"]],
      ["historic", ["z-1950", "a-1990", "h-1990", "no-date"]],
    ]);
  });
  it("hold every template once", () => {
    const all = byClass(builtIn, "en", compare);
    expect(all.map((c) => c.id)).toEqual([...CLASSES]);
    expect(new Set(all.flatMap((c) => c.metas)).size).toBe(builtIn.length);
  });
});

describe("the catalogue", () => {
  it("has groups, countries by name, and sets and national plates before subdivisions", () => {
    expect(tree.map((n) => n.path)).toEqual(["blank", "asia", "europe", "north-america", "south-america", "africa", "oceania", "fictional"]);
    const europe = names(at("europe").children);
    expect(europe).toEqual([...europe].sort(compare));
    for (const node of [...byPath.values()].filter((n) => n.kind === "country")) {
      const places = new Set(node.metas.map((m) => m.subdivision ?? "national"));
      const divided = node.metas.some((m) => m.subdivision);
      expect(node.children.map((c) => c.kind), node.path).toEqual([...(node.metas.some((m) => m.series) ? ["sets"] : []), ...(divided ? Array(places.size).fill("subdivision") : [])]);
    }
    const states = names(at("north-america/us").children);
    expect(states[0]).toBe("catalogue.national");
    expect(states).toHaveLength(52);
    expect(states.slice(1)).toEqual(states.slice(1).sort(compare));
    expect(names(at("fictional/xw").children)[0]).toBe("catalogue.sets");
    expect(at("fictional/xw/sets").children.map((n) => [n.path, n.kind, n.metas.length])).toEqual([["china", 208], ["ilmara", 25], ["vedra", 27], ["ranova", 57]].map(([id, n]) => [`fictional/xw/sets/${id}`, "family", n]));
    expect(buildCatalogue(builtIn, "zh").flatMap((n) => flatten([n])).filter((n) => n.kind === "family" && n.country === "XW").map((n) => n.label)).toEqual(["中国", "伊尔马拉", "维德拉", "拉诺瓦"].map((text) => ({ text })));
    expect(names(at("blank").children)).toEqual(["Standard sizes", "Standard formats", "Real styles", "Invented styles"]);
    expect(names(at("blank/xb").children)).toEqual(["Long", "North American shape", "Two lines or square", "Motorcycle and small"]);
    expect(names(at("blank/xs").children)).toEqual(["Europe", "North America", "East Asia", "South and Southeast Asia", "Middle East", "Latin America", "Oceania", "Africa", "General"]);
    expect(names(at("blank/xv").children)).toEqual(["Retro", "Landscape", "Minimal and formal", "Graphic and technical"]);
  });
  it("counts every template once at every level, sets aside", () => {
    expect(tree.reduce((n, g) => n + g.metas.length, 0)).toBe(builtIn.length);
    for (const node of byPath.values()) {
      const below = node.children.filter((c) => c.kind !== "sets");
      if (below.length > 0) expect(below.reduce((n, c) => n + c.metas.length, 0), node.path).toBe(node.metas.length);
    }
  });
  it("finds an address, or the nearest one above it", () => {
    expect(nodeAt(byPath, "north-america/us/us-tx")).toBe(at("north-america/us/us-tx"));
    expect(nodeAt(byPath, "north-america/us/us-zz")).toBe(at("north-america/us"));
    expect(nodeAt(byPath, "asia/zz/zz-1")).toBe(at("asia"));
    expect(nodeAt(byPath, "fictional/xw/sets/atlantis")).toBe(at("fictional/xw/sets"));
    expect(nodeAt(byPath, "nowhere")).toBeUndefined();
    expect(nodeAt(byPath, "")).toBeUndefined();
    expect(trail(at("fictional/xw/sets")).map((n) => n.path)).toEqual(["fictional", "fictional/xw", "fictional/xw/sets"]);
  });
  it("shares places with the editor's list, which knows no sets", () => {
    for (const node of byPath.values()) expect(pathOf(placeOf(node))).toBe(node.path.replace(/\/sets.*/, ""));
    expect(pathOf(EVERYWHERE)).toBe("");
    expect(pathOf({ ...EVERYWHERE, group: "mine" })).toBe("mine");
  });
});

describe("shelves", () => {
  it("of every node hold its plates, each once", () => {
    for (const node of byPath.values()) {
      // Without the empty place in the sets of Vedra.
      const cells = shelves(node.path).flatMap((s) => ids(s)).filter((id) => id !== undefined);
      expect(cells.length, node.path).toBe(node.metas.length);
      expect(new Set(cells).size, node.path).toBe(node.metas.length);
    }
  });
  it("of a group are its countries, with a flag unless they are collections", () => {
    expect(shelves("oceania").map((s) => s.path)).toEqual(at("oceania").children.map((n) => n.path));
    expect(shelves("oceania").every((s) => s.flag)).toBe(true);
    expect(shelves("blank").some((s) => s.flag)).toBe(false);
  });
  it("of the standard formats hold the neutral and the coloured plate of each side by side", () => {
    const pairsOf = (shelf: Shelf) => shelf.cells.map((c) => c.meta!.plateFormat!);
    for (const path of ["blank/xs", ...at("blank/xs").children.map((n) => n.path)]) {
      for (const shelf of shelves(path)) {
        const formats = pairsOf(shelf);
        expect(formats.map((f) => f.kind), path).toEqual(formats.map((_, i) => (i % 2 === 0 ? "neutral" : "coloured")));
        for (let i = 0; i < formats.length; i += 2) expect(formats[i]!.id, path).toBe(formats[i + 1]!.id);
      }
    }
    const [all] = shelves("blank").filter((s) => s.path === "blank/xs");
    for (const [i, f] of pairsOf(all!).entries()) if (i % 2) expect(f.id).toBe(pairsOf(all!)[i - 1]!.id);
    expect(["blank", "blank/xs", "blank/xs/xs-eu", "blank/xr", "europe"].map((path) => showsPairs(shelves(path)))).toEqual([true, true, true, false, false]);
    expect(shelves("blank/xs/xs-eu")[0]!.cells.slice(0, 2).map((c) => c.caption)).toEqual(["EU single line · neutral", "EU single line · coloured"]);
  });
  it("of the real styles begin with those of a format", () => {
    const orders = shelves("blank/xr/xr-eu")[0]!.cells.map((c) => c.meta!.plateFormat?.order ?? Infinity);
    expect(orders[0]).toBe(1);
    expect(orders).toEqual([...orders].sort((a, b) => (a === b ? 0 : a - b)));
  });
  it("of a country are its classes, unless it is small", () => {
    const large = [...byPath.values()].filter((n) => n.kind === "country" && n.flag && !n.children.some((c) => c.kind === "subdivision") && n.metas.length > UNDIVIDED);
    expect(large.length).toBeGreaterThan(20);
    for (const n of large) {
      const own = shelves(n.path).filter((s) => !s.path);
      const order = [...CLASSES, "other"];
      expect(own.map((s) => s.id), n.path).toEqual(order.filter((id) => own.some((s) => s.id === id)));
      for (const s of own) if (s.id !== "other") expect(new Set(s.cells.map((c) => classOf(c.meta!))), `${n.path} ${s.id}`).toEqual(new Set([s.id]));
    }
    const small = [...byPath.values()].filter((n) => n.kind === "country" && n.flag && n.children.length === 0 && n.metas.length <= UNDIVIDED);
    expect(small.length).toBeGreaterThan(100);
    for (const n of small) expect(shelves(n.path).map((s) => s.id), n.path).toEqual(["all"]);
  });
  it("of a country stay divided when a filter leaves few plates", () => {
    const few = at("asia/cn").metas.slice(0, 2);
    expect(shelves("asia/cn", few).map((s) => s.id)).not.toContain("all");
    expect(shelves("asia/cn", [])).toEqual([]);
  });
  it("of a country gather its small classes at the end, each caption with its class", () => {
    const plate = (en: string, zh: string, category: TemplateMeta["category"]) => made(en, { names: { en: `Japan · ${en}`, zh: `日本 · ${zh}` }, category });
    const list = [
      plate("Private", "自用", "passenger"), plate("Rental", "租赁", "commercial"), plate("Truck", "货车", "commercial"),
      plate("Imperial household", "皇室用车", "government"), plate("Forces", "自卫队", "military"), plate("Diplomatic", "外交", "diplomatic"),
      plate("Dealer", "经销商", "temporary"), plate("Temporary permit", "临时许可", "temporary"),
      plate("1951", "1951", "historic"), plate("1955", "1955", "historic"), plate("1962", "1962", "historic"),
    ];
    const japan = shelvesIn("asia/jp", list);
    expect(japan.map((s) => [s.id, s.count])).toEqual([["current", 3], ["historic", 3], ["other", 5]]);
    expect(japan[2]!.title).toEqual({ key: "shelf.other" });
    expect(captionsOf(japan[2]!)).toEqual(["Police and official · Imperial household", "Military · Forces", "Diplomatic", "Temporary · Dealer", "Temporary permit"]);
    expect(captionsOf(shelvesIn("asia/jp", list, list, "zh")[2]!, "zh")[0]).toBe("警用与公务 · 皇室用车");
    expect(captionsOf(japan[0]!)[0]).toBe("Private");
  });
  it("of a country leave a single small class alone", () => {
    expect(shelves("asia/my").map((s) => [s.id, s.count])).toEqual([["current", 8], ["diplomatic", 1]]);
    // A filter can make two of them small.
    const some = at("asia/my").metas.filter((m) => m.category === "diplomatic" || m.id === "my-standard");
    expect(some).toHaveLength(2);
    expect(shelves("asia/my", some).map((s) => [s.id, s.count])).toEqual([["other", 2]]);
  });
  it("of a country with sets but no states are its classes, then its sets", () => {
    const china = at("asia/cn");
    const sets = at("asia/cn/sets");
    expect(china.children).toEqual([sets]);
    expect(sets).toMatchObject({ kind: "sets", label: { key: "catalogue.sets" }, metas: china.metas.filter((m) => m.series) });
    const list = shelves("asia/cn");
    const own = list.filter((s) => !s.path);
    expect(list.slice(0, own.length)).toEqual(own);
    expect(own.flatMap(ids).toSorted()).toEqual(china.metas.filter((m) => !m.series).map((m) => m.id).toSorted());
    const families = sets.children.length > 0 ? sets.children : [sets];
    expect(families.map((f) => new Set(f.metas.map((m) => m.series!.family.id)).size)).toEqual(families.map(() => 1));
    expect(list.slice(own.length).map((s) => [s.path, s.count])).toEqual(families.map((f) => [f.path, f.metas.length]));
    // The page of a family holds whole sets.
    for (const f of families) expect(shelves(f.path).map((s) => s.id), f.path).toEqual([...new Map(f.metas.map((m) => [m.series!.order, m.series!.id]))].sort(([a], [b]) => a - b).map(([, id]) => `format:${id}`));
  });
  it("of a country with states are the states, national plates first", () => {
    const list = shelves("north-america/us");
    expect(list).toHaveLength(52);
    expect(list[0]).toMatchObject({ title: { key: "catalogue.national" }, path: "north-america/us/national", count: at("north-america/us/national").metas.length });
    expect(shelves("north-america/us/us-tx")[0]).toMatchObject({ id: "current" });
  });
  it("of a place of Homeworld are its own plates, then its sets", () => {
    const [own, sets] = shelves("fictional/xw/xw-cm");
    expect(own!.cells.some((c) => c.meta?.series)).toBe(false);
    expect(sets).toMatchObject({ title: { key: "catalogue.sets" }, path: "fictional/xw/sets/china", count: 104 });
    for (const [place, family, count] of [["xw-cn", "china", 104], ["xw-il", "ilmara", 25], ["xw-ve", "vedra", 27], ["xw-ra", "ranova", 57]] as const) {
      const list = shelves(`fictional/xw/${place}`);
      expect(list.map((s) => s.id), place).toEqual(["all", `fictional/xw/sets/${family}`]);
      expect(list[1], place).toMatchObject({ path: `fictional/xw/sets/${family}`, count });
    }
    expect(shelves("fictional/xw/xw-us")).toHaveLength(1);
  });
  it("name a plate without the place that the shelf names", () => {
    const caption = (path: string, id: string) => shelves(path).flatMap((s) => s.cells).find((c) => c.meta?.id === id)!.caption;
    expect(caption("north-america/us/us-ak", "us-ak-dealer")).toBe("Dealer");
    expect(caption("north-america/us", "us-ak-dealer")).toBe("Dealer");
    expect(caption("north-america", "us-ak-dealer")).toBe("Alaska · Dealer");
    expect(caption("europe/de", "de-ddr")).toBe("East Germany · 1953 format");
    expect(caption("oceania", "wf-standard")).toBe("Wallis and Futuna");
    expect(caption("fictional/xw/xw-cm", "xw-cn-u03-beijing")).toBe("Beijing · Unified format 3 (theme colour)");
  });
  it("of a search are the countries with 3 matches or more, then the others by group", () => {
    const found = filterTemplates(builtIn, { query: "standard" });
    const list = resultShelves(tree, found, "en");
    expect(list.reduce((n, s) => n + s.count, 0)).toBe(found.length);
    const all = list.flatMap((s) => ids(s));
    expect(new Set(all)).toEqual(new Set(found.map((m) => m.id)));
    const paths = list.map((s) => s.path!);
    const first = paths.findIndex((p) => !p.includes("/"));
    expect(first).toBeGreaterThan(0);
    expect(list.slice(0, first).every((s) => s.count >= 3 && s.path!.includes("/"))).toBe(true);
    // One shelf at most for each group, in the order of the tree.
    expect(paths.slice(first)).toEqual(tree.map((n) => n.path).filter((p) => paths.includes(p)));
    const [spain] = resultShelves(tree, filterTemplates(builtIn, { query: "es-standard" }), "en");
    expect(spain).toMatchObject({ path: "europe", title: { key: "group.europe" }, count: 1 });
    expect(captionsOf(spain!)).toEqual(["Spain"]);
  });
  it("of a search for a word that many countries have once are few", () => {
    const found = filterTemplates(builtIn, { query: "出租" });
    expect(new Set(found.map((m) => m.country)).size).toBeGreaterThan(30);
    const list = resultShelves(tree, found, "en");
    // Countries with three matches or more first, then one gathered shelf a group. Which countries those are
    // changes as plates are added, so the list is not spelled out.
    const paths = list.map((s) => s.path ?? "");
    const own = paths.filter((p) => p.includes("/"));
    expect(paths.slice(0, own.length)).toEqual(own);
    expect(own).toContain("north-america/us");
    expect(paths.slice(own.length)).toEqual(["blank", "asia", "europe", "north-america", "south-america", "africa", "oceania", "fictional"].filter((g) => paths.includes(g)));
    expect(paths.length).toBeLessThan(20);
    expect(captionsOf(list.find((s) => s.path === "south-america")!)).toContain("Peru · Taxi");
  });
  it("of a search name the country once", () => {
    const captions = (query: string) => resultShelves(tree, filterTemplates(builtIn, { query }), "en").flatMap((s) => captionsOf(s));
    expect(captions("wf-standard")).toEqual(["Wallis & Futuna"]);
    expect(captions("ps-standard")).toEqual(["Palestine (West Bank)"]);
    expect(captions("ca-ab-dealer")).toEqual(["Canada · Alberta, dealer"]);
  });
});

describe("eras and scenes", () => {
  const eras = ERAS["XF"]!;
  /** `counts` plates of each setting of the scene, in an era of Dreamlands. */
  const plates = (scene: Scene, counts: Record<string, number>, subdivision = "XF-NF") =>
    Object.entries(counts).flatMap(([id, n]) => Array.from({ length: n }, (_, i) => made(`no-${scene}-${id}-${String(i).padStart(2, "0")}`, { country: "XF", continent: "fictional", subdivision, scene, setting: { id, names: { en: `The ${id}`, zh: `设定${id}` } } })));
  const future = "fictional/xf/xf-nf";
  const summary = (list: Shelf[]) => list.map((s) => [s.id, s.count]);

  it("divide Dreamlands, the eras in their own order", () => {
    for (const [language, words] of [["en", ["Retro", "Modern", "Future", "Far future"]], ["zh", ["复古", "现代", "未来", "超未来"]]] as const) {
      const node = flatten(buildCatalogue(builtIn, language)).find((n) => n.path === "fictional/xf")!;
      expect(node.children.map((c) => c.subdivision)).toEqual(eras);
      expect(names(node.children)).toEqual(words);
      expect(names([node])).toEqual([language === "en" ? "Dreamlands" : "幻境"]);
    }
    expect(shelves("fictional/xf").map((s) => [s.path, s.count])).toEqual(eras.map((e) => `fictional/xf/${e.toLowerCase()}`).map((path) => [path, at(path).metas.length]));
  });
  it("of the library fill the shelves in the order of the scenes, none of them too long", () => {
    for (const era of eras) {
      const list = shelves(`fictional/xf/${era.toLowerCase()}`);
      const scenes = list.filter((s) => s.id !== "other").map((s) => SCENES.findIndex((scene) => s.id.split("/").includes(scene)));
      expect(scenes, era).toEqual(scenes.toSorted((a, b) => a - b));
      expect(scenes, era).not.toContain(-1);
      for (const s of list) if (SCENES.some((scene) => scene === s.id)) expect(s.count, `${era} ${s.id}`).toBeLessThanOrEqual(WHOLE_SCENE);
    }
  });
  it("have a shelf for each scene, without the empty ones", () => {
    const list = [...plates("rites", { a: 3 }), ...plates("sea", { a: 4 }), ...plates("land", { a: 5 })];
    expect(summary(shelvesIn(future, list))).toEqual([["land", 5], ["sea", 4], ["rites", 3]]);
    expect(titlesOf(shelvesIn(future, list))).toEqual(["Land", "Sea", "Rites and games"]);
    expect(titlesOf(shelvesIn(future, list, list, "zh"), "zh")).toEqual(["大地", "海洋", "仪式与竞技"]);
  });
  it("are not divided when they are small, and small scenes are gathered", () => {
    expect(summary(shelvesIn(future, [...plates("sea", { a: 3 }), ...plates("land", { a: 3 })]))).toEqual([["all", UNDIVIDED]]);
    const list = [...plates("land", { a: 5 }), ...plates("sea", { a: 1 }), ...plates("deep", { a: 2 })];
    expect(summary(shelvesIn(future, list))).toEqual([["land", 5], ["other", 3]]);
    expect(captionsOf(shelvesIn(future, list)[1]!)).toEqual(["Sea · no-sea-a-00", "Deep space · no-deep-a-00", "Deep space · no-deep-a-01"]);
    expect(summary(shelvesIn(future, [...plates("land", { a: 6 }), ...plates("sea", { a: 1 })]))).toEqual([["land", 6], ["sea", 1]]);
  });
  it("divide a scene by setting above 30 plates, the largest first, then by name", () => {
    const rest = plates("sky", { a: 4 });
    expect(WHOLE_SCENE).toBe(30);
    expect(summary(shelvesIn(future, [...rest, ...plates("land", { a: 10, b: 20 })]))).toEqual([["land", 30], ["sky", 4]]);
    const list = [...rest, ...plates("land", { d: 8, b: 13, c: 8, a: 2 })];
    const divided = shelvesIn(future, list);
    expect(summary(divided)).toEqual([["land/b", 13], ["land/c", 8], ["land/d", 8], ["other/land", 2], ["sky", 4]]);
    expect(titlesOf(divided)).toEqual(["Land · The b", "Land · The c", "Land · The d", "Land · Other", "Sky"]);
    expect(titlesOf(shelvesIn(future, list, list, "zh"), "zh").slice(0, 4)).toEqual(["大地 · 设定b", "大地 · 设定c", "大地 · 设定d", "大地 · 其他"]);
    // A filter that leaves 30 or fewer leaves one shelf.
    expect(summary(shelvesIn(future, list, list.slice(0, 30)))).toEqual([["land", 26], ["sky", 4]]);
  });
  it("gather settings with fewer than 3 plates, each caption with its setting", () => {
    const divided = shelvesIn(future, plates("minds", { a: 27, b: SHELF_FROM, c: SHELF_FROM - 1, d: 1 }));
    expect(summary(divided)).toEqual([["minds/a", 27], ["minds/b", 3], ["other/minds", 3]]);
    expect(captionsOf(divided[2]!)).toEqual(["The c · no-minds-c-00", "The c · no-minds-c-01", "The d · no-minds-d-00"]);
    expect(summary(shelvesIn(future, plates("minds", { a: 30, b: 1 })))).toEqual([["minds/a", 30], ["other/minds", 1]]);
    const loose = made("loose", { country: "XF", continent: "fictional", subdivision: "XF-NF", scene: "minds" });
    expect(captionsOf(shelvesIn(future, [...plates("minds", { a: 30, b: 1 }), loose])[1]!)).toEqual(["The b · no-minds-b-00", "loose"]);
    // Nothing small, nothing gathered.
    expect(summary(shelvesIn(future, plates("minds", { a: 16, b: 15 })))).toEqual([["minds/a", 16], ["minds/b", 15]]);
  });
  it("follow the scenes, not the collection: without them a place of a collection is one shelf", () => {
    const list = plates("land", { a: 5 }).concat(plates("sea", { a: 5 })).map(({ scene: _, ...m }) => m as TemplateMeta);
    expect(summary(shelvesIn(future, list))).toEqual([["all", 10]]);
  });
});

describe("shelves of sets", () => {
  const sets = (family: string) => at(`fictional/xw/sets/${family}`).metas;
  const by = (family: string, setsBy: "format" | "place", language: "en" | "zh" = "en") => shelvesOf(at(`fictional/xw/sets/${family}`), sets(family), { language, setsBy });
  const gaps = (list: Shelf[]) => list.flatMap((s) => s.cells.filter((c) => !c.meta).map((c) => `${s.id} ${c.caption}`));
  const titles = (list: Shelf[]) => list.map((s) => ("text" in s.title ? s.title.text : "key" in s.title ? s.title.key : ""));

  it("of all families are one for each, led by whole sets", () => {
    const list = shelves("fictional/xw/sets");
    expect(list.map((s) => [s.id, s.path, s.count])).toEqual([["china", 208], ["ilmara", 25], ["vedra", 27], ["ranova", 57]].map(([id, n]) => [`fictional/xw/sets/${id}`, `fictional/xw/sets/${id}`, n]));
    expect(titles(list)).toEqual(["China", "Ilmara", "Vedra", "Ranova"]);
    expect(list[0]!.cells.slice(0, 8).every((c) => c.meta!.series!.id === "cn-unified-01")).toBe(true);
    expect(captionsOf(list[1]!)[0]).toBe("Vellamaa · Ilmaran Union 1 (first issue, three oars)");
    // They do not depend on the grouping, which has no switch there.
    expect(shelvesOf(at("fictional/xw/sets"), at("fictional/xw/sets").metas, { language: "en", setsBy: "place" })).toEqual(list);
  });
  it("of China are 26 formats of 8 places, or 8 places of 26 formats", () => {
    expect(by("china", "format").map((s) => s.count)).toEqual(Array(26).fill(8));
    const places = by("china", "place", "zh");
    expect(places.map((s) => s.count)).toEqual(Array(8).fill(26));
    expect(places[4]!.title).toEqual({ text: "北京" });
    expect(places[4]!.cells[2]!.caption).toBe("统一式 3（主题色）");
  });
  it("of Ilmara are 5 formats of 5 members", () => {
    expect(by("ilmara", "format").map((s) => s.cells.length)).toEqual(Array(5).fill(5));
    expect(titles(by("ilmara", "place"))).toEqual(["Vellamaa", "Stroomland", "Revon", "Valkenoord", "Union District"]);
    expect([...gaps(by("ilmara", "format")), ...gaps(by("ilmara", "place"))]).toEqual([]);
  });
  it("of Vedra share 7 columns, with a gap where the coaches have no Talash", () => {
    const list = by("vedra", "format");
    expect(list.map((s) => s.count)).toEqual([7, 7, 6, 7]);
    expect(gaps(list)).toEqual(["format:vedra-03 Talash"]);
    for (const s of list) expect(s.cells.map((c) => c.caption)).toEqual(["Vania", "Kastria", "Trivale", "Severna", "Talash", "Kalmira", "Miroport"]);
    // The shelf of a place holds what there is.
    const places = by("vedra", "place");
    expect(places.map((s) => s.cells.length)).toEqual([4, 4, 4, 4, 3, 4, 4]);
    expect(gaps(places)).toEqual([]);
  });
  it("of Ranova hold the members of each bloc, without gaps", () => {
    const list = by("ranova", "format");
    expect(list.map((s) => s.cells.length)).toEqual([7, 7, 7, 7, 4, 4, 21]);
    expect(list[4]!.cells.map((c) => c.caption)).toEqual(["Tsimarovo", "Kabola", "Menavaly", "Archangel State"]);
    const places = by("ranova", "place");
    expect(places).toHaveLength(27);
    expect(places.reduce((n, s) => n + s.count, 0)).toBe(57);
    expect(places.find((s) => s.id === "place:avaratsy")!.cells.map((c) => c.caption)).toEqual(["Secular Accord · Common plate", "Secular Accord · Trade lane", "Ambaro humanitarian corridor"]);
    expect([...gaps(list), ...gaps(places)]).toEqual([]);
  });
  it("share their columns up to 12 members, also when a filter leaves fewer", () => {
    // Two sets: the first of all members but one, the second of all.
    const family = (members: number) => Array.from({ length: members * 2 - 1 }, (_, i) => {
      const [set, n] = i < members - 1 ? [1, i + 1] : [2, i - members + 2];
      const part = (id: string, order: number) => ({ id, order, names: { en: id, zh: id } });
      return { id: `${set}-${n}`, series: { family: part("f", 1), ...part(`set-${set}`, set), member: part(`m-${n}`, n) } } as TemplateMeta;
    });
    expect(seriesShelves(family(12), "format", "en").map((s) => [s.cells.length, s.count])).toEqual([[12, 11], [12, 12]]);
    expect(seriesShelves(family(13), "format", "en").map((s) => [s.cells.length, s.count])).toEqual([[12, 12], [13, 13]]);
    const some = family(13).filter((m) => m.series!.member.order > 10);
    expect(seriesShelves(some, "format", "en", family(13)).map((s) => s.cells.length)).toEqual([2, 3]);
    expect([longestSet(family(12)), longestSet(family(13))]).toEqual([12, 13]);
  });
  it("need as many columns as their longest set", () => {
    expect(["china", "ilmara", "vedra", "ranova"].map((id) => longestSet(sets(id)))).toEqual([8, 5, 7, 21]);
  });
  it("keep a place in the row for what a series lacks", () => {
    const missing = new Set(["xw-cn-u02-north-viking", "xw-cn-u02-sichuan"]);
    const some = sets("china").filter((m) => [1, 2].includes(m.series!.order) && !missing.has(m.id));
    const [first, second] = seriesShelves(some, "format", "en");
    expect(ids(first!)).toHaveLength(8);
    expect(second!.cells.map((c) => c.meta === null)).toEqual([false, true, false, false, false, false, false, true]);
    expect(second!.count).toBe(6);
    // Every column is one place.
    expect(second!.cells.map((c) => c.caption)).toEqual(first!.cells.map((c) => c.caption));
    const viking = seriesShelves(some, "place", "en")[1]!;
    expect(ids(viking)).toEqual(["xw-cn-u01-north-viking"]);
  });
  it("of a country with one family stand on the page of its sets itself", () => {
    const metas = [...sets("vedra"), ...builtIn.filter((m) => m.country === "XW" && !m.series)];
    const nodes = new Map(flatten(buildCatalogue(metas, "en")).map((n) => [n.path, n]));
    const node = nodes.get("fictional/xw/sets")!;
    expect(node.children).toEqual([]);
    expect(showsSets(node)).toBe(true);
    expect(shelvesOf(node, node.metas, view).map((s) => s.id)).toEqual([1, 2, 3, 4].map((n) => `format:vedra-0${n}`));
    const place = nodes.get("fictional/xw/xw-ve")!;
    expect(shelvesOf(place, place.metas, view).at(-1)).toMatchObject({ title: { key: "catalogue.sets" }, path: "fictional/xw/sets", count: 27 });
  });
});

describe("the number of tiles in a row", () => {
  it.each([
    [false, 1094, 1440, 900, 6, 1], [false, 515, 861, 700, 3, 1], [false, 60, 861, 700, 1, 1],
    [true, 340, 390, 844, 2, 2], [true, 550, 600, 900, 3, 2], [true, 700, 760, 1100, 4, 2], [true, 770, 820, 1180, 4, 2],
    [true, 620, 667, 331, 4, 2], [true, 800, 874, 402, 5, 2],
  ])("phone %s, %i px of a window of %i x %i: %i in %i rows", (phone, width, w, h, columns, rows) => expect(gridFor(phone, width, { width: w, height: h })).toEqual({ columns, rows }));
  it.each([
    // All 8 of a set at 1440 px, down to 128 px for each; 26 do not fit.
    [1094, 8, 8, { gap: 6, plate: 67 }], [1066, 8, 8, { gap: 6, plate: 65 }], [1065, 8, 6, undefined], [1094, 26, 6, undefined],
    // Wide enough for tiles of the usual size.
    [1284, 8, 8, undefined], [2200, 8, 8, undefined], [1094, 0, 6, undefined],
  ])("room of %i px for sets of %i: %i, narrow %o", (width, whole, columns, narrow) => expect(gridFor(false, width, { width: 1440, height: 900 }, whole)).toEqual({ columns, rows: 1, ...(narrow ? { narrow } : {}) }));
  it("has an even number of columns where pairs stand", () => {
    const columns = (phone: boolean, width: number, w: number, h: number) => gridFor(phone, width, { width: w, height: h }, 0, true).columns;
    expect([columns(false, 150, 1440, 900), columns(false, 474, 1440, 900), columns(false, 798, 1440, 900), columns(false, 960, 1440, 900)]).toEqual([1, 2, 4, 6]);
    expect([columns(true, 340, 390, 844), columns(true, 600, 640, 900), columns(true, 800, 844, 390)]).toEqual([2, 2, 4]);
  });
  it("does not depend on sets on a phone", () => expect(gridFor(true, 340, { width: 390, height: 844 }, 8)).toEqual({ columns: 2, rows: 2 }));
});
