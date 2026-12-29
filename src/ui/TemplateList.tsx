/** Template tiles, shared by the editor's left column and the full-page browser. */

import { memo, useDeferredValue, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { chooseTemplate, go } from "../actions";
import { useT } from "../i18n";
import { CATEGORIES, FIDELITIES } from "../model/types";
import { useEditor } from "../state/editor";
import { useLibrary } from "../state/library";
import { confirmDialog, useUi } from "../state/ui";
import { builtIn, EVERYWHERE, filterTemplates, GROUPS, groupTemplates, hasCollections, loadTemplate, NATIONAL, personalMeta, placeMenus, thumbUrl, type Group, type Place, type PlaceEntry, type TemplateFilter, type TemplateMeta } from "../templates/library";
import { sizeLabel } from "./labels";
import { Menu } from "./Menu";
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

/** The filtered list with the menus that belong to it. Both views share the place, not the search. */
function usePlaces(all: TemplateMeta[], filter: TemplateFilter) {
  const { language } = useT();
  const wanted = useUi((s) => s.place);
  const { query, fidelity, category } = filter;
  const found = useMemo(() => filterTemplates(all, { query, fidelity, category }), [all, query, fidelity, category]);
  const menus = useMemo(() => placeMenus(all, found, wanted, language), [all, found, wanted, language]);
  const list = useMemo(() => filterTemplates(found, menus.place), [found, menus]);
  return { ...menus, found, list };
}

/** Continent as chips, then a menu of its countries, then one of the country's subdivisions. */
function PlaceFilter({ all, place, countries, subdivisions }: { all: TemplateMeta[]; place: Place; countries: PlaceEntry[]; subdivisions: PlaceEntry[] }) {
  const { t } = useT();
  const { setPlace } = useUi.getState();
  const { group } = place;
  const collections = hasCollections(group);
  const flags = useFlags(countries.length > 0 && !collections);
  const sum = (list: PlaceEntry[]) => list.reduce((n, e) => n + e.count, 0);
  const isNational = (code: string) => code === NATIONAL;
  return (
    <>
      <Chips value={group} onChange={(g) => g !== group && setPlace({ ...EVERYWHERE, group: g })} mine={all.some((m) => m.continent === "mine")} />
      {countries.length > 0 ? (
        <div className="menus">
          <Menu
            key={group}
            testId="country-menu"
            className="sheet"
            label={t(collections ? "templates.collection" : "templates.country")}
            value={place.country}
            options={[
              { value: "all", label: t(collections ? "templates.allCollections" : "templates.allCountries"), count: sum(countries) },
              ...countries.map((c) => ({ value: c.code, label: c.name, count: c.count, search: c.search, icon: collections ? undefined : <Flag url={flags[c.code]} /> })),
            ]}
            onChange={(country) => setPlace({ group, country, subdivision: "all" })}
          />
          {subdivisions.length > 0 ? (
            <Menu
              key={place.country}
              testId="subdivision-menu"
              className="sheet"
              label={t(collections ? "templates.place" : "templates.subdivision")}
              value={place.subdivision}
              options={[
                { value: "all", label: t(collections ? "templates.allPlaces" : "templates.allSubdivisions"), count: sum(subdivisions) },
                ...subdivisions.map((s) => ({ value: s.code, label: isNational(s.code) ? t("templates.national") : s.name, count: s.count, search: s.search })),
              ]}
              onChange={(subdivision) => setPlace({ ...place, subdivision })}
            />
          ) : null}
        </div>
      ) : null}
    </>
  );
}

/** Says that nothing matches. When only the chosen place is to blame, it offers to look everywhere. */
function NoTemplates({ all, query, place, countries, subdivisions, onSearchAll }: { all: TemplateMeta[]; query: string; place: Place; countries: PlaceEntry[]; subdivisions: PlaceEntry[]; onSearchAll?: () => void }) {
  const { t } = useT();
  const elsewhere = useMemo(() => (place.group === "all" ? 0 : filterTemplates(all, { query }).length), [all, query, place]);
  if (place.group === "all" || elsewhere === 0) return <p className="empty">{t("templates.none")}</p>;
  const country = countries.find((c) => c.code === place.country)?.name ?? t(`group.${place.group}`);
  const name = place.subdivision === "all" ? country : place.subdivision === NATIONAL ? `${country} · ${t("templates.national")}` : (subdivisions.find((s) => s.code === place.subdivision)?.name ?? country);
  return (
    <div className="empty">
      <p>{t("templates.noneHere", { place: name })}</p>
      <button
        type="button"
        className="ghost"
        onClick={() => {
          useUi.getState().setPlace(EVERYWHERE);
          onSearchAll?.();
        }}
      >
        {t("templates.searchAll", { n: elsewhere })}
      </button>
    </div>
  );
}

const Flag = ({ url }: { url: string | undefined }) => <i className="flag" aria-hidden="true">{url ? <img src={url} alt="" draggable={false} /> : null}</i>;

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

export const Tile = memo(function Tile({ meta, current, onChosen, removable }: { meta: TemplateMeta; current: boolean; onChosen?: () => void; removable?: boolean }) {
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
  const current = useEditor((s) => s.history?.present.templateId);
  const search = useDeferredValue(query);
  const { list, place, countries, subdivisions } = usePlaces(all, { query: search });
  const blocks = useMemo(() => inBlocks(list), [list]);
  return (
    <div className="lbody">
      <input type="search" className="search" autoCorrect="off" placeholder={t("templates.search")} aria-label={t("templates.search")} value={query} onChange={(e) => setQuery(e.target.value)} />
      <PlaceFilter all={all} place={place} countries={countries} subdivisions={subdivisions} />
      <div className="tile-blocks">
        {blocks.map((metas, i) => (
          <div key={i} className="tiles tile-block" style={blockExtent(metas.length)}>
            {metas.map((m) => <Tile key={m.id} meta={m} current={m.id === current} />)}
          </div>
        ))}
      </div>
      {list.length === 0 ? <NoTemplates all={all} query={search} place={place} countries={countries} subdivisions={subdivisions} /> : null}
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

let loadedFlags: Record<string, string> = {};

/** All flags arrive together, in one file that is fetched when flags are first wanted. Until then their places are empty. */
function useFlags(wanted: boolean): Record<string, string> {
  const [flags, setFlags] = useState(loadedFlags);
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    // Flags are decoration: without a connection their places stay empty.
    import("./flags").then((m) => {
      loadedFlags = m.flags;
      if (live) setFlags(m.flags);
    }, () => {});
    return () => {
      live = false;
    };
  }, [wanted]);
  return flags;
}

/** Where a tile outside the editor leads. */
export function openChosen() {
  useUi.getState().setTab("text");
  go("design");
}

/** Full-page browser: continent, then country, then subdivision. */
export function TemplatesView() {
  const { t, language } = useT();
  const all = useTemplates();
  const [query, setQuery] = useState("");
  const [fidelity, setFidelity] = useState("all");
  const [category, setCategory] = useState("all");
  const current = useEditor((s) => s.history?.present.templateId);
  // Typing stays quick: the list follows when there is time.
  const search = useDeferredValue(query);
  const { list, place, countries, subdivisions } = usePlaces(all, { query: search, fidelity, category });
  const sections = useMemo(() => groupTemplates(list, language), [list, language]);
  const flags = useFlags(true);
  const usedCategories = useMemo(() => CATEGORIES.filter((c) => all.some((m) => m.category === c)), [all]);

  return (
    <main className="page" data-testid="templates-view">
      <div className="page-in">
        <header className="page-head">
          <h1>{t("templates.title")}</h1>
          <span className="count">{t("templates.count", { n: list.length })}</span>
        </header>
        <div className="filters">
          <input type="search" className="search" autoCorrect="off" placeholder={t("templates.search")} aria-label={t("templates.search")} value={query} onChange={(e) => setQuery(e.target.value)} />
          <select aria-label={t("templates.fidelity")} value={fidelity} onChange={(e) => setFidelity(e.target.value)}>
            <option value="all">{t("fidelity.all")}</option>
            {FIDELITIES.map((f) => <option key={f} value={f}>{t(`fidelity.${f}`)}</option>)}
          </select>
          <select aria-label={t("templates.category")} value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="all">{t("category.all")}</option>
            {usedCategories.map((c) => <option key={c} value={c}>{t(`category.${c}`)}</option>)}
          </select>
        </div>
        <PlaceFilter all={all} place={place} countries={countries} subdivisions={subdivisions} />
        {sections.map((s) => (
          <section key={s.group} className="g-sec">
            <h2 className="g-head">{t(`group.${s.group}`)} <span>{s.count}</span></h2>
            {s.group === "mine" ? (
              <div className="tiles wide-tiles">
                {s.countries.flatMap((c) => c.metas).map((m) => <Tile key={m.id} meta={m} current={m.id === current} onChosen={openChosen} removable />)}
              </div>
            ) : (
              <div className="countries">
                {s.countries.map((c) => (
                  <div key={c.code} className="country" data-country={c.code} style={extent(c.metas.length)}>
                    <h3>{hasCollections(s.group) ? c.name : <><Flag url={flags[c.code]} />{c.name} <span>{c.code}</span></>}</h3>
                    <CountryTiles metas={c.metas} tile={(m) => <Tile key={m.id} meta={m} current={m.id === current} onChosen={openChosen} />} />
                  </div>
                ))}
              </div>
            )}
          </section>
        ))}
        {list.length === 0 ? (
          <NoTemplates
            all={all}
            query={search}
            place={place}
            countries={countries}
            subdivisions={subdivisions}
            onSearchAll={() => {
              setFidelity("all");
              setCategory("all");
            }}
          />
        ) : null}
      </div>
    </main>
  );
}
