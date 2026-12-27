/**
 * Every font Platewright can draw with. Only open licences are allowed (OFL-1.1, Apache-2.0).
 * The files come from the @fontsource packages named here; see docs/FONTS.md.
 * To add a font: install the package, add an entry, run `npm run fonts-doc`.
 */

export type Script =
  | "latin" | "cyrillic" | "greek" | "han" | "kana" | "hangul" | "arabic" | "hebrew"
  | "thai" | "lao" | "khmer" | "myanmar" | "devanagari" | "bengali" | "tamil" | "sinhala" | "tibetan"
  | "georgian" | "armenian" | "ethiopic" | "syllabics";
export type FontStyle = "plate" | "sans" | "serif" | "script";

export interface FontInfo {
  /** Shown in the font menu. */
  label: string;
  /** Short description of what it is good for, for template authors. */
  use: string;
  family: string;
  /** Folder name under node_modules/@fontsource. */
  package: string;
  weight: number;
  /** Uses the italic files of the package. */
  italic?: true;
  licence: "OFL-1.1" | "Apache-2.0";
  source: string;
  style: FontStyle;
  scripts: Script[];
  /** Height of a capital letter divided by the em size. */
  capHeight: number;
  /**
   * Horizontal scale for Chinese, Japanese and Korean characters set in this font. Condensed
   * plate faces need condensed ideographs: on Chinese plates 京 is 45 mm wide and 90 mm tall.
   */
  cjkWidth?: number;
  /** Fonts tried, in order, for characters this one does not have. */
  fallback: FontId[];
}

const google = (name: string) => `https://fonts.google.com/specimen/${name}`;
/** One font per script, for every font that has nothing better. A font's own id in its chain is harmless. */
const WORLD = [
  "noto-sans-arabic", "noto-sans-hebrew", "noto-sans-thai", "noto-sans-lao", "noto-sans-khmer", "noto-sans-myanmar",
  "noto-sans-devanagari", "noto-sans-bengali", "noto-sans-tamil", "noto-sans-sinhala", "noto-serif-tibetan",
  "noto-sans-georgian", "noto-sans-armenian", "noto-sans-ethiopic", "noto-sans-syllabics",
] as const;
const LATIN_FALLBACK = ["noto-sans", "noto-sans-sc", "noto-sans-jp", "noto-sans-kr", ...WORLD] as const;

const define = <const K extends string>(fonts: Record<K, Omit<FontInfo, "fallback"> & { fallback: readonly string[] }>) =>
  fonts as unknown as Record<K, FontInfo>;

