// @vitest-environment jsdom
/**
 * The library grows by hundreds of templates at a time. These tests count work instead of measuring
 * time: four times as many templates may cost about four times as much, never sixteen.
 */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { heightOf, Blocks, BLOCK, inBlocks } from "../../src/ui/Blocks";
import type { TemplateMeta } from "../../src/templates/library";

const CATEGORIES = ["passenger", "military", "diplomatic", "historic", "temporary"] as const;
const CONTINENTS = ["asia", "europe", "africa"] as const;
const two = (en: string) => ({ en, zh: `中${en}` });

/** A library in which everything grows with `n`: the plates of a country, its places and its sets. `reads` counts what is looked up in the entries. */
function library(n: number) {
  const count = { reads: 0 };
  const list = Array.from({ length: n }, (_, i): TemplateMeta => {
    const country = ["CN", "DE", "KE"][i % 3]!;
    const place = Math.floor(i / 12);
    const meta: TemplateMeta = {
      id: `t-${i}`, names: two(`Place ${place} · Plate ${(i * 7919) % n}`), country, category: CATEGORIES[i % 5]!, fidelity: "faithful", era: `${1900 + (i % 120)}-2020`,
      continent: CONTINENTS[i % 3]!, path: `${i}.json`, plate: { width: 520, height: 110, cornerRadius: 5 },
      ...(i % 4 === 0 ? {} : { subdivision: `${country}-${place}` }),
      ...(i % 4 === 0 ? { series: { family: { id: `f${i % 9}`, order: i % 9, names: two("Family") }, id: `s${place}`, order: place, names: two("Set"), member: { id: `m${i % 12}`, order: i % 12, names: two("Member") } } } : {}),
    };
    return new Proxy(meta, { get: (target, key) => (count.reads++, Reflect.get(target, key)) });
  });
  return { list, count };
}

describe("the work for the lists grows in step with the library", () => {
  let compared = 0;
  beforeEach(() => {
    vi.resetModules(); // collators are kept
    const Real = Intl.Collator;
    vi.spyOn(Intl, "Collator").mockImplementation(function (language) {
      const { compare } = new Real(language);
      return { compare: (a: string, b: string) => (compared++, compare(a, b)) } as Intl.Collator;
    });
  });
  afterEach(() => void vi.restoreAllMocks());

  it.each(["tree", "menus", "search", "results", "every page"] as const)("%s", async (what) => {
    const { buildCatalogue, flatten, resultShelves, shelvesOf } = await import("../../src/templates/catalogue");
    const { EVERYWHERE, filterTemplates, placeMenus } = await import("../../src/templates/library");
    const work = (n: number) => {
      const { list, count } = library(n);
      const tree = what === "tree" || what === "menus" || what === "search" ? [] : buildCatalogue(list, "en");
      count.reads = compared = 0;
      if (what === "tree") buildCatalogue(list, "en");
      else if (what === "menus") placeMenus(list, list, { ...EVERYWHERE, group: "asia", country: "CN" }, "en");
      else if (what === "search") filterTemplates(list, { query: "plate 1" });
      else if (what === "results") resultShelves(tree, list, "en");
      else for (const node of flatten(tree)) shelvesOf(node, node.metas, { language: "en", setsBy: "format" });
      return count.reads + compared;
    };
    const [small, large] = [work(2500), work(10_000)];
    expect(small).toBeGreaterThan(2500);
    // Sorting adds a little to the factor of four.
    expect(large / small).toBeLessThan(5.5);
    expect(large / 10_000, "for each template").toBeLessThan(150);
  });
});

describe("the list beside the editor", () => {
  let report: (visible: number[], hidden?: number[], width?: number) => void;
  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal("IntersectionObserver", class {
      all: Element[] = [];
      constructor(run: (entries: object[]) => void) {
        const entry = (width: number, isIntersecting: boolean) => (i: number) => ({ target: this.all[i], isIntersecting, boundingClientRect: { width } });
        report = (visible, hidden = [], width = 300) => act(() => run([...visible.map(entry(width, true)), ...hidden.map(entry(width, false))]));
      }
      observe(e: Element) { this.all.push(e); }
      disconnect() {}
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });
  const blocksOf = (n: number) => inBlocks(Array.from({ length: n }, (_, i) => i)).map((ids, i) => ({ key: String(i), size: ids.length, tiles: () => ids.map((id) => <button type="button" key={id}>{id}</button>) }));

  it("makes no more tiles for 10 000 templates than for 200", () => {
    for (const n of [200, 10_000]) {
      const { container, unmount } = render(<Blocks blocks={blocksOf(n)} />);
      expect(container.querySelectorAll("button")).toHaveLength(BLOCK);
      expect(container.querySelectorAll(".tile-block")).toHaveLength(Math.ceil(n / BLOCK));
      report([1, 2]);
      expect(container.querySelectorAll("button")).toHaveLength(BLOCK * 3);
      report([3], [1, 2]);
      expect(container.querySelectorAll("button")).toHaveLength(n === 200 ? BLOCK + 20 : BLOCK * 2);
      unmount();
    }
  });
  it("keeps the tile that has the focus, and everything while another tab of a phone hides the list", () => {
    const { container, getByText } = render(<Blocks blocks={blocksOf(600)} />);
    report([1, 2]);
    getByText("70").focus();
    report([5], [1, 2]);
    expect(document.activeElement).toBe(getByText("70"));
    expect(container.querySelectorAll("button")).toHaveLength(BLOCK * 3);
    report([], [1, 5], 0);
    expect(container.querySelectorAll("button")).toHaveLength(BLOCK * 3);
  });
  it("leaves as much room for a block as it will take", () => {
    expect(heightOf(60, { columns: 2, pitch: 113, gap: 8, padding: 8 })).toBe(30 * 113 - 8);
    expect(heightOf(7, { columns: 3, pitch: 110.5, gap: 8, padding: 8 })).toBe(3 * 110.5 - 8);
  });
});
