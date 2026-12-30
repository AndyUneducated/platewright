import { readFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import { expect, test } from "@playwright/test";
import { extractDesignJson } from "../../src/export/svg";
import type { Design } from "../../src/model/types";
import { answerLeave, choose, drag, draftText, exported, isPhone, noShareSheet, open, panel, pick, save, serial, store, view } from "./helpers";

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
  await answerLeave(page, "Don’t save");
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

test("saves, survives a reload and shows up on the Mine page", async ({ page }) => {
  await open(page);
  await panel(page, "Text");
  await serial(page).fill("KEEP ME");
  await save(page);
  await serial(page).evaluate(() => {}); // the field is still mounted
  await panel(page, "Text");
  await serial(page).fill("DRAFT");
  await expect.poll(() => draftText(page)).toBe("DRAFT");
  await page.reload();
  await panel(page, "Text");
  await expect(serial(page)).toHaveValue("DRAFT");
  await view(page, "Mine");
  const card = page.getByTestId("saved-card");
  await expect(card).toHaveCount(1);

  await card.getByRole("button", { name: "Rename" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("My first");
  await page.getByRole("dialog").getByRole("button", { name: "Rename" }).click();
  await expect(card.getByRole("heading", { name: "My first" })).toBeVisible();
  await card.getByRole("button", { name: "Continue editing", exact: true }).click();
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
  // WebKit on Linux turns the space of the name it is given into an underscore.
  expect(file.suggestedFilename()).toMatch(/^Brazil[ _]Mercosur\.plate\.svg$/);
  const text = await readFile(await file.path(), "utf8");
  const original = JSON.parse(extractDesignJson(text) as string) as Design;
  expect(original.layers.find((l) => l.role === "serial")).toMatchObject({ text: "ABC1D23" });

  const other = await (await browser.newContext({ viewport: page.viewportSize(), locale: "en-US" })).newPage();
  await noShareSheet(other);
  await other.goto(new URL("#/mine", page.url()).href);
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
  await view(page, "Mine");
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export all" }).click()]);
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

test("a plate of the collection serves as a template, in both lists", async ({ page }) => {
  await open(page);
  await panel(page, "Text");
  await serial(page).fill("MINE 1");
  await save(page);
  const { id } = await exported(page);
  const tile = page.getByRole("button", { name: /^New from this: / });
  const search = page.getByRole("searchbox");
  for (const where of ["Design", "Templates"] as const) {
    await view(page, where);
    const count = where === "Design" ? 1 : 2;
    if (where === "Design") {
      await panel(page, "Templates");
      const chips = page.locator(".chip");
      await expect(chips.nth(1)).toHaveText("Mine");
      await expect(chips.first()).toHaveText("All");
      await expect(tile).toHaveCount(0); // with All only a search finds it
    } else await page.goto("./#/templates/asia");
    await search.fill("small vehicle");
    await expect(tile).toHaveCount(count);
    await search.fill("");
    await expect(tile).toHaveCount(0);
    if (where === "Design") await page.locator(".chip").nth(1).click();
    else await page.goto("./#/templates/mine");
    await expect(page.locator(".tile")).toHaveCount(count);
    await expect(tile.first().locator("img")).toBeVisible();
    await tile.last().click();
    await panel(page, "Text");
    await expect(serial(page)).toHaveValue("MINE 1");
    const copy = await exported(page);
    expect(copy.id).not.toBe(id);
    await panel(page, "Text");
    await serial(page).fill(where);
    await save(page); // another plate, not a change of the first
  }
  await view(page, "Mine");
  await expect(page.getByTestId("saved-card")).toHaveCount(3);
  expect(((await store(page, `design:${id}`)) as Design).layers.find((l) => l.role === "serial")).toMatchObject({ text: "MINE 1" });
});

test("the template browser searches and filters", async ({ page }) => {
  await open(page);
  await view(page, "Templates");
  const all = page.getByTestId("templates-view");
  await all.getByRole("searchbox").fill("us-ca-standard");
  await expect(all.locator(".tile")).toHaveCount(1);
  await expect(all.locator(".tile img")).toBeVisible();
  await all.getByRole("searchbox").fill("");
  if (isPhone(page)) await all.getByRole("button", { name: "Filters" }).click();
  await all.getByLabel("Vehicle class").selectOption("electric");
  await expect(all.getByTestId("template-cn-new-energy-small")).toBeVisible();
  await expect(all.getByTestId("template-cn-passenger-blue")).toHaveCount(0);
  await all.getByLabel("Accuracy").selectOption("blank");
  await expect(all.getByText("No template matches")).toBeVisible();
});

test("switches theme and language and remembers both", async ({ page }) => {
  await open(page);
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "white"); // light system
  await pick(page, "Theme", "blue");
  await expect(html).toHaveAttribute("data-theme", "blue");
  await page.getByRole("button", { name: "Switch language" }).click();
  await expect(page.getByRole("link", { name: "模板" })).toBeVisible();
  await expect.poll(() => store(page, "settings")).toEqual({ theme: "blue", language: "zh", collapsed: [] });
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
  for (const name of ["Design", "Templates", "Mine"] as const) {
    await view(page, name);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
  // Letters as wide as those of common Linux systems, on a narrow phone, with a number next to "Mine".
  await view(page, "Design");
  await save(page);
  await page.addStyleTag({ content: ":root { --font: Verdana, 'DejaVu Sans', sans-serif !important; }" });
  if (isPhone(page)) await page.setViewportSize({ width: 360, height: 640 });
  expect(await page.locator(".top").evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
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

/** A plate with everything the built-in templates may use only rarely. It names a template that does not exist: its rules are its own. */
const lettered: Design = {
  format: "platewright-design", version: 2, id: "lettered", name: "Lettered", templateId: "gone", createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z",
  serial: {
    pattern: "LL LL\uFFFCNNN", sample: "AB CD\uFFFC123", hint: { en: "Two layers", zh: "两层" }, letters: "XYZ",
    segments: [
      { layer: "prefix", pattern: "LL", sample: "AB", label: { en: "Province", zh: "省份" } },
      { layer: "serial", pattern: "LL\uFFFCNNN", sample: "CD\uFFFC123" },
    ],
  },
  plate: { width: 300, height: 150, cornerRadius: 10 },
  layers: [
    { id: "base", role: "base", type: "rect", visible: true, x: 0, y: 0, width: 300, height: 150, fill: "#FFFFFF" },
    { id: "state", role: "legend-top", type: "text", visible: true, x: 60, y: 12, width: 180, size: 16, text: "ARIZONA ไทย", font: "cinzel", align: "middle", arc: 9, fill: "#1D2C6B" },
    { id: "prefix", role: "serial-2", type: "text", visible: true, x: 10, y: 60, width: 60, size: 40, text: "AB", font: "overpass", align: "middle", fit: "squeeze", fill: "#111111" },
    { id: "serial", role: "serial", type: "text", visible: true, x: 80, y: 50, width: 210, size: 60, text: "CD\uFFFC123", font: "bebas-neue", align: "middle", letterSpacing: 3, fit: "squeeze", skew: 8, inline: { asset: "diamond", width: 14, height: 14, colors: { fill: "#C8102E" } }, fill: "#111111" },
  ],
};

test("edits a serial on two layers with a symbol, and its letter shape", async ({ page }) => {
  const problems = await open(page);
  await view(page, "Mine");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Import a file" }).click()]);
  await chooser.setFiles({ name: "lettered.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(lettered)) });
  await expect(page.getByText("Opened Lettered")).toBeVisible();
  await panel(page, "Text");
  const prefix = page.getByLabel("Province", { exact: true });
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
