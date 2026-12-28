import type { Translate } from "../i18n";
import type { Language } from "../state/settings";
import { localName } from "../model/names";
import { PLACEHOLDER } from "../model/serial";
import type { Layer } from "../model/types";

/**
 * Text fields show U+FFFC, which most systems draw as nothing, as this sign. It is unlikely to be
 * typed for its own sake.
 */
export const SYMBOL_MARK = "◈";
export const showSymbols = (text: string) => text.replaceAll(PLACEHOLDER, SYMBOL_MARK);

/** Name of a layer in lists: its own name, its text, or its role or type. */
export function layerLabel(layer: Layer, t: Translate, language: Language): string {
  if (layer.name) return localName(layer.name, language);
  const kind = layer.role ? t(`role.${layer.role}`) : t(`type.${layer.type}`);
  if (layer.type === "text" && layer.text.trim()) return `${kind} “${showSymbols(layer.text.trim()).slice(0, 18)}”`;
  return kind;
}

export const mm = (n: number) => String(Math.round(n * 10) / 10);
export const sizeLabel = (plate: { width: number; height: number }) => `${mm(plate.width)} × ${mm(plate.height)} mm`;
