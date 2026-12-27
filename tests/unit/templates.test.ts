import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { readTemplateFiles, readTemplates, renderNode, ROOT } from "../../scripts/lib/node";
import { CONTINENTS, coverageOf, readPlan } from "../../scripts/lib/plan";
import { validateTemplates } from "../../scripts/lib/validate-templates";
import type { Template, TextLayer } from "../../src/model/types";
import { countryName, filterTemplates, builtIn } from "../../src/templates/library";

const files = readTemplateFiles();
const plan = readPlan();

describe("template files", () => {
  it("are all valid", async () => {
    const problems = await validateTemplates(files, plan);
    expect(problems.filter((p) => p.level === "error")).toEqual([]);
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
  it("checks inline symbols and bent text", async () => {
    const inline = { asset: "star", width: 5, height: 5 };
    expect(await problemsOf((t) => Object.assign(serial(t), { inline }))).toMatch(/no U\+FFFC/);
    expect(await problemsOf((t) => Object.assign(serial(t), { inline: { ...inline, asset: "nope" } }))).toMatch(/unknown asset/);
    expect(await problemsOf((t) => Object.assign(serial(t), { arc: 90 }))).toMatch(/outside the plate/);
  });
  it("rejects a file in the wrong folder and a repeated id", async () => {
    expect(await problemsOf(() => {}, "asia/de/de-standard.json")).toMatch(/file must be/);
    const twice = await validateTemplates([good, { ...good }], plan);
    expect(twice.some((p) => /already used/.test(p.message))).toBe(true);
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
    expect(us.required).toBe(51);
    expect(us.missing.join()).not.toContain("US-CA)");
  });
});

describe("search", () => {
  const ids = (query: string) => filterTemplates(builtIn, { query }).map((m) => m.id);
  it("finds by name, country, state and code, in both languages, ignoring accents and case", () => {
    expect(ids("calif")).toContain("us-ca-standard"); // Baja California plates match too
    expect(ids("california dmv")).toEqual([]);
    expect(ids("加利福尼亚")).toContain("us-ca-standard");
    expect(ids("US-NY")).toEqual(["us-ny-standard"]);
    expect(ids("germany")).toContain("de-standard");
    expect(ids("德国")).toContain("de-standard");
    expect(ids("zzzz")).toEqual([]);
  });
  it("filters by group, accuracy and class", () => {
    expect(filterTemplates(builtIn, { group: "blank" }).every((m) => m.country === "XB")).toBe(true);
    expect(filterTemplates(builtIn, { category: "electric" }).map((m) => m.id)).toContain("cn-new-energy-small");
    expect(filterTemplates(builtIn, { fidelity: "fictional" }).length).toBeGreaterThanOrEqual(3);
    expect(countryName("HK", "en")).toBe("Hong Kong");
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
