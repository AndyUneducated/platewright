/** The Mine page: the personal collection of designs and templates. */

import { useMemo } from "react";
import { exportCollection, go, openDesign, pickImport, runExport, saveAsTemplate } from "../actions";
import { useT } from "../i18n";
import { isSaved } from "../model/changes";
import { clip, MAX_NAME } from "../model/limits";
import { shorten } from "../model/names";
import { duplicateDesign } from "../model/ops";
import type { Design } from "../model/types";
import { useEditor } from "../state/editor";
import { useLibrary } from "../state/library";
import { confirmDialog, promptDialog, toast } from "../state/ui";
import { personalMeta } from "../templates/library";
import { sizeLabel } from "./labels";
import { PlateThumb } from "./rendered";
import { openChosen, Tile } from "./TemplateList";

export function SavedView() {
  const { t } = useT();
  const { designs, templates, memoryOnly } = useLibrary();
  const metas = useMemo(() => templates.map(personalMeta), [templates]);
  const current = useEditor((s) => s.history?.present.templateId);
  return (
    <main className="page" data-testid="saved-view">
      <div className="page-in">
        <header className="page-head">
          <h1>{t("saved.title")}</h1>
          <div className="sp" />
          <button type="button" className="ghost" onClick={pickImport}>{t("saved.import")}</button>
          <button type="button" className="ghost" disabled={designs.length + templates.length === 0} onClick={exportCollection}>{t("saved.exportAll")}</button>
        </header>
        <p className="lead">{t(memoryOnly ? "app.noStorage" : "saved.subtitle")}</p>
        <section className="g-sec" data-testid="my-plates">
          <h2 className="g-head">{t("saved.plates")} <span>{designs.length}</span></h2>
          {designs.length === 0 ? <p className="empty">{t("saved.empty")}</p> : null}
          <div className="cards">
            {designs.map((d) => <Card key={d.id} design={d} />)}
          </div>
        </section>
        <section className="g-sec" data-testid="my-templates">
          <h2 className="g-head">{t("group.mine")} <span>{templates.length}</span></h2>
          {templates.length === 0 ? <p className="empty">{t("saved.emptyTemplates")}</p> : null}
          <div className="tiles wide-tiles">
            {metas.map((m) => <Tile key={m.id} meta={m} current={m.id === current} onChosen={openChosen} removable />)}
          </div>
        </section>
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
      <button type="button" className="card-plate" aria-label={`${t("action.open")}: ${design.name}`} onClick={open}>
        <PlateThumb cacheKey={`d:${design.id}:${design.updatedAt}`} ratio={design.plate.width / design.plate.height} load={() => Promise.resolve(design)} />
      </button>
      <h3>{design.name}</h3>
      <p className="tile-sub">{sizeLabel(design.plate)} · {t("saved.edited", { date })}</p>
      <div className="btns" role="group" aria-label={t("saved.actionsFor", { name: design.name })}>
        <button type="button" onClick={open}>{t("action.open")}</button>
        <button type="button" onClick={() => attempt(rename())}>{t("action.rename")}</button>
        <button type="button" onClick={() => attempt(putDesigns([duplicateDesign(design, t("saved.copyName", { name: clip(design.name, MAX_NAME - 20) }))]))}>{t("action.duplicate")}</button>
        <button type="button" onClick={() => void runExport(design)}>{t("saved.exportFile")}</button>
        <button type="button" onClick={() => void saveAsTemplate(design)}>{t("saved.toTemplate")}</button>
        <button type="button" className="danger" onClick={() => attempt(remove())}>{t("action.delete")}</button>
      </div>
    </article>
  );
}
