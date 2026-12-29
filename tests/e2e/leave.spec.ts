/** What happens to the open plate when something else takes its place, and the Mine page it can be saved to. */

import { expect, test, type Page } from "@playwright/test";
import type { Design } from "../../src/model/types";
import { answerLeave, choose, draftText, exported, importFile, isPhone, leaveDialog, open, panel, save, serial, storageChecked, store, view } from "./helpers";

const SPAIN = "1234 BCD";
const DUTCH = "nl-standard";
const toasts = (page: Page) => page.locator(".toast:not(.late)");
const cards = (page: Page) => page.getByTestId("saved-card");
const chosen = (page: Page, id: string) => expect(page.getByTestId(`template-${id}`)).toHaveClass(/\bon\b/);

/** Opens the Spanish plate and types on it. */
async function edited(page: Page, text = "EDITED") {
  await open(page);
  await choose(page, "es-standard");
  await panel(page, "Text");
  await expect(serial(page)).toHaveValue(SPAIN);
  await serial(page).fill(text);
}
async function says(page: Page, text: string) {
  await panel(page, "Text");
  await expect(serial(page)).toHaveValue(text);
}
/** A design in a file, as another device would have written it. */
async function foreignFile(page: Page) {
  const design: Design = { ...(await exported(page)), id: "22222222-2222-4222-8222-222222222222", name: "From a file" };
  const layers = design.layers.map((l) => (l.role === "serial" && l.type === "text" ? { ...l, text: "FILE 1" } : l));
  return { name: "x.plate.json", content: JSON.stringify({ ...design, layers }) };
}

