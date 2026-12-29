/** What a real iPhone does and Playwright's does not: a keyboard that scrolls the page, a notch, a share sheet. */

import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { choose, isPhone, menuButton, open, panel, pick, save, view } from "./helpers";

const coarse = (page: Page) => page.evaluate(() => matchMedia("(pointer: coarse)").matches);
const TABS = ["Templates", "Text", "Colours", "Parts", "Export"] as const;
const tab = (page: Page, name: (typeof TABS)[number]) => page.locator(".tabs button").nth(TABS.indexOf(name)).click();
const box = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!;

/**
 * Reports a keyboard the way Safari on iOS 27 does, as logged in the simulator: first the visible part
 * shrinks; then Safari scrolls the window by the height of the keyboard, and from then on innerHeight is that of the
 * visible part. Scrolling back to the top restores innerHeight, while the keyboard stays.
 */
async function likeSafari(page: Page) {
  await page.addInitScript(() => {
    const seen = Object.assign(new EventTarget(), { width: innerWidth, height: innerHeight, offsetTop: 0, offsetLeft: 0, scale: 1 });
    const full = () => document.documentElement.clientHeight;
    let scrolled = 0;
    Object.defineProperty(window, "visualViewport", { value: seen, configurable: true });
    Object.defineProperty(window, "innerHeight", { get: () => (scrolled ? seen.height : full()), configurable: true });
    Object.defineProperty(window, "scrollY", { get: () => scrolled, configurable: true });
    const scroll = (to: number) => {
      scrolled = to;
      seen.offsetTop = to;
      dispatchEvent(new Event("scroll"));
      seen.dispatchEvent(new Event("scroll"));
    };
    Object.defineProperty(window, "scrollTo", { value: (_: number, y: number) => y !== scrolled && scroll(y), configurable: true });
    Object.assign(window, {
      keyboard(height: number) {
        seen.height = full() - height;
        seen.dispatchEvent(new Event("resize"));
        scroll(height);
      },
    });
  });
}
const keyboard = (page: Page, height: number) => page.evaluate((h) => (window as unknown as { keyboard(h: number): void }).keyboard(h), height);
const scrolled = (page: Page) => page.evaluate(() => [scrollY, visualViewport!.offsetTop]);

test.describe("with the keyboard of an iPhone open", () => {
  test.beforeEach(async ({ page }) => {
    test.skip(!isPhone(page), "phones only");
    await likeSafari(page);
    await open(page);
  });
  const HEIGHT = 330;

  /** The plate at the top of what can be seen, the field below it, and nothing scrolled away. */
  async function inSight(page: Page, field: ReturnType<Page["locator"]>) {
    const visible = page.viewportSize()!.height - HEIGHT;
    await expect(page.locator(".tabs")).toBeHidden();
    expect(await scrolled(page)).toEqual([0, 0]);
    await expect.poll(async () => { const b = (await field.boundingBox())!; return b.y + b.height; }).toBeLessThanOrEqual(visible);
    const plate = (await page.getByTestId("stage").boundingBox())!;
    expect(plate.y).toBeGreaterThanOrEqual(0);
    expect(plate.height).toBeGreaterThan(30);
    expect(plate.y + plate.height).toBeLessThanOrEqual((await field.boundingBox())!.y);
  }

  test("the plate stays above every field, and everything returns", async ({ page }) => {
    const before = await box(page, ".app");
    await choose(page, "ca-ab-1973");
    await panel(page, "Text");
    for (const field of [page.locator(".serial input").first(), page.locator(".others input").last()]) {
      await field.focus();
      await keyboard(page, HEIGHT);
      await inSight(page, field);
      await field.fill("AB");
      await inSight(page, field);
      await field.blur();
      await keyboard(page, 0);
      await expect(page.locator(".tabs")).toBeVisible();
      expect(await scrolled(page)).toEqual([0, 0]);
      expect(await box(page, ".app")).toEqual(before);
    }
  });

  test("so it does for the search, a number and the lowest field of a layer", async ({ page }) => {
    const search = page.locator(".left .search");
    await search.focus();
    await keyboard(page, HEIGHT);
    await inSight(page, search);
    await search.blur();
    await keyboard(page, 0);

    await panel(page, "Colours");
    const corner = page.getByRole("spinbutton", { name: "Corner radius" });
    await corner.focus();
    await keyboard(page, HEIGHT);
    await inSight(page, corner);
    await corner.blur();
    await keyboard(page, 0);

    await panel(page, "Parts");
    await page.getByRole("button", { name: "+ Text" }).click();
    const last = page.locator(".right input:not([type=color])").last();
    await last.focus();
    await keyboard(page, HEIGHT);
    await inSight(page, last);
    // With the arrows above the keyboard the focus moves on while it is open.
    const first = page.locator("#layer-text");
    await first.focus();
    await inSight(page, first);
    expect((await first.boundingBox())!.y, "not under the head of the panel").toBeGreaterThanOrEqual(await page.locator(".panel-head").evaluate((e) => e.getBoundingClientRect().bottom));
  });

  test("the box that filters a list stays above it", async ({ page }) => {
    await page.getByRole("button", { name: "Europe", exact: true }).click();
    await menuButton(page, "Country").click();
    const filter = page.getByRole("combobox", { name: "Type to filter" });
    await filter.focus();
    await keyboard(page, HEIGHT);
    const visible = page.viewportSize()!.height - HEIGHT;
    await expect.poll(async () => { const b = await box(page, ".menu-pop"); return Math.round(b.y + b.height); }).toBe(visible);
    expect((await filter.boundingBox())!.y).toBeGreaterThanOrEqual(0);
    expect(await scrolled(page)).toEqual([0, 0]);
  });

  test("a dialog stays above it", async ({ page }) => {
    await panel(page, "Export");
    await page.getByRole("button", { name: "Save as template" }).click();
    await page.getByRole("textbox", { name: "Name this template" }).focus();
    await keyboard(page, HEIGHT);
    const dialog = await box(page, "dialog");
    expect(dialog.y).toBeGreaterThanOrEqual(0);
    expect(dialog.y + dialog.height).toBeLessThanOrEqual(page.viewportSize()!.height - HEIGHT);
  });
});

