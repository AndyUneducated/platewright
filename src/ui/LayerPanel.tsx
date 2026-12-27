/** Properties of the selected layer. */

import { useT } from "../i18n";
import { FONT_IDS, FONTS } from "../fonts/registry";
import { duplicateLayer, removeLayer, reorderLayer, updateLayer, type LayerPatch } from "../model/ops";
import type { Design, Layer, TextLayer } from "../model/types";
import { assets } from "../services";
import { useEditor } from "../state/editor";
import { ColorField, HexInput, NumberField, PaintField, Row, Section, Segmented, SWATCHES, Toggle } from "./fields";
import { layerLabel } from "./labels";

export function deleteSelected() {
  const { selectedId, apply, history } = useEditor.getState();
  const layer = history?.present.layers.find((l) => l.id === selectedId);
  if (layer && layer.role !== "base" && !layer.locked) apply((d) => removeLayer(d, layer.id));
}

export function duplicateSelected() {
  const { selectedId, history, apply, select } = useEditor.getState();
  if (!history || !selectedId) return;
  const source = history.present.layers.find((l) => l.id === selectedId);
  if (!source || source.role === "base") return;
  const { design, id } = duplicateLayer(history.present, selectedId);
  apply(() => design);
  select(id);
}

export function FontSelect({ id, value, onChange }: { id?: string; value: string; onChange(font: TextLayer["font"]): void }) {
  const { t } = useT();
  return (
    <select id={id} aria-label={t("layer.font")} value={value} onChange={(e) => onChange(e.target.value as TextLayer["font"])}>
      {FONT_IDS.map((f) => (
        <option key={f} value={f}>{FONTS[f].label}</option>
      ))}
    </select>
  );
}

