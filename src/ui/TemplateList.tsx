/** The template list beside the editor, and the pictures and flags it shares with the Templates page. */

import { memo, useDeferredValue, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { chooseTemplate, go, newFromDesign } from "../actions";
import { useT } from "../i18n";
import type { Design, Plate } from "../model/types";
import { useEditor } from "../state/editor";
import { useLibrary } from "../state/library";
import { useUi } from "../state/ui";
import { ERAS } from "../templates/subdivisions";
import { builtIn, EVERYWHERE, filterDesigns, filterTemplates, GROUPS, hasCollections, loadTemplate, NATIONAL, placeMenus, thumbUrl, type Place, type PlaceEntry, type TemplateFilter, type TemplateMeta } from "../templates/library";
import { sizeLabel } from "./labels";
import { Menu } from "./Menu";
import { PlateThumb } from "./rendered";

function Chips({ value, onChange }: { value: Place["group"]; onChange(group: Place["group"]): void }) {
  const { t } = useT();
  const mine = useLibrary((s) => s.designs.length > 0);
  const groups: Place["group"][] = ["all", ...(mine ? (["mine"] as const) : []), ...GROUPS];
  return (
    <div className="chips">
      {groups.map((g) => (
        <button type="button" key={g} className={g === value ? "chip on" : "chip"} aria-pressed={g === value} onClick={() => onChange(g)}>{t(`group.${g}`)}</button>
      ))}
    </div>
  );
}

const MINE: Place = { ...EVERYWHERE, group: "mine" };

/**
 * The filtered list with the menus that belong to it, and the plates of the collection that go
 * before it. These have a place of their own. Elsewhere only a search finds them: the list of
 * templates would move with every save. The Templates page shares the place, not the search.
 */
function usePlaces(query: string) {
  const { language } = useT();
  const wanted = useUi((s) => s.place);
  const designs = useLibrary((s) => s.designs);
  const inMine = wanted.group === "mine" && designs.length > 0;
  const found = useMemo(() => filterTemplates(builtIn, { query }), [query]);
  const menus = useMemo(() => placeMenus(builtIn, found, wanted, language), [found, wanted, language]);
  const templates = useMemo(() => filterTemplates(found, menus.place as TemplateFilter), [found, menus]);
  const searching = query.trim() !== "" && menus.place.group === "all";
  const plates = useMemo(() => (inMine || searching ? filterDesigns(designs, query) : []), [designs, query, inMine, searching]);
  return inMine ? { ...menus, place: MINE, list: [], plates } : { ...menus, list: templates, plates };
}

/** Continent as chips, then a menu of its countries, then one of the country's subdivisions. */
function PlaceFilter({ place, countries, subdivisions }: { place: Place; countries: PlaceEntry[]; subdivisions: PlaceEntry[] }) {
  const { t } = useT();
  const { setPlace } = useUi.getState();
  const { group } = place;
  const collections = hasCollections(group);
  const eras = Object.hasOwn(ERAS, place.country);
  const flags = useFlags(countries.length > 0 && !collections);
  const sum = (list: PlaceEntry[]) => list.reduce((n, e) => n + e.count, 0);
  const isNational = (code: string) => code === NATIONAL;
  return (
    <>
      <Chips value={group} onChange={(g) => g !== group && setPlace({ ...EVERYWHERE, group: g })} />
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
              label={t(eras ? "templates.era" : collections ? "templates.place" : "templates.subdivision")}
              value={place.subdivision}
              options={[
                { value: "all", label: t(eras ? "templates.allEras" : collections ? "templates.allPlaces" : "templates.allSubdivisions"), count: sum(subdivisions) },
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
function NoTemplates({ query, place, countries, subdivisions }: { query: string; place: Place; countries: PlaceEntry[]; subdivisions: PlaceEntry[] }) {
  const { t } = useT();
  const designs = useLibrary((s) => s.designs);
  const elsewhere = useMemo(() => (place.group === "all" ? 0 : filterTemplates(builtIn, { query }).length + filterDesigns(designs, query).length), [designs, query, place]);
  if (place.group === "all" || elsewhere === 0) return <p className="empty">{t("templates.none")}</p>;
  const country = countries.find((c) => c.code === place.country)?.name ?? t(`group.${place.group}`);
  const name = place.subdivision === "all" ? country : place.subdivision === NATIONAL ? `${country} · ${t("templates.national")}` : (subdivisions.find((s) => s.code === place.subdivision)?.name ?? country);
  return (
    <div className="empty">
      <p>{t("templates.noneHere", { place: name })}</p>
      <button type="button" className="ghost" onClick={() => useUi.getState().setPlace(EVERYWHERE)}>{t("templates.searchAll", { n: elsewhere })}</button>
    </div>
  );
}

export const Flag = ({ url }: { url: string | undefined }) => <i className="flag" aria-hidden="true">{url ? <img src={url} alt="" draggable={false} /> : null}</i>;

/** The picture made at build time. Where it is missing, the plate is drawn here. */
export function TemplateThumb({ meta }: { meta: TemplateMeta }) {
  const [failed, setFailed] = useState(false);
  const ratio = meta.plate.width / meta.plate.height;
  if (failed) return <PlateThumb cacheKey={`t:${meta.id}`} ratio={ratio} load={async () => (await loadTemplate(meta)).design} />;
  return (
    <span className="thumb" style={{ aspectRatio: ratio }}>
      {/* React sets attributes in this order. Safari starts loading at once when src comes before loading. */}
      <img loading="lazy" decoding="async" src={thumbUrl(meta.id)} alt="" draggable={false} onError={() => setFailed(true)} />
    </span>
  );
}

function Tile({ name, label, size, picture, testId, current, onClick }: { name: string; label: string; size: Plate; picture: ReactNode; testId: string; current?: boolean; onClick(): void }) {
  return (
    <div className="tile-wrap">
      <button type="button" className={current ? "tile on" : "tile"} data-testid={testId} aria-label={label} title={name} onClick={onClick}>
        <span className="tile-plate">{picture}</span>
        <span className="tile-name">{name}</span>
        <span className="tile-sub">{sizeLabel(size)}</span>
      </button>
    </div>
  );
}

const TemplateTile = memo(function TemplateTile({ meta, current }: { meta: TemplateMeta; current: boolean }) {
  const { t, language } = useT();
  const name = meta.names[language];
  return <Tile name={name} label={t("templates.use", { name })} size={meta.plate} picture={<TemplateThumb meta={meta} />} testId={`template-${meta.id}`} current={current} onClick={() => void chooseTemplate(meta)} />;
});

/** The picture of a plate of the collection. */
export function DesignThumb({ design }: { design: Design }) {
  return <PlateThumb cacheKey={`d:${design.id}:${design.updatedAt}`} ratio={design.plate.width / design.plate.height} load={() => Promise.resolve(design)} />;
}

/** A plate of the collection, used like a template. */
const DesignTile = memo(function DesignTile({ design }: { design: Design }) {
  const { t } = useT();
  const { name } = design;
  return <Tile name={name} label={`${t("saved.newFrom")}: ${name}`} size={design.plate} picture={<DesignThumb design={design} />} testId={`mine-${design.id}`} onClick={() => void newFromDesign(design)} />;
});

/** Divisible by every number of columns this list can have, so that a block ends with a full row. */
export const BLOCK = 60;
export const inBlocks = <T,>(list: T[], size = BLOCK) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
const blockExtent = (n: number) => ({ "--rows": Math.ceil(n / 2) }) as CSSProperties;

/** Left column on a computer, first tab on a phone. */
export function TemplateColumn() {
  const { t } = useT();
  const [query, setQuery] = useState("");
  const current = useEditor((s) => s.history?.present.templateId);
  const search = useDeferredValue(query);
  const { list, plates, place, countries, subdivisions } = usePlaces(search);
  const plateBlocks = useMemo(() => inBlocks(plates), [plates]);
  const blocks = useMemo(() => inBlocks(list), [list]);
  return (
    <div className="lbody">
      <input type="search" className="search" autoCorrect="off" placeholder={t("templates.search")} aria-label={t("templates.search")} value={query} onChange={(e) => setQuery(e.target.value)} />
      <PlaceFilter place={place} countries={countries} subdivisions={subdivisions} />
      <div className="tile-blocks">
        {plateBlocks.map((designs, i) => (
          <div key={`mine-${i}`} className="tiles tile-block" style={blockExtent(designs.length)}>
            {designs.map((d) => <DesignTile key={d.id} design={d} />)}
          </div>
        ))}
        {blocks.map((metas, i) => (
          <div key={i} className="tiles tile-block" style={blockExtent(metas.length)}>
            {metas.map((m) => <TemplateTile key={m.id} meta={m} current={m.id === current} />)}
          </div>
        ))}
      </div>
      {list.length + plates.length === 0 ? <NoTemplates query={search} place={place} countries={countries} subdivisions={subdivisions} /> : null}
    </div>
  );
}

let loadedFlags: Record<string, string> = {};

/** All flags arrive together, in one file that is fetched when flags are first wanted. Until then their places are empty. */
export function useFlags(wanted: boolean): Record<string, string> {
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
