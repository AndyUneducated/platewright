/** Where one presses, nothing moves: see src/ui/still.ts. */

import { expect, test, type Locator, type Page } from "@playwright/test";
import { choose, exported, importFile, isPhone, open, panel, save } from "./helpers";

type How = "click" | "tap";
type Place = "start" | "center" | "end";
const PLACES: Place[] = ["start", "center", "end"];
const presses = (hasTouch: boolean): How[] => (hasTouch ? ["click", "tap"] : ["click"]);
test.use({ trace: "off" }); // hundreds of presses, each with a snapshot of the page

const inspector = (page: Page) => page.locator(".right");
const switches = (page: Page) => page.locator('[data-section="parts"]').getByRole("switch");
const undo = (page: Page) => page.getByRole("button", { name: "Undo", exact: true }).first();

/** Scrolls the panel so that the control is at its start, middle or end, as far as the content allows, and not under a head that stays. */
async function scrollTo(control: Locator, place: Place) {
  await control.evaluate((e, block) => {
    const scroller = e.closest("aside, .page")!;
    e.scrollIntoView({ block });
    // The head of a shelf stays at the top too, but only over the plates of that shelf.
    const head = scroller.querySelector(".panel-head");
    const hidden = head ? head.getBoundingClientRect().bottom - e.getBoundingClientRect().top : 0;
    if (hidden > 0 && !head!.contains(e)) scroller.scrollTop -= hidden + 4;
    return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  }, place);
}

/** Presses a control with the real pointer and gives the largest distance it was from its place in any frame after that. */
async function press(page: Page, control: Locator, how: How): Promise<number> {
  const element = (await control.elementHandle())!;
  const at = await element.evaluate((e) => {
    const { left, top, width, height } = e.getBoundingClientRect();
    const seen = { away: 0, frames: 0 };
    (window as unknown as { seen: typeof seen }).seen = seen;
    const look = () => {
      if ((window as unknown as { seen: typeof seen }).seen !== seen) return;
      seen.away = e.isConnected ? Math.max(seen.away, Math.abs(e.getBoundingClientRect().top - top)) : Infinity;
      seen.frames++;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
    return { x: left + Math.min(width / 2, 60), y: top + height / 2 };
  });
  if (how === "tap") await page.touchscreen.tap(at.x, at.y);
  else await page.mouse.click(at.x, at.y);
  return page.evaluate(async () => {
    const seen = (window as unknown as { seen: { away: number; frames: number } }).seen;
    for (const from = seen.frames; seen.frames < from + 5; ) await new Promise(requestAnimationFrame);
    (window as unknown as { seen: unknown }).seen = null;
    return seen.away;
  });
}

/** Every press that moved its control by more than a pixel, or took it away. */
async function moved(page: Page, controls: Locator, how: How, after?: () => Promise<void>): Promise<string[]> {
  const out: string[] = [];
  const count = await controls.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const control = controls.nth(i);
    for (const place of PLACES) {
      await scrollTo(control, place);
      const name = (await control.getAttribute("aria-label")) ?? (await control.textContent());
      const away = await press(page, control, how);
      if (away > 1) out.push(`${name} at ${place}: ${away}`);
      await after?.();
    }
  }
  return out;
}

