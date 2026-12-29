/** What buttons do: the steps that touch storage, files or more than one store. */

import { exportDesign } from "./export";
import { download, shareFile, sharesFiles } from "./export/deliver";
import { PngTooLargeError } from "./export/png";
import { t } from "./i18n";
import { LoadError, loadTwice } from "./load";
import { collectionFileName, makeCollection, planMerge } from "./model/collection";
import { MAX_MARKUP } from "./model/limits";
import { addLayer, designFromTemplate, templateFromDesign } from "./model/ops";
import { newId } from "./model/ids";
import { shorten } from "./model/names";
import { fitInside, newImageElement } from "./model/parts";
import type { Design, Layer, Template } from "./model/types";
import { sanitizeSvg, serializeSvg, splitSvgDocument } from "./render/sanitize";
import { renderOptions } from "./services";
import { useEditor } from "./state/editor";
import { libraryWritten, useLibrary } from "./state/library";
import { useSettings } from "./state/settings";
import { confirmDialog, promptDialog, toast, useUi } from "./state/ui";
import { saveDraft } from "./storage/db";
import { builtIn, loadTemplate, type TemplateMeta } from "./templates/library";
import { siteUpdated } from "./updates";

export function go(view: "design" | "templates" | "saved") {
  location.hash = `#/${view}`;
}

export function currentDesign(): Design | null {
  return useEditor.getState().history?.present ?? null;
}

export const isSaved = (design: Design, designs: Design[]) => designs.find((d) => d.id === design.id)?.updatedAt === design.updatedAt;

/** Reloads the page with the open design in storage. Undo history is lost, the design is not. */
async function reloadKeepingDraft() {
  const design = currentDesign();
  try {
    if (design) await saveDraft({ design });
  } catch {
    toast(t("app.reloadUnsafe"), { kind: "error", stay: true });
    return;
  }
  location.reload();
}

/**
 * Explains why a part of the app, a template or a font could not be loaded. After a new deployment
 * this page asks for files that are gone, and only a reload helps; otherwise it is the network.
 * `stay` keeps the message on screen when the page is of no use until the retry has worked.
 */
export async function reportLoadFailure(message: string, retry: () => void, { stay = false, wanted = () => true }: { stay?: boolean; wanted?(): boolean } = {}) {
  const updated = await siteUpdated();
  if (!wanted()) return;
  if (updated) toast(t("app.updated"), { action: { label: t("app.reload"), run: () => void reloadKeepingDraft() }, stay: true });
  else toast(message, { kind: "error", action: { label: t("action.retry"), run: retry }, stay });
}

/** Goes up with every request to open something, so that a slow file cannot replace a later choice. */
let openRequest = 0;

/** Told whether something was opened, as soon as no template is on its way any more. */
const waiting: ((opened: boolean) => void)[] = [];

function endOpening(opened: boolean) {
  useUi.setState({ opening: null });
  for (const go of waiting.splice(0)) go(opened);
}

/** Opens a copy of a template. Resolves to false when it failed or something else was opened meanwhile. */
export async function chooseTemplate(meta: TemplateMeta): Promise<boolean> {
  const request = ++openRequest;
  useUi.setState({ opening: meta.names[useSettings.getState().language] });
  const opened = await openTemplate(meta, request);
  if (request === openRequest) endOpening(opened);
  return opened;
}

/**
 * The design that Save and Export mean. Right after a template was chosen that is the template,
 * although the previous plate is still shown. Null when it could not be loaded.
 */
async function wantedDesign(): Promise<Design | null> {
  const opened = useUi.getState().opening === null || (await new Promise<boolean>((resolve) => waiting.push(resolve)));
  return opened ? currentDesign() : null;
}

async function openTemplate(meta: TemplateMeta, request: number): Promise<boolean> {
  let template: Template;
  try {
    template = await loadTemplate(meta, useLibrary.getState().templates);
  } catch {
    // Awaited: until the user has been told, an export would silently take the previous plate.
    await reportLoadFailure(t("templates.failed"), () => void chooseTemplate(meta).then((opened) => opened && go("design")), { wanted: () => request === openRequest });
    return false;
  }
  if (request !== openRequest) return false;
  const name = meta.names[useSettings.getState().language];
  const { history, open, undo } = useEditor.getState();
  // Only mention the previous design when it holds work that is not saved anywhere.
  const unsaved = history !== null && history.past.length > 0 && !isSaved(history.present, useLibrary.getState().designs);
  open(designFromTemplate(template, name));
  if (unsaved) toast(t("templates.replaced", { name: shorten(name) }), { action: { label: t("action.undo"), run: undo } });
  return true;
}

export function openDesign(design: Design) {
  openRequest++;
  useEditor.getState().open(design);
  endOpening(true);
}

const FIRST_TEMPLATE = "cn-passenger-blue";

