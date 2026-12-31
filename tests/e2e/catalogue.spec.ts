/** The Templates page: the tree of places, the shelves of each node, and their addresses. */

import { expect, test, type Locator, type Page } from "@playwright/test";
import { answerLeave, choose, exported, isPhone, menuButton, open, panel, pick, save, serial, view } from "./helpers";

const pageOf = (page: Page) => page.getByTestId("templates-view");
const scroller = (page: Page) => pageOf(page).locator(".page");
const shelves = (page: Page) => page.locator(".shelf");
const shelf = (page: Page, id: string) => page.locator(`.shelf[data-shelf="${id}"]`);
const tiles = (within: Page | Locator) => within.locator(".tile");
const more = (within: Locator) => within.locator(".shelf-more");
const node = (page: Page, path: string) => page.locator(`[role=treeitem][data-path="${path}"]`);
const countOf = async (page: Page, path: string) => Number(await node(page, path).locator("small").textContent());
const heading = (page: Page) => pageOf(page).getByRole("heading", { level: 1 });
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const numbers = async (within: Locator) => (await within.allTextContents()).map((text) => Number(/\d+/.exec(text)![0]));
const pathButton = (page: Page) => page.locator(".path-bar .menu-button");

async function visit(page: Page, path = "") {
  await page.goto(`./#/templates${path && `/${path}`}`);
  await expect(shelves(page).first()).toBeVisible();
}

/** Shows the tree, which is a sheet on a phone. */
async function showTree(page: Page) {
  if (isPhone(page) && (await page.getByRole("tree").count()) === 0) await pathButton(page).click();
  await expect(page.getByRole("tree")).toBeVisible();
}
async function hideTree(page: Page) {
  if (isPhone(page) && (await page.getByRole("tree").count()) > 0) await page.locator(".menu-pop").getByRole("button", { name: "Dismiss" }).click();
}
async function select(page: Page, path: string) {
  await showTree(page);
  const count = await countOf(page, path);
  await node(page, path).click();
  await expect(page).toHaveURL(new RegExp(`#/templates/${path}$`));
  return count;
}

/** Columns and rows of a closed shelf at this size of window. */
async function grid(page: Page) {
  const columns = await page.locator(".cells").first().evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(" ").length);
  return { columns, row: columns * (isPhone(page) ? 2 : 1) };
}

