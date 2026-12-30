/** The catalogue of the Templates page: a tree of places, one of which is selected. */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useT } from "../i18n";
import { useUi } from "../state/ui";
import { trail, type CatalogueNode, type Label } from "../templates/catalogue";
import { fold } from "../templates/library";
import { Chevron } from "./Menu";
import { Flag, useFlags } from "./TemplateList";

export function useLabel(): (label: Label) => string {
  const { t } = useT();
  return (label) => ("key" in label ? t(label.key) : label.text);
}

/** The rows that can be seen: a branch that is closed hides what is below it. */
function openRows(nodes: CatalogueNode[], branches: ReadonlySet<string>): CatalogueNode[] {
  return nodes.flatMap((n) => [n, ...(branches.has(n.path) ? openRows(n.children, branches) : [])]);
}

/** The part of the page around the tree that scrolls: its column, or the sheet on a phone. */
const scrollerOf = (tree: Element | null) => tree?.closest<HTMLElement>(".tree-scroll");
/** Key of the tree among the scroll positions, which are otherwise those of nodes. */
const TREE = "tree";

export function Tree({ nodes, selected, countOf, onSelect, autoFocus = false }: {
  nodes: CatalogueNode[];
  selected: CatalogueNode | undefined;
  countOf(node: CatalogueNode): number;
  onSelect(node: CatalogueNode): void;
  autoFocus?: boolean;
}) {
  const { t } = useT();
  const labelOf = useLabel();
  const flags = useFlags(true);
  const branches = useUi((s) => s.catalogue.branches);
  const { setCatalogue } = useUi.getState();
  const open = useMemo(() => new Set(branches), [branches]);
  const rows = useMemo(() => openRows(nodes, open), [nodes, open]);
  /** The row that the keyboard is on. It is the only one that Tab reaches. */
  const [at, setAt] = useState<string>();
  const current = rows.find((n) => n.path === at) ?? rows.find((n) => n === selected) ?? rows[0];
  const box = useRef<HTMLDivElement>(null);
  const pressed = useRef<string>();
  const rowOf = (path: string) => box.current?.querySelector<HTMLElement>(`[data-path="${path}"]`);

  const toggle = (node: CatalogueNode, to = !open.has(node.path)) => {
    if (node.children.length === 0 || to === open.has(node.path)) return;
    setCatalogue({ branches: to ? [...branches, node.path] : branches.filter((p) => p !== node.path) });
  };

  // The tree stays where it was scrolled to, unless the selected row would be out of sight.
  useLayoutEffect(() => {
    const list = scrollerOf(box.current);
    if (!list) return;
    const { scroll } = useUi.getState().catalogue;
    list.scrollTop = scroll[TREE] ?? 0;
    const onScroll = () => (scroll[TREE] = list.scrollTop);
    list.addEventListener("scroll", onScroll);
    return () => list.removeEventListener("scroll", onScroll);
  }, []);
  const path = selected?.path;
  const shown = path !== undefined && rows.some((n) => n.path === path);
  useLayoutEffect(() => {
    const list = scrollerOf(box.current);
    const row = shown && path !== undefined ? rowOf(path) : null;
    // A row that was pressed is where one looks, even when it is partly out of sight.
    if (!list || !row || pressed.current === path) return;
    const [outer, inner] = [list.getBoundingClientRect(), row.getBoundingClientRect()];
    if (inner.top < outer.top || inner.bottom > outer.bottom) list.scrollTop += inner.top - outer.top - (outer.height - inner.height) / 2;
  }, [path, shown]);
  useEffect(() => {
    setAt(undefined);
  }, [path]);
  useEffect(() => {
    if (autoFocus) box.current?.querySelector<HTMLElement>("[tabindex='0']")?.focus({ preventScroll: true });
  }, [autoFocus]);

  const select = (node: CatalogueNode) => {
    pressed.current = node.path;
    onSelect(node);
  };
  const goTo = (node: CatalogueNode | undefined) => {
    if (!node) return;
    setAt(node.path);
    const row = rowOf(node.path);
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "nearest" });
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!current || e.metaKey || e.ctrlKey || e.altKey) return;
    const i = rows.indexOf(current);
    if (e.key === "ArrowDown") goTo(rows[i + 1]);
    else if (e.key === "ArrowUp") goTo(rows[i - 1]);
    else if (e.key === "Home") goTo(rows[0]);
    else if (e.key === "End") goTo(rows.at(-1));
    else if (e.key === "ArrowRight") {
      if (open.has(current.path)) goTo(current.children[0]);
      else toggle(current, true);
    } else if (e.key === "ArrowLeft") {
      if (open.has(current.path) && current.children.length > 0) toggle(current, false);
      else goTo(current.parent ?? undefined);
    } else if (e.key === "Enter" || e.key === " ") select(current);
    else if (e.key.length === 1) {
      // A letter goes to the next row that starts with it.
      const next = [...rows.slice(i + 1), ...rows.slice(0, i)].find((n) => fold(labelOf(n.label)).startsWith(fold(e.key)));
      if (!next) return;
      goTo(next);
    } else return;
    e.preventDefault();
  };

  return (
    <div
      ref={box}
      className="tree"
      role="tree"
      aria-label={t("catalogue.title")}
      onKeyDown={onKeyDown}
    >
      {rows.map((n) => {
        const count = countOf(n);
        const siblings = n.parent?.children ?? nodes;
        const branch = n.children.length > 0;
        return (
          <div
            key={n.path}
            role="treeitem"
            data-path={n.path}
            data-level={trail(n).length}
            className={count === 0 ? "node none" : "node"}
            aria-level={trail(n).length}
            aria-setsize={siblings.length}
            aria-posinset={siblings.indexOf(n) + 1}
            aria-expanded={branch ? open.has(n.path) : undefined}
            aria-selected={n === selected}
            tabIndex={n === current ? 0 : -1}
            onFocus={() => setAt(n.path)}
            onClick={() => select(n)}
          >
            <span
              className="twist"
              aria-hidden="true"
              onClick={(e) => {
                if (!branch) return;
                e.stopPropagation();
                toggle(n);
              }}
            >
              {branch ? <Chevron /> : null}
            </span>
            {n.flag ? <Flag url={flags[n.country as string]} /> : null}
            <span className="node-name">{labelOf(n.label)}</span>
            <small>{count}</small>
          </div>
        );
      })}
    </div>
  );
}