/** The plate a new visitor starts with. Anything the user has chosen in the meantime stays. */
export async function openDefaultTemplate() {
  const meta = builtIn.find((m) => m.id === FIRST_TEMPLATE) ?? builtIn[0];
  if (!meta) return;
  try {
    const template = await loadTemplate(meta, []);
    if (useEditor.getState().history === null) useEditor.getState().reset(designFromTemplate(template, meta.names[useSettings.getState().language]));
  } catch {
    void reportLoadFailure(t("templates.failed"), () => void openDefaultTemplate(), { stay: true, wanted: () => useEditor.getState().history === null });
  }
}

export async function saveCurrent() {
  const design = await wantedDesign();
  if (!design) return;
  try {
    await useLibrary.getState().putDesigns([design]);
    toast(t(useLibrary.getState().memoryOnly ? "save.memoryOnly" : "save.done"));
  } catch {
    toast(t("save.failed"), { kind: "error" });
  }
}

/** Without a design: the open one. */
export async function saveAsTemplate(given?: Design) {
  const design = given ?? (await wantedDesign());
  if (!design) return;
  const name = await promptDialog({ title: t("save.templateTitle"), input: design.name, confirmLabel: t("action.save"), cancelLabel: t("action.cancel") });
  if (!name) return;
  const { templates, putTemplates } = useLibrary.getState();
  const origin = builtIn.find((m) => m.id === design.templateId) ?? templates.find((x) => x.id === design.templateId);
  const base = origin ? { ...origin, format: "platewright-template" as const, version: 1 as const } : undefined;
  try {
    await putTemplates([templateFromDesign(design, name, base)]);
    toast(t("save.templateDone"));
  } catch {
    toast(t("save.failed"), { kind: "error" });
  }
}

/**
 * Shares the file on a touch device, or downloads it. When making it took so long that the browser
 * wants another tap before it opens the share sheet, a message offers one.
 */
async function deliver(blob: Blob, fileName: string, how: "share" | "download") {
  const save = () => {
    download(blob, fileName);
    toast(t("export.done", { name: shorten(fileName) }));
  };
  if (how === "download" || !sharesFiles(blob.type, fileName)) return save();
  const file = new File([blob], fileName, { type: blob.type });
  const share = async () => {
    const result = await shareFile(file);
    if (result === "late") toast(t("export.ready", { name: shorten(fileName) }), { action: { label: t("action.share"), run: () => void share() }, stay: true });
    else if (result === "failed") save();
  };
  await share();
}

/** Without a design: the open one. On a touch device the file is shared, unless a download is asked for. */
export async function runExport(given?: Design, how: "share" | "download" = "share"): Promise<void> {
  const design = given ?? (await wantedDesign());
  if (!design) return;
  try {
    const { blob, fileName } = await exportDesign(design, useUi.getState().exportSettings, renderOptions);
    // Not awaited: the export is finished, however long the share sheet stays open.
    void deliver(blob, fileName, how);
  } catch (error) {
    if (error instanceof PngTooLargeError) {
      const { dpi, best } = error;
      toast(best === null ? t("export.tooLargeAny") : t("export.tooLarge", { dpi, best }), { kind: "error" });
      return;
    }
    if (error instanceof LoadError) {
      void reportLoadFailure(t("app.loadFailed"), () => void runExport(design, how));
      return;
    }
    console.error(error);
    toast(t("export.failed"), { kind: "error" });
  }
}

export function exportCollection() {
  const { designs, templates } = useLibrary.getState();
  const json = JSON.stringify(makeCollection(designs, templates), null, 1);
  const blob = new Blob([json], { type: "application/json" });
  if (sharesFiles(blob.type, collectionFileName())) void deliver(blob, collectionFileName(), "share");
  else download(blob, collectionFileName());
}

/**
 * Largest file that is read, in megabytes. An embedded picture is at most 2400 pixels long and
 * usually takes 1 to 8 MB as text, so this leaves room for a collection with dozens of them.
 * The whole file has to fit in memory several times over (text, JSON, objects); far beyond this
 * a phone closes the page and a browser refuses to make the string.
 */
const MAX_IMPORT_MB = 200;