/** Stands in for the notch, the rounded corners and the home indicator. */
const notch = (page: Page, [top, right, bottom, left]: readonly number[]) =>
  page.addStyleTag({ content: `:root { --safe-top: ${top}px !important; --safe-right: ${right}px !important; --safe-bottom: ${bottom}px !important; --safe-left: ${left}px !important; }` });

test.describe("a phone on its side", () => {
  for (const [width, height] of [[780, 360], [667, 331], [874, 338]] as const) {
    test(`${width} x ${height}: the plate on one side, tabs and one panel on the other`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page);
      test.skip(width > 860 && !(await coarse(page)), "a small window on a computer");
      for (const name of TABS) {
        await tab(page, name);
        await expect(page.locator("aside:visible")).toHaveCount(1);
        const [plate, side, tabs] = [(await page.getByTestId("stage").boundingBox())!, await box(page, "aside:visible"), await box(page, ".tabs")];
        expect(plate.x + plate.width, name).toBeLessThanOrEqual(side.x);
        expect(plate.width, name).toBeGreaterThan(200);
        expect(plate.y + plate.height, name).toBeLessThanOrEqual(height);
        expect(side.height, name).toBeGreaterThan(height - 60);
        expect(tabs.x, name).toBeGreaterThanOrEqual(side.x - 1);
        expect(tabs.y + tabs.height, name).toBeLessThanOrEqual(side.y + 1);
      }
      for (const chrome of [".crumb", ".zoom", ".tool-only-d", ".top-export"]) await expect(page.locator(chrome).first()).toBeHidden();
      expect(await page.locator(".top").evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    });
  }
});

