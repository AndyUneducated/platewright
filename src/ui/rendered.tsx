/** Drawing plates in React: the live canvas and lazy thumbnails. Both use renderDesign. */

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { reportLoadFailure } from "../actions";
import { t } from "../i18n";
import type { Plate } from "../model/types";
import { renderDesign, type Drawable } from "../render/render";
import { renderOptions, shaper } from "../services";
import { forgetFontFailures, loadLayerFonts } from "../state/fonts";
import { ensureFonts } from "../text/shaper";

/** SVG markup of a design. Redraws by itself when a font arrives. */
export function useRendered(design: Drawable, idPrefix: string): { svg: string; loading: boolean } {
  const [fonts, setFonts] = useState(0);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const lettering = design.layers.map((l) => (l.type === "text" && l.visible ? `${l.font}:${l.text}` : "")).join("|");
  useEffect(() => {
    let live = true;
    setLoading(true);
    void loadLayerFonts(design.layers, shaper).then((failed) => {
      if (failed) {
        void reportLoadFailure(t("canvas.fontFailed"), () => {
          forgetFontFailures();
          setAttempt((n) => n + 1);
        });
      }
      if (!live) return;
      setLoading(false);
      setFonts((n) => n + 1);
    });
    return () => {
      live = false;
    };
    // Only a change of text, font or visibility can need another file.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lettering, attempt]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const svg = useMemo(() => renderDesign(design, { ...renderOptions, idPrefix }), [design, idPrefix, fonts]);
  return { svg, loading };
}

/**
 * The box of a thumbnail: exactly as large as the plate in it, with the same corners, so that it can
 * cast the shadow itself. `clear` is a plate that lets the background through; its shadow has to
 * follow what is painted, which costs a filter for every picture (see src/styles.css).
 */
export function thumbBox({ width, height, cornerRadius }: Plate, clear: boolean): { className: string; style: CSSProperties } {
  const radius = Math.max(0, Math.min(cornerRadius, width / 2, height / 2));
  const style = { "--ratio": width / height, borderRadius: `${(100 * radius) / width}% / ${(100 * radius) / height}%` } as CSSProperties;
  return { className: clear ? "thumb clear" : "thumb", style };
}

const thumbs = new Map<string, string>();

/** A picture of a plate, drawn when it scrolls into view. `cacheKey` must change when the drawing does. */
export function PlateThumb({ cacheKey, load, plate, clear }: { cacheKey: string; load: () => Promise<Drawable>; plate: Plate; clear: boolean }) {
  const box = useRef<HTMLSpanElement>(null);
  const [src, setSrc] = useState(() => thumbs.get(cacheKey));
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    const known = thumbs.get(cacheKey);
    setSrc(known);
    if (known || !box.current) return;
    let live = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        void (async () => {
          try {
            const design = await loadRef.current();
            await ensureFonts(design.layers.filter((l) => l.visible), shaper);
            const url = `data:image/svg+xml,${encodeURIComponent(renderDesign(design, renderOptions))}`;
            if (thumbs.size > 1500) thumbs.clear();
            thumbs.set(cacheKey, url);
            if (live) setSrc(url);
          } catch {
            // The placeholder stays; choosing the template reports the problem.
          }
        })();
      },
      { rootMargin: "200px" },
    );
    observer.observe(box.current);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [cacheKey]);
  return (
    <span ref={box} {...thumbBox(plate, clear)}>
      {src ? <img src={src} alt="" draggable={false} /> : null}
    </span>
  );
}
