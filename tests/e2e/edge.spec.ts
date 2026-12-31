/** Edge cases of the editor: pages older than the site, lost connections, and input nobody expects. */

import { open as openFile, rm } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import type { Design, Layer } from "../../src/model/types";
import { answerLeave, choose, drag, draftText, exported, importFile, isChosen, isPhone, noShareSheet, open, panel, pick, save, serial, standIns, storageChecked, store, view } from "./helpers";

/** The template that the tests of failed downloads ask for, and its file. */
const WANTED = "es-standard";
const WANTED_FILE = /\/assets\/es-standard-[^/]+\.js/;
// A failed download is tried twice and then the site is asked whether it was updated: on a CI machine the
// message has come later than the usual 5 s.
const SLOW = { timeout: 20_000 };
const NETWORK = "The template could not be loaded. Check your connection and try again.";
const UPDATED = "Platewright was updated after you opened this page.";

/** Makes the site look as after a deployment: the page names other scripts than the one that is open. */
const deployAnother = (page: Page) =>
  page.route(/^https?:\/\/[^/]+\/$/, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace(/assets\/index-[\w-]+\.js/, "assets/index-newbuild.js") });
  });
const gone = (page: Page, file: RegExp) => page.route(file, (route) => route.fulfill({ status: 404, contentType: "text/html", body: "Not found" }));

test.describe("files that cannot be loaded", () => {
  test("a page older than the site offers a reload that keeps the plate", async ({ page }) => {
    await open(page);
    await deployAnother(page);
    await gone(page, WANTED_FILE);
    await choose(page, WANTED);
    await expect(page.getByText(UPDATED)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(NETWORK)).toHaveCount(0);
    // The last letters are typed right before the reload, sooner than the autosave.
    await panel(page, "Text");
    await serial(page).fill("KEPT 1");
    await page.unrouteAll();
    await Promise.all([page.waitForEvent("load"), page.getByRole("button", { name: "Reload" }).click()]);
    await panel(page, "Text");
    await expect(serial(page)).toHaveValue("KEPT 1");
    await choose(page, WANTED);
    await answerLeave(page, "Don’t save");
    await panel(page, "Text");
    await expect(serial(page)).toHaveValue("1234 BCD");
  });

  test("a lost connection is named, and trying again works", async ({ page }) => {
    await open(page);
    let requests = 0;
    await page.route(WANTED_FILE, (route) => (requests++, route.abort()));
    await page.route(/^https?:\/\/[^/]+\/$/, (route) => route.abort());
    await choose(page, WANTED);
    await expect(page.getByText(NETWORK)).toBeVisible(SLOW);
    expect(requests).toBe(2); // tried again before complaining
    await expect(page.getByText(UPDATED)).toHaveCount(0);
    await page.unrouteAll();
    await page.getByRole("button", { name: "Try again" }).click();
    await isChosen(page, WANTED);
  });

  test("one lost request goes unnoticed", async ({ page }) => {
    await open(page);
    await page.route(WANTED_FILE, (route) => route.abort(), { times: 1 });
    await choose(page, WANTED);
    await isChosen(page, WANTED);
    await expect(page.locator(".toast")).toHaveCount(0);
  });

  test("trying again from the template browser opens the editor", async ({ page }) => {
    await open(page);
    await page.route(WANTED_FILE, (route) => route.abort());
    await view(page, "Templates");
    await page.getByRole("searchbox").fill(WANTED);
    await page.getByTestId(`template-${WANTED}`).click();
    await expect(page.getByText(NETWORK)).toBeVisible(SLOW);
    await page.unrouteAll();
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByTestId("stage")).toBeVisible();
  });

  test("a first visit that gets no template can still go on", async ({ page }) => {
    await page.route(/\/assets\/cn-passenger-blue-[^/]+\.js/, (route) => route.abort());
    await page.goto("./");
    await expect(page.getByText(NETWORK)).toBeVisible(SLOW);
    await page.unrouteAll();
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByTestId("plate").locator("svg")).toBeVisible();
  });

  test("the plate does not wait for the index of the templates, and the list can be fetched again", async ({ page }) => {
    const index = /\/assets\/files-[^/]+\.js/;
    await page.route(index, (route) => route.abort());
    await open(page);
    await panel(page, "Text");
    await serial(page).fill("AB 1");
    await expect(page.getByText("A part of the app could not be loaded.")).toBeVisible(SLOW);
    if (isPhone(page)) await panel(page, "Templates");
    await expect(page.getByText("No template matches.")).toHaveCount(0);
    await page.unroute(index);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.locator(".left .tile").first()).toBeVisible();
    await panel(page, "Text");
    await expect(serial(page)).toHaveValue("AB 1");
  });

  for (const [part, file] of [["font file", /\/fonts\/.*\.woff/], ["text engine", /harfbuzz.*\.wasm/]] as const) {
    test(`lettering appears after trying again: ${part}`, async ({ page }) => {
      await page.route(file, (route) => route.abort());
      await page.goto("./");
      // Two attempts and a look whether the site was updated come first. A CI machine was seen still at
      // "Loading lettering…" after the usual 5 s, so this one waits longer.
      await expect(page.getByText("Some lettering could not be loaded.")).toBeVisible({ timeout: 20_000 });
      await expect(standIns(page)).not.toHaveCount(0);
      // The plate can be edited meanwhile.
      await panel(page, "Text");
      await serial(page).fill("AB");
      await page.unrouteAll();
      await page.getByRole("button", { name: "Try again" }).click();
      await expect(standIns(page)).toHaveCount(0);
    });
  }

  test("the PDF writer and the importer say so, and work when tried again", async ({ page }) => {
    await open(page);
    await storageChecked(page);
    const code = /\/assets\/(pdf|import)-[^/]+\.js/;
    await page.route(code, (route) => route.abort());
    await panel(page, "Export");
    await page.getByRole("button", { name: "PDF", exact: true }).click();
    await page.getByTestId("export-button").click();
    await expect(page.getByText("A part of the app could not be loaded.")).toBeVisible();
    await expect(page.getByTestId("export-button")).toBeEnabled();
    await page.unroute(code);
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Try again" }).click()]);
    expect(file.suggestedFilename()).toMatch(/\.pdf$/);

    const design = await exported(page);
    await deployAnother(page);
    await gone(page, code);
    await importFile(page, { name: "x.json", content: JSON.stringify({ ...design, name: "Imported" }) });
    await expect(page.getByText(UPDATED)).toBeVisible({ timeout: 15_000 });
  });
});

