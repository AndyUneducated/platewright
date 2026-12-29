/** Collapsible sections, the menus above the template list and the theme menu. */

import { expect, test, type Page } from "@playwright/test";
import { choose, exported, isPhone, menuButton, open, panel, pick, save, serial, store, view } from "./helpers";

const section = (page: Page, id: string) => page.locator(`[data-section="${id}"]`);
const header = (page: Page, id: string) => section(page, id).locator("h2 button");
const chip = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).and(page.locator(".chip"));
const tiles = (page: Page) => page.locator(".tile");
const list = (page: Page) => page.getByRole("listbox");
const option = (page: Page, value: string) => list(page).locator(`[data-value="${value}"]`);
const countOf = async (page: Page, value: string) => Number(await option(page, value).locator("small").textContent());
const active = (page: Page) => list(page).locator("li.active");
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test.describe("sections of the inspector", () => {
  /** Section ids by the phone tab that shows them. */
  const SECTIONS = { Text: ["text", "about"], Colours: ["plate"], Parts: ["parts", "own", "layers"], Export: ["export"] } as const;

  test("each one collapses and expands by its header", async ({ page }) => {
    await open(page);
    await expect(section(page, "about")).toBeAttached(); // its notes arrive with the template
    for (const [tab, ids] of Object.entries(SECTIONS)) {
      await panel(page, tab as keyof typeof SECTIONS);
      for (const id of ids) {
        const button = header(page, id);
        const body = page.locator(`[id="${await button.getAttribute("aria-controls")}"]`);
        await expect(button, id).toHaveAttribute("aria-expanded", "true");
        await expect(body, id).toBeVisible();
        // The far end of the row, where there is no title, belongs to the button too. The very edge may lie under a scroll bar.
        const [row, box] = [(await section(page, id).locator("h2").boundingBox())!, (await button.boundingBox())!];
        expect(box.width).toBeCloseTo(row.width, 0);
        expect(box.height).toBeGreaterThanOrEqual(isPhone(page) ? 44 : 40);
        await button.click({ position: { x: box.width - 24, y: box.height / 2 } });
        await expect(button, id).toHaveAttribute("aria-expanded", "false");
        await expect(body, id).toBeHidden();
        await expect(body.locator("button, input, select, a, summary"), id).toHaveCount(0);
        await button.press("Enter");
        await expect(button, id).toHaveAttribute("aria-expanded", "true");
        await expect(body, id).toBeVisible();
      }
    }
    // Everything in the right column belongs to such a section.
    expect(await page.locator(".right .sec").evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.section))).toEqual(["text", "plate", "parts", "own", "export", "about", "layers"]);
  });

  test("no standing sentence explains how things work", async ({ page }) => {
    await open(page);
    await choose(page, "sa-standard"); // two scripts
    await expect(page.locator(".hint")).toHaveCount(0);
    // Beside a title stands only what is a fact about the plate.
    await expect(page.locator(".right h2 small")).toHaveText([/digits/, /^\d+$/]);
    await panel(page, "Parts");
    await page.getByRole("button", { name: "+ Text" }).click();
    await page.getByRole("button", { name: "Lock", exact: true }).click();
    await expect(page.locator(".hint")).toHaveCount(0);
  });

  test("the properties of a layer collapse as well", async ({ page }) => {
    await open(page);
    await panel(page, "Parts");
    await page.getByRole("button", { name: "+ Text" }).click();
    for (const id of ["layer-content", "layer-shape", "layer-colors", "layer-position", "layer-arrange"]) {
      await header(page, id).click();
      await expect(section(page, id).locator("input, select, .btns button")).toHaveCount(0);
    }
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    // Another layer finds them the same way, and a double click on its text expands what it needs.
    await page.getByTestId("selection").dblclick();
    await expect(page.locator("#layer-text")).toBeFocused();
    await expect(header(page, "layer-content")).toHaveAttribute("aria-expanded", "true");
    await expect(header(page, "layer-shape")).toHaveAttribute("aria-expanded", "false");
  });

  test("what is collapsed stays so after a reload, in either language", async ({ page }) => {
    await open(page);
    await panel(page, "Colours");
    await header(page, "plate").click();
    await expect.poll(() => store(page, "settings")).toMatchObject({ collapsed: ["plate"] });
    await page.getByRole("button", { name: "Switch language" }).click();
    await expect(header(page, "plate")).toHaveAttribute("aria-expanded", "false");
    await expect.poll(() => store(page, "settings")).toMatchObject({ collapsed: ["plate"], language: "zh" });
    await page.reload();
    await expect(page.getByTestId("stage")).toBeVisible();
    if (isPhone(page)) await page.locator(".tabs button").nth(2).click();
    await expect(header(page, "plate")).toHaveAttribute("aria-expanded", "false");
    await expect(header(page, "text")).toHaveAttribute("aria-expanded", "true");
    await header(page, "plate").click();
    await expect.poll(() => store(page, "settings")).toMatchObject({ collapsed: [] });
    await page.reload();
    if (isPhone(page)) await page.locator(".tabs button").nth(2).click();
    await expect(header(page, "plate")).toHaveAttribute("aria-expanded", "true");
  });

  test("a notice inside a collapsed section shows on its header", async ({ page }) => {
    await open(page);
    await panel(page, "Text");
    const mark = (id: string) => header(page, id).getByTestId("attention");
    await header(page, "text").click();
    await expect(mark("text")).toHaveCount(0);
    await expect(header(page, "text")).toHaveAccessibleName("Plate text");
    await header(page, "text").click();
    await serial(page).fill("ABCDEFGH ".repeat(8));
    await expect(page.getByTestId("text-notice").filter({ hasText: "squeezed" })).toBeVisible();
    await expect(mark("text")).toHaveCount(0); // the notice itself can be seen
    await header(page, "text").click();
    await expect(mark("text")).toBeVisible();
    await expect(header(page, "text")).toHaveAccessibleName("Plate text Needs attention");
    // It goes when the reason goes, with the section still collapsed.
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(mark("text")).toHaveCount(0);
    await page.getByRole("button", { name: "Redo" }).click();
    await expect(mark("text")).toBeVisible();

    await header(page, "text").click();
    await serial(page).fill("A😀");
    await header(page, "text").click();
    await expect(mark("text")).toBeVisible({ timeout: 15_000 }); // the character lists of 18 fonts are fetched first
    // The same for the selected layer.
    await panel(page, "Parts");
    await section(page, "layers").locator(".name").filter({ hasText: "😀" }).click();
    await header(page, "layer-content").click();
    await expect(mark("layer-content")).toBeVisible();
  });
});

