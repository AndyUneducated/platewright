/** The order of the blank plates. It knows nothing of the index, so the end-to-end tests use it as well. */

import { BLANK_COUNTRIES, FORMAT_KINDS, type Template } from "../model/types";
import { ORDERED } from "./subdivisions";

type Formatted = Pick<Template, "plateFormat">;

/** Place of a plate among those of its region: format by format, the neutral plate before the coloured one and the styles, then what follows no format. */
const formatRank = ({ plateFormat: f }: Formatted): number => (f ? f.order * FORMAT_KINDS.length + FORMAT_KINDS.indexOf(f.kind) : Infinity);

export function byFormat(a: Formatted, b: Formatted): number {
  const [x, y] = [formatRank(a), formatRank(b)];
  // Infinity minus itself is no number.
  return x === y ? 0 : x - y;
}

/** By collection, then by group, then by format. */
export function byBlankGroup(a: Formatted & Pick<Template, "country" | "subdivision">, b: typeof a): number {
  const groupOf = (t: typeof a) => (ORDERED[t.country] ?? []).indexOf(t.subdivision ?? "");
  return BLANK_COUNTRIES.indexOf(a.country) - BLANK_COUNTRIES.indexOf(b.country) || groupOf(a) - groupOf(b) || byFormat(a, b);
}
