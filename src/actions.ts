/** What buttons do: the steps that touch storage, files or more than one store. */

import { download, exportDesign } from "./export";
import { PngTooLargeError } from "./export/png";
import { t } from "./i18n";
import { collectionFileName, makeCollection, planMerge } from "./model/collection";
import { addLayer, designFromTemplate, templateFromDesign } from "./model/ops";
import { newId } from "./model/ids";
import { fitInside, newImageElement } from "./model/parts";
import type { Design, Layer, Template } from "./model/types";
import { cleanMarkup, splitSvgDocument } from "./render/sanitize";
import { renderOptions } from "./services";
import { useEditor } from "./state/editor";
import { useLibrary } from "./state/library";
import { useSettings } from "./state/settings";
import { confirmDialog, promptDialog, toast, useUi } from "./state/ui";
import { builtIn, loadTemplate, type TemplateMeta } from "./templates/library";

export function go(view: "design" | "templates" | "saved") {
  location.hash = `#/${view}`;
}

export function currentDesign(): Design | null {
  return useEditor.getState().history?.present ?? null;
}

export const isSaved = (design: Design, designs: Design[]) => designs.find((d) => d.id === design.id)?.updatedAt === design.updatedAt;

/** Goes up with every request to open something, so that a slow file cannot replace a later choice. */
let openRequest = 0;

/** Opens a copy of a template. Resolves to false when it failed or something else was opened meanwhile. */
export async function chooseTemplate(meta: TemplateMeta): Promise<boolean> {
  const request = ++openRequest;
  let template: Template;
  try {
    template = await loadTemplate(meta, useLibrary.getState().templates);
  } catch {
    if (request === openRequest) toast(t("templates.failed"), { kind: "error" });
    return false;
  }
  if (request !== openRequest) return false;
  const name = meta.names[useSettings.getState().language];
  const { history, open, undo } = useEditor.getState();
  // Only mention the previous design when it holds work that is not saved anywhere.
  const unsaved = history !== null && history.past.length > 0 && !isSaved(history.present, useLibrary.getState().designs);
  open(designFromTemplate(template, name));
  if (unsaved) toast(t("templates.replaced", { name }), { action: { label: t("action.undo"), run: undo } });
  return true;
}

export function openDesign(design: Design) {
  openRequest++;
  useEditor.getState().open(design);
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
    toast(t("templates.failed"), { kind: "error" });
  }
}

export async function saveCurrent() {
  const design = currentDesign();
  if (!design) return;
  try {
    await useLibrary.getState().putDesigns([design]);
    toast(t("save.done"));
  } catch {
    toast(t("save.failed"), { kind: "error" });
  }
}

export async function saveAsTemplate(design: Design) {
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

export async function runExport(design: Design | null = currentDesign()): Promise<void> {
  if (!design) return;
  try {
    const { blob, fileName } = await exportDesign(design, useUi.getState().exportSettings, renderOptions);
    download(blob, fileName);
    toast(t("export.done", { name: fileName }));
  } catch (error) {
    if (error instanceof PngTooLargeError) {
      const { dpi, best } = error;
      toast(best === null ? t("export.tooLargeAny") : t("export.tooLarge", { dpi, best }), { kind: "error" });
      return;
    }
    console.error(error);
    toast(t("export.failed"), { kind: "error" });
  }
}

export function exportCollection() {
  const { designs, templates } = useLibrary.getState();
  const json = JSON.stringify(makeCollection(designs, templates), null, 1);
  download(new Blob([json], { type: "application/json" }), collectionFileName());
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
  const { parseImport, ImportError } = await import("./export/import");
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
  const library = useLibrary.getState();
  const plan = planMerge(library, incoming);
  const designs = [...plan.designs];
  const templates = [...plan.templates];
  const conflicts = [...plan.conflictingDesigns.map((d) => d.name), ...plan.conflictingTemplates.map((x) => x.names[useSettings.getState().language])];
  if (conflicts.length > 0) {
    const names = conflicts.slice(0, 4).join(", ") + (conflicts.length > 4 ? "…" : "");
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
    toast(t("import.opened", { name: design.name }));
    return;
  }
  const n = designs.length + templates.length;
  toast(n > 0 ? t("import.done", { n }) : t("import.nothing"));
}

/** Longest side of an embedded picture, in pixels: enough for 600 DPI on most of a plate. */
const MAX_IMAGE = 2400;

/** Adds a picture as an image layer, or an SVG file as sanitised artwork. */
export async function addImageFile(file: File) {
  const design = currentDesign();
  if (!design) return;
  let layer: Layer | null = null;
  try {
    if (file.type === "image/svg+xml" || /\.svg$/i.test(file.name)) {
      const doc = splitSvgDocument(await file.text());
      const markup = doc ? cleanMarkup(doc.markup) : "";
      if (doc && markup) {
        const [, , w, h] = doc.viewBox;
        layer = { id: newId(), type: "svg", visible: true, ...fitInside(design.plate, w, h), viewBox: doc.viewBox, markup };
      }
    } else {
      const bitmap = await createImageBitmap(file);
      const k = Math.min(1, MAX_IMAGE / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * k));
      canvas.height = Math.max(1, Math.round(bitmap.height * k));
      canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close(); // a decoded photo can take more than 100 MB
      // Photos stay JPEG; everything else becomes PNG, which keeps transparency.
      const href = file.type === "image/jpeg" ? canvas.toDataURL("image/jpeg", 0.9) : canvas.toDataURL("image/png");
      layer = newImageElement(design, href, canvas.width, canvas.height);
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