test.describe("a template that takes its time", () => {
  /** Holds files back until the returned function is called. */
  const hold = async (page: Page, file: RegExp) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(file, async (route) => {
      await held;
      await route.continue();
    });
    return release;
  };
  const exportNow = async (page: Page) => {
    if (isPhone(page)) await page.locator(".tabs button").nth(4).click();
    await page.getByTestId("export-button").click();
  };

  test("is announced, and an export waits for it", async ({ page }) => {
    await open(page);
    const release = await hold(page, WANTED_FILE);
    await choose(page, WANTED);
    await expect(page.getByText("Opening Spain")).toBeVisible();
    const files: string[] = [];
    page.on("download", (d) => files.push(d.suggestedFilename()));
    await exportNow(page);
    await expect(page.getByTestId("export-button")).toBeDisabled();
    release();
    await expect.poll(() => files).toEqual([expect.stringMatching(/^Spain/)]);
    await expect(page.getByTestId("opening")).toHaveCount(0);
  });

  test("the export takes the last one chosen, and nothing when it cannot be loaded", async ({ page }) => {
    await open(page);
    const release = await hold(page, WANTED_FILE);
    const files: string[] = [];
    page.on("download", (d) => files.push(d.suggestedFilename()));
    await choose(page, WANTED);
    await exportNow(page);
    await choose(page, "nl-standard");
    await expect.poll(() => files).toEqual([expect.stringMatching(/^Netherlands/)]);
    release();
    let fail = () => {};
    const failing = new Promise<void>((resolve) => (fail = resolve));
    await page.route(/\/assets\/br-mercosur-[^/]+\.js/, async (route) => {
      await failing;
      await route.abort();
    });
    await choose(page, "br-mercosur");
    await exportNow(page);
    await expect(page.getByTestId("export-button")).toBeDisabled();
    fail();
    await expect(page.getByText(NETWORK)).toBeVisible(SLOW);
    await expect(page.getByTestId("export-button")).toBeEnabled();
    expect(files).toHaveLength(1);
  });

  test("the start-up plate does not replace a template chosen before it arrived", async ({ page }) => {
    const release = await hold(page, /\/assets\/cn-passenger-blue-[^/]+\.js/);
    await noShareSheet(page);
    await page.goto("./#/templates");
    await page.getByRole("searchbox").fill(WANTED);
    await page.getByTestId(`template-${WANTED}`).click();
    await expect(page.getByTestId("stage")).toBeVisible();
    const late = page.waitForResponse(/\/assets\/cn-passenger-blue-[^/]+\.js/);
    release();
    await (await late).finished();
    await storageChecked(page);
    await panel(page, "Text");
    await expect(serial(page)).toHaveValue("1234 BCD");
    expect((await exported(page)).templateId).toBe(WANTED);
  });
});

const notice = (page: Page) => page.getByTestId("text-notice");
/** Inserts text the way pasting does, so that the length limit of the field applies. */
const paste = (page: Page, text: string) => page.evaluate((t) => void document.execCommand("insertText", false, t), text);
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const layerPanel = (page: Page) => page.getByTestId("layer-panel");
const numberBox = (page: Page, name: string) => page.getByRole("spinbutton", { name, exact: true });
const undo = (page: Page) => page.getByRole("button", { name: "Undo" });
const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const design = (patch: Partial<Design> = {}): Design => ({
  format: "platewright-design", version: 2, id: "11111111-1111-4111-8111-111111111111", name: "Edge",
  plate: { width: 440, height: 140, cornerRadius: 10 },
  layers: [
    { id: "base", role: "base", type: "rect", visible: true, x: 0, y: 0, width: 440, height: 140, fill: "#FFFFFF" },
    { id: "serial", role: "serial", type: "text", visible: true, x: 40, y: 30, width: 360, size: 80, text: "AB 12", font: "barlow-condensed", align: "middle", fit: "squeeze", fill: "#111111" },
  ],
  createdAt: "2026-01-02T03:04:05.000Z", updatedAt: "2026-01-02T03:04:05.000Z", ...patch,
});
const dots = (n: number): Layer[] =>
  Array.from({ length: n }, (_, i) => ({ id: `dot-${i}`, type: "ellipse" as const, visible: true, x: (i * 7) % 430, y: (i * 3) % 130, width: 8, height: 8, fill: "#C8102E" }));
const importDesign = (page: Page, d: Design) => importFile(page, { name: "d.json", content: JSON.stringify(d) });