test.describe("choosing a template", () => {
  test("an untouched one is replaced without a word", async ({ page }) => {
    await open(page);
    for (const id of ["es-standard", DUTCH, "es-standard"]) {
      await choose(page, id);
      await chosen(page, id);
      await expect(leaveDialog(page)).toHaveCount(0);
      await expect(toasts(page)).toHaveCount(0);
    }
    // An edit that was undone leaves nothing to save.
    await panel(page, "Text");
    await serial(page).fill("X");
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(serial(page)).toHaveValue(SPAIN);
    await choose(page, DUTCH);
    await chosen(page, DUTCH);
    await expect(toasts(page)).toHaveCount(0);
  });

  test("Save stores the changed plate and opens the new one", async ({ page }) => {
    await edited(page);
    await choose(page, DUTCH);
    await expect(leaveDialog(page)).toContainText("Spain has changes that are not in your collection.");
    await expect(leaveDialog(page).getByRole("button", { name: "Save", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    await chosen(page, DUTCH);
    await expect(page.getByText("Saved to Mine")).toBeVisible();
    await expect(page.getByText("was not saved")).toHaveCount(0);
    await view(page, "Mine");
    await expect(cards(page)).toHaveCount(1);
    await cards(page).getByRole("button", { name: "Open", exact: true }).click();
    await says(page, "EDITED");
    // Saved and unchanged: no question.
    await choose(page, DUTCH);
    await chosen(page, DUTCH);
    await expect(leaveDialog(page)).toHaveCount(0);
  });

  test("Don’t save opens the new one, stores nothing, and Undo brings the old one back", async ({ page }) => {
    await edited(page);
    await choose(page, DUTCH);
    await answerLeave(page, "Don’t save");
    await chosen(page, DUTCH);
    await expect(page.getByText("Your previous plate was not saved.")).toBeVisible();
    await view(page, "Mine");
    await expect(cards(page)).toHaveCount(0);
    await view(page, "Design");
    await page.getByRole("button", { name: "Undo", exact: true }).first().click();
    await says(page, "EDITED");
    // It still has changes, so the question comes again.
    await choose(page, DUTCH);
    await expect(leaveDialog(page)).toBeVisible();
  });

  test("Cancel, Escape and a click outside leave everything as it was", async ({ page }) => {
    await edited(page);
    for (const cancel of [
      () => answerLeave(page, "Cancel"),
      () => page.keyboard.press("Escape"),
      async () => {
        await page.waitForTimeout(600); // sooner, a click counts as the second of a double click
        await page.mouse.click(5, 5);
      },
    ]) {
      await choose(page, DUTCH);
      await expect(leaveDialog(page)).toBeVisible();
      await cancel();
      await expect(leaveDialog(page)).toHaveCount(0);
      await chosen(page, "es-standard");
      await expect(page.getByTestId(`template-${DUTCH}`)).not.toHaveClass(/\bon\b/);
      await expect(toasts(page)).toHaveCount(0);
    }
    await says(page, "EDITED");
    expect((await exported(page)).templateId).toBe("es-standard"); // and nothing waits for a template any more
  });

  test("a click on the padding of the dialog, or the second of a double click, does not cancel", async ({ page }) => {
    await edited(page);
    if (isPhone(page)) await panel(page, "Templates");
    // The choice and the stray second click in one step in the page: on a slow machine two steps of the
    // test can lie more than the half second apart in which the dialog ignores clicks beside it.
    await page.evaluate(async (id) => {
      document.querySelector<HTMLElement>(`[data-testid="template-${id}"]`)!.click();
      while (!document.querySelector("dialog[open]")) await new Promise(requestAnimationFrame);
      document.querySelector("dialog")!.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 1, clientY: 1 }));
    }, DUTCH);
    await expect(leaveDialog(page)).toBeVisible();
    await page.waitForTimeout(600);
    const box = (await leaveDialog(page).boundingBox())!;
    await page.mouse.click(box.x + 5, box.y + 5);
    await expect(leaveDialog(page)).toBeVisible();
  });

  test("two quick taps ask once, and the later choice wins", async ({ page }) => {
    await edited(page);
    if (isPhone(page)) await panel(page, "Templates");
    await page.evaluate((ids) => ids.forEach((id) => document.querySelector<HTMLElement>(`[data-testid="template-${id}"]`)!.click()), ["br-mercosur", DUTCH]);
    await expect(page.locator("dialog")).toHaveCount(1);
    await answerLeave(page, "Don’t save");
    await chosen(page, DUTCH);
    await expect(page.locator("dialog")).toHaveCount(0);
  });

  test("the Templates page asks too, and stays when cancelled", async ({ page }) => {
    await edited(page);
    await view(page, "Templates");
    await page.getByRole("searchbox").fill(DUTCH);
    await page.getByTestId(`template-${DUTCH}`).click();
    await answerLeave(page, "Cancel");
    await expect(page.getByTestId("templates-view")).toBeVisible();
    await page.getByTestId(`template-${DUTCH}`).click();
    await answerLeave(page, "Don’t save");
    await expect(page.getByTestId("stage")).toBeVisible();
    expect((await exported(page)).templateId).toBe(DUTCH);
  });

  test("a draft with changes is still asked about after a reload, an untouched one is not", async ({ page }) => {
    await edited(page);
    await expect.poll(() => draftText(page)).toBe("EDITED");
    await page.reload();
    await storageChecked(page);
    await expect(leaveDialog(page)).toHaveCount(0);
    await choose(page, DUTCH);
    await answerLeave(page, "Don’t save");
    await chosen(page, DUTCH);
    await expect.poll(async () => ((await store(page, "draft")) as { design: Design }).design.templateId).toBe(DUTCH);
    await page.reload();
    await storageChecked(page);
    await choose(page, "es-standard");
    await chosen(page, "es-standard");
    await expect(leaveDialog(page)).toHaveCount(0);
  });

  test("when saving fails, it says so and opens nothing", async ({ page }) => {
    await page.addInitScript(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
        if (String(key).startsWith("design:")) throw new DOMException("full", "QuotaExceededError");
        return put.call(this, value, key);
      };
    });
    await edited(page);
    await choose(page, DUTCH);
    await answerLeave(page, "Save");
    await expect(page.getByText("Could not save.")).toBeVisible();
    await chosen(page, "es-standard");
    await says(page, "EDITED");
    await view(page, "Mine");
    await expect(cards(page)).toHaveCount(0);
  });
});

