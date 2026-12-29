/** Right column on a computer, the panel under the plate on a phone. */

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { pickImage, runExport, saveCurrent } from "../actions";
import { DPIS, MIME, type ExportFormat } from "../export";
import { sharesFiles } from "../export/deliver";
import { pixelSize } from "../export/png";
import { useT } from "../i18n";
import { addLayer, editText, findLayer, randomSerial, resizePlate, serialParts, updateRole, wrongCheck } from "../model/ops";
import { localName, numbered } from "../model/names";
import { defaultPart, togglePart, TOGGLE_ROLES } from "../model/parts";
import type { Design, Layer, Paint, Template, TextLayer } from "../model/types";
import { useEditor } from "../state/editor";
import { useUi, type PhoneTab } from "../state/ui";
import { addShape, addText } from "./Canvas";
import { ColorField, NumberField, Row, Section, Segmented, Toggle } from "./fields";
import { FontSelect, LayerPanel } from "./LayerPanel";
import { LayerList } from "./LayerList";
import { layerLabel, sizeLabel } from "./labels";
import { AddSymbol, AttentionMark, LayerTextInput, TextNotices } from "./TextInput";
import { clearBlanks, isHeld } from "./still";
import { useTemplate } from "./useTemplate";

const BACKGROUNDS = ["#1849A9", "#F9C80E", "#FFFFFF", "#111111", "#2FB765"];
const INKS = ["#FFFFFF", "#111111", "#C8102E", "#1D2C6B"];

const paintColor = (paint: Paint | undefined): string | null => (typeof paint === "string" ? paint : (paint?.stops.at(-1)?.color ?? null));

export function Inspector({ design }: { design: Design }) {
  const selectedId = useEditor((s) => s.selectedId);
  const selected = findLayer(design, selectedId);
  // Here, because it takes a moment: the overview has its full length at once when it comes back.
  const template = useTemplate(design.templateId);
  const top = useRef<HTMLSpanElement>(null);
  const places = useRef<Places>({});
  // The list of layers is the same one in both views, so a pressed row stays where it is.
  return (
    <>
      <span ref={top} hidden />
      {selected ? <Properties design={design} layer={selected} top={top} /> : <Overview design={design} template={template} top={top} places={places} />}
      <LayerList design={design} />
    </>
  );
}

/** How far each tab of the overview was scrolled. On a computer the tab never changes. */
type Places = Partial<Record<PhoneTab, number>>;

function Properties({ design, layer, top }: { design: Design; layer: Layer; top: RefObject<HTMLElement> }) {
  const { id } = layer;
  const shown = useRef(false);
  // The first layer that is selected is shown from its name on; the next one keeps the place, to compare the two.
  useLayoutEffect(() => {
    const panel = top.current?.parentElement;
    if (panel && !isHeld(panel)) {
      clearBlanks(panel);
      if (!shown.current) panel.scrollTop = 0;
    }
    shown.current = true;
  }, [top, id]);
  return <LayerPanel key={layer.id} design={design} layer={layer} />;
}

function Overview({ design, template, top, places }: { design: Design; template: Template | null; top: RefObject<HTMLElement>; places: RefObject<Places> }) {
  const tab = useUi((s) => s.tab);
  useLayoutEffect(() => {
    const [panel, known] = [top.current?.parentElement, places.current];
    if (!panel || !known) return;
    if (!isHeld(panel)) {
      clearBlanks(panel);
      panel.scrollTop = known[tab] ?? 0;
    }
    // Runs before the sections are taken away.
    return () => void (known[tab] = panel.scrollTop);
  }, [tab, top, places]);
  return (
    <>
      <TextSection design={design} />
      <PlateSection design={design} />
      <PartsSection design={design} />
      <OwnElements design={design} />
      <ExportSection design={design} />
      <AboutSection template={template} />
    </>
  );
}