test.describe("switches in Parts", () => {
  // Spain has no legends, so switching one on adds a row of text far above; Britain has a text that is switched off; Saudi Arabia four linked ones.
  for (const id of ["es-standard", "gb-rear", "sa-standard"]) {
    test(id, async ({ page, hasTouch }) => {
      test.slow();
      await open(page);
      await choose(page, id);
      await panel(page, "Parts");
      const rows = page.locator(".others input");
      const before = await rows.count();
      for (const how of presses(hasTouch)) {
        // The first press makes a missing part. Undo takes it away again, so that every place sees one.
        expect(await moved(page, switches(page), how, () => undo(page).click()), `first ${how}`).toEqual([]);
      }
      expect(await rows.count()).toBe(before);
      for (const how of presses(hasTouch)) for (const _ of ["on", "off"]) expect(await moved(page, switches(page), how), how).toEqual([]);
      expect(await rows.count()).toBeGreaterThanOrEqual(before);
    });
  }

  test("a part switched off at the very top of the panel stays under the pointer", async ({ page }) => {
    await open(page);
    await choose(page, "es-standard");
    await panel(page, "Parts");
    const legend = page.getByRole("switch", { name: "Top legend" });
    await legend.click();
    await inspector(page).evaluate((e) => (e.scrollTop = 0));
    if (!isPhone(page)) await expect(page.locator(".others input").last()).toBeEnabled();
    expect(await press(page, legend, "click")).toBeLessThanOrEqual(1);
    await expect(legend).toHaveAttribute("aria-checked", "false");
    if (!isPhone(page)) await expect(page.locator(".others input").last()).toBeDisabled();
  });
});

test("headers of sections, in the overview and for a layer", async ({ page, hasTouch }) => {
  test.slow();
  await open(page);
  for (const how of presses(hasTouch)) {
    for (const tab of isPhone(page) ? (["Text", "Colours", "Parts", "Export"] as const) : (["Text"] as const)) {
      await panel(page, tab);
      // Three presses each: after the first round all are collapsed, after the second all are open again.
      for (const _ of [1, 2]) expect(await moved(page, page.locator(".right .fold:visible"), how), `${tab} ${how}`).toEqual([]);
    }
    await panel(page, "Parts");
    await page.getByRole("button", { name: "+ Text" }).click();
    for (const _ of [1, 2]) expect(await moved(page, page.locator(".right .fold:visible"), how), `layer ${how}`).toEqual([]);
    await page.getByRole("button", { name: "Done", exact: true }).click();
  }
});

test("Random, swatches, formats and switches of the export", async ({ page, hasTouch }) => {
  test.slow();
  await open(page);
  for (const how of presses(hasTouch)) {
    await panel(page, "Text");
    expect(await moved(page, page.getByRole("button", { name: "Random" }), how), how).toEqual([]);
    await panel(page, "Colours");
    expect(await moved(page, page.locator(".right .sw:visible > button:first-child"), how), how).toEqual([]);
    await panel(page, "Export");
    expect(await moved(page, page.locator(".exp button"), how), how).toEqual([]);
    await page.getByRole("button", { name: "PNG", exact: true }).click();
    expect(await moved(page, page.locator('[data-section="export"]').locator(".seg button, [role=switch]"), how), how).toEqual([]);
  }
});

test("rows and buttons of the layer list, whichever view is above it", async ({ page, hasTouch }) => {
  test.slow();
  await open(page);
  await choose(page, "es-standard");
  await panel(page, "Parts");
  const list = page.getByTestId("layer-list");
  for (const how of presses(hasTouch)) {
    // From the overview to the properties of a layer, which are longer or shorter than what they replace.
    expect(await moved(page, list.locator(".name"), how, () => panel(page, "Parts")), `overview ${how}`).toEqual([]);
    await list.locator(".name").first().click();
    expect(await moved(page, list.locator(".name"), how), `layer ${how}`).toEqual([]);
    await panel(page, "Parts");
    expect(await moved(page, list.getByRole("button", { name: /^(Hide|Show|Lock|Unlock) / }), how), how).toEqual([]);
    // A row that changes places stays under the pointer, with the list moving below it.
    const up = list.getByRole("button", { name: /^Bring Plate text/ });
    await scrollTo(up, "center");
    expect(await press(page, up, how), how).toBeLessThanOrEqual(1);
    await undo(page).click();
  }
});

