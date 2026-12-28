/** Collapsible list of every layer, front first, with order, visibility and lock controls. */

import { useState, type DragEvent } from "react";
import { useT } from "../i18n";
import { numbered } from "../model/names";
import { reorderLayer, updateLayer } from "../model/ops";
import type { Design } from "../model/types";
import { useEditor } from "../state/editor";
import { layerLabel } from "./labels";

export function LayerList({ design }: { design: Design }) {
  const { t, language } = useT();
  const [open, setOpen] = useState(false);
  const [dragged, setDragged] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const selectedId = useEditor((s) => s.selectedId);
  const { apply, select } = useEditor.getState();
  const lowest = design.layers[0]?.role === "base" ? 1 : 0;
  const list = design.layers.map((layer, index) => ({ layer, index })).reverse();
  const names = numbered(list.map(({ layer }) => layerLabel(layer, t, language)));

  const drop = (e: DragEvent, index: number) => {
    e.preventDefault();
    if (dragged) apply((d) => reorderLayer(d, dragged, Math.max(lowest, index)));
    setDragged(null);
    setOver(null);
  };

  return (
    <section className="sec" data-tab="parts">
      <h2>
        <button type="button" className="fold" aria-expanded={open} onClick={() => setOpen(!open)}>
          <i aria-hidden="true">{open ? "▾" : "▸"}</i> {t("layers.title")}
        </button>
        <small>{design.layers.length}</small>
      </h2>
      {open ? (
        <>
          <p className="hint">{t("layers.hint")}</p>
          <ul className="layers" data-testid="layer-list">
            {list.map(({ layer, index }, i) => {
              const name = names[i] as string;
              const base = layer.role === "base";
              return (
                <li
                  key={layer.id}
                  className={`layer${layer.id === selectedId ? " on" : ""}${layer.visible ? "" : " off"}${over === layer.id ? " over" : ""}`}
                  draggable={!base}
                  onDragStart={() => setDragged(layer.id)}
                  onDragEnd={() => setDragged(null)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOver(layer.id);
                  }}
                  onDragLeave={() => setOver(null)}
                  onDrop={(e) => drop(e, index)}
                >
                  <button type="button" className="name" aria-pressed={layer.id === selectedId} onClick={() => select(layer.id)}>{name}</button>
                  {base ? null : (
                    <>
                      <button type="button" className="mini" disabled={index >= design.layers.length - 1} aria-label={t("layer.forwardOf", { name })} onClick={() => apply((d) => reorderLayer(d, layer.id, index + 1))}>↑</button>
                      <button type="button" className="mini" disabled={index <= lowest} aria-label={t("layer.backwardOf", { name })} onClick={() => apply((d) => reorderLayer(d, layer.id, index - 1))}>↓</button>
                      <button type="button" className="mini" aria-label={t(layer.locked ? "layer.unlock" : "layer.lock", { name })} onClick={() => apply((d) => updateLayer(d, layer.id, { locked: layer.locked ? undefined : true }))}>
                        <Icon name={layer.locked ? "lock" : "unlock"} />
                      </button>
                      <button type="button" className="mini" aria-label={t(layer.visible ? "layer.hide" : "layer.show", { name })} onClick={() => apply((d) => updateLayer(d, layer.id, { visible: !layer.visible }))}>
                        <Icon name={layer.visible ? "eye" : "eye-off"} />
                      </button>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
    </section>
  );
}

const ICONS = {
  lock: "M4 7V5a4 4 0 0 1 8 0v2h1v7H3V7Zm1.6 0h4.8V5a2.4 2.4 0 0 0-4.8 0Z",
  unlock: "M4 7V4.6a4 4 0 0 1 7.8-1.2l-1.5.5A2.4 2.4 0 0 0 5.6 4.6V7H13v7H3V7Zm.6 1.6v3.8h6.8V8.6Z",
  eye: "M8 3c3.6 0 6 2.8 7 5-1 2.2-3.4 5-7 5S2 10.200 1 8c1-2.200 3.400-5 7-5Zm0 1.600C5.600 4.600 3.800 6.300 2.800 8 3.800 9.700 5.600 11.400 8 11.400S12.200 9.700 13.200 8C12.200 6.300 10.400 4.600 8 4.600ZM8 6a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z",
  "eye-off": "M2.100 1 15 13.900 13.900 15l-2.700-2.700A7.500 7.500 0 0 1 8 13C4.400 13 2 10.200 1 8c.5-1.100 1.300-2.300 2.500-3.300L1 2.100ZM4.600 5.800A8 8 0 0 0 2.800 8C3.800 9.700 5.600 11.400 8 11.400c.7 0 1.400-.1 2-.4L8.900 9.900A2 2 0 0 1 6.100 7.100ZM8 3c3.600 0 6 2.800 7 5a9 9 0 0 1-1.900 2.700l-1.100-1.100c.5-.5.9-1.100 1.200-1.600C12.200 6.300 10.400 4.600 8 4.600c-.4 0-.8 0-1.200.1L5.500 3.400A7.600 7.600 0 0 1 8 3Z",
} as const;

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor" fillRule="evenodd">
      <path d={ICONS[name]} />
    </svg>
  );
}