test.describe("text", () => {
  test("too many characters are pointed out, and nothing else suffers", async ({ page }) => {
    const problems = await open(page);
    await panel(page, "Text");
    await expect(notice(page).filter({ hasText: /./ })).toHaveCount(0);
    const long = "ABCDEFGH ".repeat(8);
    await serial(page).fill(long);
    const note = notice(page).filter({ hasText: "squeezed until they are hard to read" });
    await expect(note).toBeVisible();
    await expect(note).toHaveAttribute("role", "status");
    await expect(serial(page)).toHaveValue(long);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    // The drawing stays on the plate.
    const [plate, letters] = await page.getByTestId("plate").evaluate((e) => {
      const paths = [...e.querySelectorAll("path[transform^='translate']")].map((p) => p.getBoundingClientRect());
      return [e.getBoundingClientRect(), paths.sort((a, b) => b.width - a.width)[0]!].map((r) => ({ left: r.left, right: r.right }));
    });
    expect(letters!.left).toBeGreaterThanOrEqual(plate!.left);
    expect(letters!.right).toBeLessThanOrEqual(plate!.right);
    await save(page);
    expect((await exported(page)).layers.find((l) => l.role === "serial")).toMatchObject({ text: long });
    await view(page, "Mine");
    await expect(page.getByTestId("saved-card").locator("img")).toBeVisible();
    await view(page, "Design");
    // A wider plate helps, as the message says, and so do fewer characters.
    await panel(page, "Text");
    await serial(page).fill("ABCDEFGH ".repeat(4));
    await expect(note).toBeVisible();
    await panel(page, "Colours");
    await numberBox(page, "Plate width in mm").fill("2000");
    await numberBox(page, "Plate width in mm").press("Enter");
    await panel(page, "Text");
    await expect(note).toHaveCount(0);
    await undo(page).click();
    await expect(note).toBeVisible();
    await serial(page).fill("ABC");
    await expect(note).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test("a huge paste is cut, with a word about it, and the page stays quick", async ({ page }) => {
    await open(page);
    await panel(page, "Text");
    await serial(page).focus();
    await page.keyboard.press("ControlOrMeta+a");
    for (const size of [5_000, 500_000]) {
      const start = Date.now();
      await paste(page, "AB12".repeat(size / 4));
      await expect(notice(page).filter({ hasText: "The limit is 500 characters." })).toBeVisible();
      expect(Date.now() - start).toBeLessThan(5_000);
      expect((await serial(page).inputValue()).length).toBe(500);
    }
    await expect.poll(async () => (await draftText(page))?.length).toBe(500);
    await page.reload();
    await storageChecked(page);
    await expect(page.getByText("is damaged")).toHaveCount(0);
    await panel(page, "Text");
    expect((await serial(page).inputValue()).length).toBe(500);
  });

  test("a second script that grows past the limit does not damage the design", async ({ page }) => {
    await open(page);
    await choose(page, "sa-standard");
    await panel(page, "Text");
    await page.getByTestId("segment-letters").fill("H".repeat(500));
    await expect(page.getByTestId("segment-letters-ar")).toHaveValue(/^هـ( هـ)+/);
    const text = (l: Layer | undefined) => (l?.type === "text" ? l.text.length : 0);
    await expect.poll(async () => text(((await store(page, "draft")) as { design: Design }).design.layers.find((l) => l.id === "letters"))).toBe(500);
    await page.reload();
    await storageChecked(page);
    await expect(page.getByText("is damaged")).toHaveCount(0);
    await panel(page, "Text");
    expect((await page.getByTestId("segment-letters").inputValue()).length).toBe(500);
  });

  test("characters that no typeface has are named", async ({ page }) => {
    await open(page);
    await panel(page, "Text");
    await serial(page).fill("A😀B🚗");
    // First the lists of characters of 18 fonts are fetched, one after another.
    await expect(notice(page).filter({ hasText: "No typeface here can draw 😀 🚗." })).toBeVisible({ timeout: 15_000 });
    await serial(page).fill("AB");
    await expect(notice(page).filter({ hasText: "No typeface" })).toHaveCount(0);
  });

  test("odd input is drawn or skipped, never an error", async ({ page }) => {
    const problems = await open(page);
    await importDesign(page, design());
    await expect(page.getByText("Opened Edge")).toBeVisible();
    await panel(page, "Text");
    const drawn = page.getByTestId("plate").locator("svg path");
    for (const [text, visible] of [["", 0], ["   ", 0], ["A", 1], ["  A  ", 1], ["AB\tC", 1], ["ABC ١٢٣ حنط", 1], ["e\u0301q\u0308", 1], ["京沪粤", 1], ["A\uFFFCB", 1], ["\u202EABC", 1], ["\u200B", 0]] as const) {
      await serial(page).fill(text);
      await expect(standIns(page)).toHaveCount(0);
      await expect(drawn, JSON.stringify(text)).toHaveCount(visible);
      await expect(serial(page)).toHaveValue(text);
    }
    await serial(page).fill("");
    await serial(page).focus();
    await paste(page, "AB\nCD");
    await expect(serial(page)).toHaveValue(/^AB ?CD$/); // a plate text is one line
    expect(problems).toEqual([]);
  });

  test("the empty plate can be saved and exported in every format", async ({ page }) => {
    await open(page);
    await panel(page, "Text");
    await serial(page).fill("");
    await save(page);
    await panel(page, "Export");
    for (const format of ["SVG", "PNG", "PDF"]) {
      await page.getByRole("button", { name: format, exact: true }).click();
      await Promise.all([page.waitForEvent("download"), page.getByTestId("export-button").click()]);
    }
  });

  test("fast typing loses nothing", async ({ page }) => {
    await open(page);
    await panel(page, "Text");
    await serial(page).fill("");
    await serial(page).pressSequentially("ABCDEFGHJKLMNPQRSTUVWXYZ0123456789");
    await expect(serial(page)).toHaveValue("ABCDEFGHJKLMNPQRSTUVWXYZ0123456789");
    expect((await exported(page)).layers.find((l) => l.role === "serial")).toMatchObject({ text: "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789" });
  });

  test("text composed with an input method arrives once", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "only Chromium can simulate it");
    await open(page);
    await panel(page, "Text");
    const field = page.getByLabel("Province", { exact: true });
    await field.fill("");
    await field.focus();
    const client = await page.context().newCDPSession(page);
    for (const text of ["h", "hu", "沪"]) await client.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
    await client.send("Input.insertText", { text: "沪" });
    await expect(field).toHaveValue("沪");
    expect((await exported(page)).layers.find((l) => l.id === "province")).toMatchObject({ text: "沪" });
  });

  test("every text field has a name of its own, in both languages", async ({ page }) => {
    await open(page);
    await panel(page, "Text");
    const names = () => page.locator('.sec[data-tab="text"]').first().locator("input").evaluateAll((all) => (all as HTMLInputElement[]).map((i) => i.getAttribute("aria-label") ?? i.labels?.[0]?.innerText.trim()));
    expect(await names()).toEqual(["Plate text", "Province", "Office letter"]);
    await page.getByRole("button", { name: "Switch language" }).click();
    expect(await names()).toEqual(["号牌字符", "省份", "发牌机关"]);
    await page.getByRole("button", { name: "切换语言" }).click();
    // This template does not name its layers.
    await choose(page, "nu-standard");
    await panel(page, "Text");
    await expect.poll(async () => (await names()).slice(-1)).toEqual(["Top legend 4"]);
    const all = await names();
    expect(new Set(all).size).toBe(all.length);
  });
});

