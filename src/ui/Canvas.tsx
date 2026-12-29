/** The plate on its stage: dimensions, zoom, selection, dragging and resizing. */

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type WheelEvent } from "react";
import { flushSync } from "react-dom";
import { pickImage } from "../actions";
import { useT } from "../i18n";
import { HANDLES, hitsLayer, layerBox, resizeBox, rotatedBounds, type Handle, type Point } from "../model/geometry";
import { addLayer, findLayer, moveLayer, resizeLayer } from "../model/ops";
import { newShapeElement, newTextElement } from "../model/parts";
import type { Design, Layer } from "../model/types";
import { useEditor } from "../state/editor";
import { useLibrary } from "../state/library";
import { useSettings } from "../state/settings";
import { builtIn } from "../templates/library";
import { mm } from "./labels";
import { isPhoneLayout } from "./phone";
import { useRendered } from "./rendered";

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 8;
/** Pointer travel in pixels before a press becomes a drag. */
const DRAG_START = 3;
/** Distance in pixels at which a dragged layer clicks onto the plate's centre lines. */
const SNAP = 6;
/** Below this height in pixels the canvas has no room for the whole caption. */
const LOW = 420;
/** Where the caption starts, as in src/styles.css. */
const CAPTION_TOP = 16;

/** Moves to the text field of the selected layer, and expands its section if need be. */
function editSelectedText() {
  // At once: iOS opens the keyboard only for a focus that is part of the tap.
  if (useSettings.getState().collapsed.includes("layer-content")) flushSync(() => useSettings.getState().setCollapsed("layer-content", false));
  document.getElementById("layer-text")?.focus();
}