test.describe("the notch and the home indicator", () => {
  test("the page asks for the whole screen, and every edge knows its inset", async ({ page }) => {
    await open(page);
    expect(await page.locator('meta[name="viewport"]').getAttribute("content")).toContain("viewport-fit=cover");
    const css = await page.evaluate(() => [...document.styleSheets].flatMap((s) => [...s.cssRules].map((r) => r.cssText)).join("\n"));
    for (const edge of ["top", "right", "bottom", "left"]) expect(css).toContain(`env(safe-area-inset-${edge}`);
  });

  for (const [how, width, height, edges] of [["upright", 402, 874, [62, 0, 34, 0]], ["on its side", 780, 360, [0, 62, 20, 62]], ["a tablet", 1180, 820, [24, 0, 20, 0]]] as const) {
    test(`${how}: they cover nothing`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page);
      await notch(page, edges);
      const [top, right, bottom, left] = edges;
      const covered = () =>
        page.locator("button, a, input, select, .stage, h1, h2").evaluateAll((all, safe) =>
          all.flatMap((e) => {
            const b = e.getBoundingClientRect();
            // What a panel can still scroll into view is not lost at its lower end; pictures and rows of chips run on sideways.
            const scroller = e.closest("aside, .page");
            if (b.width === 0 || b.height === 0 || e.closest(".chips")) return [];
            const under = b.left < safe.left - 1 || b.right > innerWidth - safe.right + 1 || (!scroller && (b.top < safe.top - 1 || b.bottom > innerHeight - safe.bottom + 1));
            return under ? [`${e.className} ${e.textContent?.slice(0, 20)}: ${[b.left, b.top, b.right, b.bottom].map(Math.round).join(" ")}`] : [];
          }), { top, right, bottom, left });
      const names = isPhone(page) ? TABS : (["Text"] as const);
      for (const name of names) {
        if (isPhone(page)) await tab(page, name);
        await expect.poll(covered, name).toEqual([]);
        // A short list: the end of all the templates is only known after scrolling through them.
        if (name === "Templates") await page.getByRole("button", { name: "Oceania", exact: true }).click();
        // At its end, a panel shows its last control above the home indicator.
        // Asked again until it holds: blocks of tiles get their real height only when they come into view.
        const end = () => page.locator("aside:visible").last().evaluate((e) => {
          e.scrollTop = e.scrollHeight;
          const shown = [...e.querySelectorAll("button, input, p, summary")].filter((x) => x.matches("summary") || !x.closest("details:not([open])"));
          return Math.max(...shown.map((x) => x.getBoundingClientRect().bottom));
        });
        await expect.poll(end, name).toBeLessThanOrEqual(height - (isPhone(page) && height > width ? 0 : bottom) + 1);
      }
      for (const name of ["Templates", "Saved"] as const) {
        await view(page, name);
        await expect.poll(covered, name).toEqual([]);
      }
      await view(page, "Design");
      if (!isPhone(page)) return;
      await tab(page, "Templates");
      await page.getByRole("button", { name: "Europe", exact: true }).click();
      await menuButton(page, "Country").click();
      const list = await box(page, ".menu-pop ul");
      expect(list.x).toBeGreaterThanOrEqual(left);
      expect(list.x + list.width).toBeLessThanOrEqual(width - right);
      expect(list.y + list.height).toBeLessThanOrEqual(height - bottom);
    });
  }
});

