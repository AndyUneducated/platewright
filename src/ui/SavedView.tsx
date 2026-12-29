/** The Mine page: the plates of the collection. */

import { useRef } from "react";
import { exportCollection, go, newFromDesign, openDesign, pickImport, runExport } from "../actions";
import { useT } from "../i18n";
import { isSaved } from "../model/changes";
import { shorten } from "../model/names";
import type { Design } from "../model/types";
import { useEditor } from "../state/editor";
import { useLibrary } from "../state/library";
import { confirmDialog, promptDialog, toast } from "../state/ui";
import { sizeLabel } from "./labels";
import { DesignThumb, openChosen } from "./TemplateList";

/** Newest first when the page is opened, and new ones in front. A plate that is renamed there keeps its place, although it is the newest now. */
function useSteadyOrder(designs: Design[]): Design[] {
  const order = useRef(new Map<string, number>());
  const known = order.current;
  for (const { id } of designs.filter((d) => !known.has(d.id)).reverse()) known.set(id, known.size);
  return [...designs].sort((a, b) => (known.get(b.id) ?? 0) - (known.get(a.id) ?? 0));
}

export function SavedView() {
  const { t } = useT();
  const { designs: stored, memoryOnly } = useLibrary();
  const designs = useSteadyOrder(stored);
  return (
    <main className="page" data-testid="saved-view">
      <div className="page-in">
        <header className="page-head">
          <h1>{t("group.mine")}</h1>
          <div className="sp" />
          <button type="button" className="ghost" onClick={pickImport}>{t("saved.import")}</button>
          <button type="button" className="ghost" disabled={designs.length === 0} onClick={exportCollection}>{t("saved.exportAll")}</button>
        </header>
        {memoryOnly ? <p className="lead">{t("app.noStorage")}</p> : null}
        {designs.length === 0 ? <p className="empty">{t("saved.empty")}</p> : null}
        <div className="cards">
          {designs.map((d) => <Card key={d.id} design={d} />)}
        </div>
      </div>
    </main>
  );
}

function Card({ design }: { design: Design }) {
  const { t, language } = useT();
  const { putDesigns, removeDesign } = useLibrary.getState();
  const attempt = (task: Promise<unknown>) => void task.catch(() => toast(t("save.failed"), { kind: "error" }));
  const open = () => void openDesign(design).then((opened) => opened && go("design"));
  const rename = async () => {
    const name = await promptDialog({ title: t("save.nameTitle"), input: design.name, confirmLabel: t("action.rename"), cancelLabel: t("action.cancel") });
    if (!name || name === design.name) return;
    const renamed = { ...design, name, updatedAt: new Date().toISOString() };
    await putDesigns([renamed]);
    // The open copy follows, so that saving it later does not bring the old name back.
    const { history } = useEditor.getState();
    if (history?.present.id === design.id) {
      const inStep = isSaved(history.present, [design]);
      useEditor.getState().apply((x) => ({ ...x, name }));
      if (inStep) await putDesigns([useEditor.getState().history?.present ?? renamed]);
    }
  };
  const remove = async () => {
    const ok = await confirmDialog({ title: t("saved.deleteTitle"), message: t("saved.deleteText", { name: design.name }), confirmLabel: t("action.delete"), cancelLabel: t("action.cancel"), danger: true });
    if (!ok) return;
    await removeDesign(design.id);
    toast(t("saved.deleted", { name: shorten(design.name) }));
  };
  const date = new Date(design.updatedAt).toLocaleDateString(language === "zh" ? "zh-CN" : "en", { year: "numeric", month: "short", day: "numeric" });
  return (
    <article className="card" data-testid="saved-card" aria-label={design.name}>
      <button type="button" className="card-plate" aria-label={`${t("saved.continue")}: ${design.name}`} onClick={open}><DesignThumb design={design} /></button>
      <h3>{design.name}</h3>
      <p className="tile-sub">{sizeLabel(design.plate)} · {t("saved.edited", { date })}</p>
      <div className="btns" role="group" aria-label={t("saved.actionsFor", { name: design.name })}>
        <button type="button" onClick={open}>{t("saved.continue")}</button>
        <button type="button" onClick={() => void newFromDesign(design).then((opened) => opened && openChosen())}>{t("saved.newFrom")}</button>
        <button type="button" onClick={() => attempt(rename())}>{t("action.rename")}</button>
        <button type="button" onClick={() => void runExport(design)}>{t("saved.exportFile")}</button>
        <button type="button" className="danger" onClick={() => attempt(remove())}>{t("action.delete")}</button>
      </div>
    </article>
  );
}