for (const where of ["Design", "Templates"] as const) {
  test.describe(`places in the template list: ${where}`, () => {
    const start = async (page: Page) => {
      const problems = await open(page);
      if (where === "Templates") await view(page, "Templates");
      await expect(tiles(page).first()).toBeAttached();
      return problems;
    };

    test("continent, country, state: counts match the tiles", async ({ page }) => {
      const problems = await start(page);
      const total = await tiles(page).count();
      await expect(menuButton(page, "Country")).toHaveCount(0);
      await chip(page, "North America").click();
      const country = menuButton(page, "Country");
      await expect(country).toHaveAccessibleName("Country: All countries");
      await expect(menuButton(page, "State or province")).toHaveCount(0);
      await country.click();
      await expect(list(page).getByRole("option").first()).toHaveAttribute("data-value", "all");
      const all = await countOf(page, "all");
      expect(all).toBeLessThan(total);
      await expect(tiles(page)).toHaveCount(all);
      await expect(option(page, "US").locator(".flag img")).toHaveAttribute("src", /^data:image\/svg/);
      const us = await countOf(page, "US");
      await option(page, "US").click();
      await expect(tiles(page)).toHaveCount(us);
      await expect(country).toHaveAccessibleName("Country: United States");

      const state = menuButton(page, "State or province");
      await expect(state).toHaveAccessibleName("State or province: All states/provinces");
      for (const [code, name] of [["US-CA", "California"], ["national", "National plates"]] as const) {
        await state.click();
        const count = await countOf(page, code);
        expect(count).toBeGreaterThan(0);
        await option(page, code).click();
        await expect(tiles(page)).toHaveCount(count);
        await expect(state).toHaveAccessibleName(`State or province: ${name}`);
      }
      // A country without subdivisions has no third level.
      await pick(page, "Country", "CU");
      await expect(state).toHaveCount(0);
      expect(problems).toEqual([]);
    });

    test("a change on one level resets those below", async ({ page }) => {
      // Six picks on the page of every template: 17 to 27 s on a loaded machine, against a limit of 30 s.
      test.slow();
      await start(page);
      await chip(page, "North America").click();
      await pick(page, "Country", "US");
      await pick(page, "State or province", "US-TX");
      await pick(page, "Country", "CA");
      await expect(menuButton(page, "State or province")).toHaveAccessibleName("State or province: All states/provinces");
      await pick(page, "State or province", "CA-ON");
      await chip(page, "Europe").click();
      await expect(menuButton(page, "Country")).toHaveAccessibleName("Country: All countries");
      await expect(menuButton(page, "State or province")).toHaveCount(0);
      await chip(page, "North America").click();
      await expect(menuButton(page, "Country")).toHaveAccessibleName("Country: All countries");
      await chip(page, "All").click();
      await expect(menuButton(page, "Country")).toHaveCount(0);
    });

    test("search stays inside the place, and can leave it", async ({ page }) => {
      await start(page);
      await chip(page, "North America").click();
      await pick(page, "Country", "US");
      const search = page.getByRole("searchbox");
      await search.fill("standard");
      await menuButton(page, "State or province").click();
      const found = await countOf(page, "all");
      await expect(tiles(page)).toHaveCount(found);
      await page.keyboard.press("Escape");
      await search.fill("germany standard");
      await expect(page.getByText("Nothing in United States matches.")).toBeVisible();
      await page.getByRole("button", { name: /^Search all templates/ }).click();
      await expect(page.getByTestId("template-de-standard")).toBeVisible();
      await expect(search).toHaveValue("germany standard");
      await expect(chip(page, "All")).toHaveAttribute("aria-pressed", "true");
      // What exists nowhere is not promised elsewhere.
      await chip(page, "Asia").click();
      await search.fill("zzzz");
      await expect(page.getByText("No template matches")).toBeVisible();
      await expect(page.getByRole("button", { name: /^Search all templates/ })).toHaveCount(0);
    });

    test("blank plates come in collections", async ({ page }) => {
      await start(page);
      await chip(page, "Blank").click();
      const menu = menuButton(page, "Collection");
      await menu.click();
      const codes = await list(page).getByRole("option").evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.value!));
      expect(codes).toEqual(["all", "XB", "XR", "XV"]);
      await expect(list(page).locator(".flag")).toHaveCount(0);
      await page.keyboard.press("Escape");
      for (const [code, name] of [["XB", "Standard sizes"], ["XR", "From real plates"], ["XV", "From invented plates"]] as const) {
        await menu.click();
        const count = await countOf(page, code);
        expect(count).toBeGreaterThan(0);
        await option(page, code).click();
        await expect(menu).toHaveAccessibleName(`Collection: ${name}`);
        await expect(tiles(page)).toHaveCount(count);
      }
    });

    test("fictional plates come in collections, those of Homeworld by place", async ({ page }) => {
      const problems = await start(page);
      await chip(page, "Fictional").click();
      const menu = menuButton(page, "Collection");
      await menu.click();
      await expect(list(page).locator(".menu-name")).toHaveText(["All collections", "Invented lands", "Homeworld (World Atlas)"]);
      await expect(list(page).locator(".flag")).toHaveCount(0);
      const [all, lands, homeworld] = [await countOf(page, "all"), await countOf(page, "XF"), await countOf(page, "XW")];
      expect(lands + homeworld).toBe(all);
      await expect(tiles(page)).toHaveCount(all);
      if (where === "Templates") await expect(page.locator(".country h3")).toHaveText(["Invented lands", "Homeworld (World Atlas)"]);
      await option(page, "XF").click();
      await expect(tiles(page)).toHaveCount(lands);
      await expect(menuButton(page, "Place")).toHaveCount(0);
      await pick(page, "Collection", "XW");
      await expect(tiles(page)).toHaveCount(homeworld);

      const place = menuButton(page, "Place");
      await expect(place).toHaveAccessibleName("Place: All places");
      const names: Record<string, string> = { "XW-CM": "China mainland", "XW-CN": "China's overseas territories", "XW-IL": "Ilmara", "XW-RA": "Ranova", "XW-US": "California", "XW-VE": "Vedra" };
      await place.click();
      const codes = await list(page).getByRole("option").evaluateAll((entries) => entries.map((e) => (e as HTMLElement).dataset.value!).slice(1));
      await page.keyboard.press("Escape");
      expect(codes.toSorted()).toEqual(Object.keys(names));
      let sum = 0;
      for (const code of codes) {
        await place.click();
        const count = await countOf(page, code);
        expect(count).toBeGreaterThan(0);
        sum += count;
        await option(page, code).click();
        await expect(place).toHaveAccessibleName(`Place: ${names[code]}`);
        await expect(tiles(page)).toHaveCount(count);
      }
      expect(sum).toBe(homeworld);
      expect(problems).toEqual([]);
    });
  });
}

