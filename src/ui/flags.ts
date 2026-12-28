/**
 * The flag of every country that has templates, by ISO code, as data URLs. The files are from
 * country-flag-icons, see src/assets/flags/README.md. Import this module only on demand: it holds them all.
 */

const files = import.meta.glob<string>("../assets/flags/*.svg", { eager: true, query: "?inline", import: "default" });

export const flags: Record<string, string> = Object.fromEntries(Object.entries(files).map(([file, url]) => [file.slice(-6, -4).toUpperCase(), url]));
