/** Steps shared by the end-to-end tests. */

import { readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import { extractDesignJson } from "../../src/export/svg";
import type { Design, Template } from "../../src/model/types";
import { byBlankGroup } from "../../src/templates/blank";
import { GROUPS } from "../../src/templates/groups";

type Tab = "Templates" | "Text" | "Colours" | "Parts" | "Export";

export const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) <= 860;

/** On a phone, shows a panel through the tab bar. On a computer every panel is already visible. */
export async function panel(page: Page, name: Tab) {
  // Text typed before a chosen template has arrived would go into the previous plate.
  await expect(page.getByTestId("opening")).toHaveCount(0);
  await showPanel(page, name);
}

async function showPanel(page: Page, name: Tab) {
  if (isPhone(page)) await page.getByRole("navigation", { name: "Editor sections" }).getByRole("button", { name }).click();
  else if (await page.getByRole("button", { name: "Done", exact: true }).isVisible()) await page.getByRole("button", { name: "Done", exact: true }).click();
}

/** Files arrive as downloads, which a test can read; no test can operate a share sheet. For that see phone.spec.ts. */
export const noShareSheet = (page: Page) =>
  page.addInitScript(() => Object.defineProperty(Navigator.prototype, "canShare", { value: undefined, configurable: true }));

export async function open(page: Page, { share = false } = {}) {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  if (!share) await noShareSheet(page);
  await page.goto("./");
  await expect(page.getByTestId("plate").locator("svg")).toBeVisible();
  await expect(page.getByText("Loading lettering…")).toHaveCount(0);
  return problems;
}

/** Ids of all built-in templates in the order of the list, read from the disk. */
export const libraryIds: string[] = GROUPS.flatMap((group) => {
  const dir = path.join(import.meta.dirname, "../../templates", group);
  const files = readdirSync(dir).sort().flatMap((country) => readdirSync(path.join(dir, country)).filter((f) => f.endsWith(".json")).sort().map((f) => path.join(dir, country, f)));
  // Blank plates go by group and format, all others by their files.
  if (group === "blank") return files.map((f) => JSON.parse(readFileSync(f, "utf8")) as Template).sort(byBlankGroup).map((t) => t.id);
  return files.map((f) => path.basename(f, ".json"));
});

/**
 * Scrolls the list beside the editor to a template, if it is there. Only tiles near the window
 * exist, so a test cannot click one that is far away, as a person cannot. The search is binary:
 * whatever the list is narrowed to, its order stays that of the library.
 */
export async function reveal(page: Page, id: string) {
  const list = page.locator(".left");
  // The index arrives after the plate. Until then the list says that it is loading, in the place where it otherwise says that nothing matches.
  await expect(list.locator(".tile, .empty").filter({ hasNotText: /^(Loading|正在加载)…$/ }).first()).toBeAttached();
  const between = [libraryIds.indexOf(id), libraryIds] as const;
  await list.evaluate(async (column, [wanted, order]) => {
    const rank = new Map(order.map((x, i) => [`template-${x}`, i]));
    const rankOf = (tile: Element | null) => rank.get((tile as HTMLElement).dataset.testid!) ?? -1; // plates of the collection come first
    const blocks = [...column.querySelectorAll(".tile-block")];
    for (let from = 0, to = blocks.length - 1; from <= to; ) {
      const middle = (from + to) >> 1;
      const block = blocks[middle]!;
      if (!block.querySelector(".tile")) block.scrollIntoView();
      for (const end = performance.now() + 10_000; !block.querySelector(".tile"); await new Promise(requestAnimationFrame)) {
        if (performance.now() > end) throw new Error(`Block ${middle} of the list stays empty`);
      }
      const tiles = [...block.querySelectorAll(".tile")];
      if (wanted < rankOf(tiles[0]!)) to = middle - 1;
      else if (wanted > rankOf(tiles.at(-1)!)) from = middle + 1;
      else {
        // Also when the tile exists already: it may be left over from where the search has just been, and about to go.
        tiles.find((tile) => rankOf(tile) === wanted)?.scrollIntoView({ block: "center" });
        for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
        return;
      }
    }
  }, between);
}

/**
 * Test ids of all tiles in the list beside the editor, from its top to its end, scrolling through it.
 * Without the pictures, which take no part in the layout: a walk past thousands of them would mostly
 * measure how fast they are fetched.
 */
export const listed = (page: Page): Promise<string[]> =>
  page.locator(".left").evaluate(async (column) => {
    const ids: string[] = [];
    const style = document.head.appendChild(document.createElement("style"));
    style.textContent = ".left .thumb img { display: none; }";
    for (const block of column.querySelectorAll(".tile-block")) {
      block.scrollIntoView();
      for (const end = performance.now() + 10_000; !block.querySelector(".tile") && performance.now() < end; ) await new Promise(requestAnimationFrame);
      ids.push(...[...block.querySelectorAll<HTMLElement>(".tile")].map((e) => e.dataset.testid!));
    }
    column.scrollTop = 0;
    style.remove();
    return ids;
  });