test("the tree leads to every kind of node, and the counts match the tiles", async ({ page }) => {
  test.slow();
  const problems = await open(page);
  await view(page, "Templates");
  // It starts at the country of the open plate.
  await expect(page).toHaveURL(/#\/templates\/asia\/cn$/);
  await expect(heading(page)).toHaveText("China");
  // Its classes, in this order; which of them are too small for a shelf depends on the plates there are.
  const classes = ["Current", "Police and official", "Military", "Diplomatic", "Temporary", "Historic", "Other"];
  const heads = await shelves(page).locator("h2").allTextContents();
  const own = heads.filter((h) => classes.includes(h));
  expect(own).toEqual(classes.filter((c) => own.includes(c)));
  expect(own[0]).toBe("Current");
  await expect(page.getByTestId("template-cn-passenger-blue")).toHaveClass(/\bon\b/);

  for (const [path, title, first, number] of [
    ["europe", "Europe", "Åland Islands", 52],
    ["north-america", "North America", "Anguilla", 0],
    ["north-america/us", "United States", "National", 52],
    ["north-america/us/national", "National", "Current", 0],
    ["north-america/us/us-tx", "Texas", "Current", 0],
    ["blank", "Blank", "Standard sizes", 4],
    ["blank/xs", "Standard formats", "Europe", 9],
    ["blank/xs/xs-eu", "Europe", "All", 1],
    ["blank/xr", "Real styles", "Europe", 6],
    ["fictional", "Fictional", "Dreamlands", 2],
    ["fictional/xf", "Dreamlands", "Retro", 4],
    ["fictional/xw", "Homeworld (World Atlas)", "California", 6],
    ["fictional/xw/sets", "Sets", "China", 4],
    ["fictional/xw/sets/china", "China", "Unified format 1 (code only)", 26],
    ["fictional/xw/sets/ranova", "Ranova", "Secular Accord · Common plate", 7],
    ["fictional/xw/xw-cm", "China mainland", "All", 2],
  ] as const) {
    const count = await select(page, path);
    if (path === "north-america/us") await expect(node(page, path)).toHaveAttribute("aria-expanded", "true");
    await hideTree(page);
    await expect(heading(page)).toHaveText(title);
    await expect(shelves(page).locator("h2").first()).toHaveText(first);
    if (number) await expect(shelves(page)).toHaveCount(number);
    await expect(page.locator(".count")).toContainText(`${count} plates`);
    // A closed shelf is as many tiles as fit, and says how many there are.
    const { row } = await grid(page);
    const counts = await numbers(page.locator(".shelf-count"));
    expect(counts.reduce((a, b) => a + b, 0), path).toBe(count);
    expect(await shelves(page).evaluateAll((all) => all.map((s) => s.querySelectorAll(".tile").length)), path).toEqual(counts.map((n) => Math.min(n, row)));
    // Whole sets stand in one row, where there is nothing to open.
    if (counts.every((n) => n <= row)) {
      await expect(page.getByRole("button", { name: "Expand all" })).toBeDisabled();
      continue;
    }
    await page.getByRole("button", { name: "Expand all" }).click();
    await expect(tiles(page), path).toHaveCount(count);
    expect(await shelves(page).evaluateAll((all) => all.map((s) => s.querySelectorAll(".tile").length)), path).toEqual(counts);
    await page.getByRole("button", { name: "Collapse all" }).click();
    await expect(tiles(page)).toHaveCount(counts.reduce((a, n) => a + Math.min(n, row), 0));
  }
  expect(problems).toEqual([]);
});

test("the neutral and the coloured plate of a format stand side by side", async ({ page }) => {
  for (const path of ["blank", "blank/xs", "blank/xs/xs-eu"]) {
    await visit(page, path);
    expect((await grid(page)).columns % 2, path).toBe(0);
    const expand = page.getByRole("button", { name: "Expand all" });
    if (await expand.isEnabled()) await expand.click();
    const boxOf = async (id: string) => (await page.getByTestId(`template-${id}`).boundingBox())!;
    // One pair of two new plates, and two that an older plate completes.
    for (const [neutral, coloured] of [["xs-eu-motorcycle-neutral", "xs-eu-motorcycle-coloured"], ["xs-eu-long-neutral", "blank-real-left-band"], ["blank-real-region-box", "xs-ru-coloured"]] as const) {
      await expect(page.getByTestId(`template-${neutral}`)).toHaveCount(1);
      const [a, b] = [await boxOf(neutral), await boxOf(coloured)];
      expect(b.y, `${path} ${neutral}`).toBeCloseTo(a.y, 0);
      expect(b.x - a.x - a.width, `${path} ${neutral}`).toBeLessThan(20);
      expect(b.x, `${path} ${neutral}`).toBeGreaterThan(a.x);
    }
  }
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

test("Dreamlands go by era, and each era by scene", async ({ page }) => {
  test.slow();
  const problems = await open(page);
  const eras = ["xf-re", "xf-mo", "xf-nf", "xf-ff"].map((e) => `fictional/xf/${e}`);
  const words = {
    en: { name: "Dreamlands", eras: ["Retro", "Modern", "Future", "Far future"], scenes: ["Land", "Sea", "Sky", "Orbit", "Other worlds", "Deep space", "Minds and creatures", "Rites and games", "Issuers that are not people", "Living plates", "Plates without a reader", "Number and nature", "The end of language", "Taste, smell and touch", "The very small"], other: "Other" },
    zh: { name: "幻境", eras: ["复古", "现代", "未来", "超未来"], scenes: ["大地", "海洋", "天空", "轨道与月面", "异星地表", "深空", "机器与生灵", "仪式与竞技", "非人发证", "活的牌", "无人能读", "数理为法", "语言尽头", "味嗅触", "微小之物"], other: "其他" },
  };
  const inTree = page.locator('[role=treeitem][data-path^="fictional/xf/"]');
  for (const language of ["en", "zh"] as const) {
    const { name, eras: titles, scenes, other } = words[language];
    if (language === "zh") {
      await page.goto("./#/templates/fictional/xf");
      await page.locator(".top .icon").click();
    }
    await visit(page, "fictional/xf");
    await expect(heading(page)).toHaveText(name);
    await expect(shelves(page).locator("h2")).toHaveText(titles);
    const counts = await numbers(page.locator(".shelf-count"));
    await showTree(page);
    // The eras stand in their own order, not by name.
    expect(await inTree.evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.path))).toEqual(eras);
    await expect(inTree).toHaveText(titles.map((title, i) => `${title}${counts[i]}`));
    if (isPhone(page)) await page.keyboard.press("Escape");
    for (const [i, era] of eras.entries()) {
      await visit(page, era);
      await expect(page).toHaveURL(new RegExp(`#/templates/${era}$`));
      await expect(heading(page)).toHaveText(titles[i]!);
      const shown = await numbers(page.locator(".shelf-count"));
      expect(shown.reduce((a, b) => a + b, 0), era).toBe(counts[i]);
      // "Land", or "Land · Cities" and so on where a scene is long; small scenes share the last shelf.
      const heads = await shelves(page).locator("h2").allTextContents();
      expect(heads.length, era).toBeGreaterThan(1);
      const own = heads.at(-1) === other ? heads.slice(0, -1) : heads;
      const order = own.map((head) => scenes.indexOf(head.split(" · ")[0]!));
      expect(order, era).not.toContain(-1);
      expect(order, era).toEqual(order.toSorted((a, b) => a - b));
      for (const [k, head] of heads.entries()) if (scenes.includes(head)) expect(shown[k], `${era} ${head}`).toBeLessThanOrEqual(30);
    }
  }
  await visit(page, "fictional/xf/xf-zz"); // no such era
  await expect(page).toHaveURL(/#\/templates\/fictional\/xf$/);
  expect(problems).toEqual([]);
});

test("a country with sets and no states shows its classes, then its sets", async ({ page }) => {
  await visit(page, "asia/cn");
  await showTree(page);
  const count = await countOf(page, "asia/cn/sets");
  await expect(node(page, "asia/cn/sets")).toHaveText(`Sets${count}`);
  await hideTree(page);
  const paths = await shelves(page).evaluateAll((all) => all.map((s) => (s as HTMLElement).dataset.shelf!));
  const first = paths.findIndex((p) => p.startsWith("asia/cn/sets"));
  expect(first).toBeGreaterThan(0);
  expect(paths.slice(first).every((p) => p.startsWith("asia/cn/sets")), paths.join()).toBe(true);
  expect((await numbers(page.locator(".shelf-count"))).slice(first).reduce((a, b) => a + b, 0)).toBe(count);
  await select(page, "asia/cn/sets");
  await hideTree(page);
  await expect(page).toHaveURL(/#\/templates\/asia\/cn\/sets$/);
  await expect(heading(page)).toHaveText("Sets");
  await expect(page.locator(".count")).toContainText(`${count} plates`);
  await expect(shelves(page)).toHaveCount(paths.length - first);
  await shelves(page).first().getByRole("link").first().click();
  await expect(page).toHaveURL(/#\/templates\/asia\/cn\/sets\/[a-z-]+$/);
  await expect(page.getByRole("button", { name: "By format", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("countries have the same names in every browser", async ({ page }) => {
  await visit(page, "asia/cn");
  await expect(heading(page)).toHaveText("China");
  await visit(page, "asia/mo");
  await expect(heading(page)).toHaveText("Macao");
  await page.locator(".top .icon").click();
  for (const [path, name] of [["mo", "中国澳门"], ["hk", "中国香港"], ["tw", "中国台湾"], ["cn", "中国"]] as const) {
    await visit(page, `asia/${path}`);
    await expect(heading(page)).toHaveText(name);
  }
  await showTree(page);
  await expect(node(page, "asia/cn")).toContainText(/^中国\d+$/);
});

test("small classes share a shelf", async ({ page }) => {
  await visit(page, "asia/jp");
  // Which classes of Japan are small changes as plates are added. The unit tests spell out a made-up country.
  const other = shelf(page, "other");
  await expect(other.locator("h2")).toHaveText("Other");
  if ((await more(other).count()) > 0) await more(other).click();
  const heads = await shelves(page).locator("h2").allTextContents();
  const small = (all: string[]) => all.filter((c) => !heads.includes(c));
  const startsWithOneOf = async (classes: string[]) => {
    const captions = await other.locator(".cell-name").allTextContents();
    expect(captions.length).toBeGreaterThan(1);
    expect(captions.filter((c) => !classes.some((name) => c.startsWith(name)))).toEqual([]);
  };
  const classes = ["Current", "Police and official", "Military", "Diplomatic", "Temporary", "Historic"];
  await startsWithOneOf(small(classes));
  await page.locator(".top .icon").click();
  await expect(other.locator("h2")).toHaveText("其他");
  const zh = ["现行民用", "警用与公务", "军队与武警", "使馆与领馆", "临时", "历史车牌"];
  await startsWithOneOf(zh.filter((_, i) => small(classes).includes(classes[i]!)));
});

test("a small country is not divided", async ({ page }) => {
  await visit(page, "asia/nepal"); // no such country: the nearest address that exists
  await expect(page).toHaveURL(/#\/templates\/asia$/);
  await visit(page, "asia/np");
  await expect(shelves(page)).toHaveCount(1);
  await expect(shelves(page).locator("h2")).toHaveText("All");
  await expect(tiles(page)).toHaveCount(2);
  await expect(more(shelves(page))).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Expand all" })).toBeDisabled();
});

test("the tree works by keyboard", async ({ page }) => {
  await visit(page, "asia/np");
  await showTree(page);
  const focused = page.locator("[role=treeitem]:focus");
  const at = (path: string) => expect(focused).toHaveAttribute("data-path", path);
  await expect(page.locator("[role=treeitem][tabindex='0']")).toHaveCount(1);
  await node(page, "asia/np").focus();
  await page.keyboard.press("ArrowLeft"); // to the branch it is in
  await at("asia");
  await page.keyboard.press("ArrowLeft"); // closes it
  await expect(node(page, "asia")).toHaveAttribute("aria-expanded", "false");
  await expect(node(page, "asia/np")).toHaveCount(0);
  await page.keyboard.press("ArrowDown");
  await at("europe");
  await page.keyboard.press("ArrowRight");
  await expect(node(page, "europe")).toHaveAttribute("aria-expanded", "true");
  await at("europe");
  await page.keyboard.press("ArrowRight");
  await at("europe/ax");
  await page.keyboard.press("ArrowUp");
  await at("europe");
  await page.keyboard.press("End");
  await at("fictional");
  await page.keyboard.press("Home");
  await at("blank");
  await page.keyboard.press("n");
  await at("europe/nl");
  await expect(focused).toBeInViewport({ ratio: 0.9 });
  // Moving selects nothing; Enter does.
  await expect(page).toHaveURL(/asia\/np$/);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/europe\/nl$/);
  await expect(heading(page)).toHaveText("Netherlands");
  if (isPhone(page)) await expect(page.getByRole("tree")).toHaveCount(0); // a leaf closes the sheet
  else await expect(node(page, "europe/nl")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("[role=treeitem][aria-selected=true]")).toHaveCount(isPhone(page) ? 0 : 1);
});

test("the address keeps the place: Back, reload, and the way to the editor and back", async ({ page }) => {
  await visit(page, "north-america/us");
  await shelf(page, "north-america/us/us-tx").getByRole("link", { name: "Texas" }).click();
  await expect(page).toHaveURL(/#\/templates\/north-america\/us\/us-tx$/);
  await expect(heading(page)).toHaveText("Texas");
  await page.goBack();
  await expect(heading(page)).toHaveText("United States");
  await page.goForward();
  await expect(heading(page)).toHaveText("Texas");
  await page.reload();
  await expect(heading(page)).toHaveText("Texas");
  if (!isPhone(page)) {
    await expect(node(page, "north-america/us/us-tx")).toBeInViewport();
    await pageOf(page).getByRole("navigation", { name: "Path" }).getByRole("link", { name: "North America" }).click();
    await expect(heading(page)).toHaveText("North America");
    await page.goBack();
  }
  await page.getByTestId("template-us-tx-standard").click();
  await expect(page.getByTestId("stage")).toBeVisible();
  await view(page, "Templates");
  await expect(heading(page)).toHaveText("Texas");
  await expect(page.getByTestId("template-us-tx-standard")).toHaveClass(/\bon\b/);
  await page.goBack();
  await expect(page.getByTestId("stage")).toBeVisible();
});

test("coming back finds the page as far scrolled and as open as it was; a new node begins at its top", async ({ page }) => {
  await visit(page, "north-america/us");
  const texas = shelf(page, "north-america/us/us-tx");
  await more(texas).scrollIntoViewIfNeeded();
  await more(texas).click();
  await expect(more(texas)).toHaveAttribute("aria-expanded", "true");
  const place = async () => (await texas.boundingBox())!.y;
  const before = await place();
  await texas.getByRole("link").click();
  await expect(heading(page)).toHaveText("Texas");
  expect(await scroller(page).evaluate((e) => e.scrollTop)).toBe(0);
  await page.goBack();
  await expect(more(texas)).toHaveAttribute("aria-expanded", "true");
  await expect.poll(async () => Math.abs((await place()) - before)).toBeLessThanOrEqual(2);
});

test("a shelf opens in place: its button stays, the address too", async ({ page, hasTouch }) => {
  test.slow();
  await visit(page, "asia/cn");
  const { row } = await grid(page);
  const url = page.url();
  for (const [id, where] of [["current", "center"], ["historic", "start"], ["historic", "end"], ["military", "center"]] as const) {
    const it = shelf(page, id);
    const button = more(it);
    const count = (await numbers(it.locator(".shelf-count")))[0]!;
    for (const press of hasTouch ? (["click", "tap"] as const) : (["click"] as const)) {
      await button.evaluate((e, block) => e.scrollIntoView({ block }), where);
      await page.waitForTimeout(100);
      const place = async () => (await button.boundingBox())!;
      const before = await place();
      await expect(button).toHaveAccessibleName(new RegExp(`^Show all ${count}: `));
      await button[press]();
      await expect(tiles(it)).toHaveCount(count);
      await expect(button).toHaveAccessibleName(/^Show fewer: /);
      let after = await place();
      expect(Math.abs(after.y - before.y), `${id} ${where} opened`).toBeLessThanOrEqual(1);
      expect([after.x, after.width], id).toEqual([before.x, before.width]);
      expect(page.url()).toBe(url);
      // From the middle of the plates, where the head stands at the top of the page.
      await scroller(page).evaluate((e, s) => {
        const box = e.querySelector(`[data-shelf="${s}"]`)!.getBoundingClientRect();
        e.scrollTop += box.top - e.getBoundingClientRect().top + box.height / 2;
      }, id);
      await page.waitForTimeout(100);
      const stuck = await place();
      expect(stuck.y - (await scroller(page).boundingBox())!.y, "the head stays in sight").toBeLessThan(20);
      await button[press]();
      await expect(tiles(it)).toHaveCount(row);
      after = await place();
      expect(Math.abs(after.y - stuck.y), `${id} ${where} closed`).toBeLessThanOrEqual(1);
      await expect(tiles(it).first(), "its plates are below it").toBeInViewport({ ratio: 0.9 });
      expect(page.url()).toBe(url);
    }
  }
});

test("the head of a long shelf stays at the top until its end", async ({ page }) => {
  await visit(page, "fictional/xw/xw-cm");
  await page.getByRole("button", { name: "Expand all" }).click();
  const last = shelves(page).last();
  await scroller(page).evaluate((e) => (e.scrollTop = e.scrollHeight));
  await scroller(page).evaluate((e) => (e.scrollTop -= 200));
  const [head, room] = [(await last.locator(".shelf-head").boundingBox())!, (await scroller(page).boundingBox())!];
  expect(Math.abs(head.y - room.y)).toBeLessThanOrEqual(1);
});

test("Expand all on the United States shows 502 plates, soon", async ({ page }) => {
  test.slow();
  await visit(page, "north-america/us");
  const took = await page.evaluate(async () => {
    /** The longest time the page itself kept the browser busy. Only Chromium tells. */
    let task = 0;
    if (PerformanceObserver.supportedEntryTypes.includes("longtask")) new PerformanceObserver((list) => (task = Math.max(task, ...list.getEntries().map((e) => e.duration)))).observe({ entryTypes: ["longtask"] });
    const button = document.querySelector<HTMLElement>(".all button")!;
    const from = performance.now();
    button.click();
    await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
    const shown = performance.now() - from;
    const page = document.querySelector<HTMLElement>(".catalogue .page")!;
    const frames: number[] = [];
    for (let i = 0, last = performance.now(); i < 60; i++) {
      page.scrollTop += 150;
      await new Promise(requestAnimationFrame);
      frames.push(performance.now() - last);
      last = performance.now();
    }
    frames.sort((a, b) => a - b);
    return { shown: Math.round(shown), usual: Math.round(frames[53]!), task: Math.round(task), tiles: document.querySelectorAll(".shelf .tile").length };
  });
  console.log(`${test.info().project.name}: Expand all ${took.shown} ms, nine of ten frames while scrolling within ${took.usual} ms, longest task ${took.task} ms`);
  expect(took.tiles).toBe(502);
  // Ten times and more what a computer needs: a CI machine with tracing on is much slower.
  expect(took.shown).toBeLessThan(3000);
  expect(took.task).toBeLessThan(1000);
  // Not the slowest frame. With other browsers running, the system can leave Chromium's painting threads
  // waiting: a trace showed one frame of 1.7 s for a tile that took 0.7 ms of computing.
  // WebKit on a CI machine, which paints the 502 pictures without a graphics card and with tracing on, was
  // measured at 528 ms where a Mac needs 56 ms; the limit catches a page that stops scrolling, not a slow machine.
  expect(took.usual).toBeLessThan(1500);
});

test("a set by format is one whole row at 1440 px", async ({ page }) => {
  test.skip(isPhone(page), "computers only");
  await visit(page, "fictional/xw/sets/china");
  await expect(tiles(page)).toHaveCount(208);
  await expect(more(shelves(page))).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Expand all" })).toBeDisabled();
  const row = await shelves(page).first().locator(".tile").evaluateAll((all) => all.map((e) => e.getBoundingClientRect()).map(({ top, width }) => ({ top, width })));
  expect(new Set(row.map((r) => r.top)).size).toBe(1);
  expect(Math.min(...row.map((r) => r.width))).toBeGreaterThanOrEqual(128);
  // The place of the pictures becomes lower with the tiles, and gets its usual height back by place.
  const height = () => page.locator(".cell-plate").first().evaluate((e) => e.getBoundingClientRect().height);
  const low = await height();
  await page.getByRole("button", { name: "By place" }).click();
  await expect(more(shelves(page))).toHaveCount(8);
  expect(low).toBeLessThan(await height());
  expect((await grid(page)).columns).toBe(6);
});

test("sets go by format or by place", async ({ page }) => {
  await visit(page, "fictional/xw/sets/china");
  const { row } = await grid(page);
  const by = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(by("By format")).toHaveAttribute("aria-pressed", "true");
  await expect(shelves(page)).toHaveCount(26);
  await expect(tiles(page)).toHaveCount(26 * Math.min(8, row));
  expect(await numbers(page.locator(".shelf-count"))).toEqual(Array(26).fill(8));
  await expect(page.locator(".count")).toHaveText("208 plates · 26 sets");
  const third = shelf(page, "format:cn-unified-03");
  if (row < 8) await more(third).click();
  await expect(third.locator(".cell-name")).toHaveText(["Viking Islands", "North Viking Island", "Everlong Summer Islands", "Arctic Ocean", "Beijing", "Shanghai", "Guangdong", "Sichuan"]);

  await by("By place").click();
  await expect(shelves(page)).toHaveCount(8);
  await expect(shelves(page).locator("h2")).toHaveText(["Viking Islands", "North Viking Island", "Everlong Summer Islands", "Arctic Ocean", "Beijing", "Shanghai", "Guangdong", "Sichuan"]);
  expect(await numbers(page.locator(".shelf-count"))).toEqual(Array(8).fill(26));
  await more(shelf(page, "place:beijing")).click();
  await expect(tiles(shelf(page, "place:beijing"))).toHaveCount(26);
  await expect(shelf(page, "place:beijing").locator(".cell-name").nth(2)).toHaveText("Unified format 3 (theme colour)");
  // Going back to the formats finds the open one still open.
  await by("By format").click();
  await expect(shelves(page)).toHaveCount(26);
  await expect(tiles(third)).toHaveCount(8);
  await page.getByRole("button", { name: "Switch language" }).click();
  await expect(page.getByRole("button", { name: "按地方分组" })).toBeVisible();
  await expect(third.locator("h2")).toHaveText("统一式 3（主题色）");
});

test("the sets of a country with several families have a page for each", async ({ page }) => {
  const by = (name: string) => page.getByRole("button", { name, exact: true });
  const tileCounts = () => shelves(page).evaluateAll((all) => all.map((s) => s.querySelectorAll(".tile").length));
  await visit(page, "fictional/xw/sets");
  // The page of all sets is an ordinary one: a row of each family, and no grouping to choose.
  await expect(shelves(page).locator("h2")).toHaveText(["China", "Ilmara", "Vedra", "Ranova"]);
  await expect(page.locator(".count")).toHaveText("317 plates · 4 groups");
  await expect(by("By format")).toHaveCount(0);
  expect(await numbers(more(shelves(page)))).toEqual([208, 25, 27, 57]);
  await showTree(page);
  await expect(node(page, "fictional/xw/sets")).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator('[role=treeitem][data-path^="fictional/xw/sets/"]')).toHaveText(["China208", "Ilmara25", "Vedra27", "Ranova57"]);
  await expect(node(page, "fictional/xw/sets/china")).toHaveAttribute("aria-level", "4");
  await hideTree(page);

  await shelf(page, "fictional/xw/sets/ilmara").getByRole("link", { name: "Ilmara" }).click();
  await expect(page).toHaveURL(/#\/templates\/fictional\/xw\/sets\/ilmara$/);
  await expect(heading(page)).toHaveText("Ilmara");
  await expect(page.locator(".count")).toHaveText("25 plates · 5 sets");
  const { row } = await grid(page);
  expect(await tileCounts()).toEqual(Array(5).fill(Math.min(5, row)));
  await by("By place").click();
  await expect(shelves(page).locator("h2")).toHaveText(["Vellamaa", "Stroomland", "Revon", "Valkenoord", "Union District"]);
  await expect(page.locator(".count")).toHaveText("25 plates · 5 groups");
  expect(await numbers(page.locator(".shelf-count"))).toEqual(Array(5).fill(5));
  await by("By format").click();
  await page.goBack();
  await expect(heading(page)).toHaveText("Sets");
  await expect(shelves(page)).toHaveCount(4);

  await select(page, "fictional/xw/sets/vedra");
  await hideTree(page);
  await expect(heading(page)).toHaveText("Vedra");
  expect(await numbers(page.locator(".shelf-count"))).toEqual([7, 7, 6, 7]);
  const coaches = shelf(page, "format:vedra-03");
  if (isPhone(page)) await page.getByRole("button", { name: "Expand all" }).click();
  await expect(coaches.locator(".cell-name")).toHaveText(["Vania", "Kastria", "Trivale", "Severna", "Talash", "Kalmira", "Miroport"]);
  await expect(page.locator(".lacking .cell-name")).toHaveText("Talash");
  await expect(page.locator(".lacking .cell-plate")).toHaveText("Not made yet");
  await expect(coaches.locator(".cell").nth(4)).toHaveClass(/\blacking\b/);
  // The empty place is as large as a tile, so that the columns stay columns.
  const lefts = (id: string) => shelf(page, id).locator(".cell").evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().left)));
  expect(await lefts("format:vedra-03")).toEqual(await lefts("format:vedra-01"));
  await by("By place").click();
  await expect(page.locator(".lacking")).toHaveCount(0);
  expect(await numbers(page.locator(".shelf-count"))).toEqual([4, 4, 4, 4, 3, 4, 4]);
  await by("By format").click();

  await visit(page, "fictional/xw/sets/ranova");
  await expect(heading(page)).toHaveText("Ranova");
  expect(await numbers(page.locator(".shelf-count"))).toEqual([7, 7, 7, 7, 4, 4, 21]);
  const closed = (await grid(page)).row;
  expect(await tileCounts()).toEqual([7, 7, 7, 7, 4, 4, 21].map((n) => Math.min(n, closed)));
  await page.getByRole("button", { name: "Expand all" }).click();
  await expect(tiles(page)).toHaveCount(57);
  await expect(page.locator(".lacking")).toHaveCount(0);
  await by("By place").click();
  await expect(shelves(page)).toHaveCount(27);
  await expect(page.locator(".lacking")).toHaveCount(0);
  // An address that does not exist leads to the sets.
  await visit(page, "fictional/xw/sets/atlantis");
  await expect(page).toHaveURL(/#\/templates\/fictional\/xw\/sets$/);
  // The page of a place has the sets of its family on the last shelf.
  await visit(page, "fictional/xw/xw-il");
  await expect(shelves(page).locator("h2")).toHaveText(["All", "Sets"]);
  await shelves(page).last().getByRole("link", { name: "Sets" }).click();
  await expect(page).toHaveURL(/\/sets\/ilmara$/);
});

test("a search looks everywhere, narrows to a node, and gives the page back", async ({ page }) => {
  await visit(page, "asia/cn");
  const search = pageOf(page).getByRole("searchbox");
  await search.fill("germany standard");
  await expect(heading(page)).toHaveText("Results for “germany standard”");
  // Fewer than three plates of a country stand on the shelf of its continent.
  await expect(shelves(page).locator("h2")).toHaveText(["Europe"]);
  await expect(shelf(page, "europe").locator(".cell-name")).toHaveText([/^Germany/]);
  await expect(page.getByTestId("template-de-standard")).toBeVisible();

  await search.fill("trailer");
  await expect(heading(page)).toHaveText("Results for “trailer”");
  await expect(shelf(page, "europe")).toBeAttached();
  const total = (await numbers(page.locator(".count")))[0]!;
  expect((await numbers(page.locator(".shelf-count"))).reduce((a, b) => a + b, 0)).toBe(total);
  // The tree counts what matches; nothing is selected, because the results are from everywhere.
  await showTree(page);
  await expect(page.locator("[role=treeitem][aria-selected=true]")).toHaveCount(0);
  await expect(node(page, "blank")).toHaveClass(/\bnone\b/);
  await expect(node(page, "europe")).not.toHaveClass(/\bnone\b/);
  const levels = await page.locator("[role=treeitem][aria-level='1'] small").allTextContents();
  expect(levels.reduce((n, x) => n + Number(x), 0)).toBe(total);
  const europe = await countOf(page, "europe");
  await node(page, "europe").click();
  await hideTree(page);
  await expect(page.locator(".count")).toContainText(`${europe} plates`);
  await expect(heading(page)).toHaveText("Results for “trailer”");
  await expect(search).toHaveValue("trailer");

  // Nothing here, but something elsewhere.
  await search.fill("texas");
  await expect(page.getByText("Nothing in Europe matches.")).toBeVisible();
  await page.getByRole("button", { name: /^Search all templates/ }).click();
  await expect(shelves(page).locator("h2").first()).toHaveText("United States");
  await search.fill("zzzz");
  await expect(page.getByText("No template matches")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Search all templates/ })).toHaveCount(0);
  await search.fill("");
  await expect(heading(page)).toHaveText("Europe");
  await expect(page).toHaveURL(/#\/templates\/europe$/);
});

test("a search that finds one plate in many countries has few shelves", async ({ page }) => {
  await visit(page, "asia/cn");
  await pageOf(page).getByRole("searchbox").fill("出租");
  await expect(shelf(page, "fictional/xw").locator("h2")).toHaveText("Homeworld (World Atlas)");
  // Few countries have three taxis and more; which ones changes as plates are added. The others share a shelf for each group, after them.
  const groups = ["Blank", "Asia", "Europe", "North America", "South America", "Africa", "Oceania", "Fictional"];
  const titles = await shelves(page).locator("h2").allTextContents();
  const counts = await numbers(page.locator(".shelf-count"));
  expect(titles.slice(-groups.length)).toEqual(groups);
  expect(titles.slice(0, -groups.length)).toEqual(expect.arrayContaining(["United States", "Homeworld (World Atlas)"]));
  expect(titles.length).toBeLessThan(20);
  expect(Math.min(...counts.slice(0, -groups.length))).toBeGreaterThanOrEqual(3);
  await expect(page.locator(".count")).toHaveText(`${counts.reduce((a, b) => a + b, 0)} plates · ${titles.length} groups`);
  await expect(shelf(page, "south-america").locator(".cell-name").nth(2)).toHaveText("Peru · Taxi");
  // The title of a gathered shelf leads to its group.
  await shelf(page, "africa").getByRole("link", { name: "Africa" }).click();
  await expect(page).toHaveURL(/#\/templates\/africa$/);
});

test("filters leave their shelves, and can be cleared", async ({ page }) => {
  await visit(page, "asia/cn");
  const before = await shelves(page).locator("h2").allTextContents();
  if (isPhone(page)) {
    await expect(page.getByLabel("Vehicle class")).toHaveCount(0);
    await page.getByRole("button", { name: "Filters" }).click();
  }
  await page.getByLabel("Vehicle class").selectOption("military");
  await expect(shelves(page).locator("h2").first()).toHaveText("Military");
  // Of the classes only these two can hold military plates; the sets, which have a page, come after them.
  await expect(page.locator(".shelf:not([data-shelf*='/']) h2")).toHaveText(["Military", "Historic"]);
  if (isPhone(page)) await expect(page.getByRole("button", { name: "Filters · 1" })).toBeVisible();
  await page.getByLabel("Accuracy").selectOption("blank");
  await expect(page.getByText("No template matches")).toBeVisible();
  await page.getByRole("button", { name: "Clear the filters" }).click();
  await expect(shelves(page).locator("h2")).toHaveText(before);
});

test("Mine is a shelf of its own, and goes with its last plate", async ({ page }) => {
  await open(page);
  await view(page, "Templates");
  await expect(heading(page)).toHaveText("China");
  await showTree(page);
  await expect(node(page, "mine")).toHaveCount(0);
  await hideTree(page);
  await view(page, "Design");
  await panel(page, "Text");
  await serial(page).fill("MINE 1");
  await save(page);
  await view(page, "Templates");
  await select(page, "mine");
  await expect(tiles(page)).toHaveCount(1);
  if (isPhone(page)) await page.getByRole("button", { name: "Filters" }).click();
  await expect(page.getByLabel("Accuracy")).toBeDisabled();
  // The collection is read after the page has appeared.
  await page.reload();
  await expect(heading(page)).toHaveText("Mine");
  await expect(tiles(page).locator("img")).toBeVisible();
  // A search everywhere finds it as well, before the templates.
  const search = pageOf(page).getByRole("searchbox");
  await search.fill("small vehicle");
  await expect(shelves(page).locator("h2").first()).toHaveText("Mine");
  await expect(shelves(page).nth(1)).toBeVisible();
  await search.fill("");
  await expect(heading(page)).toHaveText("Mine");
  await tiles(page).click();
  await panel(page, "Text");
  await expect(serial(page)).toHaveValue("MINE 1");

  await view(page, "Mine");
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await view(page, "Templates");
  await expect(heading(page)).toHaveText("China");
  await page.goto("./#/templates/mine");
  await expect(heading(page)).toHaveText("China");
});

test("the place is shared with the list beside the editor", async ({ page }) => {
  await open(page);
  if (isPhone(page)) await panel(page, "Templates");
  await page.locator(".chip").filter({ hasText: "Europe" }).click();
  await pick(page, "Country", "CH");
  await pick(page, "State or province", "CH-ZH");
  await view(page, "Templates");
  await expect(heading(page)).toHaveText("Zürich");
  await select(page, "europe/de");
  await hideTree(page); // a branch leaves the sheet of a phone open
  await view(page, "Design");
  await expect(menuButton(page, "Country")).toHaveAccessibleName("Country: Germany");
  // Sets are the page's own: the list shows their collection, and the page comes back to them.
  await view(page, "Templates");
  await select(page, "fictional");
  await select(page, "fictional/xw");
  await select(page, "fictional/xw/sets");
  await hideTree(page);
  await view(page, "Design");
  await expect(menuButton(page, "Collection")).toHaveAccessibleName("Collection: Homeworld (World Atlas)");
  await view(page, "Templates");
  await expect(heading(page)).toHaveText("Sets");
  await select(page, "fictional/xw/sets/vedra");
  await view(page, "Design");
  await expect(menuButton(page, "Collection")).toHaveAccessibleName("Collection: Homeworld (World Atlas)");
  await view(page, "Templates");
  await expect(heading(page)).toHaveText("Vedra");
});

test("a visit that only looks does not narrow the editor's list", async ({ page }) => {
  await open(page);
  await view(page, "Templates");
  await expect(heading(page)).toHaveText("China");
  await view(page, "Design");
  await panel(page, "Templates");
  await expect(page.locator(".chip.on")).toHaveText("All");
});

test("without a template of its own, the page starts with the blank plates", async ({ page }) => {
  // The first plate cannot be loaded, and nothing else is open.
  await page.route(/\/assets\/cn-passenger-blue-[^/]+\.js/, (route) => route.abort());
  await page.goto("./#/templates");
  await expect(heading(page)).toHaveText("Blank", { timeout: 15_000 });
  await expect(page).toHaveURL(/#\/templates\/blank$/);
});

test("a tile asks about unsaved changes, and a cancelled choice leaves the page as it is", async ({ page }) => {
  await open(page);
  await choose(page, "es-standard");
  await panel(page, "Text");
  await serial(page).fill("EDITED");
  await page.goto("./#/templates/europe/nl");
  await page.getByTestId("template-nl-standard").click();
  await answerLeave(page, "Cancel");
  await expect(heading(page)).toHaveText("Netherlands");
  await page.getByTestId("template-nl-standard").click();
  await answerLeave(page, "Don’t save");
  await expect(page.getByTestId("stage")).toBeVisible();
  expect((await exported(page)).templateId).toBe("nl-standard");
});

test("tiles line up in columns down the whole page, whatever the plates look like", async ({ page }) => {
  await visit(page, "asia/cn");
  await page.getByRole("button", { name: "Expand all" }).click();
  await expect(tiles(page)).toHaveCount((await numbers(page.locator(".count")))[0]!);
  const { columns } = await grid(page);
  const seen = await page.locator(".cells").evaluateAll((all) => {
    const cells = all.flatMap((c) => [...c.children].map((e, i) => ({ i, box: e.getBoundingClientRect(), name: e.querySelector(".cell-name")!.getBoundingClientRect(), picture: e.querySelector(".cell-plate")!.getBoundingClientRect() })));
    const distinct = (list: number[]) => [...new Set(list.map((n) => Math.round(n * 10) / 10))];
    return {
      lefts: distinct(cells.map((c) => c.box.left)).length,
      widths: distinct(cells.map((c) => c.box.width)).length,
      heights: distinct(cells.map((c) => c.box.height)).length,
      captions: distinct(cells.map((c) => c.name.top - c.box.top)).length,
      outside: cells.filter((c) => c.picture.left < c.box.left || c.picture.right > c.box.right || c.picture.bottom > c.name.top).length,
    };
  });
  expect(seen).toEqual({ lefts: columns, widths: 1, heights: 1, captions: 1, outside: 0 });
});

test("only a plate that lets the background through has a filter; the others have a box of their size", async ({ page }) => {
  const thumbs = () => page.locator(".cell-plate .thumb").evaluateAll((all) =>
    all.map((e) => {
      const { width, height } = e.getBoundingClientRect();
      const holder = e.parentElement!.getBoundingClientRect();
      return {
        clear: e.classList.contains("clear"),
        filter: getComputedStyle(e.querySelector("img")!).filter !== "none",
        shadow: getComputedStyle(e).boxShadow !== "none",
        off: Math.abs(width / height - Number(getComputedStyle(e).getPropertyValue("--ratio"))) > 0.05,
        outside: width > holder.width + 0.5 || height > holder.height + 0.5,
        // As large as the holder allows, in one direction at least.
        small: width < holder.width - 1 && height < holder.height - 1,
      };
    }));
  const distinct = (list: object[]) => [...new Set(list.map((x) => JSON.stringify(x)))].sort().map((x) => JSON.parse(x) as object);
  const opaque = { clear: false, filter: false, shadow: true, off: false, outside: false, small: false };
  await visit(page, "north-america/us");
  expect(distinct(await thumbs())).toEqual([opaque]);
  // The combs and bottles of the far future among ordinary plates.
  await visit(page, "fictional/xf/xf-ff");
  await expect(heading(page)).toHaveText("Far future");
  expect(distinct(await thumbs())).toEqual([opaque, { ...opaque, clear: true, filter: true, shadow: false }]);
});

for (const [width, height] of [[320, 568], [390, 844], [600, 900], [844, 390], [768, 1024], [860, 700], [861, 700], [1440, 900], [2560, 1300]] as const) {
  test(`${width} x ${height}: nothing sticks out, in both languages`, async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width, height });
    await visit(page, "north-america/us");
    const phone = isPhone(page);
    if (phone && height > width) expect((await grid(page)).columns).toBe(width < 600 ? 2 : width < 760 ? 3 : 4);
    for (const letters of [false, true]) {
      if (letters) await page.addStyleTag({ content: ':root { --font: Verdana, "DejaVu Sans", sans-serif !important; } body, button, input, select { letter-spacing: 0.06em; }' });
      for (const _ of ["en", "zh"]) {
        for (const path of ["north-america/us/us-dc", "north-america/vc", "fictional/xw/sets", "fictional/xw/sets/vedra", "fictional/xf/xf-nf", "asia"]) {
          await page.evaluate((p) => void (location.hash = `#/templates/${p}`), path);
          await expect(page).toHaveURL(new RegExp(`${path}$`));
          await expect(shelves(page).first()).toBeVisible();
          expect(await sideways(page), path).toBeLessThanOrEqual(0);
          for (const part of await page.locator(".catalogue .page, .tree-scroll, .path-bar, .shelf").evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => `${e.className} ${e.textContent!.slice(0, 40)}`))) expect(part, path).toBe("");
          if (!phone) continue;
          const small = await page.locator("main button, main a, main input, main select").evaluateAll((all) =>
            all.flatMap((e) => {
              const box = e.getBoundingClientRect();
              return box.height === 0 || box.height >= 43.9 ? [] : [`${e.textContent || e.getAttribute("aria-label")}: ${Math.round(box.height)}`];
            }));
          expect(small, path).toEqual([]);
        }
        await page.locator(".top .icon").click();
      }
    }
  });
}

test.describe("on a phone", () => {
  test.beforeEach(({ page }) => test.skip(!isPhone(page), "phones only"));

  test("the bar names the path, opens the catalogue and goes up", async ({ page }) => {
    await visit(page, "north-america/us/us-tx");
    await expect(pathButton(page)).toHaveAccessibleName("Catalogue: North America › United States › Texas");
    const last = pathButton(page).locator(".path-part").last();
    expect(await last.evaluate((e) => e.scrollWidth - e.clientWidth), "the last part is whole").toBeLessThanOrEqual(0);
    const up = page.getByRole("button", { name: "Up one level" });
    await pathButton(page).click();
    const sheet = (await page.locator(".menu-pop").boundingBox())!;
    const top = (await page.locator(".top").boundingBox())!;
    const size = page.viewportSize()!;
    expect(sheet.y).toBeCloseTo(top.y + top.height, 0);
    expect(sheet.y + sheet.height).toBeCloseTo(size.height, 0);
    await expect(node(page, "north-america/us/us-tx")).toBeInViewport();
    // A branch leaves the sheet open, a leaf closes it.
    await node(page, "europe").click();
    await expect(node(page, "europe/de")).toBeVisible();
    await expect(page).toHaveURL(/europe$/);
    await node(page, "europe/ad").click();
    await expect(page.getByRole("tree")).toHaveCount(0);
    await expect(heading(page)).toHaveText("Andorra");
    await up.click();
    await expect(heading(page)).toHaveText("Europe");
    await expect(up).toBeDisabled();
    // The header is behind the sheet: a tap there only closes it.
    await pathButton(page).click();
    await page.mouse.click(size.width / 2, 20);
    await expect(page.getByRole("tree")).toHaveCount(0);
    await expect(heading(page)).toHaveText("Europe");
    await pathButton(page).click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("tree")).toHaveCount(0);
    await expect(pathButton(page)).toBeFocused();
  });

  test("on its side it is the same page with more columns", async ({ page }) => {
    for (const [width, height, columns] of [[667, 331, 4], [844, 390, 5]] as const) {
      await page.setViewportSize({ width, height });
      await visit(page, "asia/cn");
      await expect(pathButton(page)).toBeVisible();
      await expect.poll(async () => (await grid(page)).columns).toBe(columns);
      await expect(tiles(shelf(page, "current"))).toHaveCount(columns * 2);
    }
  });
});
