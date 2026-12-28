/** Template tiles, shared by the editor's left column and the full-page browser. */

import { memo, useDeferredValue, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { chooseTemplate, go } from "../actions";
import { useT } from "../i18n";
import { CATEGORIES, FIDELITIES } from "../model/types";
import { useEditor } from "../state/editor";
import { useLibrary } from "../state/library";
import { confirmDialog, useUi } from "../state/ui";
import { builtIn, filterTemplates, GROUPS, groupTemplates, loadTemplate, personalMeta, thumbUrl, type Group, type TemplateMeta } from "../templates/library";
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

/** The picture made at build time. Personal templates, and built-in ones whose picture is missing, are drawn here. */
function TemplateThumb({ meta }: { meta: TemplateMeta }) {
  const [failed, setFailed] = useState(false);
  const ratio = meta.plate.width / meta.plate.height;
  if (meta.continent === "mine" || failed) {
    return <PlateThumb cacheKey={`t:${meta.id}`} ratio={ratio} load={async () => (await loadTemplate(meta, useLibrary.getState().templates)).design} />;
  }
  return (
    <span className="thumb" style={{ aspectRatio: ratio }}>
      {/* React sets attributes in this order. Safari starts loading at once when src comes before loading. */}
      <img loading="lazy" decoding="async" src={thumbUrl(meta.id)} alt="" draggable={false} onError={() => setFailed(true)} />
    </span>
  );
}

const Tile = memo(function Tile({ meta, current, onChosen, removable }: { meta: TemplateMeta; current: boolean; onChosen?: () => void; removable?: boolean }) {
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
        title={name}
        onClick={() => void chooseTemplate(meta).then((opened) => opened && onChosen?.())}
      >
        <span className="tile-plate">
          <TemplateThumb meta={meta} />
        </span>
        <span className="tile-name">{name}</span>
        <span className="tile-sub">{sizeLabel(meta.plate)}</span>
      </button>
      {removable ? <button type="button" className="tile-x" aria-label={`${t("action.delete")}: ${name}`} onClick={() => void remove()}>×</button> : null}
    </div>
  );
});

/** Lets the style sheet estimate how large a country is before it has been laid out. */
const extent = (n: number) => ({ "--n": Math.min(n, 3), "--rows": Math.ceil(n / 6), "--rows-m": Math.ceil(n / 2) }) as CSSProperties;

/** Divisible by every number of columns there can be, 1 to 6, so that a block ends with a full row. */
const BLOCK = 60;
const inBlocks = (list: TemplateMeta[]) => Array.from({ length: Math.ceil(list.length / BLOCK) }, (_, i) => list.slice(i * BLOCK, (i + 1) * BLOCK));
const blockExtent = (n: number) => ({ "--rows": Math.ceil(n / 2) }) as CSSProperties;

/** Left column on a computer, first tab on a phone. */
export function TemplateColumn() {
  const { t } = useT();
  const all = useTemplates();
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<Group | "all">("all");
  const current = useEditor((s) => s.history?.present.templateId);
  const search = useDeferredValue(query);
  const list = useMemo(() => filterTemplates(all, { query: search, group }), [all, search, group]);
  const blocks = useMemo(() => inBlocks(list), [list]);
  return (
    <div className="lbody">
      <input type="search" className="search" placeholder={t("templates.search")} aria-label={t("templates.search")} value={query} onChange={(e) => setQuery(e.target.value)} />
      <Chips value={group} onChange={setGroup} mine={all.some((m) => m.continent === "mine")} />
      <div className="tile-blocks">
        {blocks.map((metas, i) => (
          <div key={i} className="tiles tile-block" style={blockExtent(metas.length)}>
            {metas.map((m) => <Tile key={m.id} meta={m} current={m.id === current} />)}
          </div>
        ))}
      </div>
      {list.length === 0 ? <p className="empty">{t("templates.none")}</p> : null}
    </div>
  );
}

/** The tiles of a country. A large country gets blocks as well, so that reaching it does not lay out hundreds of tiles at once. */
function CountryTiles({ metas, tile }: { metas: TemplateMeta[]; tile(meta: TemplateMeta): ReactNode }) {
  if (metas.length <= BLOCK) return <div className="tiles wide-tiles">{metas.map(tile)}</div>;
  return (
    <div className="tile-blocks">
      {inBlocks(metas).map((block, i) => <div key={i} className="tiles wide-tiles tile-block" style={extent(block.length)}>{block.map(tile)}</div>)}
    </div>
  );
}

/** All flags arrive together, in one file that only this page loads. Until then their places are empty. */
function useFlags(): Record<string, string> {
  const [flags, setFlags] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    // Flags are decoration: without a connection their places stay empty.
    import("./flags").then((m) => live && setFlags(m.flags), () => {});
    return () => {
      live = false;
    };
  }, []);
  return flags;
}

function openChosen() {
  useUi.getState().setTab("text");
  go("design");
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
  // Typing stays quick: the list follows when there is time.
  const search = useDeferredValue(query);
  const list = useMemo(() => filterTemplates(all, { query: search, group, fidelity, category }), [all, search, group, fidelity, category]);
  const sections = useMemo(() => groupTemplates(list, language), [list, language]);
  const flags = useFlags();
  const usedCategories = useMemo(() => CATEGORIES.filter((c) => all.some((m) => m.category === c)), [all]);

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
                {s.countries.flatMap((c) => c.metas).map((m) => <Tile key={m.id} meta={m} current={m.id === current} onChosen={openChosen} removable={s.group === "mine"} />)}
              </div>
            ) : (
              <div className="countries">
                {s.countries.map((c) => (
                  <div key={c.code} className="country" style={extent(c.metas.length)}>
                    <h3><i className="flag" aria-hidden="true">{flags[c.code] ? <img src={flags[c.code]} alt="" draggable={false} /> : null}</i>{c.name} <span>{c.code}</span></h3>
                    <CountryTiles metas={c.metas} tile={(m) => <Tile key={m.id} meta={m} current={m.id === current} onChosen={openChosen} />} />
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