test.describe("touch", () => {
  test("no field is so small that Safari zooms into it", async ({ page }) => {
    await open(page);
    test.skip(!(await coarse(page)), "touch screens only");
    const small = () =>
      page.locator("input:not([type=color]), select, textarea").evaluateAll((all) =>
        all.flatMap((e) => (parseFloat(getComputedStyle(e).fontSize) < 16 ? [`${e.className} ${e.getAttribute("aria-label")}`] : [])));
    for (const size of [page.viewportSize()!, { width: 780, height: 360 }, { width: 1180, height: 820 }]) {
      await page.setViewportSize(size);
      const phone = size.width < 900;
      for (const name of phone ? TABS : (["Text"] as const)) {
        if (phone) await tab(page, name);
        expect(await small(), `${size.width} ${name}`).toEqual([]);
      }
      if (phone) await tab(page, "Parts");
      await page.getByRole("button", { name: "+ Text" }).click();
      await expect(page.getByTestId("layer-panel")).toBeVisible();
      expect(await small(), `${size.width} layer`).toEqual([]);
      await page.getByRole("button", { name: "Done", exact: true }).click();
      if (phone) await tab(page, "Export");
      await page.getByRole("button", { name: "Save as template" }).click();
      expect(await small(), `${size.width} dialog`).toEqual([]);
      await page.getByRole("button", { name: "Cancel" }).click();
      await view(page, "Templates");
      expect(await small(), `${size.width} templates`).toEqual([]);
      await view(page, "Design");
    }
  });

  test("a phone does not correct what is written on a plate", async ({ page }) => {
    await open(page);
    await panel(page, "Parts");
    const correcting = () =>
      page.locator("input:not([type=color])").evaluateAll((all) => all.flatMap((e) => (e.getAttribute("autocorrect") === "off" ? [] : [e.outerHTML])));
    for (const name of TABS) {
      if (isPhone(page)) await tab(page, name);
      expect(await correcting(), name).toEqual([]);
    }
    await panel(page, "Parts");
    await page.getByRole("button", { name: "+ Text" }).click();
    await expect(page.locator("#layer-text")).toBeVisible();
    expect(await correcting()).toEqual([]);
  });

  test("a double tap does not zoom, the page does not bounce, the plate has no callout", async ({ page }) => {
    await open(page);
    const style = (selector: string, name: string) => page.locator(selector).first().evaluate((e, n) => getComputedStyle(e).getPropertyValue(n), name);
    expect(await style("button", "touch-action")).toBe("manipulation");
    expect(await style("body", "touch-action")).toBe("manipulation");
    expect(await style("html", "overscroll-behavior-y")).toBe("none");
    expect(await style(".stage", "touch-action")).toBe("none");
    // Playwright's WebKit is that of a Mac, which has neither callouts nor this property.
    expect(await readFile("src/styles.css", "utf8")).toMatch(/\.stage \{[^}]*-webkit-touch-callout: none/);
  });

  test("the browser's bars have the colour of the header in every theme", async ({ page }) => {
    await open(page);
    for (const theme of ["night", "blue", "cream", "white"]) {
      await pick(page, "Theme", theme);
      const colors = await page.evaluate(() => {
        const probe = document.createElement("i");
        probe.style.color = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content;
        document.body.append(probe);
        const bars = getComputedStyle(probe).color;
        probe.remove();
        return [bars, getComputedStyle(document.documentElement).backgroundColor, getComputedStyle(document.querySelector(".top")!).backgroundColor];
      });
      expect(new Set(colors).size, `${theme}: ${colors.join(" ")}`).toBe(1);
    }
  });

  test("it can be added to the home screen", async ({ page, request }) => {
    await open(page);
    const icon = await page.locator('link[rel="apple-touch-icon"]').evaluate((e) => (e as HTMLLinkElement).href);
    const picture = await (await request.get(icon)).body();
    expect([picture.readUInt32BE(16), picture.readUInt32BE(20)]).toEqual([180, 180]);
    const address = await page.locator('link[rel="manifest"]').evaluate((e) => (e as HTMLLinkElement).href);
    const manifest = (await (await request.get(address)).json()) as { display: string; start_url: string; icons: { src: string }[] };
    expect(manifest.display).toBe("standalone");
    expect(new URL(manifest.start_url, address).pathname).toBe("/platewright/");
    for (const { src } of manifest.icons) expect((await request.get(new URL(src, address).href)).ok(), src).toBe(true);
    await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute("content", "Platewright");
  });
});