test("switches and choices of a layer", async ({ page, hasTouch }) => {
  test.slow();
  await open(page);
  await panel(page, "Parts");
  await page.getByRole("button", { name: "+ Text" }).click();
  const layer = page.getByTestId("layer-panel");
  for (const how of presses(hasTouch)) {
    // The last of each group first, so that every press changes something.
    expect(await moved(page, layer.locator(".seg button, [role=switch]"), how), how).toEqual([]);
    expect(await moved(page, layer.getByRole("button", { name: /^(Lock|Unlock|Hide|Show)$/ }), how), how).toEqual([]);
  }
});

test("typing in a field does not move it, even when a notice appears above", async ({ page }) => {
  test.skip(isPhone(page), "the text and the size of a plate are on different tabs");
  await open(page);
  const width = page.getByRole("spinbutton", { name: "Plate width in mm" });
  await page.getByTestId("serial-input").fill("ABCDEFGH ".repeat(4));
  await scrollTo(width, "center");
  const top = async () => (await width.boundingBox())!.y;
  const before = await top();
  await width.fill("60");
  await width.press("Enter");
  await expect(page.getByTestId("text-notice").filter({ hasText: "hard to read" }).first()).toBeVisible();
  expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(1);
});

test("adding a text leads to its name, and leaving or deleting it back to the same place", async ({ page }) => {
  await open(page);
  await panel(page, "Parts");
  const add = page.getByRole("button", { name: "+ Text" });
  for (const place of PLACES) {
    for (const leave of ["Delete", "Done"]) {
      await scrollTo(add, place);
      const before = (await add.boundingBox())!.y;
      await add.click();
      const layer = page.getByTestId("layer-panel");
      await expect(layer.getByRole("heading", { level: 2 }).first()).toBeInViewport();
      expect(await inspector(page).evaluate((e) => e.scrollTop)).toBe(0);
      await layer.getByRole("button", { name: leave, exact: true }).click();
      expect(Math.abs((await add.boundingBox())!.y - before), `${place} ${leave}`).toBeLessThanOrEqual(1);
    }
  }
  expect((await exported(page)).layers.filter((l) => !l.role)).toHaveLength(PLACES.length);
});

test("chips above the list of templates", async ({ page, hasTouch }) => {
  test.slow();
  await open(page);
  await save(page);
  await panel(page, "Templates");
  for (const how of presses(hasTouch)) {
    // From the longest list to the shortest and back, with the chips at the top edge.
    for (const name of ["Mine", "All", "Fictional", "Mine", "Blank"]) {
      const chip = page.locator(".chip").filter({ hasText: new RegExp(`^${name}$`) });
      await chip.evaluate((e) => e.scrollIntoView({ block: "nearest", inline: "center" }));
      await page.locator(".left").evaluate((e) => (e.scrollTop += e.querySelector(".chips")!.getBoundingClientRect().top - e.getBoundingClientRect().top - 2));
      await page.evaluate(() => new Promise(requestAnimationFrame));
      expect(await press(page, chip, how), `${how} ${name}`).toBeLessThanOrEqual(1);
      await expect(chip).toHaveAttribute("aria-pressed", "true");
    }
  }
});

test("the controls of the Templates page", async ({ page, hasTouch }) => {
  test.slow();
  await page.goto("./#/templates/fictional/xw/sets/china");
  await expect(page.locator(".shelf")).toHaveCount(26);
  const top = page.locator(".page-head button");
  for (const how of presses(hasTouch)) {
    // With all shelves open or closed the page is long or short, and the controls are at any height.
    for (const _ of [1, 2]) expect(await moved(page, top, how), how).toEqual([]);
    if (isPhone(page)) expect(await moved(page, page.locator(".filters > button"), how), how).toEqual([]);
    await page.getByRole("button", { name: "By format" }).click();
    // On a computer a set by format is one row and has no button, so there the places are pressed.
    if (!isPhone(page)) await page.getByRole("button", { name: "By place" }).click();
    const some = page.locator(isPhone(page) ? '.shelf[data-shelf$="-02"] .shelf-more, .shelf[data-shelf$="-26"] .shelf-more' : '.shelf:nth-of-type(2) .shelf-more, .shelf:last-of-type .shelf-more');
    await expect(some).toHaveCount(2);
    for (const _ of [1, 2]) expect(await moved(page, some, how), how).toEqual([]);
  }
});

