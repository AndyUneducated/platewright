import { readFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { extractDesignJson } from "../../src/export/svg";
import type { Design } from "../../src/model/types";

type Tab = "Templates" | "Text" | "Colours" | "Parts" | "Export";

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) <= 860;

/** On a phone, shows a panel through the tab bar. On a computer every panel is already visible. */
async function panel(page: Page, name: Tab) {
  if (isPhone(page)) await page.getByRole("navigation", { name: "Editor sections" }).getByRole("button", { name }).click();
  else if (await page.getByRole("button", { name: "Done", exact: true }).isVisible()) await page.getByRole("button", { name: "Done", exact: true }).click();
}

async function open(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  await page.goto("./");
  await expect(page.getByTestId("plate").locator("svg")).toBeVisible();
  await expect(page.getByText("Loading lettering…")).toHaveCount(0);
  return problems;
}

async function choose(page: Page, id: string) {
  await panel(page, "Templates");
  await page.getByTestId(`template-${id}`).click();
}

const serial = (page: Page) => page.getByTestId("serial-input");

/** The design as the app exports it: the most direct look at the real state. */
async function exported(page: Page): Promise<Design> {
  await panel(page, "Export");
  await page.getByRole("button", { name: "SVG", exact: true }).click();
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-button").click()]);
  return JSON.parse(extractDesignJson(await readFile(await file.path(), "utf8")) as string) as Design;
}

async function save(page: Page) {
  if (isPhone(page)) {
    await panel(page, "Export");
    await page.getByRole("button", { name: "Save to my collection" }).click();
  } else await page.getByTestId("save-button").click();
  await expect(page.getByText("Saved on this device")).toBeVisible();
}

