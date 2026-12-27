/**
 * Every font Platewright can draw with. Only open licences are allowed (OFL-1.1, Apache-2.0).
 * The files come from the @fontsource packages named here; see docs/FONTS.md.
 * To add a font: install the package, add an entry, list it in docs/FONTS.md.
 */

export type Script = "latin" | "cyrillic" | "greek" | "han" | "kana" | "hangul" | "arabic";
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
const LATIN_FALLBACK = ["noto-sans", "noto-sans-sc", "noto-sans-jp", "noto-sans-kr", "noto-sans-arabic"] as const;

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
    label: "Share Tech Mono", use: "Equal-width characters in the spirit of FE-Schrift; thin, so add a stroke",
    family: "Share Tech Mono", package: "share-tech-mono", weight: 400, licence: "OFL-1.1", source: google("Share+Tech+Mono"),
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
  "mplus-rounded": {
    label: "M PLUS Rounded 1c", use: "Rounded characters and kana: Japan",
    family: "M PLUS Rounded 1c", package: "m-plus-rounded-1c", weight: 800, licence: "OFL-1.1", source: google("M+PLUS+Rounded+1c"),
    style: "plate", scripts: ["latin", "cyrillic", "greek", "kana", "han"], capHeight: 0.73,
    fallback: ["noto-sans-jp", "noto-sans", "noto-sans-sc", "noto-sans-kr", "noto-sans-arabic"],
  },
  "noto-sans": {
    label: "Noto Sans", use: "Plain text; Cyrillic and Greek",
    family: "Noto Sans", package: "noto-sans", weight: 700, licence: "OFL-1.1", source: google("Noto+Sans"),
    style: "sans", scripts: ["latin", "cyrillic", "greek"], capHeight: 0.714,
    fallback: ["noto-sans-sc", "noto-sans-jp", "noto-sans-kr", "noto-sans-arabic"],
  },
  "noto-sans-sc": {
    label: "Noto Sans SC", use: "Simplified Chinese",
    family: "Noto Sans SC", package: "noto-sans-sc", weight: 700, licence: "OFL-1.1", source: google("Noto+Sans+SC"),
    style: "sans", scripts: ["latin", "cyrillic", "han", "kana"], capHeight: 0.733,
    fallback: ["noto-sans-jp", "noto-sans-kr", "noto-sans", "noto-sans-arabic"],
  },
  "noto-sans-jp": {
    label: "Noto Sans JP", use: "Japanese",
    family: "Noto Sans JP", package: "noto-sans-jp", weight: 700, licence: "OFL-1.1", source: google("Noto+Sans+JP"),
    style: "sans", scripts: ["latin", "cyrillic", "kana", "han"], capHeight: 0.733,
    fallback: ["noto-sans-sc", "noto-sans-kr", "noto-sans", "noto-sans-arabic"],
  },
  "noto-sans-kr": {
    label: "Noto Sans KR", use: "Korean",
    family: "Noto Sans KR", package: "noto-sans-kr", weight: 700, licence: "OFL-1.1", source: google("Noto+Sans+KR"),
    style: "sans", scripts: ["latin", "cyrillic", "hangul", "han"], capHeight: 0.733,
    fallback: ["noto-sans-sc", "noto-sans-jp", "noto-sans", "noto-sans-arabic"],
  },
  "noto-sans-arabic": {
    label: "Noto Sans Arabic", use: "Arabic letters and digits",
    family: "Noto Sans Arabic", package: "noto-sans-arabic", weight: 700, licence: "OFL-1.1", source: google("Noto+Sans+Arabic"),
    style: "sans", scripts: ["latin", "arabic"], capHeight: 0.714,
    fallback: ["noto-sans", "noto-sans-sc", "noto-sans-jp", "noto-sans-kr"],
  },
  "source-serif": {
    label: "Source Serif 4", use: "Serif lettering for state names and mottos",
    family: "Source Serif 4", package: "source-serif-4", weight: 700, licence: "OFL-1.1", source: google("Source+Serif+4"),
    style: "serif", scripts: ["latin", "cyrillic", "greek"], capHeight: 0.657, fallback: LATIN_FALLBACK,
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

export function isFontId(id: string): id is FontId {
  return Object.hasOwn(FONTS, id);
}