/** Waits until a template of the list beside the editor is marked as the open one. */
export async function isChosen(page: Page, id: string) {
  await reveal(page, id);
  await expect(page.getByTestId(`template-${id}`)).toHaveClass(/\bon\b/);
}

/** Clicks a template. `panel` waits until it is open. */
export async function choose(page: Page, id: string) {
  await showPanel(page, "Templates");
  await reveal(page, id);
  await page.getByTestId(`template-${id}`).click();
}

/** The question that comes before something takes the place of a plate with unsaved changes. */
export const leaveDialog = (page: Page) => page.getByRole("dialog", { name: "Save this plate first?" });
export const answerLeave = async (page: Page, answer: "Save" | "Don’t save" | "Cancel") => {
  await leaveDialog(page).getByRole("button", { name: answer, exact: true }).click();
  await expect(leaveDialog(page)).toHaveCount(0);
};

/** Opens a menu, such as "Theme" or "Country", and picks an entry by its code. */
export async function pick(page: Page, menu: string, value: string) {
  await menuButton(page, menu).click();
  await page.getByRole("listbox", { name: menu }).locator(`[data-value="${value}"]`).click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
}
export const menuButton = (page: Page, menu: string) => page.getByRole("button", { name: new RegExp(`^${menu}: `) });

export const serial = (page: Page) => page.getByTestId("serial-input");

/** The design as the app exports it: the most direct look at the real state. */
export async function exported(page: Page): Promise<Design> {
  await panel(page, "Export");
  await page.getByRole("button", { name: "SVG", exact: true }).click();
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-button").click()]);
  return JSON.parse(extractDesignJson(await readFile(await file.path(), "utf8")) as string) as Design;
}

export async function save(page: Page) {
  if (isPhone(page)) {
    await panel(page, "Export");
    await page.getByRole("button", { name: "Save to my collection" }).click();
  } else await page.getByTestId("save-button").click();
  await expect(page.getByText("Saved to Mine")).toBeVisible();
}

export async function drag(page: Page, from: Locator, dx: number, dy: number) {
  const box = (await from.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
}

/** Goes to a page and waits until it is there: the editor and the Templates page both have a search field, and the next step must not find the old one. */
export async function view(page: Page, name: "Design" | "Templates" | "Mine") {
  const link = page.getByRole("navigation", { name: "Views" }).getByRole("link", { name });
  await link.click();
  await expect(link).toHaveAttribute("aria-current", "page");
}

/**
 * Text drawn as stand-in blocks because its font has not arrived: see `pending` in
 * src/render/render.ts. A see-through layer gets its opacity on a <g>, so it is not mistaken for one.
 */
export const standIns = (page: Page) => page.getByTestId("plate").locator('path[transform^="translate"][opacity="0.25"]');

/** Reads or writes the app's IndexedDB directly, to put it into states the interface never produces. */
export async function store(page: Page, key: string, value?: unknown): Promise<unknown> {
  return page.evaluate(
    ([key, value]) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open("platewright");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const items = request.result.transaction("items", "readwrite").objectStore("items");
          const step = value === undefined ? items.get(key as string) : items.put(value, key as string);
          items.transaction.oncomplete = () => {
            request.result.close();
            resolve(step.result);
          };
          items.transaction.onerror = () => reject(items.transaction.error);
        };
      }),
    [key, value],
  );
}

export async function storedKeys(page: Page): Promise<string[]> {
  return page.evaluate(
    () =>
      new Promise<string[]>((resolve, reject) => {
        const request = indexedDB.open("platewright");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const keys = request.result.transaction("items").objectStore("items").getAllKeys();
          keys.onsuccess = () => {
            request.result.close();
            resolve(keys.result as string[]);
          };
        };
      }),
  );
}

/** Imports a file through the Mine page. A string is a path on disk. */
export async function importFile(page: Page, file: string | { name: string; content: string }) {
  await view(page, "Mine");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Import a file" }).click()]);
  await chooser.setFiles(typeof file === "string" ? file : { name: file.name, mimeType: "application/octet-stream", buffer: Buffer.from(file.content) });
}

/** The text of the plate's main layer in the stored draft: tells when the autosave has caught up. */
export const draftText = async (page: Page) =>
  ((await store(page, "draft")) as { design: Design } | undefined)?.design.layers.flatMap((l) => (l.role === "serial" && l.type === "text" ? [l.text] : []))[0];

/** Waits until the app has checked everything in storage, see src/startup.ts. */
export const storageChecked = (page: Page) => page.waitForFunction(() => performance.getEntriesByName("storage-checked").length > 0);