async function drag(page: Page, from: Locator, dx: number, dy: number) {
  const box = (await from.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
}

const view = (page: Page, name: "Design" | "Templates" | "Saved") =>
  page.getByRole("navigation", { name: "Views" }).getByRole("link", { name }).click();

test("loads, uses a template and edits its text", async ({ page }) => {
  const problems = await open(page);
  await choose(page, "es-standard");
  await panel(page, "Text");
  await expect(serial(page)).toHaveValue("1234 BCD");
  const before = await page.getByTestId("plate").innerHTML();
  await serial(page).fill("5678 XYZ");
  await expect.poll(() => page.getByTestId("plate").innerHTML()).not.toBe(before);
  await page.getByRole("button", { name: "Random" }).click();
  await expect(serial(page)).toHaveValue(/^\d{4} [A-Z]{3}$/);
  // The template itself is unchanged: choosing it again starts from the original.
  await choose(page, "es-standard");
  await panel(page, "Text");
  await expect(serial(page)).toHaveValue("1234 BCD");
  expect(problems).toEqual([]);
});

test("toggles a part, adds a missing one, and undoes and redoes", async ({ page }) => {
  await open(page);
  await panel(page, "Parts");
  const border = page.getByRole("switch", { name: "Border line" });
  await expect(border).toHaveAttribute("aria-checked", "true");
  await border.click();
  await expect(border).toHaveAttribute("aria-checked", "false");
  const top = page.getByRole("switch", { name: "Top legend" });
  await top.click();
  await expect(top).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(top).toHaveAttribute("aria-checked", "false");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(border).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(border).toHaveAttribute("aria-checked", "false");
});

test("adds, drags, resizes and deletes a free element", async ({ page }) => {
  await open(page);
  await panel(page, "Parts");
  await page.getByRole("button", { name: "+ Shape" }).click();
  const box = page.getByTestId("selection");
  await expect(box).toBeVisible();
  const start = (await box.boundingBox())!;
  await drag(page, box, 60, 30);
  const moved = (await box.boundingBox())!;
  expect(moved.x - start.x).toBeCloseTo(60, -1);
  expect(moved.y - start.y).toBeCloseTo(30, -1);
  await drag(page, page.getByTestId("handle-se"), 30, 20);
  const sized = (await box.boundingBox())!;
  expect(sized.width - moved.width).toBeCloseTo(30, -1);
  expect(sized.x).toBeCloseTo(moved.x, 0);
  await page.getByTestId("layer-panel").getByRole("button", { name: "Delete" }).click();
  await expect(box).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  const design = await exported(page);
  expect(design.layers.filter((l) => !l.role)).toHaveLength(1);
});

test("changes colours with a swatch and with the colour picker", async ({ page }) => {
  await open(page);
  await panel(page, "Colours");
  await page.getByRole("button", { name: "Background: #F9C80E" }).click();
  await page.getByLabel("Characters: Custom colour").fill("#123456");
  const design = await exported(page);
  expect(design.layers.find((l) => l.role === "base")).toMatchObject({ fill: "#F9C80E" });
  expect(design.layers.find((l) => l.role === "serial")).toMatchObject({ fill: "#123456" });
});

test("saves, survives a reload and shows up in Saved", async ({ page }) => {
  await open(page);
  await panel(page, "Text");
  await serial(page).fill("KEEP ME");
  await save(page);
  await serial(page).evaluate(() => {}); // the field is still mounted
  await panel(page, "Text");
  await serial(page).fill("DRAFT");
  await page.waitForTimeout(500);
  await page.reload();
  await panel(page, "Text");
  await expect(serial(page)).toHaveValue("DRAFT");
  await view(page, "Saved");
  const card = page.getByTestId("saved-card");
  await expect(card).toHaveCount(1);

  await card.getByRole("button", { name: "Rename" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("My first");
  await page.getByRole("dialog").getByRole("button", { name: "Rename" }).click();
  await expect(card.getByRole("heading", { name: "My first" })).toBeVisible();
  await card.getByRole("button", { name: "Duplicate" }).click();
  await expect(card).toHaveCount(2);
  await card.filter({ hasText: "My first copy" }).getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(card).toHaveCount(1);
  await card.getByRole("button", { name: "Open", exact: true }).click();
  await panel(page, "Text");
  await expect(serial(page)).toHaveValue("KEEP ME");
});

test("exports PNG and PDF at physical size", async ({ page }) => {
  await open(page); // 440 x 140 mm
  await panel(page, "Export");
  await page.getByRole("button", { name: "PNG", exact: true }).click();
  await page.getByRole("button", { name: "150", exact: true }).click();
  await expect(page.getByText("2598 × 827 px")).toBeVisible();
  const corner = async () => {
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-button").click()]);
    const png = await readFile(await file.path());
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([2598, 827]);
    const phys = png.indexOf("pHYs");
    expect(png.readUInt32BE(phys + 4)).toBe(5906);
    // Alpha of the first pixel, which lies outside the rounded corner.
    const idat = Buffer.concat(chunks(png).filter((c) => c.type === "IDAT").map((c) => c.data));
    return inflateSync(idat)[png[25] === 6 ? 4 : -1] ?? 255;
  };
  expect(await corner()).toBe(0);
  await page.getByRole("switch", { name: "Transparent background" }).click();
  expect(await corner()).toBe(255);

  await page.getByRole("button", { name: "PDF", exact: true }).click();
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-button").click()]);
  const pdf = (await readFile(await file.path())).toString("latin1");
  expect(pdf.startsWith("%PDF-")).toBe(true);
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  const media = /\/MediaBox\s*\[([^\]]+)\]/.exec(pdf)![1]!.trim().split(/\s+/).map(Number);
  expect(media[2]).toBeCloseTo((440 / 25.4) * 72, 1);
  expect(media[3]).toBeCloseTo((140 / 25.4) * 72, 1);
  // Vector: no picture of the plate inside, and no fonts.
  expect(pdf).not.toMatch(/\/Subtype\s*\/Image/);
});

function chunks(png: Buffer) {
  const out: { type: string; data: Buffer }[] = [];
  for (let at = 8; at < png.length; ) {
    const length = png.readUInt32BE(at);
    out.push({ type: png.toString("latin1", at + 4, at + 8), data: png.subarray(at + 8, at + 8 + length) });
    at += 12 + length;
  }
  return out;
}

test("an exported file opens again as the same design, also on a clean device", async ({ page, browser }) => {
  await open(page);
  await choose(page, "br-mercosur");
  await panel(page, "Text");
  await serial(page).fill("ABC1D23");
  await panel(page, "Export");
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-button").click()]);
  expect(file.suggestedFilename()).toBe("Brazil Mercosur.plate.svg");
  const text = await readFile(await file.path(), "utf8");
  const original = JSON.parse(extractDesignJson(text) as string) as Design;

  const other = await (await browser.newContext({ viewport: page.viewportSize(), locale: "en-US" })).newPage();
  await other.goto(new URL("#/saved", page.url()).href);
  const [chooser] = await Promise.all([other.waitForEvent("filechooser"), other.getByRole("button", { name: "Import a file" }).click()]);
  await chooser.setFiles({ name: "x.plate.svg", mimeType: "image/svg+xml", buffer: Buffer.from(text) });
  await expect(other.getByText("Opened Brazil · Mercosur")).toBeVisible();
  expect(await exported(other)).toEqual(original);
  // It is still editable and can be saved there.
  await panel(other, "Text");
  await serial(other).fill("NEW1A11");
  await save(other);
  await other.context().close();
});

test("backs up and restores the whole collection, asking before replacing newer work", async ({ page }) => {
  await open(page);
  await save(page);
  await view(page, "Saved");
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export collection" }).click()]);
  expect(file.suggestedFilename()).toMatch(/^platewright-collection-\d{4}-\d\d-\d\d\.json$/);
  const backup = await readFile(await file.path());
  const restore = async () => {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Import a file" }).click()]);
    await chooser.setFiles({ name: "backup.json", mimeType: "application/json", buffer: backup });
  };
  const card = page.getByTestId("saved-card");
  await card.getByRole("button", { name: "Rename" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("Newer name");
  await page.getByRole("dialog").getByRole("button", { name: "Rename" }).click();
  await restore();
  await page.getByRole("dialog").getByRole("button", { name: "Keep mine" }).click();
  await expect(card.getByRole("heading", { name: "Newer name" })).toBeVisible();
  await restore();
  await page.getByRole("dialog").getByRole("button", { name: "Replace with the file" }).click();
  await expect(card.getByRole("heading", { name: "China · Small vehicle" })).toBeVisible();
  await card.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(card).toHaveCount(0);
  await restore();
  await expect(card).toHaveCount(1);
});

test("turns a design into a personal template", async ({ page }) => {
  await open(page);
  await panel(page, "Text");
  await serial(page).fill("MINE 1");
  await panel(page, "Export");
  await page.getByRole("button", { name: "Save as template" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("House style");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Added to My templates")).toBeVisible();
  await page.reload();
  await view(page, "Templates");
  await page.getByRole("button", { name: "My templates" }).click();
  await page.getByRole("button", { name: "Use House style" }).click();
  await panel(page, "Text");
  await expect(serial(page)).toHaveValue("MINE 1");
});

test("the template browser searches and filters", async ({ page }) => {
  await open(page);
  await view(page, "Templates");
  const all = page.getByTestId("templates-view");
  await all.getByRole("searchbox").fill("US-CA");
  await expect(all.locator(".tile")).toHaveCount(1);
  await expect(all.locator(".tile img")).toBeVisible();
  await all.getByRole("searchbox").fill("");
  await all.getByLabel("Vehicle class").selectOption("electric");
  await expect(all.getByTestId("template-cn-new-energy-small")).toBeVisible();
  await expect(all.getByTestId("template-de-standard")).toHaveCount(0);
  await all.getByLabel("Accuracy").selectOption("blank");
  await expect(all.getByText("No template matches")).toBeVisible();
});

test("switches theme and language and remembers both", async ({ page }) => {
  await open(page);
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "white"); // light system
  if (isPhone(page)) await page.getByRole("button", { name: "Theme" }).click();
  await page.getByRole("button", { name: "Blue", exact: true }).click();
  await expect(html).toHaveAttribute("data-theme", "blue");
  await page.getByRole("button", { name: "Switch language" }).click();
  await expect(page.getByRole("link", { name: "模板" })).toBeVisible();
  await page.waitForTimeout(200);
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "blue");
  await expect(html).toHaveAttribute("lang", "zh-CN");
  await expect(page.getByRole("link", { name: "模板" })).toBeVisible();
});

test("follows a dark, Chinese system on the first visit", async ({ browser, page }) => {
  const context = await browser.newContext({ locale: "zh-CN", colorScheme: "dark", viewport: page.viewportSize() });
  const first = await context.newPage();
  await first.goto(test.info().project.use.baseURL!);
  await expect(first.locator("html")).toHaveAttribute("data-theme", "night");
  await expect(first.getByRole("link", { name: "模板" })).toBeVisible();
  await context.close();
});

test("adds a picture and sanitises an SVG file", async ({ page }) => {
  await open(page);
  await panel(page, "Parts");
  const add = async (name: string, mimeType: string, buffer: Buffer) => {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "+ Image" }).click()]);
    await chooser.setFiles({ name, mimeType, buffer });
    await expect(page.getByTestId("selection")).toBeVisible();
    await panel(page, "Parts");
  };
  await add("a.png", "image/png", Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
  await add("b.svg", "image/svg+xml", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>window.hacked=1</script><rect width="10" height="10" fill="#f00" onclick="window.hacked=1"/></svg>'));
  const design = await exported(page);
  const own = design.layers.filter((l) => !l.role);
  expect(own.map((l) => l.type)).toEqual(["image", "svg"]);
  expect(own[1]).toMatchObject({ markup: '<rect width="10" height="10" fill="#f00"/>' });
  expect(await page.evaluate(() => "hacked" in window)).toBe(false);
});

test("nothing overflows sideways", async ({ page }) => {
  await open(page);
  for (const name of ["Design", "Templates", "Saved"] as const) {
    await view(page, name);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
});

test.describe("computer only", () => {
  test.beforeEach(({ page }) => test.skip(isPhone(page), "keyboard and zoom"));

  test("keyboard shortcuts", async ({ page }) => {
    await open(page);
    await page.getByRole("toolbar").getByRole("button", { name: "Text" }).click();
    const x = page.getByTestId("layer-panel").getByRole("spinbutton", { name: "X", exact: true });
    const start = Number(await x.inputValue());
    await page.keyboard.press("ArrowRight");
    await expect(x).toHaveValue(String(start + 1));
    await page.keyboard.press("Shift+ArrowRight");
    await expect(x).toHaveValue(String(start + 11));
    await page.keyboard.press("Alt+ArrowRight");
    await expect(x).toHaveValue(String(Math.round((start + 11.1) * 100) / 100));
    await page.keyboard.press("ControlOrMeta+d");
    await page.keyboard.press("Delete");
    await expect(page.getByTestId("selection")).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+z"); // delete
    await page.keyboard.press("ControlOrMeta+z"); // duplicate
    await page.keyboard.press("ControlOrMeta+Shift+z");
    const design = await exported(page);
    expect(design.layers.filter((l) => !l.role)).toHaveLength(2);
  });

  test("shortcuts leave text fields alone", async ({ page }) => {
    await open(page);
    await serial(page).fill("ABC");
    await serial(page).press("Backspace");
    await expect(serial(page)).toHaveValue("AB");
  });

  test("zoom and fit", async ({ page }) => {
    await open(page);
    const width = async () => (await page.getByTestId("stage").boundingBox())!.width;
    const fit = await width();
    await page.getByRole("button", { name: "Zoom in" }).click();
    expect(await width()).toBeCloseTo(fit * 1.25, 0);
    await page.getByRole("button", { name: "Fit", exact: true }).click();
    expect(await width()).toBeCloseTo(fit, 0);
  });

  test("the layer list reorders, hides and locks", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Layers" }).click();
    const list = page.getByTestId("layer-list");
    const names = () => list.locator(".name").allTextContents();
    const before = await names();
    await list.getByRole("button", { name: /^Bring Plate text/ }).click();
    // The start-up template's serial may hold separator symbols, so find the layer by its label prefix.
    const at = (list: string[]) => list.findIndex((n) => n.startsWith("Plate text"));
    expect(at(before)).toBeGreaterThan(0);
    expect(at(await names())).toBe(at(before) - 1);
    await list.getByRole("button", { name: /^Hide Plate text/ }).click();
    await list.getByRole("button", { name: /^Lock Plate text/ }).click();
    const design = await exported(page);
    expect(design.layers.find((l) => l.role === "serial")).toMatchObject({ visible: false, locked: true });
  });
});

test.describe("phone only", () => {
  test.beforeEach(({ page }) => test.skip(!isPhone(page), "touch"));

  test("tapping a layer opens its properties, and controls are large enough", async ({ page }) => {
    await open(page);
    const stage = (await page.getByTestId("stage").boundingBox())!;
    await page.touchscreen.tap(stage.x + stage.width / 2, stage.y + stage.height / 2);
    await expect(page.getByTestId("layer-panel")).toBeVisible();
    await page.getByRole("button", { name: "Done", exact: true }).click();
    for (const tab of ["Text", "Colours", "Parts", "Export"] as const) {
      await panel(page, tab);
      const small = await page.locator(".tabs button, .right button:visible:not(.sw button), .top .icon").evaluateAll((els) =>
        els.filter((e) => e.getBoundingClientRect().height > 0 && e.getBoundingClientRect().height < 44).map((e) => e.textContent));
      expect(small, tab).toEqual([]);
    }
  });
});

/** A template with everything the built-in ones may use only rarely. */
const lettered = {
  format: "platewright-template", version: 1, id: "my-lettered", names: { en: "Lettered", zh: "字形" }, country: "XB", category: "other", fidelity: "fictional",
  serial: {
    pattern: "LL LL\uFFFCNNN", sample: "AB CD\uFFFC123", hint: { en: "Two layers", zh: "两层" }, letters: "XYZ",
    segments: [
      { layer: "prefix", pattern: "LL", sample: "AB", label: { en: "Province", zh: "省份" } },
      { layer: "serial", pattern: "LL\uFFFCNNN", sample: "CD\uFFFC123" },
    ],
  },
  sources: [],
  design: {
    plate: { width: 300, height: 150, cornerRadius: 10 },
    layers: [
      { id: "base", role: "base", type: "rect", visible: true, x: 0, y: 0, width: 300, height: 150, fill: "#FFFFFF" },
      { id: "state", role: "legend-top", type: "text", visible: true, x: 60, y: 12, width: 180, size: 16, text: "ARIZONA ไทย", font: "cinzel", align: "middle", arc: 9, fill: "#1D2C6B" },
      { id: "prefix", role: "serial-2", type: "text", visible: true, x: 10, y: 60, width: 60, size: 40, text: "AB", font: "overpass", align: "middle", fit: "squeeze", fill: "#111111" },
      { id: "serial", role: "serial", type: "text", visible: true, x: 80, y: 50, width: 210, size: 60, text: "CD\uFFFC123", font: "bebas-neue", align: "middle", letterSpacing: 3, fit: "squeeze", skew: 8, inline: { asset: "diamond", width: 14, height: 14, colors: { fill: "#C8102E" } }, fill: "#111111" },
    ],
  },
};

test("edits a serial on two layers with a symbol, and its letter shape", async ({ page }) => {
  const problems = await open(page);
  await view(page, "Saved");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Import a file" }).click()]);
  await chooser.setFiles({ name: "lettered.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(lettered)) });
  await expect(page.getByText("Imported 1 items")).toBeVisible();
  await view(page, "Design");
  await choose(page, "my-lettered");
  await panel(page, "Text");
  const prefix = page.getByLabel("Province");
  const number = page.getByTestId("segment-serial");
  await expect(prefix).toHaveValue("AB");
  await expect(number).toHaveValue("CD◈123");
  await page.getByRole("button", { name: "Random" }).click();
  await expect(prefix).toHaveValue(/^[XYZ]{2}$/);
  await expect(number).toHaveValue(/^[XYZ]{2}◈\d{3}$/);
  // Deleting the sign removes the symbol from the plate, and it can be put back.
  await expect(page.getByTestId("plate").locator('polygon[fill="#C8102E"]')).toHaveCount(1);
  await number.fill("CD77");
  await expect(page.getByTestId("plate").locator('polygon[fill="#C8102E"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Insert the symbol ◈" }).click();
  await expect(number).toHaveValue("CD77◈");

  const plate = (await page.getByTestId("plate").boundingBox())!;
  await page.mouse.click(plate.x + plate.width * 0.62, plate.y + plate.height * 0.55);
  const layers = page.getByTestId("layer-panel");
  await layers.getByLabel("Letter width").fill("80");
  await layers.getByLabel("Slant").fill("0");
  await layers.getByLabel("Arc").fill("5");
  await layers.getByLabel("OpenType features").fill("tnum, xx");
  await layers.getByRole("button", { name: "Symbol in the text, fill: #FFFFFF" }).click();
  await layers.getByRole("button", { name: "Done", exact: true }).click();
  const layer = (await exported(page)).layers.find((l) => l.id === "serial");
  expect(layer).toMatchObject({ text: "CD77\uFFFC", scaleX: 0.8, arc: 5, features: ["tnum"], inline: { asset: "diamond", colors: { fill: "#FFFFFF" } } });
  expect(layer).not.toHaveProperty("skew");
  expect(problems).toEqual([]);
});