test("the chosen place is the same in the editor and on the Templates page", async ({ page }) => {
  await open(page);
  await chip(page, "Europe").click();
  await pick(page, "Country", "CH");
  await pick(page, "State or province", "CH-ZH");
  const count = await tiles(page).count();
  await view(page, "Templates");
  await expect(menuButton(page, "State or province")).toHaveAccessibleName("State or province: Zürich");
  await expect(tiles(page)).toHaveCount(count);
  await pick(page, "Country", "DE");
  await view(page, "Design");
  await expect(menuButton(page, "Country")).toHaveAccessibleName("Country: Germany");
  // Names follow the language, the choice does not change.
  await page.getByRole("button", { name: "Switch language" }).click();
  await expect(page.getByTestId("country-menu").locator(".menu-button")).toHaveAccessibleName("国家或地区: 德国");
});

test("a menu of places works by keyboard", async ({ page }) => {
  await open(page);
  await chip(page, "Europe").click();
  const button = menuButton(page, "Country");
  await expect(button).toHaveAttribute("aria-haspopup", "listbox");
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await button.focus();
  await page.keyboard.press("ArrowDown");
  await expect(button).toHaveAttribute("aria-expanded", "true");
  const options = list(page).getByRole("option");
  const at = (i: number) => expect(options.nth(i)).toHaveClass(/active/);
  await at(0);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await at(2);
  await page.keyboard.press("ArrowUp");
  await at(1);
  await page.keyboard.press("End");
  await at((await options.count()) - 1);
  await expect(active(page)).toBeInViewport({ ratio: 0.9 });
  await page.keyboard.press("ArrowDown"); // the end is the end
  await at((await options.count()) - 1);
  // Screen readers are told which entry it is.
  expect(await page.evaluate(() => document.getElementById(document.activeElement!.getAttribute("aria-activedescendant")!)?.className)).toBe("active");
  await page.keyboard.press("Home");
  await at(0);
  await page.keyboard.press("Escape");
  await expect(list(page)).toHaveCount(0);
  await expect(button).toBeFocused();

  // Typing filters, in either language and without accents.
  await page.keyboard.press("Enter");
  const filter = page.getByRole("combobox", { name: "Type to filter" });
  await filter.fill("瑞士");
  await expect(options).toHaveCount(1);
  await filter.fill("germ");
  await expect(options).toHaveCount(1);
  await filter.press("Enter");
  await expect(button).toBeFocused();
  await expect(button).toHaveAccessibleName("Country: Germany");
  await button.press("Enter");
  await expect(active(page)).toHaveAttribute("data-value", "DE");
  await expect(option(page, "DE")).toHaveAttribute("aria-selected", "true");
  await filter.fill("qqq");
  await expect(page.getByText("No entry matches.")).toBeVisible();
  await filter.press("Enter");
  await expect(filter).toBeVisible();
});

