/** Form controls shared by the panels. */

import { useEffect, useId, useState, type ReactNode } from "react";
import { useT } from "../i18n";
import { round } from "../model/geometry";
import { clamp } from "../model/limits";
import { parseNumber, readNumber, type NumberProblem } from "../model/numbers";
import type { LinearGradient, Paint } from "../model/types";
import { useSettings } from "../state/settings";
import { Chevron } from "./Menu";

/** A part of the inspector that can be collapsed. The choice is remembered. */
export function Section({ id, tab, title, aside, attention, children }: {
  /** Stable, whatever the language: collapsed sections are stored by it. */
  id: string;
  tab: string;
  title: string;
  aside?: ReactNode;
  /** Shown in the header while the section is collapsed: an <AttentionMark>. */
  attention?: ReactNode;
  children: ReactNode;
}) {
  const open = useSettings((s) => !s.collapsed.includes(id));
  const uid = useId();
  return (
    <section className={open ? "sec" : "sec closed"} data-tab={tab} data-section={id}>
      <h2>
        <button
          type="button"
          className="fold"
          aria-expanded={open}
          aria-controls={`${uid}-body`}
          aria-labelledby={`${uid}-title ${uid}-mark`}
          aria-describedby={aside === undefined ? undefined : `${uid}-aside`}
          onClick={() => useSettings.getState().setCollapsed(id, open)}
        >
          <Chevron />
          <span id={`${uid}-title`}>{title}</span>
          <span id={`${uid}-mark`} className="marks">{open ? null : attention}</span>
          {aside === undefined ? null : <small id={`${uid}-aside`}>{aside}</small>}
        </button>
      </h2>
      <div id={`${uid}-body`} className="sec-body" hidden={!open}>{open ? children : null}</div>
    </section>
  );
}

export function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="row">
      <span>{label}</span>
      {children}
    </div>
  );
}

export function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange(on: boolean): void }) {
  return (
    <button type="button" className="row toggle-row" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <span>{label}</span>
      <i className={on ? "tog on" : "tog"} aria-hidden="true" />
    </button>
  );
}

/**
 * A number box that lets you clear and retype without fighting back. It is a text box, because a
 * browser's own number box hides what it does not understand, such as a comma in the wrong country.
 * A number out of range is explained while it is typed and becomes the nearest allowed one on leaving.
 */
export function NumberField({ label, of, value, onChange, min, max, step = 1, unit, hideLabel, lazy }: {
  label: string;
  /** What it belongs to, when the panel has another field of the same name. */
  of?: string;
  value: number;
  onChange(value: number): void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  hideLabel?: boolean;
  /** Report the value on Enter or blur instead of on every keystroke. */
  lazy?: boolean;
}) {
  const { t } = useT();
  const id = useId();
  const shown = String(Math.round(value * 100) / 100);
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<NumberProblem | null>(null);
  // After a correction the explanation stays for a moment.
  useEffect(() => {
    if (!problem || draft !== null) return;
    const timer = setTimeout(() => setProblem(null), 4000);
    return () => clearTimeout(timer);
  }, [problem, draft]);
  const change = (n: number) => {
    if (n !== value) onChange(n);
  };
  const type = (text: string) => {
    setDraft(text);
    const entry = readNumber(text, min, max);
    setProblem(entry.problem && !entry.unfinished ? entry.problem : null);
    if (!lazy && !entry.problem && entry.value !== null) change(entry.value);
  };
  const finish = () => {
    setDraft(null);
    if (draft === null || draft === shown) return;
    const entry = readNumber(draft, min, max);
    if (entry.value !== null) change(entry.value);
    setProblem(entry.problem && draft.trim() ? entry.problem : null);
  };
  const range = { min: String(Math.round(min * 100) / 100), max: String(Math.round(max * 100) / 100) };
  return (
    <label className="num" htmlFor={id}>
      <span className={hideLabel ? "sr" : undefined}>{label}</span>
      <input
        id={id}
        role="spinbutton"
        aria-label={of ? `${of}, ${label}` : label}
        aria-valuenow={value}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-invalid={problem !== null && draft !== null}
        aria-describedby={problem ? `${id}-problem` : undefined}
        // The number pad of an iPhone has no minus sign.
        inputMode={min < 0 ? "text" : "decimal"}
        autoComplete="off"
        autoCorrect="off"
        maxLength={20}
        value={draft ?? shown}
        onChange={(e) => type(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) finish();
          else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            const from = parseNumber(draft ?? shown) ?? value;
            type(String(round(clamp(from + (e.key === "ArrowUp" ? step : -step), min, max))));
          }
        }}
        onBlur={finish}
      />
      {unit ? <em aria-hidden="true">{unit}</em> : null}
      {problem ? <small id={`${id}-problem`} role="alert">{problem === "range" ? t("number.range", range) : t("number.invalid")}</small> : null}
    </label>
  );
}

