/** Right column on a computer, the panel under the plate on a phone. */

import { useEffect, useState } from "react";
import { pickImage, runExport, saveAsTemplate, saveCurrent } from "../actions";
import { DPIS, type ExportFormat } from "../export";
import { pixelSize } from "../export/png";
import { useT } from "../i18n";
import { addLayer, findLayer, resizePlate, setText, updateRole } from "../model/ops";
import { defaultPart, togglePart, TOGGLE_ROLES } from "../model/parts";
import { randomText, segmentsOf } from "../model/serial";
import type { Design, Layer, Paint, SerialSegment, TextLayer } from "../model/types";
import { useEditor } from "../state/editor";
import { useLibrary } from "../state/library";
import { useUi } from "../state/ui";
import { builtIn } from "../templates/library";
import { addShape, addText } from "./Canvas";
import { ColorField, NumberField, Row, Section, Segmented, Toggle } from "./fields";
import { FontSelect, LayerPanel } from "./LayerPanel";
import { LayerList } from "./LayerList";
import { layerLabel, sizeLabel } from "./labels";
import { LayerTextInput, SymbolHint } from "./TextInput";

const BACKGROUNDS = ["#1849A9", "#F9C80E", "#FFFFFF", "#111111", "#2FB765"];
const INKS = ["#FFFFFF", "#111111", "#C8102E", "#1D2C6B"];

const paintColor = (paint: Paint | undefined): string | null => (typeof paint === "string" ? paint : (paint?.stops.at(-1)?.color ?? null));

export function Inspector({ design }: { design: Design }) {
  const selectedId = useEditor((s) => s.selectedId);
  const selected = findLayer(design, selectedId);
  if (selected) {
    return (
      <>
        <LayerPanel key={selected.id} design={design} layer={selected} />
        <LayerList design={design} />
      </>
    );
  }
  return (
    <>
      <TextSection design={design} />
      <PlateSection design={design} />
      <PartsSection design={design} />
      <OwnElements design={design} />
      <ExportSection design={design} />
      <LayerList design={design} />
    </>
  );
}

function TextSection({ design }: { design: Design }) {
  const { t, language } = useT();
  const { apply } = useEditor.getState();
  const personal = useLibrary((s) => s.templates);
  const template = builtIn.find((m) => m.id === design.templateId) ?? personal.find((x) => x.id === design.templateId);
  const texts = design.layers.filter((l): l is TextLayer => l.type === "text" && l.role !== undefined && l.visible);
  const serial = design.layers.find((l): l is TextLayer => l.type === "text" && l.role === "serial");
  const segments = (template ? segmentsOf(template.serial) : []).flatMap((segment) => {
    const layer = design.layers.find((l): l is TextLayer => l.type === "text" && l.id === segment.layer);
    return layer ? [{ segment, layer }] : [];
  });
  const others = texts.filter((l) => l !== serial && !segments.some((s) => s.layer === l));
  const pattern = template?.serial.pattern;
  const edit = (layer: TextLayer, text: string) => apply((d) => setText(d, layer.id, text), `${layer.id}:text`);
  const randomise = (parts: { layer: TextLayer; format: Pick<SerialSegment, "pattern" | "sample" | "letters"> }[]) =>
    apply((d) => parts.reduce((x, { layer, format }) => (format.pattern ? setText(x, layer.id, randomText(format, layer.text)) : x), d), "random");
  const segmentLabel = (segment: SerialSegment, layer: TextLayer) =>
    segment.label?.[language] ?? layer.name ?? (layer.role ? t(`role.${layer.role}`) : t("type.text"));
  const random = (parts: Parameters<typeof randomise>[0]) =>
    parts.some((p) => p.format.pattern) ? <button type="button" className="ghost" onClick={() => randomise(parts)}>{t("text.random")}</button> : null;
  return (
    <Section tab="text" title={t("text.title")} aside={template?.serial.hint[language]}>
      {segments.length > 0 ? (
        <>
          <div className="serial">
            <div className="segments" role="group" aria-label={t("text.title")}>
              {segments.map(({ segment, layer }) => (
                <label key={layer.id} style={{ flexGrow: Math.max(2, [...segment.sample].length) }}>
                  <span>{segmentLabel(segment, layer)}</span>
                  <LayerTextInput capitals className="big" testId={`segment-${layer.id}`} layer={layer} onChange={(text) => edit(layer, text)} />
                </label>
              ))}
            </div>
            {random(segments.map(({ segment, layer }) => ({ layer, format: segment })))}
          </div>
          {segments.map(({ layer }) => <SymbolHint key={layer.id} layer={layer} onChange={(text) => edit(layer, text)} />)}
        </>
      ) : serial ? (
        <>
          <div className="serial">
            <LayerTextInput capitals className="big" testId="serial-input" label={t("text.title")} layer={serial} onChange={(text) => edit(serial, text)} />
            {pattern ? random([{ layer: serial, format: template.serial }]) : null}
          </div>
          <SymbolHint layer={serial} onChange={(text) => edit(serial, text)} />
        </>
      ) : (
        <>
          <p className="hint">{t("text.none")}</p>
          <button type="button" className="ghost wide" onClick={() => apply((d) => defaultPart(d, "serial").reduce((x, l) => addLayer(x, l), d))}>{t("text.addSerial")}</button>
        </>
      )}
      <p className="hint">{t("text.hint")}</p>
      {others.length > 0 ? (
        <div className="others">
          <h3>{t("text.other")}</h3>
          {others.map((l) => (
            <label key={l.id}>
              <span>{l.role ? t(`role.${l.role}`) : layerLabel(l, t)}</span>
              <LayerTextInput layer={l} onChange={(text) => edit(l, text)} />
            </label>
          ))}
        </div>
      ) : null}
    </Section>
  );
}

