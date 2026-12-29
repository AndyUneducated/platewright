/** Text fields for plate lettering, which may hold an inline symbol, and the OpenType feature list. */

import { useEffect, useId, useState } from "react";
import { useT } from "../i18n";
import { MAX_TEXT } from "../model/limits";
import { PLACEHOLDER } from "../model/serial";
import type { Plate, TextLayer } from "../model/types";
import { shaper } from "../services";
import { textProblems } from "../text/problems";
import { shapeLayer } from "../text/shaper";
import { SYMBOL_MARK, showSymbols } from "./labels";

/** Edits the text of a layer. The place of its symbol appears as a sign that can be moved or deleted. */
export function LayerTextInput({ layer, onChange, label, testId, id, className, capitals }: {
  layer: TextLayer;
  onChange(text: string): void;
  /** Accessible name, for a field without a <label>. */
  label?: string;
  testId?: string;
  id?: string;
  className?: string;
  /** Asks a phone keyboard for capitals. */
  capitals?: boolean;
}) {
  return (
    <input
      id={id}
      className={className}
      data-testid={testId}
      aria-label={label}
      value={layer.inline ? showSymbols(layer.text) : layer.text}
      maxLength={MAX_TEXT}
      spellCheck={false}
      autoCorrect="off"
      autoComplete="off"
      autoCapitalize={capitals ? "characters" : undefined}
      onChange={(e) => onChange(layer.inline ? e.target.value.replaceAll(SYMBOL_MARK, PLACEHOLDER) : e.target.value)}
    />
  );
}

const MAX_NAMED = 6;

/** What is wrong with the text of a layer, in words. Looks again when its fonts have arrived. */
function useTextNotes(layer: TextLayer, plate: Plate): string[] {
  const { t } = useT();
  const [, setArrived] = useState(0);
  const { text, font } = layer;
  useEffect(() => {
    let live = true;
    // The canvas loads the same fonts and reports what fails.
    shaper.ensure(text, font).then(() => live && setArrived((n) => n + 1), () => {});
    return () => {
      live = false;
    };
  }, [text, font]);
  const { squeezed, cutOff, missing } = textProblems(layer, plate, shapeLayer(shaper, layer));
  return !layer.visible ? [] : [
    ...(missing.length > 0 ? [t("text.missing", { chars: missing.slice(0, MAX_NAMED).join(" ") + (missing.length > MAX_NAMED ? " …" : "") })] : []),
    ...(squeezed ? [t("text.squeezed")] : []),
    ...(cutOff ? [t("text.cutOff")] : []),
    ...(text.length >= MAX_TEXT ? [t("text.full", { limit: MAX_TEXT })] : []),
  ];
}

/** For the header of a collapsed section: shows that one of the texts inside has a notice. */
export function AttentionMark({ layers, plate }: { layers: TextLayer[]; plate: Plate }) {
  return layers.map((layer) => <LayerMark key={layer.id} layer={layer} plate={plate} />);
}

function LayerMark({ layer, plate }: { layer: TextLayer; plate: Plate }) {
  const { t } = useT();
  const notes = useTextNotes(layer, plate);
  if (notes.length === 0) return null;
  // The style sheet shows only the first of several.
  return <span className="mark" data-testid="attention" title={notes.join("\n")}><i aria-hidden="true">!</i><span className="sr">{t("section.attention")}</span></span>;
}

/**
 * Says next to a field what is wrong with its text on the plate. Nothing is corrected: what is on
 * the plate is up to the user.
 */
export function TextNotices({ layer, plate, name }: { layer: TextLayer; plate: Plate; /** Which field it is about, when there are several. */ name?: string }) {
  const notes = useTextNotes(layer, plate);
  // The element is always there: a screen reader announces changes only inside one it knows.
  return (
    <div role="status" className="notes" data-testid="text-notice">
      {notes.map((note) => <p key={note}>{name ? `${name}: ` : ""}{note}</p>)}
    </div>
  );
}

/** Explains the sign, or offers to put the symbol back after it was deleted. */
export function SymbolHint({ layer, onChange }: { layer: TextLayer; onChange(text: string): void }) {
  const { t } = useT();
  if (!layer.inline) return null;
  if (layer.text.includes(PLACEHOLDER)) return <p className="hint">{t("text.symbol", { mark: SYMBOL_MARK })}</p>;
  return (
    <button type="button" className="ghost wide" onClick={() => onChange(layer.text + PLACEHOLDER)}>{t("text.addSymbol", { mark: SYMBOL_MARK })}</button>
  );
}

const readTags = (text: string) => text.split(/[\s,;]+/).filter((tag) => /^[a-z0-9]{4}$/i.test(tag)).slice(0, 20);

export function FeaturesField({ value, onChange }: { value: string[] | undefined; onChange(features: string[] | undefined): void }) {
  const { t } = useT();
  const id = useId();
  const shown = (value ?? []).join(" ");
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="num" htmlFor={id}>
      <span>{t("layer.features")}</span>
      <input
        id={id}
        value={draft ?? shown}
        spellCheck={false}
        autoCorrect="off"
        autoComplete="off"
        autoCapitalize="none"
        maxLength={120}
        onFocus={() => setDraft(shown)}
        onChange={(e) => {
          setDraft(e.target.value);
          const tags = readTags(e.target.value);
          if (tags.join(" ") !== shown) onChange(tags.length > 0 ? tags : undefined);
        }}
        onBlur={() => setDraft(null)}
      />
    </label>
  );
}