test.describe("numbers", () => {
  test("a size the app refuses is explained and corrected", async ({ page }) => {
    await open(page);
    await panel(page, "Colours");
    const width = numberBox(page, "Plate width in mm");
    const plateWidth = page.locator(".dim.w");
    for (const [typed, message, result] of [
      ["1e9", "10 to 2000", "2000"], ["-5", "10 to 2000", "10"], ["0", null, "10"], ["wide", "Enter a number", "10"], ["", null, "10"], ["300,5", null, "300.5"], ["520", null, "520"],
    ] as const) {
      await width.fill(typed);
      const alert = page.locator(".num").getByRole("alert");
      if (message) await expect(alert, typed).toHaveText(message);
      else await expect(alert, typed).toHaveCount(0);
      await width.press("Enter");
      await expect(width, typed).toHaveValue(result);
      await expect(plateWidth, typed).toHaveText(`${result} mm`);
    }
    await width.press("ArrowUp");
    await width.press("Tab");
    await expect(plateWidth).toHaveText("521 mm");
  });

  test("the corner radius ends at a half circle", async ({ page }) => {
    await open(page);
    await panel(page, "Colours");
    const radius = numberBox(page, "Corner radius");
    await radius.fill("999");
    await expect(page.locator(".num").getByRole("alert")).toHaveText("0 to 70");
    await radius.press("Tab");
    await expect(radius).toHaveValue("70");
    await expect(page.getByTestId("plate").locator("svg > rect").first()).toHaveAttribute("rx", "70");
    // On a lower plate the field follows what is drawn.
    await numberBox(page, "Plate height in mm").fill("100");
    await numberBox(page, "Plate height in mm").press("Enter");
    await expect(radius).toHaveValue("50");
  });

  test("walking through the fields changes nothing", async ({ page }) => {
    await open(page);
    await importDesign(page, design({ plate: { width: 440.126, height: 140, cornerRadius: 10.004 } }));
    await expect(page.getByText("Opened Edge")).toBeVisible();
    await panel(page, "Colours");
    for (const name of ["Plate width in mm", "Plate height in mm", "Corner radius"]) await numberBox(page, name).focus();
    await numberBox(page, "Corner radius").blur();
    expect((await exported(page)).plate).toEqual({ width: 440.126, height: 140, cornerRadius: 10.004 });
  });

  test("the fields of a layer take negative numbers and explain their limits", async ({ page }) => {
    await open(page);
    await panel(page, "Parts");
    await page.getByRole("button", { name: "+ Text" }).click();
    const x = numberBox(page, "X");
    // The number pad of an iPhone has no minus sign.
    await expect(x).toHaveAttribute("inputmode", "text");
    await expect(numberBox(page, "Height")).toHaveAttribute("inputmode", "decimal");
    await x.fill("-12,5");
    await x.press("Tab");
    await expect(x).toHaveValue("-12.5");
    await numberBox(page, "Letter spacing").fill("-9999");
    await expect(layerPanel(page).getByRole("alert")).toHaveText("-100 to 500");
    await numberBox(page, "Letter spacing").press("Tab");
    await expect(numberBox(page, "Letter spacing")).toHaveValue("-100");
    expect((await exported(page)).layers.at(-1)).toMatchObject({ x: -12.5, letterSpacing: -100 });
  });
});

test.describe("layers", () => {
  test("200 elements stay usable", async ({ page }) => {
    await open(page);
    await importDesign(page, design({ layers: [...design().layers, ...dots(200)] }));
    await expect(page.getByText("Opened Edge")).toBeVisible();
    await panel(page, "Parts");
    await expect(page.locator(".own li")).toHaveCount(200);
    const start = Date.now();
    await page.getByRole("button", { name: "+ Shape" }).click();
    await numberBox(page, "X").fill("5");
    await layerPanel(page).getByRole("button", { name: "Delete" }).click();
    await expect(layerPanel(page)).toHaveCount(0);
    expect(Date.now() - start).toBeLessThan(5_000);
    await panel(page, "Parts");
    await expect(page.locator(".own li")).toHaveCount(200);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });

  test("every layer can go, the last one too, and comes back", async ({ page }) => {
    await open(page);
    await importDesign(page, design({ layers: [design().layers[1]!, ...dots(1)] }));
    await expect(page.getByText("Opened Edge")).toBeVisible();
    for (let left = 1; left >= 0; left--) {
      await panel(page, "Parts");
      await page.getByTestId("layer-list").locator(".name").first().click();
      await layerPanel(page).getByRole("button", { name: "Delete" }).click();
      await expect(layerPanel(page)).toHaveCount(0);
    }
    await panel(page, "Text");
    await expect(page.getByText("This design has no plate text.")).toBeVisible();
    expect((await exported(page)).layers).toEqual([]);
    await undo(page).click();
    await undo(page).click();
    expect((await exported(page)).layers).toHaveLength(2);
  });

  test("an element dragged off the plate or shrunk to nothing can be found again", async ({ page }) => {
    await open(page);
    await panel(page, "Parts");
    await page.getByRole("button", { name: "+ Shape" }).click();
    const box = page.getByTestId("selection");
    const size = (await box.boundingBox())!.width;
    await drag(page, page.getByTestId("handle-se"), -size * 3, -size * 3);
    await expect(numberBox(page, "Width")).toHaveValue("0.5");
    await numberBox(page, "X").fill("-400");
    await layerPanel(page).getByRole("button", { name: "Done", exact: true }).click();
    await panel(page, "Parts");
    await page.locator(".own button").click();
    await numberBox(page, "X").fill("50");
    await numberBox(page, "Width").fill("40");
    expect((await exported(page)).layers.at(-1)).toMatchObject({ x: 50, width: 40 });
  });

  test("a locked or hidden layer is left alone on the plate", async ({ page }) => {
    await open(page);
    await panel(page, "Parts");
    await page.getByRole("button", { name: "+ Shape" }).click();
    const before = await numberBox(page, "X").inputValue();
    await layerPanel(page).getByRole("button", { name: "Lock", exact: true }).click();
    await expect(layerPanel(page).getByRole("button", { name: "Delete" })).toBeDisabled();
    await page.locator(".stage").press("Delete").catch(() => {}); // not focusable everywhere
    await drag(page, page.getByTestId("selection"), 40, 10);
    expect((await exported(page)).layers.at(-1)).toMatchObject({ x: Number(before), locked: true });
  });

  test("undo and redo cross a change of template and stop at the ends", async ({ page }) => {
    await open(page);
    await panel(page, "Text");
    await serial(page).fill("FIRST");
    await choose(page, "es-standard");
    await answerLeave(page, "Don’t save");
    await panel(page, "Text");
    await expect(serial(page)).toHaveValue("1234 BCD");
    await page.locator(".toast .act").click(); // the message offers the same step
    await expect(serial(page)).toHaveValue("FIRST");
    await undo(page).click();
    await expect(undo(page)).toBeDisabled();
    const redo = page.getByRole("button", { name: "Redo" });
    await redo.click();
    await redo.click();
    await expect(redo).toBeDisabled();
    await expect(serial(page)).toHaveValue("1234 BCD");
  });
});