function PlateSection({ design }: { design: Design }) {
  const { t } = useT();
  const { apply } = useEditor.getState();
  const base = design.layers.find((l) => l.role === "base" && l.type === "rect");
  const serial = design.layers.find((l): l is TextLayer => l.type === "text" && l.role === "serial");
  const border = design.layers.find((l) => l.role === "border" && l.type === "rect" && l.stroke);
  const background = base?.type === "rect" ? paintColor(base.fill) : null;
  const ink = serial ? paintColor(serial.fill) : null;
  const setBackground = (fill: string) =>
    apply((d) => (base ? updateRole(d, "base", { fill, visible: true }) : defaultPart(d, "base").reduce((x, l) => addLayer(x, { ...l, fill } as Layer, 0), d)), "background");
  const setInk = (fill: string) =>
    apply((d) => {
      // A symbol in the text keeps the colour of the letters if it had it.
      // Lettering drawn with an outline in its own colour (to make it bolder) keeps the two in step.
      const layers = d.layers.map((l) => {
        if (l.type !== "text" || (l.role !== "serial" && l.role !== "serial-2")) return l;
        const { inline } = l;
        const symbol = inline?.colors ? { inline: { ...inline, colors: Object.fromEntries(Object.entries(inline.colors).map(([k, c]) => [k, c === l.fill ? fill : c])) } } : {};
        return { ...l, ...symbol, fill, ...(l.stroke && l.stroke === l.fill ? { stroke: fill } : {}) };
      });
      return { ...d, layers };
    }, "ink");
  const { plate } = design;
  return (
    <Section tab="style" title={t("plate.title")}>
      <Row label={t("plate.background")}><ColorField label={t("plate.background")} value={background} swatches={BACKGROUNDS} onChange={setBackground} /></Row>
      {serial ? <Row label={t("plate.characters")}><ColorField label={t("plate.characters")} value={ink} swatches={INKS} onChange={setInk} /></Row> : null}
      {border?.type === "rect" ? (
        <Row label={t("plate.border")}>
          <ColorField label={t("plate.border")} value={border.stroke ?? null} swatches={["#FFFFFF", "#111111"]} onChange={(stroke) => apply((d) => ({ ...d, layers: d.layers.map((l) => (l.role === "border" && l.type === "rect" ? (l.stroke ? { ...l, stroke } : { ...l, fill: stroke }) : l)) }), "border")} />
        </Row>
      ) : null}
      {serial ? <Row label={t("plate.typeface")}><FontSelect value={serial.font} onChange={(font) => apply((d) => updateRole(d, "serial", { font }))} /></Row> : null}
      <Row label={t("plate.size")}>
        <div className="size">
          <NumberField lazy hideLabel label={t("plate.width")} value={plate.width} min={10} max={2000} onChange={(width) => apply((d) => resizePlate(d, { ...d.plate, width }))} />
          <span>×</span>
          <NumberField lazy hideLabel label={t("plate.height")} value={plate.height} min={10} max={2000} unit="mm" onChange={(height) => apply((d) => resizePlate(d, { ...d.plate, height }))} />
        </div>
      </Row>
      <Row label={t("plate.corner")}>
        <NumberField hideLabel label={t("plate.corner")} value={plate.cornerRadius} min={0} max={1000} unit="mm" onChange={(cornerRadius) => apply((d) => ({ ...d, plate: { ...d.plate, cornerRadius } }), "corner")} />
      </Row>
    </Section>
  );
}

