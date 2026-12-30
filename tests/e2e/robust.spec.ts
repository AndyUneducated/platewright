/** Slow networks, damaged storage, odd files, small devices, and scripts other than Latin. */

import { readFileSync } from "node:fs";
import { open as openFile, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { extractDesignJson } from "../../src/export/svg";
import { matchesPattern, mirrorText } from "../../src/model/serial";
import type { Design, Template } from "../../src/model/types";
import { choose, draftText, exported, importFile, isChosen, isPhone, libraryIds, listed, open, panel, pick, reveal, save, serial, standIns, storageChecked, store, storedKeys, view } from "./helpers";

const ARABIC = /\p{Script=Arabic}/u;
/** What the plate of a first visit says. */
async function defaultText(page: Page) {
  await panel(page, "Text");
  return serial(page).inputValue();
}
const readTemplate = (file: string) => JSON.parse(readFileSync(path.join(import.meta.dirname, "../../templates", file), "utf8")) as Template;

/** Replaces the draft and reloads. Waits until `text` is saved, so that no autosave can follow. */
async function reloadWithDraft(page: Page, text: string, design: unknown) {
  await expect.poll(() => draftText(page)).toBe(text);
  await store(page, "draft", { design });
  // While closing, the app may keep a copy of its own draft, which it reads first at the next start
  // (src/storage/db.ts). That copy would win over the draft planted here, so the next page drops it, once.
  await page.addInitScript(() => {
    if (sessionStorage.getItem("planted")) return;
    sessionStorage.setItem("planted", "1");
    localStorage.removeItem("platewright-draft");
  });
  await page.reload();
}

test.describe("thumbnails", () => {
  test("are ready-made pictures", async ({ page }) => {
    const files: string[] = [];
    page.on("request", (r) => files.push(new URL(r.url()).pathname));
    await page.goto("./#/templates/north-america/us");
    const pictures = page.getByTestId("templates-view").locator(".tile img");
    await expect
      .poll(() => pictures.evaluateAll((all) => (all as HTMLImageElement[]).filter((i) => i.complete && i.naturalHeight > 0 && /\/thumbs\/[a-z0-9-]+\.svg$/.test(i.src)).length))
      .toBeGreaterThanOrEqual(isPhone(page) ? 6 : 12);
    // Only pictures near the window are fetched, and no template file but the start-up plate's.
    const total = await pictures.count();
    expect(files.filter((f) => f.includes("/thumbs/")).length).toBeLessThan(total / 2);
    expect(files.filter((f) => /\/assets\/(blank|af|am)-/.test(f))).toEqual([]);
  });

  test("are drawn in the page when the picture is missing", async ({ page }) => {
    await page.route("**/thumbs/blank-440.svg", (route) => route.abort());
    await page.goto("./#/templates/blank");
    // Drawing takes about 0.1 s; a starved CI machine with tracing on has taken over 5 s, so the usual limit is too tight here.
    await expect(page.getByTestId("template-blank-440").locator("img")).toHaveAttribute("src", /^data:image\/svg\+xml/, { timeout: 15_000 });
  });
});

test("the list beside the editor has only the tiles near the window, and all of them in turn", async ({ page, browserName }) => {
  await open(page);
  const column = page.getByRole("complementary", { name: "Templates" });
  await expect(column.locator(".tile").first()).toBeVisible();
  const state = () => column.evaluate((e) => ({ tiles: e.querySelectorAll(".tile").length, height: e.scrollHeight }));
  // Every tile used to exist: 28 000 elements, laid out at every start and whenever a phone showed the list.
  const start = await state();
  expect(start.tiles).toBeLessThanOrEqual(240);
  expect((await listed(page)).map((id) => id.replace("template-", ""))).toEqual(libraryIds);
  // Halfway down, tiles have come and gone. The scroll bar has not moved.
  await reveal(page, "nl-standard");
  await expect(page.getByTestId("template-nl-standard")).toBeAttached();
  const middle = await state();
  expect(middle.tiles).toBeLessThanOrEqual(300);
  expect(Math.abs(middle.height - start.height)).toBeLessThanOrEqual(2);
  // Those that exist out of sight are skipped, in blocks and never one by one; not in WebKit, which freezes on that.
  const skipping = await column.evaluate((e) => [...e.querySelectorAll("*")].filter((x) => getComputedStyle(x).contentVisibility === "auto").map((x) => x.classList.contains("tile-block")));
  expect(skipping).toEqual(browserName === "webkit" ? [] : Array(Math.ceil(libraryIds.length / 60) - 1).fill(true));
});

test("Tab goes on from one block of tiles to the next", async ({ page, browserName }) => {
  test.skip(isPhone(page) || browserName === "webkit", "Safari's Tab leaves out buttons, and a phone has no such key");
  await open(page);
  const at = () => page.evaluate(() => (document.activeElement as HTMLElement).dataset.testid);
  for (const last of [59, 119]) {
    await reveal(page, libraryIds[last]!);
    await page.getByTestId(`template-${libraryIds[last]}`).focus();
    await page.keyboard.press("Tab");
    await expect.poll(at).toBe(`template-${libraryIds[last + 1]}`);
  }
  // The tile with the focus stays when it is scrolled away, so that the next Tab goes on from it.
  await reveal(page, "nl-standard");
  await page.keyboard.press("Tab");
  await expect.poll(at).toBe(`template-${libraryIds[121]}`);
});

test("the Templates page skips shelves, not single tiles", async ({ page, browserName }) => {
  await page.goto("./#/templates/north-america");
  await page.getByRole("button", { name: "Expand all" }).click();
  await expect(page.locator(".shelf .tile").nth(700)).toBeAttached();
  const { boxes, shelves, blocks, largest, stray } = await page.getByTestId("templates-view").evaluate((view) => {
    const all = [...view.querySelectorAll("*")].filter((e) => getComputedStyle(e).getPropertyValue("content-visibility") === "auto");
    const parts = [...view.querySelectorAll(".cell-block")];
    return {
      boxes: all.length,
      shelves: view.querySelectorAll(".shelf").length,
      blocks: parts.length,
      largest: Math.max(...parts.map((b) => b.querySelectorAll(".tile").length)),
      stray: [...view.querySelectorAll(".shelf .tile")].filter((t) => !all.some((box) => box.contains(t))).length,
    };
  });
  // The United States alone are 502 tiles.
  expect(blocks).toBeGreaterThan(8);
  expect(largest).toBeLessThanOrEqual(60);
  // A box for each tile made every trace snapshot quadratic, see src/styles.css.
  expect(boxes).toBe(browserName === "webkit" ? 0 : shelves + blocks);
  if (browserName !== "webkit") expect(stray).toBe(0);
});

test("skipped shelves have the height they will have", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "nothing is skipped there");
  await page.goto("./#/templates/north-america/us");
  await expect(page.locator(".shelf")).toHaveCount(52);
  await page.getByRole("button", { name: "Expand all" }).click();
  // Otherwise the scroll bar jumps, and a page that is scrolled back to its place misses it.
  const content = page.locator(".catalogue .page");
  const guessed = await content.evaluate((e) => e.scrollHeight);
  await page.addStyleTag({ content: ".shelf, .cell-block { content-visibility: visible !important; }" });
  expect(Math.abs((await content.evaluate((e) => e.scrollHeight)) - guessed)).toBeLessThanOrEqual(isPhone(page) ? 60 : 2);
});