test("a click beside a menu closes it and does nothing else", async ({ page }) => {
  await open(page);
  await chip(page, "Europe").click();
  await menuButton(page, "Country").click();
  await expect(list(page)).toBeVisible();
  if (isPhone(page)) {
    const pop = (await page.locator(".menu-pop").boundingBox())!;
    const size = page.viewportSize()!;
    // A sheet at the bottom edge, as wide as the window, with large targets.
    expect(pop.x).toBeCloseTo(0, 0);
    expect(pop.width).toBeCloseTo(size.width, 0);
    expect(pop.y + pop.height).toBeCloseTo(size.height, 0);
    const heights = await list(page).getByRole("option").evaluateAll((all) => all.map((e) => e.getBoundingClientRect().height));
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(43.9);
    await page.mouse.click(size.width / 2, 30); // the header is behind the sheet
    await expect(page.getByTestId("stage")).toBeVisible();
  } else await page.getByTestId("stage").click({ position: { x: 5, y: 5 } });
  await expect(list(page)).toHaveCount(0);
  await expect(menuButton(page, "Country")).toHaveAccessibleName("Country: All countries");
  if (!isPhone(page)) return;
  await menuButton(page, "Country").click();
  await page.locator(".menu-pop").getByRole("button", { name: "Dismiss" }).click();
  await expect(list(page)).toHaveCount(0);
});

