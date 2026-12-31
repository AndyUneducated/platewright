/** The Templates page: the catalogue on the left, or in a sheet on a phone, and the plates of the chosen node as shelves. */

import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useT } from "../i18n";
import { shorten } from "../model/names";
import { CATEGORIES, FIDELITIES, type Design } from "../model/types";
import { useEditor } from "../state/editor";
import { useLibrary } from "../state/library";
import { useUi } from "../state/ui";
import { buildCatalogue, captionOf, flatten, longestSet, MINE_NODE, nodeAt, pathOf, placeOf, resultShelves, shelvesOf, showsPairs, showsSets, trail, type CatalogueNode, type Shelf } from "../templates/catalogue";
import { filterDesigns, filterTemplates, type Library, type TemplateMeta } from "../templates/library";
import { useGrid } from "./grid";
import { Chevron } from "./Menu";
import { usePhoneLayout } from "./phone";
import { replaceHash, templatesUrl } from "./route";
import { DesignCell, EmptyCell, NodeLink, plates, ShelfView, TemplateCell } from "./Shelf";
import { scrollHeld } from "./still";
import { Flag, useFlags } from "./TemplateList";
import { Tree, useLabel } from "./Tree";
import { useBuiltIn } from "./useTemplate";

/** Stands for the results of a search where the address of a node is asked for. */
const RESULTS = "?";
const NONE: string[] = [];
const NO_DESIGNS: Design[] = [];
const NO_TEMPLATES: TemplateMeta[] = [];

/** The tree with its nodes by address. Mine is there when the collection is not empty. */
function useCatalogue(builtIn: TemplateMeta[]) {
  const { language } = useT();
  const mine = useLibrary((s) => s.designs.length > 0);
  return useMemo(() => {
    const places = buildCatalogue(builtIn, language);
    const nodes = mine ? [MINE_NODE, ...places] : places;
    return { places, nodes, byPath: new Map(flatten(nodes).map((n) => [n.path, n])) };
  }, [builtIn, language, mine]);
}

/**
 * The node of the address. Without one: the node that was shown last, the place chosen in the
 * editor's list, the country of the open plate, or the blank plates. Undefined until that plate,
 * the index and the collection are there.
 */
function useNode(path: string, library: Library | null, byPath: ReadonlyMap<string, CatalogueNode>): CatalogueNode | undefined {
  const started = useUi((s) => s.started);
  const place = useUi((s) => s.place);
  const last = useUi((s) => s.catalogue.node);
  const open = useEditor((s) => s.history?.present.templateId);
  const found = nodeAt(byPath, path) ?? (path ? undefined : (nodeAt(byPath, last ?? "") ?? nodeAt(byPath, pathOf(place))));
  if (found || !started || !library) return found;
  const meta = open === undefined ? undefined : library.byId.get(open);
  return (meta && byPath.get(`${meta.continent}/${meta.country.toLowerCase()}`)) ?? byPath.get("blank");
}

