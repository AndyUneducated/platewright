import { spawnSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { readTemplateFiles, readTemplates, renderNode, ROOT } from "../../scripts/lib/node";
import { CONTINENTS, coverageOf, folderFor, qualityOf, readPlan, subdivisionsOf } from "../../scripts/lib/plan";
import { renderThumbs, ThumbCache } from "../../scripts/lib/thumbs";
import { validateTemplates } from "../../scripts/lib/validate-templates";
import { BLANK_COUNTRIES, FICTIONAL_COUNTRIES, PSEUDO_COUNTRIES, SCENES, type Template, type TextLayer } from "../../src/model/types";
import { isPlateOpaque } from "../../src/render/render";
import { countryName, countryNames, isNamed } from "../../src/templates/countries";
import { EVERYWHERE, filterDesigns, filterTemplates, loadFirstTemplate, loadLibrary, NATIONAL, placeMenus, subdivisionName, type Place } from "../../src/templates/library";
import { ERAS } from "../../src/templates/subdivisions";
import { sampleDesign } from "./helpers";

const { list: builtIn } = await loadLibrary();

const files = readTemplateFiles();
const plan = readPlan();

describe("template files", () => {
  it("have the one a new visitor starts with, which is loaded by its path", async () => {
    expect((await loadFirstTemplate()).id).toBe("cn-passenger-blue");
  });
  it("are marked in the index when the background shows through them", () => {
    const clear = readTemplates().filter((t) => !isPlateOpaque(t.design)).map((t) => t.id).sort();
    expect(clear).toContain("xf-water-tender");
    expect(builtIn.filter((m) => m.clear).map((m) => m.id).sort()).toEqual(clear);
  });
  it("are all valid", async () => {
    const problems = await validateTemplates(files, plan);
    expect(problems.filter((p) => p.level === "error")).toEqual([]);
  });
  it("have an era that says whether the plate is still issued", async () => {
    const unclear = (await validateTemplates(files, plan)).filter((p) => /^era /.test(p.message));
    expect(unclear.map((p) => [p.level, path.basename(p.file, ".json")])).toEqual([]);
  });
  it.each(readTemplates().map((t) => [t.id, t] as const))("%s renders", async (_, t) => {
    const svg = await renderNode(t.design);
    expect(svg).toMatch(/^<svg [\s\S]*<\/svg>$/);
    expect(svg).not.toContain("NaN");
    expect(svg).not.toContain("undefined");
  });
});

describe("the validator", () => {
  const good = files.find((f) => f.file.endsWith("de-standard.json"))!;
  const problemsOf = async (change: (t: Template) => void, file = good.file) => {
    const json = structuredClone(good.json) as Template;
    change(json);
    return (await validateTemplates([{ file, json }], plan)).filter((p) => p.level === "error").map((p) => p.message).join("\n");
  };
  const serial = (t: Template) => t.design.layers.find((l) => l.role === "serial")!;
  it.each([["2016", true], ["c. 2022", true], ["long ago", true], ["2016-present", false], ["2016-2016", false], ["1970s", false], [undefined, false]])("warns about the era %s: %s", async (era, warns) => {
    const problems = await validateTemplates([{ file: good.file, json: { ...(good.json as Template), era } }], plan);
    expect(problems.map((p) => p.level)).toEqual(warns ? ["warning"] : []);
  });
  describe("blank templates", () => {
    const { json } = files.find((f) => f.file.endsWith("/blank-440.json"))!;
    const names = { en: "Test format", zh: "测试版型" };
    const make = (change: object) => JSON.parse(JSON.stringify(Object.assign(structuredClone(json) as Template, { id: "blank-x" }, change))) as Template;
    const errors = async (list: Template[], file?: string) =>
      (await validateTemplates(list.map((t) => ({ file: file ?? `blank/${t.country.toLowerCase()}/${t.id}.json`, json: t })), plan)).filter((p) => p.level === "error").map((p) => p.message).join("\n");
    const format = (kind: string, change: object = {}) => ({ id: "test", order: 1, names, kind, ...change });
    const pair = (neutral: object = {}, coloured: object = {}) => ["neutral", "coloured"].map((kind, i) => make({ id: `xs-${kind}`, country: "XS", subdivision: "XS-EU", plateFormat: format(kind), sources: ["https://example.org/"], notes: "From a test.", ...[neutral, coloured][i] }));
    it.each([["XB", "XB-LO"], ["XR", "XR-EU"], ["XV", "XV-RE"]])("are accepted in the collection %s, and only there", async (country, subdivision) => {
      expect(await errors([make({ country, subdivision })])).toBe("");
      expect(await errors([make({ country, subdivision })], "blank/zz/blank-x.json")).toContain(`templates/blank/${country.toLowerCase()}/`);
      expect(await errors([make({ country, subdivision, fidelity: "fictional" })])).toContain("go together");
      expect(await errors([make({ country, subdivision: undefined })])).toBe(`a blank plate needs a subdivision, its group in ${country}`);
      expect(await errors([make({ country, subdivision: `${country}-ZZ` })])).toContain("is not in src/templates/subdivisions.ts");
    });
    it("make a standard format in pairs that agree", async () => {
      expect(await errors(pair())).toBe("");
      expect(await errors(pair().slice(0, 1))).toBe('format "test" has no coloured plate');
      expect(await errors(pair({}, { plateFormat: format("neutral") }))).toBe('format "test" already has a neutral plate: xs-neutral\nformat "test" has no coloured plate');
      expect(await errors(pair({}, { plateFormat: format("coloured", { names: { en: "Other", zh: "别的" } }) }))).toBe('format "test" has another order or other names in xs-neutral');
      expect(await errors(pair({}, { subdivision: "XS-AF" }))).toBe('format "test" is in XS-EU in xs-neutral');
      const [neutral, coloured] = pair() as [Template, Template];
      coloured.design.plate.height += 1;
      (coloured.design.layers[0] as { height: number }).height += 1;
      expect(await errors([neutral, coloured])).toBe('format "test" has another size in xs-neutral');
      const other = pair().map((t) => ({ ...t, id: `${t.id}-2`, plateFormat: { ...t.plateFormat!, id: "other" } }));
      expect(await errors([...pair(), ...other])).toContain('format "other" has the same order as "test" in XS-EU: 1');
    });
    it("of a standard format say where it comes from", async () => {
      const none = { sources: [] };
      expect(await errors(pair(none, none))).toContain("a format of a region needs sources");
      const own = { subdivision: "XS-GE" };
      expect(await errors(pair({ ...own, ...none }, { ...own, ...none }))).toBe("");
      expect(await errors(pair(own, own))).toContain("a proposal of our own, has none");
      expect(await errors(pair({ notes: undefined }))).toBe("a standard format needs notes that say where its size and structure come from");
      expect(await errors(pair({ plateFormat: undefined }))).toContain("a plate of XS needs a plateFormat");
    });
    it("of a real style may follow a format of their region", async () => {
      const style = (change: object = {}) => make({ country: "XR", subdivision: "XR-EU", plateFormat: format("style"), ...change });
      expect(await errors([...pair(), style()])).toBe("");
      expect(await errors([style()])).toBe('there is no format "test" in XS');
      expect(await errors([...pair(), style({ plateFormat: format("style", { order: 2 }) })])).toBe('format "test" has another order or other names in xs-neutral');
      expect(await errors([...pair(), style({ subdivision: "XR-AF" })])).toBe('format "test" is in XS-EU, not in the region of XR-AF');
      expect(await errors([...pair(), style({ plateFormat: format("neutral") })])).toContain('plateFormat.kind is "style" in XR');
      expect(await errors([...pair(), make({ country: "XV", subdivision: "XV-RE", plateFormat: format("style") })])).toBe("only plates of XS and XR have a plateFormat");
    });
  });
  describe("fictional templates", () => {
    const { json } = files.find((f) => f.file.endsWith("/xf-neon-city.json"))!;
    const check = async (change: object, file?: string) => {
      const t = JSON.parse(JSON.stringify(Object.assign(structuredClone(json) as Template, change))) as Template;
      return (await validateTemplates([{ file: file ?? `${folderFor(t.country, plan)}/${t.id}.json`, json: t }], plan)).filter((p) => p.level === "error").map((p) => p.message).join("\n");
    };
    const dream = { subdivision: "XF-MO", scene: "land", setting: { id: "x", names: { en: "X", zh: "某处" } } };
    const none = { subdivision: undefined, scene: undefined, setting: undefined };
    const places = ["XW-CM", "XW-CN", "XW-IL", "XW-RA", "XW-US", "XW-VE"];
    it.each(FICTIONAL_COUNTRIES)("are accepted in the collection %s, and only there", async (country) => {
      const code = country.toLowerCase();
      const good = { id: `${code}-x`, country, ...(country === "XF" ? dream : none) };
      expect(await check(good, `fictional/${code}/${code}-x.json`)).toBe("");
      expect(await check(good, `fictional/zz/${code}-x.json`)).toContain(`templates/fictional/${code}/`);
      expect(await check({ ...good, id: "other-x" })).toContain(`id must start with "${code}-"`);
      expect(await check({ ...good, fidelity: "blank" })).toContain("go together");
      expect(await check({ ...good, ...none, country: "DE", id: "de-x" })).toContain("go together");
    });
    it.each(places)("may belong to %s on Homeworld", async (subdivision) => expect(await check({ ...none, id: "xw-x", country: "XW", subdivision })).toBe(""));
    it("may not belong to a place that does not exist, or that is elsewhere", async () => {
      expect(await check({ ...none, id: "xw-x", country: "XW", subdivision: "XW-ZZ" })).toContain("is not in src/templates/subdivisions.ts");
      expect(await check({ ...none, id: "xw-x", country: "XW", subdivision: "US-CA" })).toContain("does not belong to XW");
      expect(await check({ subdivision: "XF-RA" })).toContain("is not in src/templates/subdivisions.ts");
    });
    it("of Dreamlands need an era, a scene and a setting, others have neither scene nor setting", async () => {
      for (const era of ERAS["XF"]!) expect(await check({ subdivision: era }), era).toBe("");
      for (const scene of SCENES) expect(await check({ scene }), scene).toBe("");
      expect(await check({ subdivision: undefined })).toBe("a plate of XF needs a subdivision");
      expect(await check({ scene: undefined })).toBe("a plate of XF needs a scene");
      expect(await check({ setting: undefined })).toBe("a plate of XF needs a setting");
      expect(await check({ scene: "cellar" })).toMatch(/^schema: .*scene/);
      expect(await check({ setting: { id: "Not a slug", names: dream.setting.names } })).toMatch(/^schema: .*setting/);
      expect(await check({ setting: { id: "x", names: { en: "X" } } })).toMatch(/^schema: .*setting/);
      expect(await check({ ...none, id: "xw-x", country: "XW", scene: "land" })).toBe("only plates of XF have a scene");
      expect(await check({ ...none, id: "xw-x", country: "XW", setting: dream.setting })).toBe("only plates of XF have a setting");
    });
    it("agree on the names of a setting everywhere, and on its scene within an era", async () => {
      const two = async (change: object) => {
        const list = [{ id: "xf-one", ...dream }, { id: "xf-two", ...dream, ...change }].map((c) => ({ file: `fictional/xf/${c.id}.json`, json: Object.assign(structuredClone(json) as Template, c) }));
        return (await validateTemplates(list, plan)).filter((p) => p.level === "error").map((p) => `${p.file}: ${p.message}`).join("\n");
      };
      expect(await two({})).toBe("");
      expect(await two({ subdivision: "XF-FF", scene: "sea" })).toBe("");
      expect(await two({ scene: "sea" })).toBe('fictional/xf/xf-two.json: setting "x" belongs to the scene "land" in xf-one of the same era');
      expect(await two({ subdivision: "XF-FF", setting: { id: "x", names: { en: "X", zh: "别处" } } })).toBe('fictional/xf/xf-two.json: setting "x" has other names in xf-one');
    });
    it("every place has a name in both languages", () => {
      const known = subdivisionsOf("XW", plan)!;
      expect(known.map((s) => s.code).sort()).toEqual(places);
      for (const { code } of known) {
        expect(subdivisionName(code).en, code).not.toBe(code);
        expect(subdivisionName(code).zh, code).toMatch(/\p{Script=Han}/u);
      }
    });
  });
  it("accepts the original", async () => expect(await problemsOf(() => {})).toBe(""));
  it.each<[string, (t: Template) => void, RegExp]>([
    ["a missing Chinese name", (t) => void delete (t.names as Partial<Template["names"]>).zh, /zh/],
    ["an unknown font", (t) => Object.assign(serial(t), { font: "comic" }), /unknown font/],
    ["an unknown asset", (t) => Object.assign(t.design.layers.find((l) => l.type === "asset")!, { asset: "nope" }), /unknown asset/],
    ["a layer outside the plate", (t) => Object.assign(serial(t), { x: 400 }), /outside the plate/],
    ["hostile artwork", (t) => t.design.layers.push({ id: "x", role: "art", type: "svg", visible: true, x: 0, y: 0, width: 10, height: 10, viewBox: [0, 0, 1, 1], markup: "<script/><g/>" }), /forbidden markup/],
    ["duplicate layer ids", (t) => t.design.layers.push(structuredClone(t.design.layers[1]!)), /duplicate layer id/],
    ["a sample that breaks the pattern", (t) => Object.assign(t.serial, { sample: "???" }), /does not match/],
    ["missing sources", (t) => Object.assign(t, { sources: [] }), /source/],
    ["text that overflows", (t) => Object.assign(serial(t), { fit: "none", width: 100 }), /wide but the box/],
    ["words spaced beyond the box", (t) => Object.assign(serial(t), { fit: "none", text: "A B", wordSpacing: 480 }), /wide but the box/],
    ["a check date without sources", (t) => Object.assign(t, { sources: [], verified: "2026-12-27" }), /verified needs at least one source/],
    ["a check date that does not exist", (t) => Object.assign(t, { verified: "2026-02-30" }), /is not a date/],
    ["a check date in the future", (t) => Object.assign(t, { verified: "2999-01-01" }), /in the future/],
    ["undrawable characters", (t) => Object.assign(serial(t), { text: "\u{10FFFD}" }), /no bundled font/],
    ["a country outside the plan", (t) => Object.assign(t, { country: "QQ" }), /not in templates/],
  ])("rejects %s", async (_, change, message) => expect(await problemsOf(change)).toMatch(message));
  const split = (t: Template) => {
    const s = serial(t) as TextLayer;
    t.design.layers.push({ ...s, id: "city", role: "serial-2", text: "M" });
    Object.assign(s, { text: "AB 123" });
    t.serial = { ...t.serial, pattern: "L LL NNN", sample: "M AB 123", segments: [{ layer: "city", pattern: "L", sample: "M" }, { layer: s.id, pattern: "LL NNN", sample: "AB 123" }] };
  };
  it("accepts a registration in segments", async () => expect(await problemsOf(split)).toBe(""));
  it.each<[string, (t: Template) => void, RegExp]>([
    ["an unknown layer", (t) => Object.assign(t.serial.segments![0]!, { layer: "nope" }), /no text layer/],
    ["a sample that is not on the layer", (t) => Object.assign(t.serial.segments![0]!, { sample: "B" }), /must show the segment/],
    ["a sample that breaks its pattern", (t) => Object.assign(t.serial.segments![0]!, { pattern: "NN" }), /does not match/],
    ["segments without the serial layer", (t) => void t.serial.segments!.pop(), /role "serial"/],
    ["a total that differs", (t) => Object.assign(t.serial, { sample: "X AB 123" }), /samples of all segments/],
  ])("rejects segments with %s", async (_, change, message) => expect(await problemsOf((t) => (split(t), change(t)))).toMatch(message));
  const twice = (t: Template) => {
    split(t);
    const s = serial(t) as TextLayer;
    t.design.layers.push({ ...s, id: "city-2", role: "serial-2", text: "ب" }, { ...s, id: "digits-2", role: "serial-2", text: "١٢٣" });
    t.serial.letters = "MAB";
    t.serial.segments!.push(
      { layer: "city-2", pattern: "", sample: "ب", mirror: { of: "city", letters: { M: "ب", A: "ا", B: "ح" } } },
      { layer: "digits-2", pattern: "", sample: "١٢٣", mirror: { of: s.id, numerals: "arab", run: 2 } },
    );
  };
  it("accepts mirrored segments", async () => expect(await problemsOf(twice)).toBe(""));
  it.each<[string, (t: Template) => void, RegExp]>([
    ["an unknown source", (t) => Object.assign(t.serial.segments![2]!.mirror!, { of: "nope" }), /names no segment/],
    ["another mirror as its source", (t) => Object.assign(t.serial.segments![2]!.mirror!, { of: "digits-2" }), /not a mirror itself/],
    ["a pattern of its own", (t) => Object.assign(t.serial.segments![2]!, { pattern: "L" }), /empty pattern/],
    ["a map with gaps", (t) => void delete t.serial.segments![2]!.mirror!.letters!.B, /lacks B/],
    ["a text it would not write", (t) => Object.assign(t.serial.segments![3]!.mirror!, { numerals: "arabext" }), /must be what the mirror/],
    ["an unknown numeral system", (t) => Object.assign(t.serial.segments![3]!.mirror!, { numerals: "roman" }), /schema/],
  ])("rejects a mirror with %s", async (_, change, message) => expect(await problemsOf((t) => (twice(t), change(t)))).toMatch(message));
  const checked = (t: Template) => {
    Object.assign(serial(t), { text: "SBS 9889 U" });
    t.serial = { ...t.serial, pattern: "SLL NNNN L", sample: "SBS 9889 U", letters: "BS", check: "sg" };
    delete t.serial.segments;
  };
  it("accepts a check letter", async () => expect(await problemsOf(checked)).toBe(""));
  it("rejects a wrong check letter, forbidden digits and a rule that does not fit", async () => {
    expect(await problemsOf((t) => (checked(t), Object.assign(serial(t), { text: "SBS 9889 A" }), Object.assign(t.serial, { sample: "SBS 9889 A" })))).toMatch(/should be U/);
    expect(await problemsOf((t) => (checked(t), Object.assign(t.serial, { digits: "1234567" })))).toMatch(/with the digits 1234567/);
    expect(await problemsOf((t) => (checked(t), Object.assign(serial(t), { text: "12 U" }), Object.assign(t.serial, { pattern: "NN L", sample: "12 U" })))).toMatch(/does not apply/);
    expect(await problemsOf((t) => (checked(t), Object.assign(serial(t), { text: "SBS 12" }), Object.assign(t.serial, { pattern: "SLL NN", sample: "SBS 12" })))).toMatch(/ends in L/);
  });
  it("checks inline symbols and bent text", async () => {
    const inline = { asset: "star", width: 5, height: 5 };
    expect(await problemsOf((t) => Object.assign(serial(t), { inline }))).toMatch(/no U\+FFFC/);
    expect(await problemsOf((t) => Object.assign(serial(t), { inline: { ...inline, asset: "nope" } }))).toMatch(/unknown asset/);
    expect(await problemsOf((t) => Object.assign(serial(t), { arc: 90 }))).toMatch(/outside the plate/);
  });
  it("accepts a check date of today in every time zone", async () => {
    const json = { ...(good.json as Template), verified: "2026-12-28" };
    const at = async (time: string) => (await validateTemplates([{ file: good.file, json }], plan, new Date(time))).filter((p) => p.level === "error");
    expect(await at("2026-12-27T12:00:00Z")).toEqual([]);
    expect(await at("2026-12-27T08:00:00Z")).toHaveLength(1);
  });
  it("rejects a file in the wrong folder and a repeated id", async () => {
    expect(await problemsOf(() => {}, "asia/de/de-standard.json")).toMatch(/file must be/);
    const twice = await validateTemplates([good, { ...good }], plan);
    expect(twice.some((p) => /already used/.test(p.message))).toBe(true);
  });
});

describe("series", () => {
  const { json } = files.find((f) => f.file.endsWith("/xw-cn-u03-beijing.json"))!;
  const plate = (id: string, change: (t: Template) => void = () => {}) => {
    const t = structuredClone(json) as Template;
    t.id = id;
    change(t);
    return { file: `${folderFor(t.country, plan)}/${id}.json`, json: t };
  };
  const problemsOf = async (...list: ReturnType<typeof plate>[]) => (await validateTemplates(list, plan)).filter((p) => p.level === "error").map((p) => `${p.file}: ${p.message}`).join("\n");
  const member = (t: Template, id: string, order: number, en = id) => (t.series!.member = { id, order, names: { en, zh: "地方" } });
  const one = plate("xw-one");
  it("may have several members, and a member several series", async () => {
    const other = plate("xw-two", (t) => member(t, "elsewhere", 9));
    const next = plate("xw-three", (t) => Object.assign(t.series!, { id: "cn-unified-99", order: 99, names: { en: "Next", zh: "下一个" } }));
    expect(await problemsOf(one, other, next)).toBe("");
  });
  it.each<[string, (t: Template) => void, RegExp]>([
    ["the same member twice", () => {}, /xw-two.json: series "cn-unified-03" already has the member "beijing": xw-one/],
    ["another order", (t) => (member(t, "elsewhere", 9), Object.assign(t.series!, { order: 4 })), /xw-two.json: series "cn-unified-03" has another order or other names in xw-one/],
    ["another name", (t) => (member(t, "elsewhere", 9), Object.assign(t.series!.names, { zh: "别的" })), /another order or other names in xw-one/],
    ["another country", (t) => (member(t, "elsewhere", 9), Object.assign(t, { country: "XF", subdivision: undefined })), /series family "china" is in two countries: xw-one belongs to XW/],
    ["another family", (t) => (member(t, "elsewhere", 9), (t.series!.family.id = "other")), /series "cn-unified-03" is in two families: xw-one belongs to "china"/],
    ["a family that is ordered in another way", (t) => (member(t, "elsewhere", 9), (t.series!.family.order = 2)), /series family "china" has another order or other names in xw-one/],
    ["a family that is called something else", (t) => (member(t, "elsewhere", 9), (t.series!.family.names.zh = "别的")), /series family "china" has another order or other names in xw-one/],
    ["the order of another series of its family", (t) => (t.series!.id = "cn-unified-99"), /series "cn-unified-99" has the same order as "cn-unified-03" in the family "china": 3/],
    ["a member that is ordered in another way", (t) => (Object.assign(t.series!, { id: "cn-unified-99" }), (t.series!.member.order = 7)), /the series member "beijing" has another order or other names in xw-one/],
    ["a member that is called something else", (t) => (Object.assign(t.series!, { id: "cn-unified-99" }), (t.series!.member.names.en = "Peking")), /the series member "beijing" has another order/],
  ])("may not have %s", async (_, change, message) => expect(await problemsOf(one, plate("xw-two", (t) => {
    change(t);
    if (t.subdivision === undefined) delete t.subdivision;
  }))).toMatch(message));
  it("of two families have orders and members of their own", async () => {
    const other = plate("xw-two", (t) => {
      Object.assign(t.series!, { id: "elsewhere-01", family: { id: "elsewhere", order: 2, names: { en: "Elsewhere", zh: "别处" } } });
      member(t, "beijing", 1, "Another Beijing");
    });
    expect(await problemsOf(one, other)).toBe("");
  });
  it("are checked by the schema", async () => {
    expect(await problemsOf(plate("xw-two", (t) => void delete (t.series as Partial<Template["series"] & object>)!.family))).toContain("schema");
    expect(await problemsOf(plate("xw-two", (t) => void delete (t.series as Partial<Template["series"] & object>)!.member))).toContain("schema");
    expect(await problemsOf(plate("xw-two", (t) => Object.assign(t.series!, { order: 0 })))).toContain("schema");
    expect(await problemsOf(plate("xw-two", (t) => Object.assign(t.series!, { id: "Not a slug" })))).toContain("schema");
  });
  it("of Homeworld are four families, each with its sets in order", () => {
    const families = Map.groupBy(builtIn.filter((m) => m.country === "XW" && m.series), (m) => m.series!.family.id);
    const sets = (family: string) => {
      const list = Map.groupBy(families.get(family)!, (m) => m.series!.order);
      expect([...list.keys()].sort((a, b) => a - b), family).toEqual(Array.from(list, (_, i) => i + 1));
      return [...list].sort(([a], [b]) => a - b).map(([, metas]) => metas.map((m) => m.series!.member.order).sort((a, b) => a - b));
    };
    expect([...families.keys()].sort()).toEqual(["china", "ilmara", "ranova", "vedra"]);
    expect(sets("china")).toEqual(Array(26).fill([1, 2, 3, 4, 5, 6, 7, 8]));
    expect(sets("ilmara")).toEqual(Array(5).fill([1, 2, 3, 4, 5]));
    expect(sets("vedra")).toEqual([[1, 2, 3, 4, 5, 6, 7], [1, 2, 3, 4, 5, 6, 7], [1, 2, 3, 4, 6, 7], [1, 2, 3, 4, 5, 6, 7]]);
    expect(sets("ranova").map((s) => s.length)).toEqual([7, 7, 7, 7, 4, 4, 21]);
    expect(new Set(sets("ranova").flat())).toEqual(new Set(Array.from({ length: 27 }, (_, i) => i + 1)));
  });
});

describe("the coverage plan", () => {
  it("lists every country once, with the required depth", () => {
    const codes = plan.countries.map((c) => c.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes).toHaveLength(250); // 249 in ISO 3166-1, plus Kosovo
    const of = (code: string) => plan.countries.find((c) => c.code === code)!;
    expect(of("US").subdivisions).toHaveLength(51);
    expect(of("CA").subdivisions).toHaveLength(13);
    expect(of("MX").subdivisions).toHaveLength(32);
    expect(of("AU").subdivisions).toHaveLength(8);
    expect(of("CN").classes?.length).toBeGreaterThan(5);
    expect(of("JP").classes?.length).toBeGreaterThan(5);
    for (const c of plan.countries) if (c.required) expect(CONTINENTS).toContain(c.continent);
  });
  it("counts what is done", () => {
    const us = coverageOf(plan.countries.find((c) => c.code === "US")!, readTemplates());
    expect(us.required).toBeGreaterThanOrEqual(51); // 50 states and DC, plus federal classes
    expect(us.missing.join()).not.toContain("US-CA)");
  });
});

describe("quality figures", () => {
  it("count real templates only", () => {
    const [real] = readTemplates().filter((t) => t.id === "de-standard") as [Template];
    const list: Template[] = [
      { ...real, fidelity: "faithful", verified: "2026-01-01" },
      { ...real, fidelity: "likeness", verified: undefined },
      { ...real, fidelity: "fictional", verified: "2026-01-01" },
      { ...real, fidelity: "blank" },
    ];
    expect(qualityOf(list)).toEqual({ real: 2, verified: 1, faithful: 1 });
  });
});

describe("thumbnails", () => {
  it("skip a template that cannot be drawn, and name it", async () => {
    const good = files.find((f) => f.file.endsWith("/de-standard.json"))!;
    const warnings: string[] = [];
    const thumbs = await renderThumbs([{ file: "a/broken.json", json: { id: "broken" } }, { file: "a/half.json", json: undefined, error: "Unexpected end" }, good], (m) => warnings.push(m));
    expect([...thumbs.keys()]).toEqual(["de-standard"]);
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toContain("a/broken.json");
  });
  it("are drawn on request and kept until the file changes", async () => {
    const cache = new ThumbCache();
    const svg = await cache.get("de-standard");
    expect(svg).toMatch(/^<svg [\s\S]*<\/svg>$/);
    expect(await cache.get("de-standard")).toBe(svg);
    expect(await cache.get("no-such-id")).toBeUndefined();
  });
});

describe("the menus of the template list", () => {
  const menus = (place: Partial<Place>, found = builtIn, all = builtIn) => placeMenus(all, found, { ...EVERYWHERE, ...place }, "en");
  it("lists nothing below All, and countries by name below a continent", () => {
    expect(menus({})).toEqual({ place: EVERYWHERE, countries: [], subdivisions: [] });
    const { countries, subdivisions } = menus({ group: "europe" });
    expect(countries.length).toBeGreaterThan(40);
    expect(countries.map((c) => c.name)).toEqual(countries.map((c) => c.name).sort(new Intl.Collator("en").compare));
    expect(countries.reduce((n, c) => n + c.count, 0)).toBe(builtIn.filter((t) => t.continent === "europe").length);
    expect(subdivisions).toEqual([]);
  });
  it("counts what each choice leaves", () => {
    const { subdivisions } = menus({ group: "north-america", country: "US" });
    expect(subdivisions[0]?.code).toBe(NATIONAL);
    expect(subdivisions.length).toBeGreaterThan(51);
    for (const s of subdivisions) expect(filterTemplates(builtIn, { group: "north-america", country: "US", subdivision: s.code }), s.code).toHaveLength(s.count);
  });
  it("keeps entries that a search empties, with a count of 0", () => {
    const { countries } = menus({ group: "europe" }, filterTemplates(builtIn, { query: "de-standard" }));
    expect(countries.length).toBeGreaterThan(40);
    expect(countries.filter((c) => c.count > 0).map((c) => c.code)).toEqual(["DE"]);
  });
  it("shows the blank collections in their own order", () => {
    const { countries } = menus({ group: "blank" });
    expect(countries.map((c) => c.code)).toEqual(BLANK_COUNTRIES.filter((code) => builtIn.some((t) => t.country === code)));
    expect(countries.map((c) => c.name)).toEqual(["Standard sizes", "Standard formats", "Real styles", "Invented styles"]);
    const { subdivisions } = menus({ group: "blank", country: "XS" });
    expect(subdivisions.map((s) => s.name)).toEqual(["Europe", "North America", "East Asia", "South and Southeast Asia", "Middle East", "Latin America", "Oceania", "Africa", "General"]);
  });
  it("lists the two plates of a standard format one after the other", () => {
    const formats = filterTemplates(builtIn, { group: "blank", country: "XS" }).map((t) => t.plateFormat!);
    expect(formats.length).toBeGreaterThan(40);
    expect(formats.map((f) => f.kind)).toEqual(formats.map((_, i) => (i % 2 === 0 ? "neutral" : "coloured")));
    for (let i = 0; i < formats.length; i += 2) expect(formats[i]!.id).toBe(formats[i + 1]!.id);
  });
  it("shows the fictional collections in their own order, then the eras of Dreamlands and the places of Homeworld", () => {
    const base = builtIn.find((t) => t.country === "XF")!;
    const plate = (country: string, subdivision?: string) => ({ ...base, id: `${country}-${subdivision}`, country, subdivision });
    const all = [plate("XW", "XW-VE"), plate("XW", "XW-RA"), plate("XW", "XW-RA"), plate("XF", "XF-FF"), plate("XF", "XF-NF"), plate("XF", "XF-MO"), plate("XF", "XF-RE")];
    const names = (language: "en" | "zh") => placeMenus(all, all, { ...EVERYWHERE, group: "fictional" }, language).countries.map((c) => [c.name, c.count]);
    expect(names("en")).toEqual([["Dreamlands", 4], ["Homeworld (World Atlas)", 3]]);
    expect(names("zh")).toEqual([["幻境", 4], ["Homeworld（世界地图）", 3]]);
    expect(menus({ group: "fictional", country: "XW" }, all, all).subdivisions.map((s) => [s.name, s.count])).toEqual([["Ranova", 2], ["Vedra", 1]]);
    expect(menus({ group: "fictional", country: "XF" }, all, all).subdivisions.map((s) => s.name)).toEqual(["Retro", "Modern", "Future", "Far future"]);
    const found = (query: string) => filterTemplates(all, { query }).length;
    expect([found("homeworld"), found("ranova"), found("拉诺瓦"), found("虚构"), found("fictional")]).toEqual([3, 2, 2, 7, 7]);
    // What the collection is called, and a word of its earlier name.
    expect([found("dreamlands"), found("幻境"), found("invented"), found("far future"), found("超未来")]).toEqual([4, 4, 4, 1, 1]);
  });
  it("drops a choice that does not exist", () => {
    expect(menus({ group: "mine", country: "DE" }).place).toEqual(EVERYWHERE); // the collection has no menus
    expect(menus({ group: "asia", country: "DE", subdivision: "US-CA" }).place).toEqual({ ...EVERYWHERE, group: "asia" });
    expect(menus({ group: "europe", country: "CH", subdivision: "US-CA" }).place).toEqual({ group: "europe", country: "CH", subdivision: "all" });
  });
  it("every subdivision has a name in both languages", () => {
    for (const code of new Set(builtIn.flatMap((t) => t.subdivision ?? []))) {
      expect(subdivisionName(code).en, code).not.toBe(code);
      expect(subdivisionName(code).zh, code).toMatch(/\p{Script=Han}/u);
    }
  });
});

describe("names of countries", () => {
  const codes = [...new Set([...builtIn.map((m) => m.country), ...plan.countries.map((c) => c.code)])];
  it("are there in both languages for every code in use, and belong to one code each", () => {
    expect(codes.filter((c) => !isNamed(c))).toEqual([]);
    const names = codes.map(countryNames);
    expect(names.filter((n) => !n.en.trim() || !/\p{Script=Han}/u.test(n.zh))).toEqual([]);
    expect(new Set(names.map((n) => n.en)).size).toBe(codes.length);
    expect(new Set(names.map((n) => n.zh)).size).toBe(codes.length);
  });
  it("do not come from the browser", () => {
    // What Safari does.
    const browser = vi.spyOn(Intl, "DisplayNames").mockImplementation(class { of = () => "China mainland"; } as unknown as typeof Intl.DisplayNames);
    try {
      expect(["CN", "HK", "MO", "TW"].map((c) => countryNames(c))).toEqual([{ en: "China", zh: "中国" }, { en: "Hong Kong", zh: "中国香港" }, { en: "Macao", zh: "中国澳门" }, { en: "Taiwan", zh: "中国台湾" }]);
      expect(["CD", "CG", "MM", "PS", "TR", "CZ", "CI"].map((c) => countryName(c, "en"))).toEqual(["DR Congo", "Congo", "Myanmar", "Palestine", "Türkiye", "Czechia", "Côte d’Ivoire"]);
    } finally {
      browser.mockRestore();
    }
  });
});

describe("country flags", () => {
  it("has a small file for every country with templates, and no others", () => {
    const dir = path.join(ROOT, "src/assets/flags");
    const files = readdirSync(dir).filter((f) => f.endsWith(".svg")).sort();
    const countries = new Set(builtIn.map((m) => m.country).filter((c) => !PSEUDO_COUNTRIES.includes(c)));
    expect(files).toEqual([...countries].map((c) => `${c.toLowerCase()}.svg`).sort());
    // They are loaded together, so a detailed coat of arms has no place here. The largest is the British Indian Ocean Territory, with 5321 bytes.
    for (const f of files) expect(statSync(path.join(dir, f)).size, f).toBeLessThan(5500);
  });
});

describe("search", () => {
  it("finds the plates of the collection by name", () => {
    const named = (name: string) => ({ ...sampleDesign(), id: name, name });
    const designs = ["São Paulo taxi", "My taxi", "京A"].map(named);
    const found = (query: string) => filterDesigns(designs, query).map((d) => d.name);
    expect(found("sao TAXI")).toEqual(["São Paulo taxi"]);
    expect(found("taxi")).toEqual(["São Paulo taxi", "My taxi"]);
    expect(found("京")).toEqual(["京A"]);
    expect(found(" ")).toHaveLength(3);
  });
  const ids = (query: string) => filterTemplates(builtIn, { query }).map((m) => m.id);
  it("finds by name, country, state and code, in both languages, ignoring accents and case", () => {
    expect(ids("calif")).toContain("us-ca-standard"); // Baja California plates match too
    expect(ids("california dmv")).toEqual([]);
    expect(ids("加利福尼亚")).toContain("us-ca-standard");
    expect(ids("US-NY")).toContain("us-ny-standard");
    expect(ids("US-NY").every((id) => id.startsWith("us-ny-"))).toBe(true);
    expect(ids("germany")).toContain("de-standard");
    expect(ids("德国")).toContain("de-standard");
    expect(ids("zzzz")).toEqual([]);
  });
  it("finds a country by its older and longer names, and in the menu too", () => {
    for (const [query, id] of [["burma", "mm-standard"], ["turkey", "tr-standard"], ["ivory coast", "ci-standard"], ["cote d'ivoire", "ci-standard"], ["congo kinshasa", "cd-standard"], ["palestinian territories", "ps-standard"], ["香港特别行政区", "hk-front"], ["中国大陆", "cn-passenger-blue"], ["macau", "mo-standard"]] as const) {
      expect(ids(query), query).toContain(id);
    }
    const { countries } = placeMenus(builtIn, builtIn, { ...EVERYWHERE, group: "asia" }, "en");
    expect(countries.find((c) => c.code === "MM")).toMatchObject({ name: "Myanmar", search: "Myanmar 缅甸 Burma MM" });
  });
  it("filters by group, accuracy and class", () => {
    expect(filterTemplates(builtIn, { group: "blank" }).every((m) => BLANK_COUNTRIES.includes(m.country))).toBe(true);
    expect(filterTemplates(builtIn, { category: "electric" }).map((m) => m.id)).toContain("cn-new-energy-small");
    expect(filterTemplates(builtIn, { fidelity: "fictional" }).length).toBeGreaterThanOrEqual(3);
    expect(countryName("HK", "en")).toBe("Hong Kong");
    expect(countryName("XR", "zh")).toBe("真实风格");
    // Real styles are found by the format they follow.
    expect(ids("EU single line")).toEqual(expect.arrayContaining(["xs-eu-long-neutral", "blank-real-left-band", "blank-real-two-bands"]));
    expect(ids("空白").length).toBe(builtIn.filter((m) => m.continent === "blank").length);
  });
});

describe("command line", () => {
  const run = (script: string, ...args: string[]) => spawnSync("npx", ["tsx", `scripts/${script}.ts`, ...args], { cwd: ROOT, encoding: "utf8" });
  it("reports bad arguments", () => {
    expect(run("render", "no-such-id").status).toBe(1);
    expect(run("new-template", "bad").status).toBe(1);
    expect(run("new-template", "de-standard").stderr).toContain("already exists");
  });
});
