/**
 * The long list beside the editor. It has thousands of tiles, of which a few dozen can be seen, and
 * only those near the window exist. The rest is blank room of exactly the height it would have, so
 * that neither the scroll bar nor what is in view moves when tiles come and go.
 *
 * `content-visibility` alone does not do: WebKit cannot use it here (see src/styles.css), and tiles
 * that exist cost time even when nothing draws them, on every start and whenever a phone shows the list.
 * The other browsers use it for the blocks that exist but are out of sight. Without it, Chromium draws
 * their pictures ahead in a thread of low priority, and on a busy computer the page waited seconds for that.
 */

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

export interface Block {
  key: string;
  /** Number of tiles. */
  size: number;
  tiles(): ReactNode;
}

/** Divisible by every number of columns this list can have, so that a block ends with a full row. */
export const BLOCK = 60;
export const inBlocks = <T,>(list: T[], size = BLOCK) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** Tiles exist this far above and below what is in view: as much again on either side. */
const MARGIN = "100% 0px";

export interface Rows {
  columns: number;
  /** From the top of a row to that of the next, in px. */
  pitch: number;
  /** Between two rows, in px. */
  gap: number;
  /** Above and below the rows of a block together, in px. */
  padding: number;
}
/** Until the first block has been measured. */
const GUESS: Rows = { columns: 2, pitch: 113, gap: 8, padding: 8 };

/** Of the rows with `size` tiles, without the padding of their block. */
export const heightOf = (size: number, { columns, pitch, gap }: Rows) => Math.ceil(size / columns) * pitch - gap;

/** Measures a block that has its tiles. All rows are equally high, because no line of a tile wraps. Null while it is hidden. */
function measure(block: HTMLElement, size: number): Rows | null {
  const { height } = block.getBoundingClientRect();
  if (height === 0) return null;
  const style = getComputedStyle(block);
  const columns = style.gridTemplateColumns.split(" ").length;
  const gap = parseFloat(style.rowGap);
  const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
  return { columns, pitch: (height - padding + gap) / Math.ceil(size / columns), gap, padding };
}

export function Blocks({ blocks }: { blocks: Block[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState<ReadonlySet<number>>(() => new Set());
  const [rows, setRows] = useState(GUESS);
  const keys = blocks.map((b) => b.key).join(" ");
  const first = blocks[0]?.size ?? 0;

  useLayoutEffect(() => {
    const block = box.current?.firstElementChild;
    if (!(block instanceof HTMLElement)) return;
    const update = () => {
      const next = measure(block, first);
      if (next) setRows((now) => (now.columns === next.columns && Math.abs(now.pitch - next.pitch) < 0.01 && now.gap === next.gap && now.padding === next.padding ? now : next));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(block);
    return () => observer.disconnect();
  }, [first]);

  useLayoutEffect(() => {
    if (!box.current) return;
    const all = [...box.current.children];
    const observer = new IntersectionObserver(
      (entries) => {
        // On a phone another tab hides the list. It comes back as it was.
        const seen = entries.filter((e) => e.boundingClientRect.width > 0);
        if (seen.length === 0) return;
        setNear((now) => {
          const next = new Set(now);
          for (const { target, isIntersecting } of seen) {
            const i = all.indexOf(target);
            if (isIntersecting) next.add(i);
            // The tile with the focus stays, or Tab would start again at the top of the page.
            else if (!target.contains(document.activeElement)) next.delete(i);
          }
          return next;
        });
      },
      { root: box.current.closest("aside"), rootMargin: MARGIN },
    );
    for (const block of all) observer.observe(block);
    return () => observer.disconnect();
  }, [keys]);

  return (
    <div ref={box} className="tile-blocks">
      {/* The first block always exists: it is what is measured, and a short list is all there at once. */}
      {blocks.map(({ key, size, tiles }, i) => (i === 0 || near.has(i)
        ? <div key={key} className="tiles tile-block" style={{ containIntrinsicHeight: `auto ${heightOf(size, rows)}px` }}>{tiles()}</div>
        : <div key={key} className="tile-block" style={{ height: heightOf(size, rows) + rows.padding }} />))}
    </div>
  );
}