test.describe("a template that takes its time", () => {
  const hold = async (page: Page, file: RegExp) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(file, async (route) => {
      await held;
      await route.continue();
    });
    return release;
  };

  test("is not asked about twice, and an export waits for it", async ({ page }) => {
    await edited(page);
    const release = await hold(page, /\/assets\/nl-standard-[^/]+\.js/);
    await choose(page, DUTCH);
    await answerLeave(page, "Save");
    await expect(page.getByTestId("opening")).toBeVisible();
    if (isPhone(page)) await page.locator(".tabs button").nth(4).click();
    const file = page.waitForEvent("download");
    await page.getByTestId("export-button").click();
    await expect(page.getByTestId("export-button")).toBeDisabled();
    release();
    expect((await file).suggestedFilename()).toMatch(/^Netherlands/);
    await expect(leaveDialog(page)).toHaveCount(0);
  });

  test("another choice meanwhile keeps the answer", async ({ page }) => {
    await edited(page);
    const release = await hold(page, /\/assets\/nl-standard-[^/]+\.js/);
    await choose(page, DUTCH);
    await answerLeave(page, "Don’t save");
    await choose(page, "br-mercosur");
    await chosen(page, "br-mercosur");
    await expect(leaveDialog(page)).toHaveCount(0);
    release();
  });

  test("a plate edited while it was on its way is asked about when it arrives", async ({ page }) => {
    await open(page);
    const release = await hold(page, /\/assets\/nl-standard-[^/]+\.js/);
    await choose(page, DUTCH);
    if (isPhone(page)) await page.locator(".tabs button").nth(1).click();
    await serial(page).fill("MEANWHILE");
    release();
    await answerLeave(page, "Cancel");
    await says(page, "MEANWHILE");
  });
});

test.describe("opening something else", () => {
  test("a saved design and a personal template from the Mine page", async ({ page }) => {
    await edited(page, "SAVED");
    await save(page);
    await panel(page, "Export");
    await page.getByRole("button", { name: "Save as template" }).click();
    await page.getByRole("dialog").getByRole("textbox").fill("House style");
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await choose(page, DUTCH);
    await chosen(page, DUTCH);
    await expect(leaveDialog(page)).toHaveCount(0);
    await panel(page, "Text");
    await serial(page).fill("DUTCH");

    const openCard = () => cards(page).getByRole("button", { name: "Open", exact: true }).click();
    await view(page, "Mine");
    await openCard();
    await answerLeave(page, "Cancel");
    await expect(page.getByTestId("saved-view")).toBeVisible();
    await openCard();
    await answerLeave(page, "Don’t save");
    await says(page, "SAVED");
    await page.getByRole("button", { name: "Undo", exact: true }).first().click();
    await says(page, "DUTCH");

    await view(page, "Mine");
    await page.getByRole("button", { name: "Use House style" }).click();
    await answerLeave(page, "Save");
    await says(page, "SAVED");
    await view(page, "Mine");
    await expect(cards(page)).toHaveCount(2);
  });

  test("the saved state of the open design needs no question, only a way back", async ({ page }) => {
    await edited(page, "SAVED");
    await save(page);
    await panel(page, "Text");
    await serial(page).fill("LATER");
    await view(page, "Mine");
    await cards(page).getByRole("button", { name: "Open", exact: true }).click();
    await expect(leaveDialog(page)).toHaveCount(0);
    await says(page, "SAVED");
    await page.locator(".toast .act").click();
    await says(page, "LATER");
  });

  test("a file", async ({ page }) => {
    await edited(page);
    const file = await foreignFile(page);
    await importFile(page, file);
    await answerLeave(page, "Cancel");
    await expect(page.getByTestId("saved-view")).toBeVisible();
    await expect(cards(page)).toHaveCount(0); // the file is not taken in either
    await importFile(page, file);
    await answerLeave(page, "Save");
    await expect(page.getByText("Opened From a file")).toBeVisible();
    await says(page, "FILE 1");
    await view(page, "Mine");
    await expect(cards(page)).toHaveCount(2);
  });

  test("a file, without saving; and a backup, which opens nothing and asks nothing", async ({ page }) => {
    await edited(page);
    const file = await foreignFile(page);
    const backup = JSON.stringify({ format: "platewright-collection", version: 1, exportedAt: "2026-01-01T00:00:00Z", designs: [{ ...(JSON.parse(file.content) as Design), id: "backup" }], templates: [] });
    await importFile(page, { name: "b.json", content: backup });
    await expect(page.getByText("Imported 1 items")).toBeVisible();
    await expect(leaveDialog(page)).toHaveCount(0);
    await importFile(page, file);
    await answerLeave(page, "Don’t save");
    await says(page, "FILE 1");
    await page.getByRole("button", { name: "Undo", exact: true }).first().click();
    await says(page, "EDITED");
    await view(page, "Mine");
    await expect(cards(page)).toHaveCount(2);
  });
});

