/** The template list beside the editor, and the pictures and flags it shares with the Templates page. */

import { memo, useDeferredValue, useEffect, useMemo, useState, type ReactNode } from "react";
import { chooseTemplate, go, newFromDesign } from "../actions";
import { useT } from "../i18n";
import type { Design, Plate } from "../model/types";
import { isPlateOpaque } from "../render/render";
import { useEditor } from "../state/editor";
import { useLibrary } from "../state/library";
import { useUi } from "../state/ui";
import { BLANK_GROUPS, ERAS } from "../templates/subdivisions";
import { EVERYWHERE, filterDesigns, filterTemplates, GROUPS, hasCollections, loadTemplate, NATIONAL, placeMenus, thumbUrl, type Place, type PlaceEntry, type TemplateFilter, type TemplateMeta } from "../templates/library";
import { Blocks, inBlocks, type Block } from "./Blocks";
import { sizeLabel } from "./labels";
import { Menu } from "./Menu";
import { PlateThumb, thumbBox } from "./rendered";
import { useBuiltIn } from "./useTemplate";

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

const NO_TEMPLATES: TemplateMeta[] = [];
const MINE: Place = { ...EVERYWHERE, group: "mine" };

/**
 * The filtered list with the menus that belong to it, and the plates of the collection that go
 * before it. These have a place of their own. Elsewhere only a search finds them: the list of
 * templates would move with every save. The Templates page shares the place, not the search.
 */
function usePlaces(builtIn: TemplateMeta[], query: string) {
  const { language } = useT();
  const wanted = useUi((s) => s.place);
  const designs = useLibrary((s) => s.designs);
  const inMine = wanted.group === "mine" && designs.length > 0;
  const found = useMemo(() => filterTemplates(builtIn, { query }), [builtIn, query]);
  const menus = useMemo(() => placeMenus(builtIn, found, wanted, language), [builtIn, found, wanted, language]);
  const templates = useMemo(() => filterTemplates(found, menus.place as TemplateFilter), [found, menus]);
  const searching = query.trim() !== "" && menus.place.group === "all";
  const plates = useMemo(() => (inMine || searching ? filterDesigns(designs, query) : []), [designs, query, inMine, searching]);
  return inMine ? { ...menus, place: MINE, list: [], plates } : { ...menus, list: templates, plates };
}

const ALL_OF = { era: "templates.allEras", blankGroup: "templates.allBlankGroups", place: "templates.allPlaces", subdivision: "templates.allSubdivisions" } as const;

/** Continent as chips, then a menu of its countries, then one of the country's subdivisions. */
function PlaceFilter({ place, countries, subdivisions }: { place: Place; countries: PlaceEntry[]; subdivisions: PlaceEntry[] }) {
  const { t } = useT();
  const { setPlace } = useUi.getState();
  const { group } = place;
  const collections = hasCollections(group);
  const division = Object.hasOwn(ERAS, place.country) ? "era" : Object.hasOwn(BLANK_GROUPS, place.country) ? "blankGroup" : collections ? "place" : "subdivision";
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
              label={t(`templates.${division}`)}
              value={place.subdivision}
              options={[
                { value: "all", label: t(ALL_OF[division]), count: sum(subdivisions) },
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
function NoTemplates({ builtIn, query, place, countries, subdivisions }: { builtIn: TemplateMeta[]; query: string; place: Place; countries: PlaceEntry[]; subdivisions: PlaceEntry[] }) {
  const { t } = useT();
  const designs = useLibrary((s) => s.designs);
  const elsewhere = useMemo(() => (place.group === "all" ? 0 : filterTemplates(builtIn, { query }).length + filterDesigns(designs, query).length), [builtIn, designs, query, place]);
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
  const clear = meta.clear === true;
  if (failed) return <PlateThumb cacheKey={`t:${meta.id}`} plate={meta.plate} clear={clear} load={async () => (await loadTemplate(meta)).design} />;
  return (
    <span {...thumbBox(meta.plate, clear)}>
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
  return <PlateThumb cacheKey={`d:${design.id}:${design.updatedAt}`} plate={design.plate} clear={!isPlateOpaque(design)} load={() => Promise.resolve(design)} />;
}

/** A plate of the collection, used like a template. */
const DesignTile = memo(function DesignTile({ design }: { design: Design }) {
  const { t } = useT();
  const { name } = design;
  return <Tile name={name} label={`${t("saved.newFrom")}: ${name}`} size={design.plate} picture={<DesignThumb design={design} />} testId={`mine-${design.id}`} onClick={() => void newFromDesign(design)} />;
});

/** Left column on a computer, first tab on a phone. */
export function TemplateColumn() {
  const { t } = useT();
  const [query, setQuery] = useState("");
  const current = useEditor((s) => s.history?.present.templateId);
  const search = useDeferredValue(query);
  const library = useBuiltIn();
  const builtIn = library?.list ?? NO_TEMPLATES;
  const { list, plates, place, countries, subdivisions } = usePlaces(builtIn, search);
  const blocks = useMemo<Block[]>(() => [
    ...inBlocks(plates).map((designs, i) => ({ key: `mine-${i}`, size: designs.length, tiles: () => designs.map((d) => <DesignTile key={d.id} design={d} />) })),
    ...inBlocks(list).map((metas, i) => ({ key: String(i), size: metas.length, tiles: () => metas.map((m) => <TemplateTile key={m.id} meta={m} current={m.id === current} />) })),
  ], [plates, list, current]);
  return (
    <div className="lbody">
      <input type="search" className="search" autoCorrect="off" placeholder={t("templates.search")} aria-label={t("templates.search")} value={query} onChange={(e) => setQuery(e.target.value)} />
      <PlaceFilter place={place} countries={countries} subdivisions={subdivisions} />
      <Blocks blocks={blocks} />
      {list.length + plates.length > 0 ? null : library ? <NoTemplates builtIn={builtIn} query={search} place={place} countries={countries} subdivisions={subdivisions} /> : <p className="empty">{t("app.loading")}</p>}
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