interface Drag {
  pointerId: number;
  start: Point; // plate mm
  startX: number; // client px
  startY: number;
  design: Design;
  layerId: string;
  handle: Handle | null;
  /** Layer under the pointer, selected if this turns out to be a click. */
  under: string | null;
  moved: boolean;
}

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const { paddingLeft, paddingBottom } = getComputedStyle(el); // room for a notch and the home indicator
      setSize({ width: el.clientWidth - parseFloat(paddingLeft), height: el.clientHeight - parseFloat(paddingBottom) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { ref, size };
}

export function addText(design: Design, text: string) {
  const layer = newTextElement(design, text);
  useEditor.getState().apply((d) => addLayer(d, layer));
  useEditor.getState().select(layer.id);
}

export function addShape(design: Design, shape: "rect" | "ellipse" = "rect") {
  const layer = newShapeElement(design, shape);
  useEditor.getState().apply((d) => addLayer(d, layer));
  useEditor.getState().select(layer.id);
}

export function Canvas({ design }: { design: Design }) {
  const { t, language } = useT();
  const { ref, size } = useSize<HTMLDivElement>();
  const caption = useSize<HTMLDivElement>();
  const [zoom, setZoom] = useState(1);
  const [guides, setGuides] = useState({ x: false, y: false });
  const drag = useRef<Drag | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const selectedId = useEditor((s) => s.selectedId);
  const canUndo = useEditor((s) => (s.history?.past.length ?? 0) > 0);
  const canRedo = useEditor((s) => (s.history?.future.length ?? 0) > 0);
  const { select, setPreview, commitPreview, undo, redo } = useEditor.getState();
  const personal = useLibrary((s) => s.templates);
  const { svg, loading } = useRendered(design, "canvas-");
  const { width, height } = design.plate;

  // Both are re-read whenever the stage is measured.
  const phone = isPhoneLayout();
  const typing = document.documentElement.dataset.keyboard !== undefined;
  // In a low window the caption is one short line, see .low in src/styles.css.
  const low = size.height < LOW;
  const margin = phone
    ? typing ? { x: 12, top: 8, bottom: 8 } : { x: 26, top: 36, bottom: 16 }
    // The caption may take several lines; the line with the width stands clear of it.
    : { x: size.width < 480 ? 86 : 104, top: Math.max(84, CAPTION_TOP + caption.size.height + 42), bottom: 84 };
  const room = { width: Math.max(60, size.width - margin.x * 2), height: Math.max(40, size.height - margin.top - margin.bottom) };
  const fit = Math.min(room.width / width, room.height / height, phone ? Infinity : 860 / width);
  const scale = fit * zoom;

  // A plate of another size starts fitted again.
  useEffect(() => setZoom(1), [design.id]);

  const toPlate = (e: { clientX: number; clientY: number }): Point => {
    const r = (stage.current as HTMLDivElement).getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * width, y: ((e.clientY - r.top) / r.height) * height };
  };
  const pick = (p: Point, touch: boolean): Layer | undefined => {
    const tolerance = (touch ? 10 : 4) / scale;
    return design.layers.findLast((l) => l.visible && !l.locked && l.role !== "base" && hitsLayer(l, p, tolerance));
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || drag.current) return;
    const current = useEditor.getState().history?.present;
    if (!current) return;
    // Leave text fields first so that shortcuts reach the canvas.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const start = toPlate(e);
    const selected = findLayer(design, selectedId);
    const handle = (e.target as HTMLElement).dataset.handle as Handle | undefined;
    const under = pick(start, e.pointerType === "touch");
    // The selected layer keeps the drag even when something else lies above it.
    const holds = selected && selected.visible && !selected.locked && selected.role !== "base" && hitsLayer(selected, start, 4 / scale);
    const target = handle ? selected : holds ? selected : under;
    if (!target) {
      select(null);
      return;
    }
    if (!handle && !holds) select(target.id);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = {
      pointerId: e.pointerId, start, startX: e.clientX, startY: e.clientY, design: current,
      layerId: target.id, handle: handle ?? null, under: under?.id ?? null, moved: false,
    };
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < DRAG_START) return;
    d.moved = true;
    const p = toPlate(e);
    let dx = p.x - d.start.x;
    let dy = p.y - d.start.y;
    const layer = findLayer(d.design, d.layerId);
    if (!layer) return;
    if (d.handle) {
      const keep = layer.type === "text" || layer.type === "image" || layer.type === "svg" || layer.type === "asset" ? !e.shiftKey : e.shiftKey;
      setPreview(resizeLayer(d.design, layer.id, resizeBox(layerBox(layer), layer.rotation ?? 0, d.handle, dx, dy, keep)));
      return;
    }
    if (e.shiftKey) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    const b = rotatedBounds(layer);
    const snap = e.altKey ? 0 : SNAP / scale;
    const offX = width / 2 - (b.x + b.width / 2 + dx);
    const offY = height / 2 - (b.y + b.height / 2 + dy);
    const snapX = Math.abs(offX) < snap;
    const snapY = Math.abs(offY) < snap;
    if (snapX) dx += offX;
    if (snapY) dy += offY;
    setGuides({ x: snapX, y: snapY });
    setPreview(moveLayer(d.design, layer.id, dx, dy));
  };

  const endDrag = (e: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drag.current = null;
    setGuides({ x: false, y: false });
    if (cancelled) setPreview(null);
    else if (d.moved) commitPreview();
    else if (!d.handle) select(d.under);
  };

  const onWheel = (e: WheelEvent) => {
    // Pinching on a trackpad arrives as a wheel event with ctrlKey set.
    if (!e.ctrlKey && !e.metaKey) return;
    setZoom((z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z * Math.exp(-e.deltaY * 0.01))));
  };
  useEffect(() => {
    // React registers wheel listeners as passive; this one stops the browser's own page zoom.
    const el = ref.current;
    const stop = (e: globalThis.WheelEvent) => {
      if (e.ctrlKey || e.metaKey) e.preventDefault();
    };
    el?.addEventListener("wheel", stop, { passive: false });
    return () => el?.removeEventListener("wheel", stop);
  }, [ref]);

  const template = builtIn.find((m) => m.id === design.templateId) ?? personal.find((x) => x.id === design.templateId);
  const selected = findLayer(design, selectedId);

  return (
    <section className="canvas" aria-label={t("canvas.label")}>
      <div className="viewport" ref={ref} onWheel={onWheel} onPointerDown={(e) => e.target === e.currentTarget && select(null)}>
        <div
          className="pad"
          style={{ padding: `${margin.top}px ${margin.x}px ${margin.bottom}px` }}
          onPointerDown={(e) => e.target === e.currentTarget && select(null)}
        >
          <div className="rig" style={{ width: width * scale, height: height * scale }}>
            <div className="dim w">{t("canvas.width", { n: mm(width) })}</div>
            <div className="dim h">{t("canvas.width", { n: mm(height) })}</div>
            <div
              className="stage"
              data-testid="stage"
              ref={stage}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={(e) => endDrag(e, false)}
              onPointerCancel={(e) => endDrag(e, true)}
              onDoubleClick={editSelectedText}
            >
              {/* The markup comes from renderDesign, which escapes or sanitises everything in it. */}
              <div className="plate" data-testid="plate" dangerouslySetInnerHTML={{ __html: svg }} />
              {guides.x ? <i className="guide v" /> : null}
              {guides.y ? <i className="guide h" /> : null}
              {selected ? <SelectionBox layer={selected} scale={scale} /> : null}
            </div>
          </div>
        </div>
      </div>
      <div className={low ? "crumb low" : "crumb"} ref={caption.ref}>
        {template ? <span>{t("canvas.copyOf")} </span> : <span>{t("canvas.own")} </span>}
        <b>{template ? template.names[language] : design.name}</b>
        {template ? (
          <>
            <br />
            <small>{t("canvas.neverChanges")}</small>
          </>
        ) : null}
      </div>
      {loading ? <div className="font-note" role="status">{t("canvas.fontLoading")}</div> : null}
      <div className="zoom">
        <button type="button" aria-label={t("action.zoomOut")} onClick={() => setZoom((z) => Math.max(ZOOM_MIN, z / 1.25))}>−</button>
        <output>{Math.round(zoom * 100)}%</output>
        <button type="button" aria-label={t("action.zoomIn")} onClick={() => setZoom((z) => Math.min(ZOOM_MAX, z * 1.25))}>+</button>
        <button type="button" onClick={() => setZoom(1)}>{t("action.fit")}</button>
      </div>
      <div className="tools" role="toolbar">
        <button type="button" className={`tool-only-d${selected ? "" : " on"}`} onClick={() => select(null)}>{t("action.select")}</button>
        <button type="button" className="tool-only-d" onClick={() => addText(design, t("own.newText"))}>{t("action.text")}</button>
        <button type="button" className="tool-only-d" onClick={() => addShape(design)}>{t("action.shape")}</button>
        <button type="button" className="tool-only-d" onClick={pickImage}>{t("action.image")}</button>
        <hr className="tool-only-d" />
        <button type="button" onClick={undo} disabled={!canUndo} aria-label={t("action.undo")}>
          <span className="only-m-inline" aria-hidden="true">↶</span><span className="tool-text">{t("action.undo")}</span>
        </button>
        <button type="button" onClick={redo} disabled={!canRedo} aria-label={t("action.redo")}>
          <span className="only-m-inline" aria-hidden="true">↷</span><span className="tool-text">{t("action.redo")}</span>
        </button>
      </div>
    </section>
  );
}

function SelectionBox({ layer, scale }: { layer: Layer; scale: number }) {
  const box = layerBox(layer);
  const fixed = layer.locked || layer.role === "base";
  return (
    <div
      className={`sel${fixed ? " fixed" : ""}${box.width * scale < 48 ? " narrow" : ""}${box.height * scale < 48 ? " low" : ""}`}
      data-testid="selection"
      style={{
        left: box.x * scale,
        top: box.y * scale,
        width: box.width * scale,
        height: box.height * scale,
        transform: layer.rotation ? `rotate(${layer.rotation}deg)` : undefined,
      }}
    >
      {fixed ? null : HANDLES.map((h) => <i key={h} className={`handle ${h}`} data-handle={h} data-testid={`handle-${h}`} />)}
    </div>
  );
}
