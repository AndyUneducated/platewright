/** How many tiles stand next to each other on a shelf of the Templates page. */

import { useLayoutEffect, useState, type RefObject } from "react";
import { usePhoneLayout } from "./phone";

export interface Grid {
  columns: number;
  /** Rows of a shelf that is not open. */
  rows: number;
  /** Set when the tiles are narrower than usual: the gap between them and the height of a picture, in px. */
  narrow?: { gap: number; plate: number };
}

/** Of a tile, without the gap. src/styles.css has the gap as well. */
const NARROWEST = 150;
const GAP = 12;
/** Height of a picture in a tile of the usual width, --plate-h in src/styles.css. */
const PLATE = 76;
/** For a row that shows a whole set. The tiles have room inside, so they may stand closer. */
const NARROWEST_OF_SET = 128;
const GAP_OF_SET = 6;

/**
 * `width` is the room for tiles. A computer fills it; a phone has fixed numbers. `whole` is the number of
 * cells of the longest set on a page of sets by format: a row then holds all of it, if the tiles stay wide enough.
 * With `pairs` a row has an even number of tiles, so that the two plates of a format are never parted.
 */
export function gridFor(phone: boolean, width: number, window: { width: number; height: number }, whole = 0, pairs = false): Grid {
  const even = (n: number) => (pairs && n > 1 ? n - (n % 2) : n);
  if (!phone && whole > 0) {
    if ((width + GAP) / whole - GAP >= NARROWEST) return { columns: whole, rows: 1 };
    const tile = (width + GAP_OF_SET) / whole - GAP_OF_SET;
    if (tile >= NARROWEST_OF_SET) return { columns: whole, rows: 1, narrow: { gap: GAP_OF_SET, plate: Math.min(PLATE, Math.round((PLATE * tile) / NARROWEST)) } };
  }
  if (!phone) return { columns: even(Math.max(1, Math.floor((width + GAP) / (NARROWEST + GAP)))), rows: 1 };
  const onItsSide = window.height <= 500 && window.width > window.height;
  const columns = onItsSide ? (window.width < 800 ? 4 : 5) : window.width < 600 ? 2 : window.width < 760 ? 3 : 4;
  return { columns: even(columns), rows: 2 };
}

/** Measures an element that is as wide as a row of tiles. Null until it has been laid out. */
export function useGrid(ruler: RefObject<HTMLElement | null>, whole = 0, pairs = false): Grid | null {
  const phone = usePhoneLayout();
  const [grid, setGrid] = useState<Grid | null>(null);
  useLayoutEffect(() => {
    const element = ruler.current;
    if (!element) return;
    const measure = () => {
      const next = gridFor(phone, element.clientWidth, { width: innerWidth, height: innerHeight }, whole, pairs);
      setGrid((now) => (now && now.columns === next.columns && now.rows === next.rows && now.narrow?.plate === next.narrow?.plate ? now : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [phone, ruler, whole, pairs]);
  return grid;
}