test("countries carry a flag on their shelf and in the tree, collections do not", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await open(page);
  expect(requests.filter((url) => /flags/.test(url))).toEqual([]); // not needed in the editor
  await page.goto("./#/templates/asia");
  const all = page.getByTestId("templates-view");
  // The accessible name does not mention the flag. The code stands beside it.
  await expect(all.getByRole("heading", { name: "Taiwan", exact: true }).locator(".flag img")).toHaveAttribute("src", /^data:image\/svg\+xml/);
  await expect(all.locator('.shelf[data-shelf="asia/tw"] .shelf-note')).toHaveText("TW");
  const flagsIn = (selector: string) =>
    all.locator(selector).evaluateAll(async (rows) => {
      const flags = rows.map((r) => r.querySelector<HTMLElement>(".flag[aria-hidden=true]"));
      const drawn = await Promise.all(flags.map((f) => f?.querySelector("img")?.decode().then(() => true, () => false) ?? false));
      return { rows: rows.length, drawn: drawn.filter(Boolean).length, sizes: [...new Set(flags.map((f) => f && `${getComputedStyle(f).width} ${getComputedStyle(f).height}`))] };
    });
  const shelves = await flagsIn(".shelf");
  expect(shelves.rows).toBeGreaterThan(40);
  expect(shelves).toEqual({ rows: shelves.rows, drawn: shelves.rows, sizes: ["21px 14px"] });
  if (isPhone(page)) await page.locator(".path-bar .menu-button").click();
  const rows = await flagsIn('[data-path^="asia/"]');
  expect(rows).toEqual({ rows: shelves.rows, drawn: shelves.rows, sizes: ["21px 14px"] });
  await expect(all.locator("[role=treeitem][aria-level='1'] .flag")).toHaveCount(0);
  await page.goto("./#/templates/fictional");
  await expect(page.locator(".shelf")).toHaveCount(2);
  await expect(page.locator(".shelf .flag")).toHaveCount(0);
  // One file with all of them.
  expect(requests.filter((url) => /flags/.test(url))).toHaveLength(1);
});