test("with the on-screen keyboard open, the sheet ends above it", async ({ page }) => {
  test.skip(!isPhone(page), "phones only");
  // Reports a keyboard the way Safari and Chrome do, see edge.spec.ts.
  await page.addInitScript(() => {
    const seen = Object.assign(new EventTarget(), { width: innerWidth, height: innerHeight, offsetTop: 0, offsetLeft: 0, scale: 1 });
    Object.defineProperty(window, "visualViewport", { value: seen, configurable: true });
    Object.assign(window, { keyboard: (height: number) => { seen.height = innerHeight - height; seen.dispatchEvent(new Event("resize")); } });
  });
  await open(page);
  await chip(page, "Europe").click();
  await menuButton(page, "Country").click();
  const filter = page.getByRole("combobox", { name: "Type to filter" });
  await expect(filter).not.toBeFocused(); // opening the list does not bring the keyboard up
  await filter.focus();
  await page.evaluate(() => (window as unknown as { keyboard(h: number): void }).keyboard(300));
  const visible = page.viewportSize()!.height - 300;
  const edges = () => page.locator(".menu-pop").evaluate((e) => [e.getBoundingClientRect().top, e.getBoundingClientRect().bottom]);
  await expect.poll(async () => (await edges())[1]).toBeCloseTo(visible, 0);
  expect((await edges())[0]).toBeGreaterThanOrEqual(0);
  await filter.fill("spain");
  await option(page, "ES").click();
  await expect(menuButton(page, "Country")).toHaveAccessibleName("Country: Spain");
});

test("the last plate that is deleted takes the Mine chip with it", async ({ page }) => {
  await open(page);
  await expect(chip(page, "Mine")).toHaveCount(0);
  await save(page);
  await view(page, "Templates");
  await chip(page, "Mine").click();
  await expect(tiles(page)).toHaveCount(1);
  await expect(page.locator(".menus")).toHaveCount(0);
  await expect(page.locator(".count")).toHaveCount(0);
  await expect(page.getByLabel("Accuracy")).toBeDisabled();
  // A name that nothing in the collection has: the message leads to the templates.
  await page.getByRole("searchbox").fill("de-standard");
  await expect(page.locator(".empty")).toContainText("Nothing in Mine matches.");
  await page.getByRole("searchbox").fill("");
  await view(page, "Mine");
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await view(page, "Templates");
  await expect(chip(page, "Mine")).toHaveCount(0);
  await expect(chip(page, "All")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("template-de-standard")).toBeAttached();
});

