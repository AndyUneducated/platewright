/**
 * Joined Arabic letters without a shaping engine. Unicode has a character for each contextual
 * form, and the bundled Arabic font contains them, so letters are swapped for the right form.
 * This covers Arabic and Persian words on plates. Marks and other scripts wait for HarfBuzz (M4).
 */

/** Forms in the order isolated, final, initial, medial. Letters that never join forward have two. */
const FORMS = new Map<string, string[]>();
for (const [from, to] of [[0xfb50, 0xfbff], [0xfe80, 0xfefc]] as const) {
  for (let code = from; code <= to; code++) {
    const form = String.fromCodePoint(code);
    const base = form.normalize("NFKC");
    if (base === form || /\s/.test(base)) continue;
    // Lam-alef ligatures normalise to two letters; other multi-letter ligatures are not used.
    if ([...base].length > 1 && code < 0xfef5) continue;
    const forms = FORMS.get(base) ?? [];
    if (forms.length < 4) FORMS.set(base, [...forms, form]);
  }
}

const joinsForward = (forms: string[] | undefined) => forms?.length === 4;
const joinsBack = (forms: string[] | undefined) => (forms?.length ?? 0) >= 2;

/** Contextual forms of a run of Arabic text, in visual order (leftmost first). */
export function shapeArabic(text: string): { form: string; base: string }[] {
  const letters: string[] = [];
  for (const char of text) {
    const previous = letters.at(-1);
    if (previous && FORMS.has(previous + char)) letters[letters.length - 1] = previous + char;
    else letters.push(char);
  }
  const out = letters.map((base, i) => {
    const forms = FORMS.get(base);
    if (!forms) return { form: base, base };
    const before = joinsForward(FORMS.get(letters[i - 1] ?? "")) && joinsBack(forms);
    const after = joinsForward(forms) && joinsBack(FORMS.get(letters[i + 1] ?? ""));
    const index = before && after ? 3 : after ? 2 : before ? 1 : 0;
    return { form: forms[index] ?? base, base };
  });
  return out.reverse();
}
