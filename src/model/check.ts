/** Check characters: the last character of some registrations is computed from the others. */

/** Takes a registration without spaces and gives the right last character, or null when it has another shape. */
type CheckRule = (registration: string) => string | null;

const letterValue = (letter: string) => letter.charCodeAt(0) - 64; // A = 1 to Z = 26

export const CHECKS = {
  /** Singapore: the last two prefix letters and four digits, weighted, modulo 19. */
  sg: (registration) => {
    const [, prefix, number] = /^([A-Z]{1,3})(\d{1,4})[A-Z]$/.exec(registration) ?? [];
    if (!prefix || !number) return null;
    const letters = prefix.length === 1 ? [0, letterValue(prefix)] : [...prefix.slice(-2)].map(letterValue);
    const values = [...letters, ...[...number.padStart(4, "0")].map(Number)];
    const sum = [9, 4, 5, 4, 3, 2].reduce((total, weight, i) => total + weight * (values[i] ?? 0), 0);
    return "AZYXUTSRPMLKJHGEDCB".charAt(sum % 19);
  },
} satisfies Record<string, CheckRule>;

export type CheckId = keyof typeof CHECKS;

export const isCheckId = (id: unknown): id is CheckId => typeof id === "string" && Object.hasOwn(CHECKS, id);