function TextSection({ design }: { design: Design }) {
  const { t, language } = useT();
  const { apply } = useEditor.getState();
  const format = design.serial;
  // One that is switched off keeps its place: the rows below, and every section after them, do not move when a part is switched.
  const texts = design.layers.filter((l): l is TextLayer => l.type === "text" && l.role !== undefined);
  const serial = design.layers.find((l): l is TextLayer => l.type === "text" && l.role === "serial");
  const parts = serialParts(design);
  const segments = format?.segments?.some((s) => parts.some(({ layer }) => layer.id === s.layer)) ? parts : [];
  const others = texts.filter((l) => l !== serial && !segments.some((s) => s.layer === l));
  const nameOf = (l: Layer) => (l.name ? localName(l.name, language) : l.role ? t(`role.${l.role}`) : t("type.text"));
  const names = numbered([...segments.map(({ part, layer }) => part.label?.[language] ?? nameOf(layer)), ...others.map(nameOf)]);
  const edit = (layer: TextLayer, text: string) => apply((d) => editText(d, layer.id, text), `${layer.id}:text`);
  const random = parts.some(({ part }) => part.pattern)
    ? <button type="button" className="ghost" onClick={() => apply((d) => randomSerial(d), "random")}>{t("text.random")}</button>
    : null;
  const checkLetter = wrongCheck(design);
  return (
    <Section id="text" tab="text" title={t("text.title")} aside={format?.hint[language]} attention={<AttentionMark layers={[...segments.map((s) => s.layer), ...(serial && segments.length === 0 ? [serial] : []), ...others]} plate={design.plate} />}>
      {segments.length > 0 ? (
        <>
          <div className="serial">
            <div className="segments" role="group" aria-label={t("text.title")}>
              {segments.map(({ part, layer }, i) => (
                <label key={layer.id} style={{ flexGrow: Math.max(2, [...part.sample].length) }}>
                  <span>{names[i]}</span>
                  <LayerTextInput capitals className="big" testId={`segment-${layer.id}`} layer={layer} onChange={(text) => edit(layer, text)} />
                </label>
              ))}
            </div>
            {random}
          </div>
          {segments.map(({ layer }, i) => <TextNotices key={layer.id} layer={layer} plate={design.plate} name={names[i]} />)}
          {segments.map(({ layer }) => <AddSymbol key={layer.id} layer={layer} onChange={(text) => edit(layer, text)} />)}
        </>
      ) : serial ? (
        <>
          <div className="serial">
            <LayerTextInput capitals className="big" testId="serial-input" label={t("text.title")} layer={serial} onChange={(text) => edit(serial, text)} />
            {random}
          </div>
          <TextNotices layer={serial} plate={design.plate} />
          <AddSymbol layer={serial} onChange={(text) => edit(serial, text)} />
        </>
      ) : (
        <>
          <p className="hint">{t("text.none")}</p>
          <button type="button" className="ghost wide" onClick={() => apply((d) => defaultPart(d, "serial").reduce((x, l) => addLayer(x, l), d))}>{t("text.addSerial")}</button>
        </>
      )}
      {checkLetter ? <p className="hint" data-testid="check-letter">{t("text.check", { letter: checkLetter })}</p> : null}
      {others.length > 0 ? (
        <div className="others">
          <h3>{t("text.other")}</h3>
          {others.map((l, i) => (
            <div key={l.id}>
              <label className={l.visible ? undefined : "off"}>
                <span>{names[segments.length + i]}</span>
                <LayerTextInput disabled={!l.visible} layer={l} onChange={(text) => edit(l, text)} />
              </label>
              <TextNotices layer={l} plate={design.plate} />
            </div>
          ))}
        </div>
      ) : null}
    </Section>
  );
}