export function LayerPanel({ design, layer }: { design: Design; layer: Layer }) {
  const { t } = useT();
  const { apply, select } = useEditor.getState();
  const index = design.layers.findIndex((l) => l.id === layer.id);
  const isBase = layer.role === "base";
  const set = (patch: LayerPatch, key?: string) => apply((d) => updateLayer(d, layer.id, patch), key && `${layer.id}:${key}`);
  const reorder = (to: number) => apply((d) => reorderLayer(d, layer.id, to));
  // The base stays at the bottom, so nothing goes below it.
  const lowest = design.layers[0]?.role === "base" ? 1 : 0;

  return (
    <div className="layer-panel" data-testid="layer-panel">
      <div className="panel-head">
        <h2>{layerLabel(layer, t)}</h2>
        <button type="button" className="ghost" onClick={() => select(null)}>{t("action.done")}</button>
      </div>

      {layer.type === "text" ? (
        <Section tab="layer" title={t("layer.content")}>
          <input id="layer-text" className="big" aria-label={t("layer.content")} value={layer.text} maxLength={500} spellCheck={false} onChange={(e) => set({ text: e.target.value }, "text")} />
          <Row label={t("layer.font")}><FontSelect value={layer.font} onChange={(font) => set({ font })} /></Row>
          <Row label={t("layer.align")}>
            <Segmented
              label={t("layer.align")}
              value={layer.align}
              options={[{ value: "start", label: t("layer.alignStart") }, { value: "middle", label: t("layer.alignMiddle") }, { value: "end", label: t("layer.alignEnd") }]}
              onChange={(align) => set({ align })}
            />
          </Row>
          <div className="nums">
            <NumberField label={t("layer.charHeight")} unit="mm" value={layer.size} min={0.5} max={2000} onChange={(size) => set({ size }, "size")} />
            <NumberField label={t("layer.spacing")} unit="mm" value={layer.letterSpacing ?? 0} min={-100} max={500} step={0.5} onChange={(letterSpacing) => set({ letterSpacing }, "spacing")} />
          </div>
          <Toggle label={t("layer.squeeze")} on={layer.fit === "squeeze"} onChange={(on) => set({ fit: on ? "squeeze" : "none" })} />
        </Section>
      ) : null}

      {layer.type === "rect" || layer.type === "ellipse" || layer.type === "text" ? (
        <Section tab="layer" title={t("layer.colors")}>
          <PaintField label={t("layer.fill")} value={layer.fill} allowNone={layer.type !== "text" && !isBase} onChange={(fill) => set({ fill }, "fill")} />
          {isBase ? null : (
            <>
              <Toggle label={t("layer.stroke")} on={Boolean(layer.stroke && layer.strokeWidth)} onChange={(on) => set(on ? { stroke: "#111111", strokeWidth: 2 } : { stroke: undefined, strokeWidth: undefined })} />
              {layer.stroke && layer.strokeWidth ? (
                <>
                  <div className="paint-line">
                    <ColorField label={t("layer.stroke")} value={layer.stroke} swatches={SWATCHES} onChange={(stroke) => set({ stroke }, "stroke")} />
                    <HexInput value={layer.stroke} onChange={(stroke) => set({ stroke }, "stroke")} />
                  </div>
                  <div className="nums">
                    <NumberField label={t("layer.strokeWidth")} unit="mm" value={layer.strokeWidth} min={0.1} max={200} step={0.1} onChange={(strokeWidth) => set({ strokeWidth }, "strokeWidth")} />
                  </div>
                </>
              ) : null}
            </>
          )}
        </Section>
      ) : null}

      {layer.type === "asset" ? <AssetColors layer={layer} set={set} /> : null}

      {isBase ? null : (
        <Section tab="layer" title={t("layer.position")}>
          {layer.locked ? <p className="hint">{t("layer.locked")}</p> : null}
          <div className="nums">
            <NumberField label={t("layer.x")} unit="mm" value={layer.x} min={-5000} max={5000} onChange={(x) => set({ x }, "x")} />
            <NumberField label={t("layer.y")} unit="mm" value={layer.y} min={-5000} max={5000} onChange={(y) => set({ y }, "y")} />
            <NumberField label={t("layer.width")} unit="mm" value={layer.width} min={0.5} max={5000} onChange={(width) => set({ width }, "width")} />
            {layer.type === "text" ? null : <NumberField label={t("layer.height")} unit="mm" value={layer.height} min={0.5} max={5000} onChange={(height) => set({ height }, "height")} />}
            <NumberField label={t("layer.rotation")} unit="°" value={layer.rotation ?? 0} min={-360} max={360} step={5} onChange={(rotation) => set({ rotation: rotation || undefined }, "rotation")} />
            <NumberField label={t("layer.opacity")} unit="%" value={(layer.opacity ?? 1) * 100} min={0} max={100} step={5} onChange={(p) => set({ opacity: p >= 100 ? undefined : p / 100 }, "opacity")} />
            {layer.type === "rect" ? <NumberField label={t("layer.radius")} unit="mm" value={layer.radius ?? 0} min={0} max={1000} onChange={(radius) => set({ radius }, "radius")} /> : null}
          </div>
        </Section>
      )}

      {isBase ? null : (
        <Section tab="layer" title={t("layer.arrange")}>
          <div className="btns">
            <button type="button" disabled={index >= design.layers.length - 1} onClick={() => reorder(index + 1)}>{t("layer.forward")}</button>
            <button type="button" disabled={index <= lowest} onClick={() => reorder(index - 1)}>{t("layer.backward")}</button>
            <button type="button" disabled={index >= design.layers.length - 1} onClick={() => reorder(design.layers.length - 1)}>{t("layer.front")}</button>
            <button type="button" disabled={index <= lowest} onClick={() => reorder(lowest)}>{t("layer.back")}</button>
            <button type="button" onClick={() => set({ locked: layer.locked ? undefined : true })}>{t(layer.locked ? "layer.unlockShort" : "layer.lockShort")}</button>
            <button type="button" onClick={() => set({ visible: !layer.visible })}>{t(layer.visible ? "layer.hideShort" : "layer.showShort")}</button>
            <button type="button" onClick={duplicateSelected}>{t("action.duplicate")}</button>
            <button type="button" className="danger" disabled={layer.locked} onClick={deleteSelected}>{t("action.delete")}</button>
          </div>
        </Section>
      )}
    </div>
  );
}

function AssetColors({ layer, set }: { layer: Extract<Layer, { type: "asset" }>; set(patch: LayerPatch, key?: string): void }) {
  const { t } = useT();
  const names = Object.entries(assets.get(layer.asset)?.colors ?? {});
  if (names.length === 0) return null;
  return (
    <Section tab="layer" title={t("layer.colors")}>
      {names.map(([name, original]) => (
        <Row key={name} label={<span className="cap">{name}</span>}>
          <ColorField
            label={name}
            value={layer.colors?.[name] ?? original}
            swatches={[...new Set([original, "#FFFFFF", "#111111"])]}
            onChange={(c) => set({ colors: { ...layer.colors, [name]: c } }, `color-${name}`)}
          />
        </Row>
      ))}
    </Section>
  );
}