function PartsSection({ design }: { design: Design }) {
  const { t } = useT();
  const { apply } = useEditor.getState();
  return (
    <Section tab="parts" title={t("parts.title")} aside={t("parts.hint")}>
      {TOGGLE_ROLES.map((role) => (
        <Toggle key={role} label={t(`role.${role}`)} on={design.layers.some((l) => l.role === role && l.visible)} onChange={(on) => apply((d) => togglePart(d, role, on))} />
      ))}
    </Section>
  );
}

function OwnElements({ design }: { design: Design }) {
  const { t } = useT();
  const { select } = useEditor.getState();
  const own = design.layers.filter((l) => !l.role).reverse();
  return (
    <Section tab="parts" title={t("own.title")}>
      {own.length > 0 ? (
        <ul className="own">
          {own.map((l) => (
            <li key={l.id}>
              <button type="button" className={l.visible ? "" : "off"} onClick={() => select(l.id)}>{layerLabel(l, t)}</button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="add">
        <button type="button" onClick={() => addText(design, t("own.newText"))}>{t("own.addText")}</button>
        <button type="button" onClick={() => addShape(design)}>{t("own.addShape")}</button>
        <button type="button" onClick={pickImage}>{t("own.addImage")}</button>
      </div>
    </Section>
  );
}

function ExportSection({ design }: { design: Design }) {
  const { t } = useT();
  const { exportSettings: s, setExport } = useUi();
  const [busy, setBusy] = useState(false);
  const px = pixelSize(design.plate.width, design.plate.height, s.dpi);
  const alive = useAlive();
  const run = async () => {
    setBusy(true);
    await runExport();
    if (alive.current) setBusy(false);
  };
  return (
    <Section tab="export" title={t("export.title")} aside={t("export.subtitle")}>
      <div className="exp" role="group" aria-label={t("export.format")}>
        {(["svg", "png", "pdf"] as ExportFormat[]).map((f) => (
          <button type="button" key={f} className={s.format === f ? "on" : ""} aria-pressed={s.format === f} onClick={() => setExport({ format: f })}>{f.toUpperCase()}</button>
        ))}
      </div>
      <Row label={t("export.physical")}><b>{sizeLabel(design.plate)}</b></Row>
      {s.format === "svg" ? (
        <>
          <Toggle label={t("export.editable")} on={s.editable} onChange={(editable) => setExport({ editable })} />
          <p className="hint">{t("export.editableHint")}</p>
        </>
      ) : null}
      {s.format === "png" ? (
        <>
          <Row label={t("export.dpi")}>
            <Segmented label={t("export.dpi")} value={s.dpi} options={DPIS.map((d) => ({ value: d, label: String(d) }))} onChange={(dpi) => setExport({ dpi })} />
          </Row>
          <Row label={t("export.pixels", { dpi: s.dpi })}><b>{px.width} × {px.height} px</b></Row>
          <Toggle label={t("export.transparent")} on={s.transparent} onChange={(transparent) => setExport({ transparent })} />
        </>
      ) : null}
      <button type="button" className="primary wide" data-testid="export-button" disabled={busy} onClick={() => void run()}>
        {busy ? t("export.busy") : t("export.button", { format: s.format.toUpperCase() })}
      </button>
      <button type="button" className="ghost wide only-m" onClick={() => void saveCurrent()}>☆ {t("export.saveCollection")}</button>
      <button type="button" className="ghost wide" onClick={() => void saveAsTemplate(design)}>{t("export.saveTemplate")}</button>
      <p className="notice">{t("export.notice")}</p>
    </Section>
  );
}

function useAlive() {
  const [ref] = useState(() => ({ current: true }));
  useEffect(() => {
    ref.current = true;
    return () => {
      ref.current = false;
    };
  }, [ref]);
  return ref;
}