test("the last template chosen wins, even when an earlier one arrives later", async ({ page }) => {
  await open(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let file = "";
  await page.route(/\/assets\/es-standard-[^/]+\.js/, async (route) => {
    await held;
    await route.continue();
    file = route.request().url();
  });
  await choose(page, "es-standard");
  await choose(page, "nl-standard");
  await isChosen(page, "nl-standard");
  release();
  await expect.poll(() => file).toBeTruthy();
  // The same module as the app's own import, so when this one is there, the app has it too.
  await page.evaluate((url) => import(url).then(() => new Promise(requestAnimationFrame)), file);
  await isChosen(page, "nl-standard");
  await reveal(page, "es-standard");
  await expect(page.getByTestId("template-es-standard")).not.toHaveClass(/\bon\b/);
});

test.describe("damaged storage", () => {
  for (const [name, damage] of [
    ["cannot be drawn", (d: Design) => ({ ...d, layers: [null] })],
    ["does not match the schema", (d: Design) => ({ ...d, surprise: true })],
  ] as const) {
    test(`a draft that ${name} is set aside`, async ({ page }) => {
      await open(page);
      const text = await defaultText(page);
      await serial(page).fill("BROKEN");
      const design = damage(await exported(page));
      await reloadWithDraft(page, "BROKEN", design);
      await expect(page.getByText("is damaged and could not be opened")).toBeVisible();
      await panel(page, "Text");
      await expect(serial(page)).toHaveValue(text);
      const key = (await storedKeys(page)).find((k) => k.startsWith("damaged-draft:"));
      expect(await store(page, key as string)).toEqual({ design });
      // The next visit is an ordinary one.
      await expect.poll(() => draftText(page)).toBe(text);
      await page.reload();
      await panel(page, "Text");
      await expect(serial(page)).toHaveValue(text);
      await storageChecked(page);
      await expect(page.getByText("is damaged and could not be opened")).toHaveCount(0);
    });
  }

  test("the crash screen offers a fresh plate", async ({ page }) => {
    // Stands in for a mistake in the renderer that a valid design brings out.
    await page.addInitScript(() => {
      const trim = String.prototype.trim;
      String.prototype.trim = function () {
        if (String(this) === "CRASH") throw new Error("test");
        return trim.call(this);
      };
    });
    await page.goto("./");
    const text = await defaultText(page);
    await expect.poll(() => draftText(page)).toBe(text);
    const { design } = (await store(page, "draft")) as { design: Design };
    const crash = { ...design, layers: design.layers.map((l) => (l.role === "serial" ? { ...l, text: "CRASH" } : l)) };
    await reloadWithDraft(page, text, crash);
    await expect(page.getByText("Something went wrong")).toBeVisible();
    await page.getByRole("button", { name: "Reload" }).click();
    await expect(page.getByText("Something went wrong")).toBeVisible();
    await page.getByRole("button", { name: "Start with a fresh plate" }).click();
    await panel(page, "Text");
    await expect(serial(page)).toHaveValue(text);
    expect((await storedKeys(page)).some((k) => k.startsWith("damaged-draft:"))).toBe(true);
  });

  test("a saved design that is damaged is left out, and kept", async ({ page }) => {
    await open(page);
    await save(page);
    await store(page, "design:broken", { format: "platewright-design", version: 2, id: "broken" });
    await store(page, "design:nonsense", "nonsense");
    await page.reload();
    await expect(page.getByText("2 saved plates are damaged")).toBeVisible();
    await view(page, "Mine");
    await expect(page.getByTestId("saved-card")).toHaveCount(1);
    expect(await storedKeys(page)).toEqual(expect.arrayContaining(["design:broken", "design:nonsense"]));
  });
});

test("what version 1 left in storage is dropped without a word", async ({ page }) => {
  await open(page);
  const text = await defaultText(page);
  await save(page);
  const old = { ...(await exported(page)), version: 1, name: "Old" };
  await storageChecked(page);
  await store(page, "design:old", { ...old, id: "old" });
  await store(page, "template:my-old", { format: "platewright-template", version: 1 });
  await panel(page, "Text");
  await serial(page).fill("OLD");
  await reloadWithDraft(page, "OLD", old as unknown as Design);
  await storageChecked(page);
  await expect(page.locator(".toast")).toHaveCount(0);
  await panel(page, "Text");
  await expect(serial(page)).toHaveValue(text);
  await view(page, "Mine");
  await expect(page.getByTestId("saved-card")).toHaveCount(1);
  expect((await storedKeys(page)).filter((k) => /old|damaged/.test(k))).toEqual([]);
});

test.describe("importing", () => {
  test("explains files it cannot use", async ({ page }) => {
    await open(page);
    await importFile(page, { name: "notes.json", content: '{"hello":"world"}' });
    await expect(page.getByText("This is not a Platewright file.")).toBeVisible();
    await importFile(page, { name: "new.json", content: '{"format":"platewright-design","version":3}' });
    await expect(page.getByText("made by a newer version")).toBeVisible();
    await importFile(page, { name: "old.json", content: '{"format":"platewright-design","version":1}' });
    await expect(page.getByText("made by an older version")).toBeVisible();
    await importFile(page, { name: "logo.svg", content: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>' });
    await expect(page.getByText("no editable design inside")).toBeVisible();
  });

  test("refuses a file that is far too large", async ({ page }) => {
    const file = test.info().outputPath("huge.json");
    const handle = await openFile(file, "w");
    await handle.truncate(201e6); // takes no room on disk
    await handle.close();
    try {
      await open(page);
      await importFile(page, file);
      await expect(page.getByText("too large to import: 201 MB. The limit is 200 MB.")).toBeVisible();
    } finally {
      await rm(file); // CI uploads this folder when a test fails
    }
  });
});

test.describe("PNG size", () => {
  const exportPng = async (page: Page, dpi: number) => {
    await panel(page, "Export");
    await page.getByRole("button", { name: "PNG", exact: true }).click();
    await page.getByRole("button", { name: String(dpi), exact: true }).click();
    await page.getByTestId("export-button").click();
  };
  const limit = (page: Page, area: number) => page.addInitScript((a) => void (globalThis.__platewrightMaxCanvasArea = a), area);

  test("names a resolution that works when the picture is too large", async ({ page }) => {
    await limit(page, 3e6);
    await open(page);
    await exportPng(page, 600);
    await expect(page.getByText("At 600 DPI this plate is too large a picture for this device. 150 DPI works.")).toBeVisible();
    await Promise.all([page.waitForEvent("download"), exportPng(page, 150)]);
  });

  test("points to SVG and PDF when no resolution works", async ({ page }) => {
    await limit(page, 1000);
    await open(page);
    await exportPng(page, 150);
    await expect(page.getByText("Choose SVG or PDF instead.")).toBeVisible();
  });

  test("a large picture has its full size and is not empty", async ({ page }) => {
    await open(page);
    const [file] = await Promise.all([page.waitForEvent("download", { timeout: 20_000 }), exportPng(page, 600)]);
    const png = await readFile(await file.path());
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([10394, 3307]);
    expect(png.length).toBeGreaterThan(100_000);
  });
});

test("word spacing moves words apart", async ({ page }) => {
  await open(page);
  await panel(page, "Parts");
  await page.getByRole("button", { name: "+ Text" }).click();
  const layer = page.getByTestId("layer-panel");
  await layer.getByRole("textbox", { name: "Text", exact: true }).fill("I I");
  await expect(page.getByText("Loading lettering…")).toHaveCount(0);
  const text = page.getByTestId("plate").locator("path[transform^='translate']").last();
  const width = () => text.evaluate((e) => (e as SVGPathElement).getBBox().width);
  const before = await width();
  await layer.getByLabel("Word spacing").fill("20");
  await expect.poll(width).toBeCloseTo(before + 20, 1);
  const design = await exported(page);
  expect(design.layers.at(-1)).toMatchObject({ text: "I I", wordSpacing: 20 });
});

test("a right-to-left plate is drawn and can be edited", async ({ page }) => {
  const problems = await open(page);
  await choose(page, "sa-standard");
  await isChosen(page, "sa-standard");
  await expect(standIns(page)).toHaveCount(0);
  await panel(page, "Text");
  // Digits alone would not test the joining and the direction, so take the field with letters.
  const inputs = page.locator('.sec[data-tab="text"] input');
  const values = await inputs.evaluateAll((all) => (all as HTMLInputElement[]).map((i) => i.value));
  const letters = inputs.nth(values.findIndex((v) => ARABIC.test(v) && !/\p{Nd}/u.test(v)));
  const before = await page.getByTestId("plate").innerHTML();
  await letters.fill("ب س م");
  await expect(letters).toHaveValue("ب س م");
  await expect.poll(() => page.getByTestId("plate").innerHTML()).not.toBe(before);
  await expect(standIns(page)).toHaveCount(0);
  expect((await exported(page)).layers.some((l) => l.type === "text" && l.text === "ب س م")).toBe(true);
  expect(problems).toEqual([]);
});

test("Random fills every part of a registration", async ({ page }) => {
  const { serial: format } = readTemplate("africa/bf/bf-standard.json");
  expect(format.segments!.length).toBeGreaterThan(1);
  await open(page);
  await choose(page, "bf-standard");
  await panel(page, "Text");
  const values = () => Promise.all(format.segments!.map((s) => page.getByTestId(`segment-${s.layer}`).inputValue()));
  await expect.poll(values).toEqual(format.segments!.map((s) => s.sample));
  await page.getByRole("button", { name: "Random" }).click();
  await expect.poll(values).not.toEqual(format.segments!.map((s) => s.sample));
  (await values()).forEach((value, i) => {
    const s = format.segments![i]!;
    if (s.pattern) expect(matchesPattern(s.pattern, value, { letters: s.letters ?? format.letters }), `${s.layer}: ${value}`).toBe(true);
  });
});

test("the second script of a plate follows the first", async ({ page }) => {
  await open(page);
  await choose(page, "sa-standard");
  await panel(page, "Text");
  const field = (layer: string) => page.getByTestId(`segment-${layer}`);
  const lettersAr = field("letters-ar");
  await expect(lettersAr).toHaveValue("ح ن ط");
  await field("letters").fill("HAB");
  await expect(lettersAr).toHaveValue("ب ا هـ");
  await field("serial").fill("1205");
  await expect(field("digits-ar")).toHaveValue("١٢٠٥");
  // One undo step takes back both scripts.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(field("serial")).toHaveValue("7653");
  await expect(field("digits-ar")).toHaveValue("٧٦٥٣");
  // The second script can be changed alone.
  await lettersAr.fill("ن");
  await expect(field("letters")).toHaveValue("HAB");
  await page.getByRole("button", { name: "Random" }).click();
  await expect(field("serial")).not.toHaveValue("7653");
  const { segments } = readTemplate("asia/sa/sa-standard.json").serial;
  const mirrorOf = (layer: string) => segments!.find((s) => s.layer === layer)!.mirror!;
  await expect(lettersAr).toHaveValue(mirrorText(mirrorOf("letters-ar"), await field("letters").inputValue()));
  await expect(field("digits-ar")).toHaveValue(mirrorText(mirrorOf("digits-ar"), await field("serial").inputValue()));
});

test("Singapore plates get a check letter, and a wrong one is only mentioned", async ({ page }) => {
  await open(page);
  await choose(page, "sg-standard");
  await panel(page, "Text");
  await expect(serial(page)).toHaveValue(readTemplate("asia/sg/sg-standard.json").serial.sample);
  const note = page.getByTestId("check-letter");
  await expect(note).toHaveCount(0);
  await serial(page).fill("SBS 9889 A");
  await expect(note).toContainText("ends in U");
  await expect(serial(page)).toHaveValue("SBS 9889 A");
  await page.getByRole("button", { name: "Random" }).click();
  await expect(serial(page)).not.toHaveValue("SBS 9889 A");
  await expect(note).toHaveCount(0);
});

test("notes and sources of the open template are shown in the editor", async ({ page }) => {
  const { notes, sources } = readTemplate("asia/sa/sa-standard.json");
  await open(page);
  await choose(page, "sa-standard");
  await panel(page, "Text");
  const about = page.getByTestId("about-template");
  await expect(about).toContainText(notes!); // not those of the previous template
  await about.getByText("Notes and sources").click();
  await expect(about.getByText(notes!)).toBeVisible();
  await expect(about.getByRole("link")).toHaveCount(sources.length);
  await expect(about.getByRole("link").first()).toHaveAttribute("href", sources[0]!);
});

test("a plain SVG holds only the drawing, an editable one opens again", async ({ page }) => {
  await open(page);
  await panel(page, "Text");
  await serial(page).fill("ROUND 1");
  await panel(page, "Export");
  const download = async () => {
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-button").click()]);
    return { name: file.suggestedFilename(), text: await readFile(await file.path(), "utf8") };
  };
  const editable = await download();
  await page.getByRole("switch", { name: "Keep editable" }).click();
  const plain = await download();
  expect(plain.name).not.toContain(".plate.");
  expect(plain.text).not.toContain("<metadata");
  expect(plain.text).not.toContain("ROUND 1");
  expect(plain.text.match(/<svg /g)).toHaveLength(1);
  // Apart from the metadata the two files are the same.
  expect(editable.text.replace(/<metadata>[\s\S]*<\/metadata>/, "")).toBe(plain.text);

  await panel(page, "Text");
  await serial(page).fill("OTHER");
  await importFile(page, { name: editable.name, content: editable.text });
  await expect(page.getByText(/^Opened /)).toBeVisible();
  await panel(page, "Text");
  await expect(serial(page)).toHaveValue("ROUND 1");
  await panel(page, "Export");
  await page.getByRole("switch", { name: "Keep editable" }).click();
  expect(await exported(page)).toEqual(JSON.parse(extractDesignJson(editable.text) as string));
});

test("the header is readable in every theme", async ({ page }) => {
  await open(page);
  for (const theme of ["Night", "Blue", "Cream", "White"]) {
    await pick(page, "Theme", theme.toLowerCase());
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme.toLowerCase());
    const ratios = await page.getByRole("navigation", { name: "Views" }).getByRole("link").evaluateAll((links) => {
      const rgb = (css: string) => (css.match(/[\d.]+/g) ?? []).map(Number);
      const luminance = (css: string) => {
        const [r = 0, g = 0, b = 0] = rgb(css).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      return links.map((link) => {
        let behind: Element | null = link;
        while (behind && (rgb(getComputedStyle(behind).backgroundColor)[3] ?? 1) === 0) behind = behind.parentElement;
        const [a, b] = [luminance(getComputedStyle(link).color), luminance(getComputedStyle(behind ?? document.body).backgroundColor)];
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      });
    });
    expect(ratios).toHaveLength(3);
    for (const ratio of ratios) expect(ratio, theme).toBeGreaterThanOrEqual(4.5);
  }
});

test.describe("a walk through the library", () => {
  const PARTS = 4;
  const SAMPLE = 64;
  for (let part = 0; part < PARTS; part++) {
    test(`templates open and draw, part ${part + 1} of ${PARTS}`, async ({ page }) => {
      test.setTimeout(90_000);
      const problems = await open(page);
      // Every nth template of the list, which is ordered by continent and country.
      const sample = Array.from({ length: SAMPLE }, (_, i) => libraryIds[Math.floor((i * libraryIds.length) / SAMPLE)]!);
      for (const id of sample.filter((_, i) => i % PARTS === part)) {
        await choose(page, id);
        await isChosen(page, id);
        await expect(standIns(page), id).toHaveCount(0);
        await expect(page.getByTestId("plate").locator("svg > g").locator("path, rect, ellipse, polygon").first(), id).toBeAttached();
      }
      expect(problems).toEqual([]);
    });
  }
});
