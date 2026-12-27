/** Form controls shared by the panels. */

import { useEffect, useId, useState, type ReactNode } from "react";
import { useT } from "../i18n";
import type { LinearGradient, Paint } from "../model/types";

export function Section({ tab, title, aside, children }: { tab: string; title: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="sec" data-tab={tab}>
      <h2>
        {title} {aside ? <small>{aside}</small> : null}
      </h2>
      {children}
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

/** A number box that lets you clear and retype without fighting back. */
export function NumberField({ label, value, onChange, min, max, step = 1, unit, hideLabel, lazy }: {
  label: string;
  value: number;
  onChange(value: number): void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  hideLabel?: boolean;
  /** Report the value on Enter or blur instead of on every keystroke. */
  lazy?: boolean;
}) {
  const id = useId();
  const shown = String(Math.round(value * 100) / 100);
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (text: string) => {
    const n = Number(text.replace(",", "."));
    if (text.trim() === "" || !Number.isFinite(n)) return;
    if ((min !== undefined && n < min) || (max !== undefined && n > max)) return;
    if (n !== value) onChange(n);
  };
  return (
    <label className="num" htmlFor={id}>
      <span className={hideLabel ? "sr" : undefined}>{label}</span>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        value={draft ?? shown}
        min={min}
        max={max}
        step={step}
        onFocus={() => setDraft(shown)}
        onChange={(e) => {
          setDraft(e.target.value);
          if (!lazy) commit(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit(e.currentTarget.value);
        }}
        onBlur={(e) => {
          commit(e.target.value);
          setDraft(null);
        }}
      />
      {unit ? <em aria-hidden="true">{unit}</em> : null}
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

export function HexInput({ value, onChange }: { value: string; onChange(color: string): void }) {
  const { t } = useT();
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <input
      className="hex"
      aria-label={t("paint.hex")}
      value={draft}
      spellCheck={false}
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
          <HexInput value={value} onChange={onChange} />
        </div>
      ) : null}
      {typeof value === "object" ? (
        <>
          {[0, value.stops.length - 1].map((index, i) => (
            <Row key={i} label={t(i === 0 ? "paint.from" : "paint.to")}>
              <div className="paint-line">
                <ColorField label={`${label}, ${t(i === 0 ? "paint.from" : "paint.to")}`} value={value.stops[index]?.color ?? null} swatches={SWATCHES.slice(0, 3)} onChange={(c) => setStop(value, index, c)} />
                <HexInput value={value.stops[index]?.color ?? ""} onChange={(c) => setStop(value, index, c)} />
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
