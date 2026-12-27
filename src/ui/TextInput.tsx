/** Text fields for plate lettering, which may hold an inline symbol, and the OpenType feature list. */

import { useId, useState } from "react";
import { useT } from "../i18n";
import { PLACEHOLDER } from "../model/serial";
import type { TextLayer } from "../model/types";
import { SYMBOL_MARK, showSymbols } from "./labels";

/** Edits the text of a layer. The place of its symbol appears as a sign that can be moved or deleted. */
export function LayerTextInput({ layer, onChange, label, testId, id, className, capitals, maxLength = 200 }: {
  layer: TextLayer;
  onChange(text: string): void;
  /** Accessible name, for a field without a <label>. */
  label?: string;
  testId?: string;
  id?: string;
  className?: string;
  /** Asks a phone keyboard for capitals. */
  capitals?: boolean;
  maxLength?: number;
}) {
  return (
    <input
      id={id}
      className={className}
      data-testid={testId}
      aria-label={label}
      value={layer.inline ? showSymbols(layer.text) : layer.text}
      maxLength={maxLength}
      spellCheck={false}
      autoComplete="off"
      autoCapitalize={capitals ? "characters" : undefined}
      onChange={(e) => onChange(layer.inline ? e.target.value.replaceAll(SYMBOL_MARK, PLACEHOLDER) : e.target.value)}
    />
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