export const FONTS = define({
  "barlow-condensed": {
    label: "Barlow Condensed", use: "Narrow plate characters: China, legends, long serials",
    family: "Barlow Condensed", package: "barlow-condensed", weight: 600, licence: "OFL-1.1", source: google("Barlow+Condensed"),
    style: "plate", scripts: ["latin"], capHeight: 0.7, cjkWidth: 0.52, fallback: LATIN_FALLBACK,
  },
  "barlow-semi-condensed": {
    label: "Barlow Semi Condensed", use: "Medium-width plate characters: United States dies",
    family: "Barlow Semi Condensed", package: "barlow-semi-condensed", weight: 600, licence: "OFL-1.1", source: google("Barlow+Semi+Condensed"),
    style: "plate", scripts: ["latin"], capHeight: 0.7, fallback: LATIN_FALLBACK,
  },
  "saira-condensed": {
    label: "Saira Condensed", use: "Squarish narrow characters",
    family: "Saira Condensed", package: "saira-condensed", weight: 600, licence: "OFL-1.1", source: google("Saira+Condensed"),
    style: "plate", scripts: ["latin"], capHeight: 0.688, fallback: LATIN_FALLBACK,
  },
  "saira-semi-condensed": {
    label: "Saira Semi Condensed", use: "Squarish medium-width characters",
    family: "Saira Semi Condensed", package: "saira-semi-condensed", weight: 600, licence: "OFL-1.1", source: google("Saira+Semi+Condensed"),
    style: "plate", scripts: ["latin"], capHeight: 0.688, fallback: LATIN_FALLBACK,
  },
  "share-tech-mono": {
    label: "Share Tech Mono", use: "Equal-width characters in the spirit of FE-Schrift, zero with a slash; thin, so add a stroke",
    family: "Share Tech Mono", package: "share-tech-mono", weight: 400, licence: "OFL-1.1", source: google("Share+Tech+Mono"),
    style: "plate", scripts: ["latin"], capHeight: 0.7, fallback: LATIN_FALLBACK,
  },
  "share-tech": {
    label: "Share Tech", use: "FE-Schrift character with a plain zero; thin, so add a stroke",
    family: "Share Tech", package: "share-tech", weight: 400, licence: "OFL-1.1", source: google("Share+Tech"),
    style: "plate", scripts: ["latin"], capHeight: 0.7, fallback: LATIN_FALLBACK,
  },
  gidole: {
    label: "Gidole", use: "DIN 1451 lookalike; thin, so add a stroke",
    family: "Gidole", package: "gidole", weight: 400, licence: "OFL-1.1", source: "https://github.com/larsenwork/Gidole",
    style: "plate", scripts: ["latin", "cyrillic", "greek"], capHeight: 0.691, fallback: LATIN_FALLBACK,
  },
  overpass: {
    label: "Overpass", use: "Wide characters based on Highway Gothic: UK, Latin America",
    family: "Overpass", package: "overpass", weight: 700, licence: "OFL-1.1", source: google("Overpass"),
    style: "plate", scripts: ["latin", "cyrillic"], capHeight: 0.7, fallback: LATIN_FALLBACK,
  },
  oswald: {
    label: "Oswald", use: "Heavy narrow gothic for state names",
    family: "Oswald", package: "oswald", weight: 600, licence: "OFL-1.1", source: google("Oswald"),
    style: "plate", scripts: ["latin", "cyrillic"], capHeight: 0.81, fallback: LATIN_FALLBACK,
  },
  "big-shoulders": {
    label: "Big Shoulders", use: "Very narrow, tall characters",
    family: "Big Shoulders Display", package: "big-shoulders-display", weight: 700, licence: "OFL-1.1", source: google("Big+Shoulders"),
    style: "plate", scripts: ["latin"], capHeight: 0.8, fallback: LATIN_FALLBACK,
  },
  "bebas-neue": {
    label: "Bebas Neue", use: "Narrow, even strokes, close to embossed United States dies; no lower case",
    family: "Bebas Neue", package: "bebas-neue", weight: 400, licence: "OFL-1.1", source: google("Bebas+Neue"),
    style: "plate", scripts: ["latin"], capHeight: 0.7, fallback: LATIN_FALLBACK,
  },
  "gothic-a1": {
    label: "Gothic A1", use: "Plain gothic digits and hangul: South Korea",
    family: "Gothic A1", package: "gothic-a1", weight: 600, licence: "OFL-1.1", source: google("Gothic+A1"),
    style: "plate", scripts: ["latin", "hangul"], capHeight: 0.759, fallback: LATIN_FALLBACK,
  },
  "mplus-rounded": {
    label: "M PLUS Rounded 1c", use: "Rounded characters and kana: Japan",
    family: "M PLUS Rounded 1c", package: "m-plus-rounded-1c", weight: 800, licence: "OFL-1.1", source: google("M+PLUS+Rounded+1c"),
    style: "plate", scripts: ["latin", "cyrillic", "greek", "kana", "han"], capHeight: 0.73,
    fallback: ["noto-sans-jp", "noto-sans", "noto-sans-sc", "noto-sans-kr", ...WORLD],
  },
  "barlow-italic": {
    label: "Barlow Bold Italic", use: "Slanted bold sans for slogans and web addresses",
    family: "Barlow", package: "barlow", weight: 700, italic: true, licence: "OFL-1.1", source: google("Barlow"),
    style: "sans", scripts: ["latin"], capHeight: 0.7, fallback: LATIN_FALLBACK,
  },
  "noto-sans": {
    label: "Noto Sans", use: "Plain text; Cyrillic and Greek",
    family: "Noto Sans", package: "noto-sans", weight: 700, licence: "OFL-1.1", source: google("Noto+Sans"),
    style: "sans", scripts: ["latin", "cyrillic", "greek"], capHeight: 0.714,
    fallback: ["noto-sans-sc", "noto-sans-jp", "noto-sans-kr", ...WORLD],
  },
  "noto-sans-sc": {
    label: "Noto Sans SC", use: "Simplified Chinese",
    family: "Noto Sans SC", package: "noto-sans-sc", weight: 700, licence: "OFL-1.1", source: google("Noto+Sans+SC"),
    style: "sans", scripts: ["latin", "cyrillic", "han", "kana"], capHeight: 0.733,
    fallback: ["noto-sans-jp", "noto-sans-kr", "noto-sans", ...WORLD],
  },
  "noto-sans-jp": {
    label: "Noto Sans JP", use: "Japanese",
    family: "Noto Sans JP", package: "noto-sans-jp", weight: 700, licence: "OFL-1.1", source: google("Noto+Sans+JP"),
    style: "sans", scripts: ["latin", "cyrillic", "kana", "han"], capHeight: 0.733,
    fallback: ["noto-sans-sc", "noto-sans-kr", "noto-sans", ...WORLD],
  },
  "noto-sans-kr": {
    label: "Noto Sans KR", use: "Korean",
    family: "Noto Sans KR", package: "noto-sans-kr", weight: 700, licence: "OFL-1.1", source: google("Noto+Sans+KR"),
    style: "sans", scripts: ["latin", "cyrillic", "hangul", "han"], capHeight: 0.733,
    fallback: ["noto-sans-sc", "noto-sans-jp", "noto-sans", ...WORLD],
  },
  "noto-sans-arabic": {
    label: "Noto Sans Arabic", use: "Arabic letters and digits",
    family: "Noto Sans Arabic", package: "noto-sans-arabic", weight: 700, licence: "OFL-1.1", source: google("Noto+Sans+Arabic"),
    style: "sans", scripts: ["latin", "arabic"], capHeight: 0.714,
    fallback: LATIN_FALLBACK,
  },
  "noto-sans-hebrew": {
    label: "Noto Sans Hebrew", use: "Hebrew letters",
    family: "Noto Sans Hebrew", package: "noto-sans-hebrew", weight: 700, licence: "OFL-1.1", source: google("Noto+Sans+Hebrew"),
    style: "sans", scripts: ["latin", "hebrew"], capHeight: 0.714, fallback: LATIN_FALLBACK,
  },
  "noto-sans-thai": {
    label: "Noto Sans Thai", use: "Thai letters and digits",
    family: "Noto Sans Thai", package: "noto-sans-thai", weight: 700, licence: "OFL-1.1", source: google("Noto+Sans+Thai"),
    style: "sans", scripts: ["latin", "thai"], capHeight: 0.714, fallback: LATIN_FALLBACK,
  },
  "noto-sans-lao": {
    label: "Noto Sans Lao", use: "Lao letters and digits",
    family: "Noto Sans Lao", package: "noto-sans-lao", weight: 700, licence: "OFL-1.1", source: google("Noto+Sans+Lao"),
    style: "sans", scripts: ["latin", "lao"], capHeight: 0.714, fallback: LATIN_FALLBACK,
  },
  "noto-sans-khmer": {
    label: "Noto Sans Khmer", use: "Khmer letters and digits",
    family: "Noto Sans Khmer", package: "noto-sans-khmer", weight: 700, licence: "OFL-1.1", source: google("Noto+Sans+Khmer"),
    style: "sans", scripts: ["latin", "khmer"], capHeight: 0.714, fallback: LATIN_FALLBACK,
  },
  "noto-sans-myanmar": {
    label: "Noto Sans Myanmar", use: "Burmese letters and digits",
    family: "Noto Sans Myanmar", package: "noto-sans-myanmar", weight: 700, licence: "OFL-1.1", source: google("Noto+Sans+Myanmar"),
    style: "sans", scripts: ["latin", "myanmar"], capHeight: 0.714, fallback: LATIN_FALLBACK,
  },
  "noto-sans-devanagari": {
    label: "Noto Sans Devanagari", use: "Hindi, Nepali and Marathi",
    family: "Noto Sans Devanagari", package: "noto-sans-devanagari", weight: 700, licence: "OFL-1.1", source: google("Noto+Sans+Devanagari"),
    style: "sans", scripts: ["latin", "devanagari"], capHeight: 0.714, fallback: LATIN_FALLBACK,
  },
  "noto-sans-bengali": {
    label: "Noto Sans Bengali", use: "Bengali and Assamese",
    family: "Noto Sans Bengali", package: "noto-sans-bengali", weight: 700, licence: "OFL-1.1", source: google("Noto+Sans+Bengali"),
    style: "sans", scripts: ["latin", "bengali"], capHeight: 0.714, fallback: LATIN_FALLBACK,
  },
  "noto-sans-tamil": {
    label: "Noto Sans Tamil", use: "Tamil",
    family: "Noto Sans Tamil", package: "noto-sans-tamil", weight: 700, licence: "OFL-1.1", source: google("Noto+Sans+Tamil"),
    style: "sans", scripts: ["latin", "tamil"], capHeight: 0.714, fallback: LATIN_FALLBACK,
  },
  "noto-sans-sinhala": {
    label: "Noto Sans Sinhala", use: "Sinhala",
    family: "Noto Sans Sinhala", package: "noto-sans-sinhala", weight: 700, licence: "OFL-1.1", source: google("Noto+Sans+Sinhala"),
    style: "sans", scripts: ["latin", "sinhala"], capHeight: 0.714, fallback: LATIN_FALLBACK,
  },
  "noto-sans-georgian": {
    label: "Noto Sans Georgian", use: "Georgian",
    family: "Noto Sans Georgian", package: "noto-sans-georgian", weight: 700, licence: "OFL-1.1", source: google("Noto+Sans+Georgian"),
    style: "sans", scripts: ["latin", "georgian"], capHeight: 0.714, fallback: LATIN_FALLBACK,
  },
  "noto-sans-armenian": {
    label: "Noto Sans Armenian", use: "Armenian",
    family: "Noto Sans Armenian", package: "noto-sans-armenian", weight: 700, licence: "OFL-1.1", source: google("Noto+Sans+Armenian"),
    style: "sans", scripts: ["latin", "armenian"], capHeight: 0.714, fallback: LATIN_FALLBACK,
  },
  "noto-sans-ethiopic": {
    label: "Noto Sans Ethiopic", use: "Amharic and Tigrinya",
    family: "Noto Sans Ethiopic", package: "noto-sans-ethiopic", weight: 700, licence: "OFL-1.1", source: google("Noto+Sans+Ethiopic"),
    style: "sans", scripts: ["latin", "ethiopic"], capHeight: 0.714, fallback: LATIN_FALLBACK,
  },
  "noto-sans-syllabics": {
    label: "Noto Sans Canadian Aboriginal", use: "Inuktitut, Cree and other syllabics: Nunavut",
    family: "Noto Sans Canadian Aboriginal", package: "noto-sans-canadian-aboriginal", weight: 700, licence: "OFL-1.1", source: google("Noto+Sans+Canadian+Aboriginal"),
    style: "sans", scripts: ["latin", "syllabics"], capHeight: 0.714, fallback: LATIN_FALLBACK,
  },
  "noto-serif-tibetan": {
    label: "Noto Serif Tibetan", use: "Tibetan and Dzongkha",
    family: "Noto Serif Tibetan", package: "noto-serif-tibetan", weight: 700, licence: "OFL-1.1", source: google("Noto+Serif+Tibetan"),
    style: "serif", scripts: ["latin", "tibetan"], capHeight: 0.714, fallback: LATIN_FALLBACK,
  },
  "source-serif": {
    label: "Source Serif 4", use: "Serif lettering for state names and mottos",
    family: "Source Serif 4", package: "source-serif-4", weight: 700, licence: "OFL-1.1", source: google("Source+Serif+4"),
    style: "serif", scripts: ["latin", "cyrillic", "greek"], capHeight: 0.657, fallback: LATIN_FALLBACK,
  },
  "source-serif-italic": {
    label: "Source Serif 4 Italic", use: "Italic serif for mottos and slogans",
    family: "Source Serif 4", package: "source-serif-4", weight: 700, italic: true, licence: "OFL-1.1", source: google("Source+Serif+4"),
    style: "serif", scripts: ["latin", "cyrillic", "greek"], capHeight: 0.657, fallback: LATIN_FALLBACK,
  },
  "alfa-slab-one": {
    label: "Alfa Slab One", use: "Heavy slab serif, western posters",
    family: "Alfa Slab One", package: "alfa-slab-one", weight: 400, licence: "OFL-1.1", source: google("Alfa+Slab+One"),
    style: "serif", scripts: ["latin"], capHeight: 0.778, fallback: LATIN_FALLBACK,
  },
  "rye": {
    label: "Rye", use: "Wild West wood type",
    family: "Rye", package: "rye", weight: 400, licence: "OFL-1.1", source: google("Rye"),
    style: "serif", scripts: ["latin"], capHeight: 0.752, fallback: LATIN_FALLBACK,
  },
  "cinzel": {
    label: "Cinzel", use: "Wide, light Roman capitals in the spirit of Trajan and Copperplate; no lower case",
    family: "Cinzel", package: "cinzel", weight: 500, licence: "OFL-1.1", source: google("Cinzel"),
    style: "serif", scripts: ["latin"], capHeight: 0.7, fallback: LATIN_FALLBACK,
  },
  yellowtail: {
    label: "Yellowtail", use: "Brush script: California",
    family: "Yellowtail", package: "yellowtail", weight: 400, licence: "Apache-2.0", source: google("Yellowtail"),
    style: "script", scripts: ["latin"], capHeight: 0.72, fallback: LATIN_FALLBACK,
  },
  "kaushan-script": {
    label: "Kaushan Script", use: "Lively brush script",
    family: "Kaushan Script", package: "kaushan-script", weight: 400, licence: "OFL-1.1", source: google("Kaushan+Script"),
    style: "script", scripts: ["latin"], capHeight: 0.742, fallback: LATIN_FALLBACK,
  },
});

export type FontId = keyof typeof FONTS;
export const FONT_IDS = Object.keys(FONTS) as FontId[];

/** Used when a document names a font that no longer exists. */
export const DEFAULT_FONT: FontId = "barlow-condensed";

export function fontInfo(id: string): FontInfo {
  return (FONTS as Record<string, FontInfo>)[id] ?? FONTS[DEFAULT_FONT];
}

/** The part of a file name that says which cut it is: "600-normal". */
export const fileStyle = (info: Pick<FontInfo, "weight" | "italic">) => `${info.weight}-${info.italic ? "italic" : "normal"}`;

export function isFontId(id: string): id is FontId {
  return Object.hasOwn(FONTS, id);
}