test.describe("pictures", () => {
  const add = async (page: Page, name: string, mimeType: string, buffer: Buffer) => {
    await panel(page, "Parts");
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "+ Image" }).click()]);
    await chooser.setFiles({ name, mimeType, buffer });
  };
  /** A PNG that claims to be of this size. Only its header is real. */
  const claims = (width: number, height: number) => {
    const png = Buffer.from(PIXEL, "base64");
    png.writeUInt32BE(width, 16);
    png.writeUInt32BE(height, 20);
    let crc = ~0;
    for (const b of png.subarray(12, 29)) {
      crc ^= b;
      for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
    png.writeUInt32BE(~crc >>> 0, 29);
    return png;
  };

  test("files that are not pictures are refused", async ({ page }) => {
    await open(page);
    for (const [name, content] of [["empty.png", ""], ["text.png", "hello"], ["broken.svg", "<svg"], ["empty.svg", ""]] as const) {
      await add(page, name, name.endsWith("svg") ? "image/svg+xml" : "image/png", Buffer.from(content));
      const message = page.getByText("This image could not be read.");
      await expect(message, name).toBeVisible();
      await page.getByRole("button", { name: "Dismiss" }).click();
      await expect(message).toHaveCount(0);
    }
    expect((await exported(page)).layers.every((l) => l.role)).toBe(true);
  });

  test("a picture with far too many pixels is refused before it is decoded", async ({ page }) => {
    await open(page);
    await add(page, "poster.png", "image/png", claims(20_000, 20_000));
    await expect(page.getByText(/too large: 20000 × 20000 pixels|could not be read/)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("plate").locator("svg")).toBeVisible();
  });

  test("a file that is far too large is not read", async ({ page }) => {
    const file = test.info().outputPath("huge.png");
    const handle = await openFile(file, "w");
    await handle.truncate(101e6); // takes no room on disk
    await handle.close();
    try {
      await open(page);
      await panel(page, "Parts");
      const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "+ Image" }).click()]);
      await chooser.setFiles(file);
      await expect(page.getByText("This file is too large: 101 MB. The limit is 100 MB.")).toBeVisible();
    } finally {
      await rm(file); // CI uploads this folder when a test fails
    }
  });

  test("an animated GIF becomes a still picture", async ({ page }) => {
    await open(page);
    const frame = "21f904000a0000002c00000000010001000002024401 00".replace(" ", "");
    await add(page, "a.gif", "image/gif", Buffer.from(`47494638396101000100800000ff0000ffffff${frame}${frame}3b`, "hex"));
    await expect(page.getByTestId("selection")).toBeVisible();
    expect((await exported(page)).layers.at(-1)).toMatchObject({ type: "image", href: expect.stringMatching(/^data:image\/png;base64,/) });
  });

  test("an SVG keeps its shapes and says what is left out", async ({ page }) => {
    const outside: string[] = [];
    page.on("request", (r) => r.url().includes("example.com") && outside.push(r.url()));
    await open(page);
    const svg = (body: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${body}</svg>`);
    await add(page, "a.svg", "image/svg+xml", svg('<rect width="5" height="5"/><text>Hi</text><image href="https://example.com/a.png"/><script>window.hacked=1</script>'));
    await expect(page.getByText("Some parts of this SVG are left out.")).toBeVisible();
    await expect(page.getByTestId("selection")).toBeVisible();
    await add(page, "b.svg", "image/svg+xml", svg("<text>Hi</text>"));
    await expect(page.getByText("Nothing in this SVG can be used.")).toBeVisible();
    expect((await exported(page)).layers.filter((l) => !l.role)).toHaveLength(1);
    expect(outside).toEqual([]);
    expect(await page.evaluate(() => "hacked" in window)).toBe(false);
  });
});

test.describe("files and backups", () => {
  test("damaged files are explained in their own words", async ({ page }) => {
    await open(page);
    const json = JSON.stringify(design());
    for (const [content, message] of [
      [json.slice(0, 300), "This file is incomplete."],
      ["", "This is not a Platewright file."],
      [JSON.stringify(design({ plate: { width: 1e9, height: 5, cornerRadius: 0 } })), "This file is damaged: /plate/width"],
      [JSON.stringify(design({ layers: dots(2001) })), "This file is damaged: /layers"],
    ] as const) {
      await importFile(page, { name: "x.json", content });
      await expect(page.getByText(message)).toBeVisible();
    }
    await expect(page.getByTestId("saved-card")).toHaveCount(0);
  });

  test("the same file twice, and a backup with one id twice, give one design", async ({ page }) => {
    await open(page);
    for (let i = 0; i < 2; i++) {
      await importDesign(page, design());
      await expect(page).toHaveURL(/#\/design$/);
    }
    await view(page, "Mine");
    await expect(page.getByTestId("saved-card")).toHaveCount(1);
    const twice = [design({ id: "twin", name: "Older" }), design({ id: "twin", name: "Newer", updatedAt: "2026-05-01T00:00:00Z" }), design({ id: "twin", name: "Oldest", updatedAt: "2025-05-01T00:00:00Z" })];
    await importFile(page, { name: "b.json", content: JSON.stringify({ format: "platewright-collection", version: 2, exportedAt: "2026-01-01T00:00:00Z", designs: twice }) });
    await expect(page.getByText("Imported 1 items")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Newer" })).toBeVisible();
    await expect(page.getByTestId("saved-card")).toHaveCount(2);
  });

  test("an import waits for a rename that is still being stored", async ({ page }) => {
    // Every write takes half a second to be confirmed, as on a slow device.
    await page.addInitScript(() => {
      const { set, get } = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, "oncomplete")!;
      Object.defineProperty(IDBTransaction.prototype, "oncomplete", {
        configurable: true,
        get,
        set(run: ((e: Event) => void) | null) {
          set!.call(this, run && ((e: Event) => void setTimeout(() => run.call(this, e), 500)));
        },
      });
    });
    await open(page);
    await importDesign(page, design());
    await expect(page.getByText("Opened Edge")).toBeVisible();
    await view(page, "Mine");
    await page.getByRole("button", { name: "Rename" }).click();
    await page.getByRole("dialog").getByRole("textbox").fill("Newer name");
    await page.getByRole("dialog").getByRole("button", { name: "Rename" }).click();
    await importFile(page, { name: "d.json", content: JSON.stringify(design()) });
    await page.getByRole("dialog").getByRole("button", { name: "Keep mine" }).click();
    await view(page, "Mine");
    await expect(page.getByRole("heading", { name: "Newer name" })).toBeVisible();
  });

  test("2000 layers open and can be edited", async ({ page }) => {
    await open(page);
    const start = Date.now();
    await importDesign(page, design({ layers: [...design().layers, ...dots(1998)] }));
    await expect(page.getByText("Opened Edge")).toBeVisible();
    await panel(page, "Text");
    await serial(page).fill("STILL HERE");
    await expect(serial(page)).toHaveValue("STILL HERE");
    expect(Date.now() - start).toBeLessThan(12_000);
    await panel(page, "Parts");
    await page.getByRole("button", { name: "+ Shape" }).click();
    await expect(page.getByText("A design can have 2000 layers at most.")).toBeVisible();
  });

  test("a very large and a very small plate can be exported", async ({ page }) => {
    await open(page);
    await importDesign(page, design({ name: "CON: 京/\u202E*?", plate: { width: 2000, height: 2000, cornerRadius: 0 } }));
    await panel(page, "Export");
    await page.getByRole("button", { name: "PNG", exact: true }).click();
    await page.getByRole("button", { name: "600", exact: true }).click();
    await page.getByTestId("export-button").click();
    await expect(page.getByText(/too large/)).toBeVisible();
    await page.getByRole("button", { name: "PDF", exact: true }).click();
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-button").click()]);
    expect(file.suggestedFilename()).toMatch(/^CON[ _]京\.pdf$/);
    await panel(page, "Colours");
    for (const name of ["Plate width in mm", "Plate height in mm"]) {
      await numberBox(page, name).fill("20");
      await numberBox(page, name).press("Enter");
    }
    await panel(page, "Export");
    await page.getByRole("button", { name: "PNG", exact: true }).click();
    await page.getByRole("button", { name: "150", exact: true }).click();
    await Promise.all([page.waitForEvent("download"), page.getByTestId("export-button").click()]);
  });
});

test.describe("the collection", () => {
  const LONG = "Averyveryverylongname".repeat(9).slice(0, 189);

  test("names may be long or equal, but not empty", async ({ page }) => {
    await open(page);
    await save(page);
    await view(page, "Mine");
    const card = page.getByTestId("saved-card");
    await card.getByRole("button", { name: "Rename" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox").fill("   ");
    await expect(dialog.getByRole("button", { name: "Rename" })).toBeDisabled();
    await dialog.getByRole("textbox").fill(LONG.padEnd(200, "z"));
    await dialog.getByRole("button", { name: "Rename" }).click();
    await card.getByRole("button", { name: "New from this" }).click();
    await expect(page.getByTestId("stage")).toBeVisible();
    await save(page);
    await view(page, "Mine");
    await expect(card).toHaveCount(2);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await card.first().getByRole("button", { name: "Export file" }).click();
    await expect(page.getByText(/^Exported /)).toBeVisible();
    const toast = (await page.locator(".toast").last().boundingBox())!;
    expect(toast.x).toBeGreaterThanOrEqual(0);
    expect(toast.x + toast.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    // Neither is taken for damaged on the next visit.
    await page.reload();
    await storageChecked(page);
    await expect(page.getByText("damaged")).toHaveCount(0);
    await expect(card).toHaveCount(2);
    await card.first().getByRole("button", { name: "Continue editing", exact: true }).click();
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });

  test("300 saved designs open quickly", async ({ page }) => {
    await open(page);
    const designs = Array.from({ length: 300 }, (_, i) => design({ id: `d-${i}`, name: `Plate ${i % 50}` }));
    await importFile(page, { name: "b.json", content: JSON.stringify({ format: "platewright-collection", version: 2, exportedAt: "2026-01-01T00:00:00Z", designs }) });
    await expect(page.getByText("Imported 300 items")).toBeVisible({ timeout: 10_000 });
    await page.reload();
    const start = Date.now();
    await expect(page.getByTestId("saved-card")).toHaveCount(300);
    await expect(page.getByTestId("saved-card").first().locator("img")).toBeVisible();
    expect(Date.now() - start).toBeLessThan(8_000);
    // Only what is near the window is drawn.
    expect(await page.getByTestId("saved-card").locator("img").count()).toBeLessThan(100);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });

  for (const how of ["throws", "fails"] as const) {
    test(`a browser that stores nothing: opening the database ${how}`, async ({ page }) => {
      await page.addInitScript((how) => {
        IDBFactory.prototype.open = function () {
          if (how === "throws") throw new DOMException("blocked", "SecurityError");
          const request = new EventTarget() as unknown as IDBOpenDBRequest;
          Object.defineProperty(request, "error", { value: new DOMException("blocked", "InvalidStateError") });
          setTimeout(() => request.onerror?.(new Event("error")));
          return request;
        };
      }, how);
      const problems = await open(page);
      await expect(page.getByText("does not let Platewright store anything")).toBeVisible();
      await panel(page, "Text");
      await serial(page).fill("MEMORY");
      if (isPhone(page)) {
        await panel(page, "Export");
        await page.getByRole("button", { name: "Save to my collection" }).click();
      } else await page.getByTestId("save-button").click();
      await expect(page.getByText("Saved until you close this page.")).toBeVisible();
      await view(page, "Mine");
      await expect(page.getByTestId("saved-card")).toHaveCount(1);
      await expect(page.locator(".lead")).toContainText("does not let Platewright store anything");
      await page.getByRole("button", { name: "Switch language" }).click();
      await expect(page.getByRole("link", { name: "模板" })).toBeVisible();
      expect(problems).toEqual([]);
    });
  }

  test("a full disk is reported once, and the list does not lie", async ({ page }) => {
    await page.addInitScript(() => {
      IDBObjectStore.prototype.put = () => {
        throw new DOMException("full", "QuotaExceededError");
      };
    });
    await open(page);
    await panel(page, "Text");
    await serial(page).fill("FULL");
    await expect(page.getByText("Your changes are not being kept")).toBeVisible();
    await page.getByRole("button", { name: "Dismiss" }).click();
    await serial(page).fill("FULL 2");
    if (isPhone(page)) {
      await panel(page, "Export");
      await page.getByRole("button", { name: "Save to my collection" }).click();
    } else await page.getByTestId("save-button").click();
    await expect(page.getByText("Could not save.")).toBeVisible();
    await expect(page.getByText("Your changes are not being kept")).toHaveCount(0);
    await view(page, "Mine");
    await expect(page.getByTestId("saved-card")).toHaveCount(0);
  });
});

test.describe("search and navigation", () => {
  test("odd queries give a list or a hint, never an error", async ({ page }) => {
    const problems = await open(page);
    await view(page, "Templates");
    const all = page.getByTestId("templates-view");
    const search = all.getByRole("searchbox");
    for (const query of ["([)", "[a-z", ".*+?^${}|\\", "%", "x".repeat(5000)]) {
      await search.fill(query);
      await expect(all.getByText("No template matches"), query.slice(0, 20)).toBeVisible();
    }
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await search.fill("武警");
    await expect(all.getByTestId("template-cn-armed-police-2019")).toBeVisible();
    await search.fill("  us-ca-standard  ");
    await expect(all.locator(".tile")).toHaveCount(1);
    expect(problems).toEqual([]);
  });

  test("an unknown address shows the editor; back and forward work", async ({ page }) => {
    await page.goto("./#/nowhere");
    await expect(page.getByTestId("stage")).toBeVisible();
    await view(page, "Mine");
    await view(page, "Templates");
    await page.goBack();
    await expect(page.getByTestId("saved-view")).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId("stage")).toBeVisible();
    await page.goForward();
    await expect(page.getByTestId("saved-view")).toBeVisible();
  });

  test("a reload right after typing loses nothing", async ({ page }) => {
    await open(page);
    await panel(page, "Text");
    await serial(page).fill("JUST NOW");
    await page.reload();
    await panel(page, "Text");
    await expect(serial(page)).toHaveValue("JUST NOW");
  });

  test("a draft open in two tabs: each keeps its own, the last edit is stored", async ({ page, context }) => {
    await open(page);
    await panel(page, "Text");
    await serial(page).fill("ONE");
    await expect.poll(() => draftText(page)).toBe("ONE");
    const other = await context.newPage();
    await open(other);
    await panel(other, "Text");
    await expect(serial(other)).toHaveValue("ONE");
    await serial(other).fill("TWO");
    await expect.poll(() => draftText(other)).toBe("TWO");
    await expect(serial(page)).toHaveValue("ONE");
    await serial(page).fill("THREE");
    await expect.poll(() => draftText(page)).toBe("THREE");
    await expect(serial(other)).toHaveValue("TWO");
  });
});

test.describe("sizes of window", () => {
  const TABS = ["Templates", "Text", "Colours", "Parts", "Export"] as const;

  /**
   * Linux and Android have wider system fonts than a Mac. Verdana has the letters of DejaVu Sans,
   * and the spacing goes beyond any real font, so a layout that only just fits is found here.
   */
  const widen = (page: Page) =>
    page.addStyleTag({ content: ':root { --font: Verdana, "DejaVu Sans", sans-serif !important; } body, button, input, select { letter-spacing: 0.06em; }' });

  for (const letters of ["", ", wide letters"]) for (const [width, height] of [[320, 568], [390, 844], [844, 390], [768, 1024], [860, 700], [861, 700], [1440, 900], [2560, 1300]] as const) {
    test(`${width} x ${height}${letters}: nothing sticks out, and touch targets are large enough`, async ({ page }) => {
      test.skip(test.info().project.name !== "desktop" && test.info().project.name !== "iphone", "one engine of each kind is enough");
      await page.setViewportSize({ width, height });
      await open(page);
      if (letters) await widen(page);
      // The template list with all of its menus.
      if (isPhone(page)) await page.locator(".tabs button").first().click();
      await page.getByRole("button", { name: "North America", exact: true }).click();
      await pick(page, "Country", "US");
      for (const language of ["en", "zh"]) {
        if (language === "zh") await page.getByRole("button", { name: "Switch language" }).click();
        for (const hash of ["templates", "mine", "design"]) {
          await page.evaluate((h) => void (location.hash = `#/${h}`), hash);
          expect(await sideways(page), `${language} ${hash}`).toBeLessThanOrEqual(0);
          expect(await page.locator(".top").evaluate((e) => e.scrollWidth - e.clientWidth), `${language} ${hash} header`).toBeLessThanOrEqual(0);
        }
        await expect(page.getByTestId("stage")).toBeVisible();
        const stage = (await page.getByTestId("stage").boundingBox())!;
        expect(stage.width, "the plate can be seen").toBeGreaterThan(100);
        const [canvas, tools] = [(await page.locator(".canvas").boundingBox())!, (await page.getByRole("toolbar").boundingBox())!];
        expect(tools.x, "the toolbar is not cut off").toBeGreaterThanOrEqual(canvas.x);
        expect(tools.x + tools.width, "the toolbar is not cut off").toBeLessThanOrEqual(canvas.x + canvas.width);
        for (const [i, tab] of TABS.entries()) {
          if (isPhone(page)) await page.locator(".tabs button").nth(i).click();
          const column = page.locator("aside:visible");
          for (const wide of await column.evaluateAll((all) => all.map((e) => e.scrollWidth - e.clientWidth))) expect(wide, `${language} ${tab}`).toBeLessThanOrEqual(0);
          if (!isPhone(page)) continue;
          expect((await column.boundingBox())!.height, tab).toBeGreaterThan(150);
          const small = await page.locator("button, a, input, select, summary").evaluateAll((all) =>
            all.flatMap((e) => {
              const box = e.getBoundingClientRect();
              // Swatches react over a larger area than they show; tiles are pictures.
              if (box.height === 0 || e.closest(".sw") || (box.height >= 43.9 && box.width >= 43.9)) return [];
              return [`${e.textContent || e.getAttribute("aria-label")}: ${Math.round(box.width)} x ${Math.round(box.height)}`];
            }));
          expect(small, `${language} ${tab}`).toEqual([]);
        }
      }
    });
  }

  test("long texts and names do not break a narrow phone", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await open(page);
    const name = "W".repeat(200);
    await importDesign(page, design({ name, layers: [...design().layers, { ...design().layers[1]!, id: "own", role: undefined, name } as Layer].map((l) => JSON.parse(JSON.stringify(l)) as Layer) }));
    await expect(page.getByTestId("stage")).toBeVisible();
    for (const tab of TABS) {
      await panel(page, tab);
      expect(await sideways(page), tab).toBeLessThanOrEqual(0);
      const wide = await page.locator("aside:visible").evaluateAll((all) => all.map((e) => e.scrollWidth - e.clientWidth));
      expect(Math.max(...wide), tab).toBeLessThanOrEqual(0);
    }
    await panel(page, "Parts");
    await page.locator(".own button").click();
    await expect(layerPanel(page).getByRole("button", { name: "Done", exact: true })).toBeInViewport({ ratio: 1 });
  });

  test("with the on-screen keyboard open, plate and field stay in sight", async ({ page }) => {
    test.skip(!isPhone(page), "phones only");
    // No browser here can open one. This is what Safari and Chrome report: the page keeps its size and the visible part shrinks.
    await page.addInitScript(() => {
      const seen = Object.assign(new EventTarget(), { width: innerWidth, height: innerHeight, offsetTop: 0, offsetLeft: 0, scale: 1 });
      Object.defineProperty(window, "visualViewport", { value: seen, configurable: true });
      Object.assign(window, { keyboard: (height: number) => { seen.height = innerHeight - height; seen.dispatchEvent(new Event("resize")); } });
    });
    await open(page);
    const visible = page.viewportSize()!.height - 336;
    const bottom = async (what: ReturnType<Page["locator"]>) => {
      const box = (await what.boundingBox())!;
      return box.y + box.height;
    };
    await panel(page, "Text");
    const last = page.locator(".others input").last();
    await last.focus();
    await page.evaluate(() => (window as unknown as { keyboard(h: number): void }).keyboard(336));
    await expect.poll(() => bottom(last)).toBeLessThanOrEqual(visible);
    expect(await bottom(page.getByTestId("stage"))).toBeLessThan((await last.boundingBox())!.y);
    await expect(page.locator(".tabs")).toBeHidden();
    await page.evaluate(() => (window as unknown as { keyboard(h: number): void }).keyboard(0));
    await expect(page.locator(".tabs")).toBeVisible();
  });
});

test.describe("keyboard only", () => {
  test.beforeEach(({ page }) => test.skip(isPhone(page), "a computer's keyboard"));

  test("an element can be added, named fields filled in, and deleted", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "+ Text" }).focus();
    await page.keyboard.press("Enter");
    const field = layerPanel(page).getByRole("textbox", { name: "Text", exact: true });
    await field.focus();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("KEYS");
    const names = await layerPanel(page).locator("input, select").evaluateAll((all) => (all as HTMLInputElement[]).map((e) => e.getAttribute("aria-label") ?? e.labels?.[0]?.innerText.trim() ?? ""));
    expect(names.filter((n) => !n)).toEqual([]);
    expect(new Set(names).size, names.join(" | ")).toBe(names.length);
    await numberBox(page, "Rotation").focus();
    await page.keyboard.press("ArrowUp");
    await expect(numberBox(page, "Rotation")).toHaveValue("5");
    await layerPanel(page).getByRole("button", { name: "Delete" }).focus();
    await page.keyboard.press("Enter");
    await expect(layerPanel(page)).toHaveCount(0);
  });
});