export function TemplatesPage({ path }: { path: string }) {
  const { t, language } = useT();
  const labelOf = useLabel();
  const phone = usePhoneLayout();
  const library = useBuiltIn();
  const builtIn = library?.list ?? NO_TEMPLATES;
  const { places, nodes, byPath } = useCatalogue(builtIn);
  const node = useNode(path, library, byPath);
  const { shelves: openShelves, setsBy } = useUi((s) => s.catalogue);
  const { setCatalogue, setPlace } = useUi.getState();
  const [query, setQuery] = useState("");
  const [fidelity, setFidelity] = useState("all");
  const [category, setCategory] = useState("all");
  /** Whether a search stays within the node. It looks everywhere until one is chosen. */
  const [within, setWithin] = useState(false);
  // Typing stays quick: the page follows when there is time.
  const search = useDeferredValue(query.trim());
  const searching = search !== "";
  const inMine = node?.kind === "mine";
  const filtered = fidelity !== "all" || category !== "all";
  const narrowed = searching || filtered;

  const designs = useLibrary((s) => s.designs);
  const current = useEditor((s) => s.history?.present.templateId);
  const found = useMemo(() => filterTemplates(builtIn, { query: search, fidelity, category }), [builtIn, search, fidelity, category]);
  const foundSet = useMemo(() => new Set(found), [found]);
  const foundDesigns = useMemo(() => filterDesigns(designs, search), [designs, search]);
  const countOf = useCallback(
    (n: CatalogueNode) => (n.kind === "mine" ? foundDesigns.length : narrowed ? n.metas.filter((m) => foundSet.has(m)).length : n.metas.length),
    [foundDesigns, foundSet, narrowed],
  );

  /** What is on the page: a node, or the results of a search in a node or everywhere. */
  const scope = searching && !within ? undefined : node;
  const key = searching ? RESULTS : (node?.path ?? "");
  const shelves = useMemo<Shelf[]>(() => {
    if (scope?.kind === "mine" || (!searching && !scope)) return [];
    const metas = scope ? (narrowed ? scope.metas.filter((m) => foundSet.has(m)) : scope.metas) : found;
    if (searching) return resultShelves(places, metas, language);
    return scope ? shelvesOf(scope, metas, { language, setsBy }) : [];
  }, [scope, searching, narrowed, found, foundSet, places, language, setsBy]);
  // The plates of the collection have neither accuracy nor class, so a search with one of these does not find them.
  const mine = scope?.kind === "mine" || (searching && !scope && !filtered) ? foundDesigns : NO_DESIGNS;
  const total = shelves.reduce((n, s) => n + s.count, 0) + mine.length;
  const elsewhere = found.length + (filtered ? 0 : foundDesigns.length);
  const ids = useMemo(() => [...(mine.length > 0 ? ["mine"] : []), ...shelves.map((s) => s.id)], [mine.length, shelves]);

  // The address names the node, and the node is remembered for the next visit.
  useEffect(() => {
    if (!node) return;
    if (node.path !== path) replaceHash(templatesUrl(node.path));
    const { catalogue } = useUi.getState();
    // The branches down to the node are open, and the node itself if it is one.
    const closed = trail(node).filter((n) => n.children.length > 0 && !catalogue.branches.includes(n.path)).map((n) => n.path);
    if (catalogue.node !== node.path || closed.length > 0) setCatalogue({ node: node.path, branches: [...catalogue.branches, ...closed] });
  }, [node, path, setCatalogue]);

  // A node that is chosen begins at its top. One that Back or a visit to the editor leads to is where it was left.
  const page = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const ruler = useRef<HTMLDivElement>(null);
  const byFormat = !searching && scope !== undefined && showsSets(scope) && setsBy === "format";
  const grid = useGrid(ruler, useMemo(() => (byFormat ? longestSet(scope.metas) : 0), [byFormat, scope]), useMemo(() => !searching && showsPairs(shelves), [searching, shelves]));
  const chosen = useRef(false);
  const ready = grid !== null && node !== undefined;
  useLayoutEffect(() => {
    if (!page.current || !ready) return;
    const { scroll } = useUi.getState().catalogue;
    scrollHeld(page.current, chosen.current || key === RESULTS ? 0 : (scroll[key] ?? 0));
    // What was pressed may have gone with the old page.
    if (chosen.current && document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
    chosen.current = false;
  }, [key, ready, search, scope]);

  const choose = useCallback((to: string) => {
    const next = byPath.get(to);
    if (!next) return;
    setPlace(placeOf(next));
    const { branches } = useUi.getState().catalogue;
    setCatalogue({ node: to, ...(next.children.length > 0 && !branches.includes(to) ? { branches: [...branches, to] } : {}) });
    setWithin(true);
    if (location.hash === templatesUrl(to)) return;
    chosen.current = true;
    location.hash = templatesUrl(to);
  }, [byPath, setCatalogue, setPlace]);

  const open = openShelves[key] ?? NONE;
  const setOpen = useCallback((list: string[]) => setCatalogue({ shelves: { ...useUi.getState().catalogue.shelves, [key]: list } }), [key, setCatalogue]);
  const toggle = useCallback((id: string) => {
    const now = useUi.getState().catalogue.shelves[key] ?? NONE;
    setOpen(now.includes(id) ? now.filter((x) => x !== id) : [...now, id]);
  }, [key, setOpen]);
  const type = (text: string) => {
    // A new search looks everywhere, with all shelves closed.
    if (query.trim() === "") {
      setWithin(false);
      setCatalogue({ shelves: { ...useUi.getState().catalogue.shelves, [RESULTS]: NONE } });
    }
    setQuery(text);
  };
  const clearFilters = () => {
    setFidelity("all");
    setCategory("all");
  };

  const flags = useFlags(true);
  const usedCategories = useMemo(() => CATEGORIES.filter((c) => builtIn.some((m) => m.category === c)), [builtIn]);
  const [showFilters, setShowFilters] = useState(false);
  const active = [fidelity, category].filter((v) => v !== "all").length;
  const groups = ids.length > 1 ? t(byFormat ? "shelf.sets" : "shelf.groups", { n: ids.length }) : undefined;
  const full = grid ? grid.columns * grid.rows : 0;
  const expandable = shelves.some((s) => s.cells.length > full) || mine.length > full;
  const tree = <Tree nodes={nodes} selected={scope} countOf={countOf} onSelect={(n) => choose(n.path)} />;

  return (
    <main className="catalogue" data-testid="templates-view">
      {phone ? <PathBar node={node} nodes={nodes} countOf={countOf} selected={scope} onGo={choose} /> : (
        <aside className="tree-scroll" aria-label={t("catalogue.title")}>
          <p className="tree-title" aria-hidden="true">{t("catalogue.title")}</p>
          {tree}
        </aside>
      )}
      <div ref={page} className="page" onScroll={(e) => key !== RESULTS && ready && (useUi.getState().catalogue.scroll[key] = e.currentTarget.scrollTop)}>
        <div className="page-in">
          {phone || searching || !node ? null : (
            <nav className="crumbs" aria-label={t("catalogue.path")}>
              <ol>
                {trail(node).map((n) => (
                  <li key={n.path}>{n === node ? <span aria-current="page">{labelOf(n.label)}</span> : <NodeLink path={n.path} onGo={choose}>{labelOf(n.label)}</NodeLink>}</li>
                ))}
              </ol>
            </nav>
          )}
          <header className="page-head">
            <h1 ref={heading} tabIndex={-1}>{searching ? t("catalogue.results", { query: shorten(search) }) : node ? labelOf(node.label) : t("templates.title")}</h1>
            {node || searching ? <span className="count">{plates(t, total)}{groups ? ` · ${groups}` : ""}</span> : null}
            {node && showsSets(node) && !searching ? (
              <div className="seg" role="group" aria-label={t("sets.by")}>
                {(["format", "place"] as const).map((by) => (
                  <button type="button" key={by} className={by === setsBy ? "on" : ""} aria-pressed={by === setsBy} onClick={() => setCatalogue({ setsBy: by })}>{t(by === "format" ? "sets.byFormat" : "sets.byPlace")}</button>
                ))}
              </div>
            ) : null}
            <div className="sp" />
            <div className="all">
              <button type="button" className="ghost" disabled={!expandable} onClick={() => setOpen(ids)}>{t("shelf.expandAll")}</button>
              <button type="button" className="ghost" disabled={!expandable} onClick={() => setOpen(NONE)}>{t("shelf.collapseAll")}</button>
            </div>
          </header>
          <div className="filters">
            <input type="search" className="search" autoCorrect="off" placeholder={t("templates.search")} aria-label={t("templates.search")} value={query} onChange={(e) => type(e.target.value)} />
            {phone ? (
              <button type="button" className="ghost" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>{t("catalogue.filters")}{active > 0 ? ` · ${active}` : ""}</button>
            ) : null}
            {!phone || showFilters ? (
              <>
                <select aria-label={t("templates.fidelity")} disabled={inMine} value={fidelity} onChange={(e) => setFidelity(e.target.value)}>
                  <option value="all">{t("fidelity.all")}</option>
                  {FIDELITIES.map((f) => <option key={f} value={f}>{t(`fidelity.${f}`)}</option>)}
                </select>
                <select aria-label={t("templates.category")} disabled={inMine} value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="all">{t("category.all")}</option>
                  {usedCategories.map((c) => <option key={c} value={c}>{t(`category.${c}`)}</option>)}
                </select>
              </>
            ) : null}
          </div>
          <div className="shelves" style={grid ? ({ "--columns": grid.columns, ...(grid.narrow ? { "--gap-x": `${grid.narrow.gap}px`, "--plate-h": `${grid.narrow.plate}px` } : {}) } as CSSProperties) : undefined}>
            <div ref={ruler} className="ruler" aria-hidden="true" />
            {grid && mine.length > 0 ? (
              <ShelfView
                id="mine"
                title={t(searching ? "group.mine" : "shelf.all")}
                path={searching ? "mine" : undefined}
                count={mine.length}
                size={mine.length}
                cells={(from, to) => mine.slice(from, to).map((d) => <DesignCell key={d.id} design={d} />)}
                grid={grid}
                open={open.includes("mine")}
                onToggle={toggle}
                onGo={choose}
              />
            ) : null}
            {grid ? shelves.map((s) => (
              <ShelfView
                key={s.id}
                id={s.id}
                title={labelOf(s.title)}
                path={s.path}
                flag={s.flag ? <Flag url={flags[s.flag]} /> : undefined}
                note={s.flag}
                count={s.count}
                size={s.cells.length}
                cells={(from, to) => s.cells.slice(from, to).map((c, i) => (c.meta ? <TemplateCell key={c.meta.id} meta={c.meta} caption={captionOf(c, labelOf)} current={c.meta.id === current} /> : <EmptyCell key={`gap-${from + i}`} caption={c.caption} />))}
                grid={grid}
                open={open.includes(s.id)}
                onToggle={toggle}
                onGo={choose}
              />
            )) : null}
          </div>
          {!library || (!node && !searching) ? <p className="empty">{t("app.loading")}</p> : total === 0 ? (
            <Nothing place={scope && elsewhere > 0 ? labelOf(scope.label) : undefined} elsewhere={searching ? elsewhere : 0} filtered={filtered && !inMine} onSearchAll={() => setWithin(false)} onClear={clearFilters} />
          ) : null}
        </div>
      </div>
    </main>
  );
}

/** Says that nothing matches, and offers what would help: to look everywhere, or without the filters. */
function Nothing({ place, elsewhere, filtered, onSearchAll, onClear }: { place?: string; elsewhere: number; filtered: boolean; onSearchAll(): void; onClear(): void }) {
  const { t } = useT();
  return (
    <div className="empty">
      <p>{place === undefined ? t("templates.none") : t("templates.noneHere", { place })}</p>
      {elsewhere > 0 ? <button type="button" className="ghost" onClick={onSearchAll}>{t("templates.searchAll", { n: elsewhere })}</button> : null}
      {filtered ? <button type="button" className="ghost" onClick={onClear}>{t("catalogue.clearFilters")}</button> : null}
    </div>
  );
}

/** On a phone: where one is, a way up, and the tree in a sheet. */
function PathBar({ node, nodes, selected, countOf, onGo }: { node: CatalogueNode | undefined; nodes: CatalogueNode[]; selected: CatalogueNode | undefined; countOf(node: CatalogueNode): number; onGo(path: string): void }) {
  const { t } = useT();
  const labelOf = useLabel();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const parts = node ? trail(node).map((n) => labelOf(n.label)) : [t("templates.title")];
  const close = () => {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  };
  return (
    <div className="path-bar menu sheet">
      <button type="button" className="path-up" aria-label={t("catalogue.up")} disabled={!node?.parent} onClick={() => node?.parent && onGo(node.parent.path)}><Chevron /></button>
      <button ref={button} type="button" className="menu-button" aria-haspopup="dialog" aria-expanded={open} aria-label={`${t("catalogue.title")}: ${parts.join(" › ")}`} onClick={() => setOpen(!open)}>
        <span className="path">
          {parts.map((part, i) => <span key={i} className="path-part">{part}</span>)}
        </span>
        <Chevron />
      </button>
      {open ? (
        <>
          <div className="menu-scrim" aria-hidden="true" onClick={close} />
          <div className="menu-pop" role="dialog" aria-label={t("catalogue.title")} onKeyDown={(e) => e.key === "Escape" && close()}>
            <div className="menu-head">
              <b>{t("catalogue.title")}</b>
              <button type="button" aria-label={t("action.dismiss")} onClick={close}>×</button>
            </div>
            <div className="tree-scroll">
              <Tree
                nodes={nodes}
                selected={selected}
                countOf={countOf}
                autoFocus
                onSelect={(n) => {
                  onGo(n.path);
                  if (n.children.length === 0) close();
                }}
              />
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