test.describe("sharing", () => {
  type Shared = { shared: { name: string; type: string; size: number }[]; answer: string; active: boolean };
  /** A device with a share sheet. `answer` is the error it reports, if any; `active` whether the tap still counts. */
  async function shareSheet(page: Page) {
    await page.addInitScript(() => {
      const w = Object.assign(window as unknown as Shared, { shared: [], answer: "", active: true });
      const set = (name: string, value: unknown) => Object.defineProperty(Navigator.prototype, name, { configurable: true, ...(typeof value === "function" ? { value } : { get: () => value }) });
      set("canShare", (data: ShareData) => (data.files?.length ?? 0) > 0);
      set("userActivation", { get isActive() { return w.active; } });
      set("share", (data: ShareData) => {
        const f = data.files![0]!;
        w.shared.push({ name: f.name, type: f.type, size: f.size });
        return w.answer ? Promise.reject(new DOMException("no", w.answer)) : Promise.resolve();
      });
    });
    await open(page, { share: true });
  }
  const shared = (page: Page) => page.evaluate(() => (window as unknown as Shared).shared);
  const set = (page: Page, patch: Partial<Shared>) => page.evaluate((p) => void Object.assign(window, p), patch);
  const downloads = (page: Page) => {
    const names: string[] = [];
    page.on("download", (d) => names.push(d.suggestedFilename()));
    return names;
  };

  test("every kind of file goes to the share sheet, and can still be downloaded", async ({ page }) => {
    await shareSheet(page);
    test.skip(!(await coarse(page)), "touch screens only");
    const names = downloads(page);
    await panel(page, "Export");
    for (const [format, type, ending] of [["PNG", "image/png", ".png"], ["PDF", "application/pdf", ".pdf"], ["SVG", "image/svg+xml", ".plate.svg"]] as const) {
      await page.getByRole("button", { name: format, exact: true }).click();
      await page.getByRole("button", { name: `Share or save ${format}` }).click();
      await expect.poll(async () => (await shared(page)).at(-1)?.type).toBe(type);
      const file = (await shared(page)).at(-1)!;
      expect(file.name.endsWith(ending), file.name).toBe(true);
      expect(file.size).toBeGreaterThan(500);
    }
    expect(names).toEqual([]);
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download SVG" }).click()]);
    expect(file.suggestedFilename()).toMatch(/\.plate\.svg$/);
    expect(await shared(page)).toHaveLength(3);
    await save(page);
    await view(page, "Saved");
    await page.getByRole("button", { name: "Export file" }).click();
    await expect.poll(async () => (await shared(page)).length).toBe(4);
    await page.getByRole("button", { name: "Export collection" }).click();
    await expect.poll(async () => (await shared(page)).at(-1)?.type).toBe("application/json");
  });

  test("closing the share sheet is no error", async ({ page }) => {
    await shareSheet(page);
    test.skip(!(await coarse(page)), "touch screens only");
    const names = downloads(page);
    await set(page, { answer: "AbortError" });
    await panel(page, "Export");
    await page.getByTestId("export-button").click();
    await expect.poll(async () => (await shared(page)).length).toBe(1);
    await expect(page.getByTestId("export-button")).toBeEnabled();
    await expect(page.locator(".toast")).toHaveCount(0);
    expect(names).toEqual([]);
  });

  test("a file that took too long waits for another tap", async ({ page }) => {
    await shareSheet(page);
    test.skip(!(await coarse(page)), "touch screens only");
    await panel(page, "Export");
    await set(page, { active: false });
    await page.getByTestId("export-button").click();
    await expect(page.locator(".toast")).toContainText("is ready.");
    expect(await shared(page)).toEqual([]);
    await set(page, { active: true });
    await page.locator(".toast").getByRole("button", { name: "Share" }).click();
    await expect.poll(async () => (await shared(page)).length).toBe(1);
    await expect(page.locator(".toast")).toHaveCount(0);
  });

  test("a sheet that fails gives way to a download", async ({ page }) => {
    await shareSheet(page);
    test.skip(!(await coarse(page)), "touch screens only");
    await set(page, { answer: "DataError" });
    await panel(page, "Export");
    await Promise.all([page.waitForEvent("download"), page.getByTestId("export-button").click()]);
  });

  test("without a share sheet, and on a computer that has one, files are downloaded", async ({ page }) => {
    await shareSheet(page);
    if (await coarse(page)) await open(page);
    await panel(page, "Export");
    await expect(page.getByTestId("download-button")).toHaveCount(0);
    await expect(page.getByTestId("export-button")).toHaveText("Export SVG");
    await Promise.all([page.waitForEvent("download"), page.getByTestId("export-button").click()]);
    expect(await shared(page)).toEqual([]);
  });
});

test.describe("the caption above the plate", () => {
  for (const letters of ["", ", wide letters"]) {
    test(`never touches the line with the width${letters}`, async ({ page }) => {
      // Two plates at twelve window sizes: WebKit on the CI machines needs more than 30 s for the 24 resizes alone.
      test.slow();
      await open(page);
      if (letters) await page.addStyleTag({ content: ':root { --font: Verdana, "DejaVu Sans", sans-serif !important; } body, button, input, select { letter-spacing: 0.06em; }' });
      for (const id of ["ca-ab-1973", "cn-passenger-blue"]) {
        await page.setViewportSize({ width: 1440, height: 900 });
        // The panels of a computer are all there; a phone's tabs are not.
        await page.getByTestId(`template-${id}`).click();
        await expect(page.getByTestId("opening")).toHaveCount(0);
        for (const [width, height] of [[320, 568], [390, 844], [780, 360], [844, 390], [768, 1024], [860, 700], [861, 700], [874, 402], [1000, 380], [1100, 520], [1440, 900], [2560, 1300]] as const) {
          await page.setViewportSize({ width, height });
          await expect.poll(() => page.evaluate(() => {
            const rects = (s: string) => {
              const range = document.createRange();
              range.selectNodeContents(document.querySelector(s)!);
              return [...range.getClientRects()].filter((r) => r.width > 0);
            };
            const line = document.querySelector(".dim.w")!.getBoundingClientRect();
            return rects(".crumb").filter((a) => [line, ...rects(".dim.h")].some((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)).length;
          }), `${id} ${width} x ${height}`).toBe(0);
        }
      }
    });
  }
});