export function Segmented<T extends string | number>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange(value: T): void;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button type="button" key={o.value} className={o.value === value ? "on" : ""} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

const opaque = (color: string) => color.slice(0, 7).toLowerCase();

/** Swatches plus the browser's own colour picker. Alpha of the current colour is kept. */
export function ColorField({ label, value, swatches, onChange }: { label: string; value: string | null; swatches: string[]; onChange(color: string): void }) {
  const { t } = useT();
  const current = value ? opaque(value) : null;
  const alpha = value && value.length === 9 ? value.slice(7) : "";
  const known = swatches.some((s) => opaque(s) === current);
  return (
    <div className="sw" role="group" aria-label={label}>
      {swatches.map((s) => (
        <button
          type="button"
          key={s}
          className={opaque(s) === current ? "on" : ""}
          style={{ background: s }}
          aria-pressed={opaque(s) === current}
          aria-label={t("paint.pick", { label, color: s })}
          title={s}
          onClick={() => onChange(s + alpha)}
        />
      ))}
      <label className={current && !known ? "custom on" : "custom"} title={t("paint.custom")}>
        {current && !known ? <i style={{ background: current }} /> : null}
        <input
          type="color"
          value={current ?? "#000000"}
          aria-label={`${label}: ${t("paint.custom")}`}
          onChange={(e) => onChange(e.target.value.toUpperCase() + alpha)}
        />
      </label>
    </div>
  );
}

export function HexInput({ label, value, onChange }: { label: string; value: string; onChange(color: string): void }) {
  const { t } = useT();
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <input
      className="hex"
      aria-label={`${label}: ${t("paint.hex")}`}
      value={draft}
      spellCheck={false}
      autoCorrect="off"
      maxLength={9}
      onChange={(e) => {
        setDraft(e.target.value);
        const v = e.target.value.trim();
        if (/^#?([0-9a-f]{6}|[0-9a-f]{8})$/i.test(v)) onChange(`#${v.replace("#", "").toUpperCase()}`);
      }}
      onBlur={() => setDraft(value)}
    />
  );
}

export const SWATCHES = ["#FFFFFF", "#111111", "#1849A9", "#F9C80E", "#C8102E"];

/** Solid colour, two-colour gradient or nothing. */
export function PaintField({ label, value, onChange, allowNone }: { label: string; value: Paint | undefined; onChange(paint: Paint | undefined): void; allowNone?: boolean }) {
  const { t } = useT();
  const kind = value === undefined ? "none" : typeof value === "string" ? "solid" : "gradient";
  const first = typeof value === "string" ? value : (value?.stops[0]?.color ?? "#1849A9");
  const setStop = (g: LinearGradient, index: number, color: string) =>
    onChange({ ...g, stops: g.stops.map((s, i) => (i === index ? { ...s, color } : s)) });
  return (
    <div className="paint">
      <Row label={label}>
        <Segmented
          label={label}
          value={kind}
          options={[...(allowNone ? [{ value: "none", label: t("paint.none") }] : []), { value: "solid", label: t("paint.solid") }, { value: "gradient", label: t("paint.gradient") }]}
          onChange={(k) => {
            if (k === kind) return;
            if (k === "none") onChange(undefined);
            else if (k === "solid") onChange(first);
            else onChange({ type: "linear", angle: 90, stops: [{ offset: 0, color: opaque(first) === "#ffffff" ? "#1849A9" : "#FFFFFF" }, { offset: 1, color: first }] });
          }}
        />
      </Row>
      {typeof value === "string" ? (
        <div className="paint-line">
          <ColorField label={label} value={value} swatches={SWATCHES} onChange={onChange} />
          <HexInput label={label} value={value} onChange={onChange} />
        </div>
      ) : null}
      {typeof value === "object" ? (
        <>
          {[0, value.stops.length - 1].map((index, i) => (
            <Row key={i} label={t(i === 0 ? "paint.from" : "paint.to")}>
              <div className="paint-line">
                <ColorField label={`${label}, ${t(i === 0 ? "paint.from" : "paint.to")}`} value={value.stops[index]?.color ?? null} swatches={SWATCHES.slice(0, 3)} onChange={(c) => setStop(value, index, c)} />
                <HexInput label={`${label}, ${t(i === 0 ? "paint.from" : "paint.to")}`} value={value.stops[index]?.color ?? ""} onChange={(c) => setStop(value, index, c)} />
              </div>
            </Row>
          ))}
          <Row label={t("paint.angle")}>
            <NumberField hideLabel label={t("paint.angle")} value={value.angle} min={-360} max={360} step={15} unit="°" onChange={(angle) => onChange({ ...value, angle })} />
          </Row>
        </>
      ) : null}
    </div>
  );
}
