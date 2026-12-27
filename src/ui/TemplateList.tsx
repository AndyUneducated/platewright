/** Template tiles, shared by the editor's left column and the full-page browser. */

import { useMemo, useState } from "react";
import { chooseTemplate, go } from "../actions";
import { useT } from "../i18n";
import { CATEGORIES, FIDELITIES } from "../model/types";
import { useEditor } from "../state/editor";
import { useLibrary } from "../state/library";
import { confirmDialog, useUi } from "../state/ui";
import { builtIn, countryName, filterTemplates, GROUPS, loadTemplate, personalMeta, subdivisionName, type Group, type TemplateMeta } from "../templates/library";
import { sizeLabel } from "./labels";
import { PlateThumb } from "./rendered";

function useTemplates(): TemplateMeta[] {
  const personal = useLibrary((s) => s.templates);
  return useMemo(() => [...personal.map(personalMeta), ...builtIn], [personal]);
}

function Chips({ value, onChange, mine }: { value: Group | "all"; onChange(group: Group | "all"): void; mine: boolean }) {
  const { t } = useT();
  const groups: (Group | "all")[] = ["all", ...(mine ? (["mine"] as const) : []), ...GROUPS];
  return (
    <div className="chips">
      {groups.map((g) => (
        <button type="button" key={g} className={g === value ? "chip on" : "chip"} aria-pressed={g === value} onClick={() => onChange(g)}>{t(`group.${g}`)}</button>
      ))}
    </div>
  );
}

function Tile({ meta, current, onChosen, removable }: { meta: TemplateMeta; current: boolean; onChosen(): void; removable?: boolean }) {
  const { t, language } = useT();
  const name = meta.names[language];
  const remove = async () => {
    const ok = await confirmDialog({ title: t("templates.deleteTitle"), message: t("templates.deleteText", { name }), confirmLabel: t("action.delete"), cancelLabel: t("action.cancel"), danger: true });
    if (ok) await useLibrary.getState().removeTemplate(meta.id);
  };
  return (
    <div className="tile-wrap">
      <button
        type="button"
        className={current ? "tile on" : "tile"}
        data-testid={`template-${meta.id}`}
        aria-label={t("templates.use", { name })}
        title={meta.notes ? `${name}\n${meta.notes}` : name}
        onClick={() => void chooseTemplate(meta).then(onChosen)}
      >
        <span className="tile-plate">
          <PlateThumb cacheKey={`t:${meta.id}`} ratio={meta.plate.width / meta.plate.height} load={async () => (await loadTemplate(meta, useLibrary.getState().templates)).design} />
        </span>
        <span className="tile-name">{name}</span>
        <span className="tile-sub">{sizeLabel(meta.plate)}</span>
      </button>
      {removable ? <button type="button" className="tile-x" aria-label={`${t("action.delete")}: ${name}`} onClick={() => void remove()}>×</button> : null}
    </div>
  );
}

/** Left column on a computer, first tab on a phone. */
export function TemplateColumn() {
  const { t } = useT();
  const all = useTemplates();
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<Group | "all">("all");
  const current = useEditor((s) => s.history?.present.templateId);
  const list = filterTemplates(all, { query, group });
  return (
    <div className="lbody">
      <input type="search" className="search" placeholder={t("templates.search")} aria-label={t("templates.search")} value={query} onChange={(e) => setQuery(e.target.value)} />
      <Chips value={group} onChange={setGroup} mine={all.some((m) => m.continent === "mine")} />
      <div className="tiles">
        {list.map((m) => <Tile key={m.id} meta={m} current={m.id === current} onChosen={() => {}} />)}
      </div>
      {list.length === 0 ? <p className="empty">{t("templates.none")}</p> : null}
    </div>
  );
}

/** Full-page browser: continent, then country, then subdivision. */
export function TemplatesView() {
  const { t, language } = useT();
  const all = useTemplates();
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<Group | "all">("all");
  const [fidelity, setFidelity] = useState("all");
  const [category, setCategory] = useState("all");
  const current = useEditor((s) => s.history?.present.templateId);
  const list = filterTemplates(all, { query, group, fidelity, category });
  const usedCategories = CATEGORIES.filter((c) => all.some((m) => m.category === c));

  const sections = (["mine", ...GROUPS] as Group[]).flatMap((g) => {
    const items = list.filter((m) => m.continent === g);
    if (items.length === 0) return [];
    const collator = new Intl.Collator(language);
    const countries = [...Map.groupBy(items, (m) => m.country)]
      .map(([code, metas]) => ({
        code,
        name: countryName(code, language),
        // National plates first, then subdivisions by name.
        metas: metas.sort((a, b) => collator.compare(a.subdivision ? subdivisionName(a.subdivision)[language] : "", b.subdivision ? subdivisionName(b.subdivision)[language] : "") || collator.compare(a.names[language], b.names[language])),
      }))
      .sort((a, b) => collator.compare(a.name, b.name));
    return [{ group: g, count: items.length, countries }];
  });

  const chosen = () => {
    useUi.getState().setTab("text");
    go("design");
  };

  return (
    <main className="page" data-testid="templates-view">
      <div className="page-in">
        <header className="page-head">
          <h1>{t("templates.title")}</h1>
          <span className="count">{t("templates.count", { n: list.length })}</span>
        </header>
        <div className="filters">
          <input type="search" className="search" placeholder={t("templates.search")} aria-label={t("templates.search")} value={query} onChange={(e) => setQuery(e.target.value)} />
          <select aria-label={t("templates.fidelity")} value={fidelity} onChange={(e) => setFidelity(e.target.value)}>
            <option value="all">{t("fidelity.all")}</option>
            {FIDELITIES.map((f) => <option key={f} value={f}>{t(`fidelity.${f}`)}</option>)}
          </select>
          <select aria-label={t("templates.category")} value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="all">{t("category.all")}</option>
            {usedCategories.map((c) => <option key={c} value={c}>{t(`category.${c}`)}</option>)}
          </select>
        </div>
        <Chips value={group} onChange={setGroup} mine={all.some((m) => m.continent === "mine")} />
        {sections.map((s) => (
          <section key={s.group} className="g-sec">
            <h2 className="g-head">{t(`group.${s.group}`)} <span>{s.count}</span></h2>
            {s.group === "mine" || s.group === "blank" || s.group === "fictional" ? (
              <div className="tiles wide-tiles">
                {s.countries.flatMap((c) => c.metas).map((m) => <Tile key={m.id} meta={m} current={m.id === current} onChosen={chosen} removable={s.group === "mine"} />)}
              </div>
            ) : (
              <div className="countries">
                {s.countries.map((c) => (
                  <div key={c.code} className="country">
                    <h3>{c.name} <span>{c.code}</span></h3>
                    <div className="tiles wide-tiles">
                      {c.metas.map((m) => <Tile key={m.id} meta={m} current={m.id === current} onChosen={chosen} />)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        ))}
        {list.length === 0 ? <p className="empty">{t("templates.none")}</p> : null}
      </div>
    </main>
  );
}
