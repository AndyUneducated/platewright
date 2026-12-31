/** A shelf of the Templates page: a head that stays in sight, and rows of tiles, of which it shows the first until it is opened. */

import { memo, useId, useLayoutEffect, useRef, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { chooseTemplate, newFromDesign } from "../actions";
import { useT, type Translate } from "../i18n";
import type { Design } from "../model/types";
import type { TemplateMeta } from "../templates/library";
import { BLOCK, inBlocks } from "./Blocks";
import type { Grid } from "./grid";
import { sizeLabel } from "./labels";
import { templatesUrl } from "./route";
import { scrollHeld } from "./still";
import { DesignThumb, openChosen, TemplateThumb } from "./TemplateList";

export const plates = (t: Translate, n: number) => (n === 1 ? t("shelf.plate") : t("shelf.plates", { n }));

/** A link within the page. It keeps the ways of a link: a new tab, copying the address. */
export function NodeLink({ path, onGo, children, className }: { path: string; onGo(path: string): void; children: ReactNode; className?: string }) {
  const go = (e: MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onGo(path);
  };
  return <a className={className} href={templatesUrl(path)} onClick={go}>{children}</a>;
}

function Tile({ name, label, note, caption, testId, current, picture, onClick }: { name: string; label: string; note: string; caption: string; testId: string; current?: boolean; picture: ReactNode; onClick(): void }) {
  return (
    <button type="button" className={current ? "tile cell on" : "tile cell"} data-testid={testId} aria-label={label} title={`${name}\n${note}`} onClick={onClick}>
      <span className="cell-plate">{picture}</span>
      <span className="cell-name">{caption}</span>
    </button>
  );
}

export const TemplateCell = memo(function TemplateCell({ meta, caption, current }: { meta: TemplateMeta; caption: string; current: boolean }) {
  const { t, language } = useT();
  const name = meta.names[language];
  const choose = () => void chooseTemplate(meta).then((opened) => opened && openChosen());
  return <Tile name={name} label={t("templates.use", { name })} note={sizeLabel(meta.plate)} caption={caption} testId={`template-${meta.id}`} current={current} picture={<TemplateThumb meta={meta} />} onClick={choose} />;
});

/** A plate of the collection, used like a template. */
export const DesignCell = memo(function DesignCell({ design }: { design: Design }) {
  const { t } = useT();
  const { name } = design;
  const choose = () => void newFromDesign(design).then((opened) => opened && openChosen());
  return <Tile name={name} label={`${t("saved.newFrom")}: ${name}`} note={sizeLabel(design.plate)} caption={name} testId={`mine-${design.id}`} picture={<DesignThumb design={design} />} onClick={choose} />;
});

/** The place of a plate that a series does not have. It says so, or the empty box reads as a picture that did not load. */
export function EmptyCell({ caption }: { caption: string }) {
  const { t } = useT();
  return (
    <div className="cell lacking" aria-hidden="true">
      <span className="cell-plate">{t("shelf.lacking")}</span>
      <span className="cell-name">{caption}</span>
    </div>
  );
}

export function ShelfView({ id, title, path, flag, note, count, cells, size, grid, open, onToggle, onGo }: {
  id: string;
  title: string;
  /** The node the title leads to. */
  path?: string;
  flag?: ReactNode;
  note?: string;
  count: number;
  /** Draws the first `n` cells, or a part of them. */
  cells(from: number, to: number): ReactNode;
  /** Number of cells, empty ones included. */
  size: number;
  grid: Grid;
  open: boolean;
  onToggle(id: string): void;
  onGo(path: string): void;
}) {
  const { t } = useT();
  const body = useId();
  const box = useRef<HTMLElement>(null);
  const { columns, rows } = grid;
  const more = size > columns * rows;
  const shown = open ? size : Math.min(size, columns * rows);

  // The head sticks to the top of the page while the shelf is in sight, so its place depends on how
  // long the shelf is. A press changes that, and the head has to stay: a shelf that is closed from its
  // middle is scrolled back to its beginning, and a head that was partly out of sight remains so
  // until the page is scrolled.
  const pressed = useRef<{ panel: HTMLElement; head: number; stuck: boolean } | null>(null);
  const toggle = () => {
    const [section, panel] = [box.current, box.current?.closest<HTMLElement>(".page")];
    const head = section?.querySelector(".shelf-head");
    if (section && panel && head) {
      const at = head.getBoundingClientRect().top;
      pressed.current = { panel, head: at - panel.getBoundingClientRect().top, stuck: at - section.getBoundingClientRect().top - section.clientTop > 0.5 };
    }
    onToggle(id);
  };
  useLayoutEffect(() => {
    const section = box.current;
    const was = pressed.current;
    pressed.current = null;
    if (!section || !was) return;
    const { panel, head, stuck } = was;
    if (head < 0) section.style.setProperty("--stick", `${head}px`);
    if (!open && stuck) scrollHeld(panel, panel.scrollTop + section.getBoundingClientRect().top + section.clientTop - panel.getBoundingClientRect().top - head);
    if (head >= 0) return;
    const at = panel.scrollTop;
    const letGo = () => {
      if (Math.abs(panel.scrollTop - at) <= 1) return;
      section.style.removeProperty("--stick");
      panel.removeEventListener("scroll", letGo);
    };
    panel.addEventListener("scroll", letGo);
    return () => {
      section.style.removeProperty("--stick");
      panel.removeEventListener("scroll", letGo);
    };
  }, [open]);

  // Blocks end with a full row, whatever the number of columns.
  const block = Math.max(1, Math.floor(BLOCK / columns)) * columns;
  const starts = inBlocks(Array.from({ length: shown }, (_, i) => i), block);
  const extent = (n: number) => ({ "--rows": Math.ceil(n / columns) }) as CSSProperties;
  const showAll = t("shelf.showAll", { n: count });
  const showFewer = t("shelf.showFewer");
  return (
    <section ref={box} className={open && more ? "shelf open" : "shelf"} data-shelf={id} style={extent(shown)}>
      <header className="shelf-head">
        <h2>
          {flag}
          {path === undefined ? title : <NodeLink path={path} onGo={onGo}>{title}</NodeLink>}
        </h2>
        <span className="shelf-count">{plates(t, count)}</span>
        {note ? <span className="shelf-note">{note}</span> : null}
        {more ? (
          <button type="button" className="shelf-more" aria-expanded={open} aria-controls={body} aria-label={`${open ? showFewer : showAll}: ${title}`} onClick={toggle}>
            {/* As wide as the longer of the two, so that neither it nor the title moves when it is pressed. */}
            <span className={open ? "off" : undefined}>{showAll}</span>
            <span className={open ? undefined : "off"}>{showFewer}</span>
          </button>
        ) : null}
      </header>
      <div id={body} className="shelf-body">
        {starts.map((part) => (
          <div key={part[0]} className={starts.length > 1 ? "cells cell-block" : "cells"} style={extent(part.length)}>
            {cells(part[0] as number, (part.at(-1) as number) + 1)}
          </div>
        ))}
      </div>
    </section>
  );
}