export async function importFile(file: File) {
  const size = file.size / 1e6;
  if (size > MAX_IMPORT_MB) {
    toast(t("import.too-large", { size: Math.ceil(size), limit: MAX_IMPORT_MB }), { kind: "error" });
    return;
  }
  // The schema validator is only needed here, so it is not part of the first download.
  const reader = await loadTwice(() => import("./export/import")).catch(() => null);
  if (!reader) {
    void reportLoadFailure(t("app.loadFailed"), () => void importFile(file));
    return;
  }
  const { parseImport, ImportError } = reader;
  let imported;
  try {
    imported = parseImport(await file.text());
  } catch (error) {
    const known = error instanceof ImportError;
    toast(t(`import.${known ? error.code : "not-recognised"}`, { detail: known ? error.detail : "" }), { kind: "error" });
    return;
  }
  const incoming =
    imported.kind === "design"
      ? { designs: [imported.design], templates: [] }
      : imported.kind === "template"
        ? { designs: [], templates: [imported.template] }
        : imported.collection;
  // A rename or save that is still being written must not be mistaken for an older item.
  await libraryWritten();
  const library = useLibrary.getState();
  const plan = planMerge(library, incoming);
  const designs = [...plan.designs];
  const templates = [...plan.templates];
  const conflicts = [...plan.conflictingDesigns.map((d) => d.name), ...plan.conflictingTemplates.map((x) => x.names[useSettings.getState().language])];
  if (conflicts.length > 0) {
    const names = conflicts.slice(0, 4).map(shorten).join(", ") + (conflicts.length > 4 ? "…" : "");
    const replace = await confirmDialog({
      title: t("import.conflictTitle"),
      message: t("import.conflictText", { n: conflicts.length, names }),
      confirmLabel: t("import.replace"),
      cancelLabel: t("import.keep"),
    });
    if (replace) {
      designs.push(...plan.conflictingDesigns);
      templates.push(...plan.conflictingTemplates);
    }
  }
  try {
    if (designs.length > 0) await library.putDesigns(designs);
    if (templates.length > 0) await library.putTemplates(templates);
  } catch {
    toast(t("save.failed"), { kind: "error" });
    return;
  }
  if (imported.kind === "design") {
    const design = useLibrary.getState().designs.find((d) => d.id === imported.design.id) ?? imported.design;
    openDesign(design);
    go("design");
    toast(t("import.opened", { name: shorten(design.name) }));
    return;
  }
  const n = designs.length + templates.length;
  toast(n > 0 ? t("import.done", { n }) : t("import.nothing"));
}

/** Longest side of an embedded picture, in pixels: enough for 600 DPI on most of a plate. */
const MAX_IMAGE = 2400;

/** Larger files are not read, and larger pictures not decoded, which takes 4 bytes for every pixel. */
const MAX_IMAGE_MB = 100;
const MAX_MEGAPIXELS = 100;

/** Size of a picture in pixels. The browser reads only the start of the file for it. */
async function pictureSize(file: File): Promise<{ width: number; height: number }> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
      image.onerror = () => reject(new Error("not a picture"));
      image.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Adds a picture as an image layer, or an SVG file as sanitised artwork. */
export async function addImageFile(file: File) {
  const design = currentDesign();
  if (!design) return;
  const tooHeavy = (size: number, limit: number) => toast(t("own.imageTooHeavy", { size: Math.ceil(size), limit }), { kind: "error" });
  if (file.size / 1e6 > MAX_IMAGE_MB) return tooHeavy(file.size / 1e6, MAX_IMAGE_MB);
  let layer: Layer | null = null;
  try {
    if (file.type === "image/svg+xml" || /\.svg$/i.test(file.name)) {
      const doc = splitSvgDocument(await file.text());
      const cleaned = sanitizeSvg(doc?.markup ?? "");
      const markup = serializeSvg(cleaned.nodes);
      if (markup.length > MAX_MARKUP) return tooHeavy(markup.length / 1e6, MAX_MARKUP / 1e6);
      const incomplete = cleaned.removed.some((r) => /^element <(?!title|desc|metadata|sodipodi:|inkscape:)/.test(r));
      if (incomplete) toast(t(markup ? "own.svgPartial" : "own.svgEmpty"), { kind: markup ? "info" : "error" });
      if (incomplete && !markup) return;
      if (doc && markup) {
        const [, , w, h] = doc.viewBox;
        layer = { id: newId(), type: "svg", visible: true, ...fitInside(design.plate, w, h), viewBox: doc.viewBox, markup };
      }
    } else {
      const { width, height } = await pictureSize(file);
      if (width * height > MAX_MEGAPIXELS * 1e6) {
        toast(t("own.imageTooLarge", { width, height, limit: MAX_MEGAPIXELS }), { kind: "error" });
        return;
      }
      const bitmap = await createImageBitmap(file);
      const k = Math.min(1, MAX_IMAGE / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * k));
      canvas.height = Math.max(1, Math.round(bitmap.height * k));
      canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close(); // a decoded photo can take more than 100 MB
      // Photos stay JPEG; everything else becomes PNG, which keeps transparency.
      const href = file.type === "image/jpeg" ? canvas.toDataURL("image/jpeg", 0.9) : canvas.toDataURL("image/png");
      // A canvas that ran out of memory gives an empty address.
      if (href.startsWith("data:image/")) layer = newImageElement(design, href, canvas.width, canvas.height);
    }
  } catch {
    layer = null;
  }
  if (!layer) {
    toast(t("own.imageFailed"), { kind: "error" });
    return;
  }
  const added = layer;
  useEditor.getState().apply((d) => addLayer(d, added));
  useEditor.getState().select(added.id);
}

/** Opens the system file picker. Must be called from a click. */
export function pickFile(accept: string, use: (file: File) => void) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = accept;
  input.style.display = "none";
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (file) use(file);
    input.remove();
  });
  input.addEventListener("cancel", () => input.remove());
  document.body.append(input);
  input.click();
}

export const pickImage = () => pickFile("image/png,image/jpeg,image/webp,image/gif,image/svg+xml,.svg", (f) => void addImageFile(f));
export const pickImport = () => pickFile(".svg,.json,image/svg+xml,application/json", (f) => void importFile(f));