test("the rows of the catalogue", async ({ page, hasTouch }) => {
  test.slow();
  await page.goto("./#/templates/north-america/us");
  await expect(page.locator(".shelf")).toHaveCount(52);
  const row = (path: string) => page.locator(`[data-path="${path}"]`);
  if (isPhone(page)) await page.locator(".path-bar .menu-button").click();
  const place = async (path: string) => (await row(path).boundingBox())!.y;
  for (const how of presses(hasTouch)) {
    // Closing the longest branch from its last row on, where the tree becomes much shorter.
    for (const _ of ["close", "open"]) {
      await row("north-america/us").evaluate((e) => e.scrollIntoView({ block: "end" }));
      const before = await place("north-america/us");
      await row("north-america/us").locator(".twist")[how]();
      await page.evaluate(() => new Promise(requestAnimationFrame));
      expect(Math.abs((await place("north-america/us")) - before), how).toBeLessThanOrEqual(1);
    }
    for (const path of ["fictional", "south-america", "north-america/us"]) {
      await row(path).evaluate((e) => e.scrollIntoView({ block: "nearest" }));
      const before = await place(path);
      await row(path)[how]();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      expect(Math.abs((await place(path)) - before), `${how} ${path}`).toBeLessThanOrEqual(1);
    }
  }
});

test("a card on the Mine page keeps its place when it is renamed", async ({ page, hasTouch }) => {
  await open(page);
  const design = await exported(page);
  const designs = Array.from({ length: 12 }, (_, i) => ({ ...design, id: `d-${i}`, name: `Plate ${i}`, updatedAt: `2026-01-${10 + i}T00:00:00Z` }));
  await importFile(page, { name: "b.json", content: JSON.stringify({ format: "platewright-collection", version: 2, exportedAt: "2026-01-01T00:00:00Z", designs }) });
  const cards = page.getByTestId("saved-card");
  await expect(cards).toHaveCount(12);
  for (const how of presses(hasTouch)) {
    const button = cards.nth(7).getByRole("button", { name: "Rename", exact: true });
    await scrollTo(button, "center");
    const before = (await button.boundingBox())!.y;
    expect(await press(page, button, how)).toBeLessThanOrEqual(1);
    await page.getByRole("dialog").getByRole("textbox").fill(`Renamed ${how}`);
    await page.getByRole("dialog").getByRole("button", { name: "Rename" }).click();
    await expect(cards.nth(7).getByRole("heading")).toHaveText(`Renamed ${how}`);
    expect(Math.abs((await button.boundingBox())!.y - before)).toBeLessThanOrEqual(1);
    const file = cards.nth(7).getByRole("button", { name: "Export file" });
    expect(await press(page, file, how)).toBeLessThanOrEqual(1);
  }
});

test("room left at the end of a panel goes when it is scrolled out of view", async ({ page }) => {
  await open(page);
  await panel(page, "Export");
  await page.getByRole("button", { name: "PNG", exact: true }).click();
  const svg = page.getByRole("button", { name: "SVG", exact: true });
  if (!isPhone(page)) for (const id of ["about", "layers"]) await page.locator(`[data-section="${id}"] .fold`).click();
  await scrollTo(svg, "start");
  expect(await press(page, svg, "click")).toBeLessThanOrEqual(1);
  const room = () => inspector(page).evaluate((e) => parseFloat(getComputedStyle(e, "::after").height));
  expect(await room()).toBeGreaterThan(0);
  await inspector(page).evaluate((e) => (e.scrollTop = 0));
  await expect.poll(room).toBe(0);
});