/** What the template's author wrote down: what is approximated, and the pages it was checked against. */
function AboutSection({ template }: { template: Template | null }) {
  const { t } = useT();
  const sources = template?.sources ?? [];
  if (!template?.notes && sources.length === 0) return null;
  return (
    <Section id="about" tab="text" title={t("about.title")}>
      <details className="about" data-testid="about-template">
        <summary>{t("about.show")}</summary>
        {template?.notes ? <p>{template.notes}</p> : null}
        {sources.length > 0 ? (
          <>
            <h3>{t("about.sources")}</h3>
            <ul>{sources.map((s) => <li key={s}><a href={s} target="_blank" rel="noreferrer">{s.replace(/^https?:\/\/(www\.)?/, "")}</a></li>)}</ul>
          </>
        ) : null}
      </details>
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
  // Rounder than half the shorter side cannot be drawn.
  const roundest = Math.min(plate.width, plate.height) / 2;
  return (
    <Section id="plate" tab="style" title={t("plate.title")}>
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
        <NumberField hideLabel label={t("plate.corner")} value={Math.min(plate.cornerRadius, roundest)} min={0} max={roundest} unit="mm" onChange={(cornerRadius) => apply((d) => ({ ...d, plate: { ...d.plate, cornerRadius } }), "corner")} />
      </Row>
    </Section>
  );
}

function PartsSection({ design }: { design: Design }) {
  const { t } = useT();
  const { apply } = useEditor.getState();
  return (
    <Section id="parts" tab="parts" title={t("parts.title")}>
      {TOGGLE_ROLES.map((role) => (
        <Toggle key={role} label={t(`role.${role}`)} on={design.layers.some((l) => l.role === role && l.visible)} onChange={(on) => apply((d) => togglePart(d, role, on))} />
      ))}
    </Section>
  );
}

function OwnElements({ design }: { design: Design }) {
  const { t, language } = useT();
  const { select } = useEditor.getState();
  const own = design.layers.filter((l) => !l.role).reverse();
  const names = numbered(own.map((l) => layerLabel(l, t, language)));
  return (
    <Section id="own" tab="parts" title={t("own.title")}>
      {/* Above the list, so that they stay in place when it grows. */}
      <div className="add">
        <button type="button" onClick={() => addText(design, t("own.newText"))}>{t("own.addText")}</button>
        <button type="button" onClick={() => addShape(design)}>{t("own.addShape")}</button>
        <button type="button" onClick={pickImage}>{t("own.addImage")}</button>
      </div>
      {own.length > 0 ? (
        <ul className="own">
          {own.map((l, i) => (
            <li key={l.id}>
              <button type="button" className={l.visible ? "" : "off"} onClick={() => select(l.id)}>{names[i]}</button>
            </li>
          ))}
        </ul>
      ) : null}
    </Section>
  );
}

function ExportSection({ design }: { design: Design }) {
  const { t } = useT();
  const { exportSettings: s, setExport } = useUi();
  const [busy, setBusy] = useState(false);
  const px = pixelSize(design.plate.width, design.plate.height, s.dpi);
  const alive = useAlive();
  const share = sharesFiles(MIME[s.format], `plate.${s.format}`);
  const format = s.format.toUpperCase();
  const run = async (how: "share" | "download") => {
    setBusy(true);
    await runExport(undefined, how);
    if (alive.current) setBusy(false);
  };
  return (
    <Section id="export" tab="export" title={t("export.title")}>
      <div className="exp" role="group" aria-label={t("export.format")}>
        {(["svg", "png", "pdf"] as ExportFormat[]).map((f) => (
          <button type="button" key={f} className={s.format === f ? "on" : ""} aria-pressed={s.format === f} onClick={() => setExport({ format: f })}>{f.toUpperCase()}</button>
        ))}
      </div>
      <Row label={t("export.physical")}><b>{sizeLabel(design.plate)}</b></Row>
      {s.format === "svg" ? <Toggle label={t("export.editable")} on={s.editable} onChange={(editable) => setExport({ editable })} /> : null}
      {s.format === "png" ? (
        <>
          <Row label={t("export.dpi")}>
            <Segmented label={t("export.dpi")} value={s.dpi} options={DPIS.map((d) => ({ value: d, label: String(d) }))} onChange={(dpi) => setExport({ dpi })} />
          </Row>
          <Row label={t("export.pixels", { dpi: s.dpi })}><b>{px.width} × {px.height} px</b></Row>
          <Toggle label={t("export.transparent")} on={s.transparent} onChange={(transparent) => setExport({ transparent })} />
        </>
      ) : null}
      <button type="button" className="primary wide" data-testid="export-button" disabled={busy} onClick={() => void run("share")}>
        {busy ? t("export.busy") : t(share ? "export.share" : "export.button", { format })}
      </button>
      {share ? <button type="button" className="ghost wide" data-testid="download-button" disabled={busy} onClick={() => void run("download")}>{t("export.download", { format })}</button> : null}
      <button type="button" className="ghost wide only-m" onClick={() => void saveCurrent()}>☆ {t("export.saveCollection")}</button>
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
