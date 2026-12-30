/** How many tiles stand next to each other on a shelf of the Templates page. */

import { useLayoutEffect, useState, type RefObject } from "react";
import { usePhoneLayout } from "./phone";

export interface Grid {
  columns: number;
  /** Rows of a shelf that is not open. */
  rows: number;
}

/** Of a tile, without the gap. src/styles.css has the gap as well. */
const NARROWEST = 150;
const GAP = 12;

/** `width` is the room for tiles, `height` that of the window. A computer fills the room; a phone has fixed numbers. */
export function gridFor(phone: boolean, width: number, window: { width: number; height: number }): Grid {
  if (!phone) return { columns: Math.max(1, Math.floor((width + GAP) / (NARROWEST + GAP))), rows: 1 };
  const onItsSide = window.height <= 500 && window.width > window.height;
  const columns = onItsSide ? (window.width < 800 ? 4 : 5) : window.width < 600 ? 2 : window.width < 760 ? 3 : 4;
  return { columns, rows: 2 };
}

/** Measures an element that is as wide as a row of tiles. Null until it has been laid out. */
export function useGrid(ruler: RefObject<HTMLElement | null>): Grid | null {
  const phone = usePhoneLayout();
  const [grid, setGrid] = useState<Grid | null>(null);
  useLayoutEffect(() => {
    const element = ruler.current;
    if (!element) return;
    const measure = () => {
      const next = gridFor(phone, element.clientWidth, { width: innerWidth, height: innerHeight });
      setGrid((now) => (now && now.columns === next.columns && now.rows === next.rows ? now : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [phone, ruler]);
  return grid;
}