test.describe("the theme menu", () => {
  test("shows the current theme, changes it and remembers it", async ({ page }) => {
    await open(page);
    const button = menuButton(page, "Theme");
    await expect(button).toHaveAccessibleName("Theme: White");
    if (isPhone(page)) await expect(button.locator(".menu-now")).toBeHidden();
    else await expect(button.locator(".menu-now")).toHaveText("White");
    for (const theme of ["night", "blue", "cream"]) {
      await button.click();
      await expect(list(page).getByRole("option")).toHaveText(["Night", "Blue", "Cream", "White"]);
      await expect(list(page).locator(".theme-dot")).toHaveCount(4);
      expect(await list(page).locator(".check").evaluateAll((all) => all.filter((e) => getComputedStyle(e).visibility === "visible").length)).toBe(1);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      const pop = (await page.locator(".menu-pop").boundingBox())!;
      expect(pop.x).toBeGreaterThanOrEqual(0);
      expect(pop.x + pop.width).toBeLessThanOrEqual(page.viewportSize()!.width);
      await option(page, theme).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(button).toBeFocused();
    }
    await expect.poll(() => store(page, "settings")).toMatchObject({ theme: "cream" });
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "cream");
    await expect(button).toHaveAccessibleName("Theme: Cream");
  });

  test("works by keyboard and leaves the selected layer alone", async ({ page }) => {
    await open(page);
    await panel(page, "Parts");
    await page.getByRole("button", { name: "+ Shape" }).click();
    const before = await page.getByRole("spinbutton", { name: "Y", exact: true }).inputValue();
    const button = menuButton(page, "Theme");
    await button.focus();
    await page.keyboard.press("ArrowDown");
    await expect(active(page)).toHaveAttribute("data-value", "white");
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowDown");
    await expect(active(page)).toHaveAttribute("data-value", "blue");
    await page.keyboard.press("c");
    await expect(active(page)).toHaveAttribute("data-value", "cream");
    await page.keyboard.press("Delete");
    await page.keyboard.press("Escape");
    await expect(button).toBeFocused();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "white");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("End");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Enter");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "cream");
    // Neither moved by the arrows, nor deleted, nor deselected.
    await expect(page.getByTestId("selection")).toBeVisible();
    await expect(page.getByRole("spinbutton", { name: "Y", exact: true })).toHaveValue(before);
  });
});

test("templates can be chosen from a narrowed list", async ({ page }) => {
  await open(page);
  await chip(page, "Europe").click();
  await pick(page, "Country", "ES");
  await choose(page, "es-standard");
  await panel(page, "Text");
  await expect(serial(page)).toHaveValue("1234 BCD");
  expect((await exported(page)).templateId).toBe("es-standard");
});

test("the pointer picks an entry only when it really moves", async ({ page, isMobile }) => {
  test.skip(isMobile, "no pointer that rests over the list on a phone");
  await open(page);
  await chip(page, "Europe").click();
  await menuButton(page, "Country").click();
  const options = list(page).getByRole("option");
  const box = (await options.nth(3).boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + box.height / 2);
  await page.mouse.move(box.x + 24, box.y + box.height / 2);
  await expect(options.nth(3)).toHaveClass(/active/);
  // The list scrolls under the resting pointer; the keyboard keeps the place.
  await page.keyboard.press("End");
  const last = (await options.count()) - 1;
  await expect(options.nth(last)).toHaveClass(/active/);
  await page.keyboard.press("ArrowUp");
  await expect(options.nth(last - 1)).toHaveClass(/active/);
});