test("nothing is written above the plate, and screen readers learn what is open", async ({ page }) => {
  await open(page);
  await choose(page, "es-standard");
  const canvas = page.getByRole("region", { name: "Plate canvas: Spain" });
  await expect(canvas).toBeVisible();
  await expect(page.locator(".crumb")).toHaveCount(0);
  await expect(page.getByText(/Your copy of|never changes/)).toHaveCount(0);
  await expect(canvas.locator(".dim.w")).toBeVisible();
});

test("the dialog fits a small phone, upright and on its side, in both languages", async ({ page }) => {
  await edited(page);
  await page.addStyleTag({ content: ':root { --font: Verdana, "DejaVu Sans", sans-serif !important; } body, button { letter-spacing: 0.06em; }' });
  await choose(page, DUTCH);
  await expect(leaveDialog(page)).toBeVisible();
  for (const [width, height] of [[320, 568], [568, 320], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    const outside = await page.locator("dialog, dialog button, dialog p").evaluateAll((all) =>
      all.filter((e) => { const b = e.getBoundingClientRect(); return b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight || e.scrollWidth > e.clientWidth; }).map((e) => e.textContent));
    expect(outside, `${width} x ${height}`).toEqual([]);
  }
  await answerLeave(page, "Cancel");
  await page.getByRole("button", { name: "Switch language" }).click();
  await page.locator(`[data-testid="template-${DUTCH}"]`).click();
  const dialog = page.getByRole("dialog", { name: "先保存这块车牌吗？" });
  await expect(dialog).toContainText("”有尚未保存到“我的”里的修改。");
  await expect(dialog.getByRole("button")).toHaveText(["取消", "不保存", "保存"]);
});

test.describe("the Mine page", () => {
  test("has a section for plates and one for templates", async ({ page }) => {
    await open(page);
    await view(page, "Mine");
    await expect(page).toHaveURL(/#\/mine$/);
    await expect(page.getByRole("heading", { level: 1, name: "Mine" })).toBeVisible();
    const [plates, templates] = [page.getByTestId("my-plates"), page.getByTestId("my-templates")];
    await expect(plates.getByRole("heading", { level: 2 })).toHaveText("My plates 0");
    await expect(plates.getByText("No plates yet.")).toBeVisible();
    await expect(templates.getByRole("heading", { level: 2 })).toHaveText("My templates 0");
    await expect(templates.getByText("No templates yet.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Export collection" })).toBeDisabled();

    await view(page, "Design");
    await panel(page, "Export");
    await page.getByRole("button", { name: "Save as template" }).click();
    await page.getByRole("dialog").getByRole("textbox").fill("House style");
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await save(page);
    await view(page, "Mine");
    await expect(plates.getByRole("heading", { level: 2 })).toHaveText("My plates 1");
    await expect(templates.getByRole("heading", { level: 2 })).toHaveText("My templates 1");
    await expect(page.getByText(/yet\./)).toHaveCount(0);
    await templates.getByRole("button", { name: "Use House style" }).scrollIntoViewIfNeeded(); // pictures are drawn when they come into view
    await expect(templates.getByRole("button", { name: "Use House style" }).locator("img")).toBeVisible();
    await expect(page.getByRole("button", { name: "Export collection" })).toBeEnabled();
    await templates.getByRole("button", { name: "Delete: House style" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expect(templates.getByRole("heading", { level: 2 })).toHaveText("My templates 0");
    await page.getByRole("button", { name: "Switch language" }).click();
    await expect(page.getByRole("link", { name: "我的" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2 })).toHaveText(["我的车牌 1", "我的模板 0"]);
  });

  test("the old address still leads there", async ({ page }) => {
    await page.goto("./#/saved");
    await expect(page.getByTestId("saved-view")).toBeVisible();
    await expect(page).toHaveURL(/#\/mine$/);
    await view(page, "Design");
    await page.evaluate(() => void (location.hash = "#/saved"));
    await expect(page.getByTestId("saved-view")).toBeVisible();
    await expect(page).toHaveURL(/#\/mine$/);
  });
});
