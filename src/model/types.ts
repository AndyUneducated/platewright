/** The document model. See docs/DESIGN.md section 3. All lengths are millimetres. */

import type { FontId } from "../fonts/registry";
import type { CheckId } from "./check";
import type { NUMERALS } from "./serial";

export type { FontId };

export interface LinearGradient {
  type: "linear";
  /** Degrees. 0 runs left to right, 90 runs top to bottom. */
  angle: number;
  stops: { offset: number; color: string }[];
}

/** "#RRGGBB", "#RRGGBBAA" or a linear gradient. */
export type Paint = string | LinearGradient;

export const ROLES = [
  "base",
  "border",
  "art",
  "band-left",
  "band-right",
  "legend-top",
  "legend-bottom",
  "serial",
  "serial-2",
  "emblem",
  "sticker",
  "bolt",
] as const;
export type Role = (typeof ROLES)[number];

export interface LayerBase {
  id: string;
  /** Set on template parts, absent on free elements. */
  role?: Role;
  name?: string;
  visible: boolean;
  locked?: boolean;
  x: number;
  y: number;
  /** Degrees, about the centre of the layer's box. */
  rotation?: number;
  opacity?: number;
}

export interface RectLayer extends LayerBase {
  type: "rect";
  width: number;
  height: number;
  radius?: number;
  fill?: Paint;
  stroke?: string;
  strokeWidth?: number;
}

export interface EllipseLayer extends LayerBase {
  type: "ellipse";
  width: number;
  height: number;
  fill?: Paint;
  stroke?: string;
  strokeWidth?: number;
}

export interface TextLayer extends LayerBase {
  type: "text";
  text: string;
  font: FontId;
  /** Height of capital letters and digits in mm. This is also the height of the layer's box. */
  size: number;
  /** Width of the box the text is aligned inside. */
  width: number;
  align: "start" | "middle" | "end";
  letterSpacing?: number;
  /** Added to the advance of every space character, in mm. May be negative. */
  wordSpacing?: number;
  /** "squeeze" scales the text horizontally when it is wider than the box. */
  fit?: "none" | "squeeze";
  /** Horizontal scale of the glyphs, 1 by default. Letter and word spacing are not scaled. */
  scaleX?: number;
  /** Slant in degrees, positive to the right. */
  skew?: number;
  /** Rise in mm of the middle of the baseline above the ends of the box. Negative bends downward. */
  arc?: number;
  /** OpenType feature tags to switch on, for example "zero". Fonts without them ignore this. */
  features?: string[];
  /** The symbol drawn for every U+FFFC in `text`. */
  inline?: InlineSymbol;
  fill: Paint;
  stroke?: string;
  strokeWidth?: number;
}

/** A shared asset that sits in the text like a letter, centred on the height of the capitals. */
export interface InlineSymbol {
  asset: string;
  width: number;
  height: number;
  colors?: Record<string, string>;
}

export interface SvgLayer extends LayerBase {
  type: "svg";
  width: number;
  height: number;
  viewBox: [number, number, number, number];
  /** Restricted inline SVG, without the outer <svg> element. */
  markup: string;
}

export interface AssetLayer extends LayerBase {
  type: "asset";
  asset: string;
  width: number;
  height: number;
  colors?: Record<string, string>;
}

export interface ImageLayer extends LayerBase {
  type: "image";
  width: number;
  height: number;
  /** PNG or JPEG data: URL. */
  href: string;
}

export type Layer = RectLayer | EllipseLayer | TextLayer | SvgLayer | AssetLayer | ImageLayer;
export type LayerType = Layer["type"];

export interface Plate {
  width: number;
  height: number;
  cornerRadius: number;
}

export interface Design {
  format: "platewright-design";
  version: 2;
  id: string;
  name: string;
  /** Where it came from. A record only: nothing depends on that template. */
  templateId?: string;
  plate: Plate;
  /** Bottom to top. */
  layers: Layer[];
  /** The rules of the registration, copied from the template: a design needs nothing but itself. */
  serial?: SerialFormat;
  createdAt: string;
  updatedAt: string;
}

export const CATEGORIES = [
  "passenger",
  "commercial",
  "motorcycle",
  "electric",
  "government",
  "diplomatic",
  "police",
  "military",
  "temporary",
  "historic",
  "other",
] as const;
export type Category = (typeof CATEGORIES)[number];

/** Stand in for a country in blank templates, in the order of the shelves: standard sizes, standard formats, styles of real plates, styles of invented ones. */
export const BLANK_COUNTRIES: readonly string[] = ["XB", "XS", "XR", "XV"];
/** The collection of standard formats, each of which is a pair of plates. */
export const FORMAT_COUNTRY = "XS";
/** The collection whose plates may name the standard format they are a style of. */
export const STYLE_COUNTRY = "XR";
/** Stand in for a country in fictional templates: Dreamlands, and Homeworld, the planet of the World Atlas project. */
export const FICTIONAL_COUNTRIES: readonly string[] = ["XF", "XW"];
/** Codes in `country` that are no country: they have no flag and do not count towards coverage. */
export const PSEUDO_COUNTRIES: readonly string[] = [...BLANK_COUNTRIES, ...FICTIONAL_COUNTRIES];

/** The collections whose plates are sorted by scene, and within it by setting. */
export const SCENE_COUNTRIES: readonly string[] = ["XF"];
/** Where a plate of these is at home, in the order of the shelves. */
export const SCENES = ["land", "sea", "sky", "orbit", "worlds", "deep", "minds", "rites", "issuers", "living", "unread", "laws", "tongues", "senses", "small"] as const;
export type Scene = (typeof SCENES)[number];

export const FIDELITIES = ["faithful", "likeness", "fictional", "blank"] as const;
export type Fidelity = (typeof FIDELITIES)[number];

export interface LocalText {
  en: string;
  zh: string;
}

/** How a segment repeats another one in a second script. */
export interface SerialMirror {
  /** Layer id of the segment it repeats. */
  of: string;
  /** Numeral system for the digits. Without it digits stay as they are. */
  numerals?: keyof typeof NUMERALS;
  /** Characters or whole codes of the source, and what stands for them here. */
  letters?: Record<string, string>;
  /** Writes the units in the opposite order, for two scripts whose characters stand above each other. */
  reverse?: boolean;
  /** Put between the units instead of the spaces of the source, for example to keep Arabic letters apart. */
  separator?: string;
  /** Repeats only one run of digits or letters: 1 is the first. */
  run?: number;
}

/** A part of the registration that has a text layer of its own. */
export interface SerialSegment {
  /** Id of the text layer. */
  layer: string;
  pattern: string;
  /** The text of that layer in the template. */
  sample: string;
  /** Overrides the letters of the whole registration. */
  letters?: string;
  /** Overrides the digits of the whole registration. */
  digits?: string;
  /** Set when this layer repeats another segment. Its pattern is then empty. */
  mirror?: SerialMirror;
  /** Shown next to the input. Defaults to the name of the layer. */
  label?: LocalText;
}

export interface SerialFormat {
  pattern: string;
  sample: string;
  hint: LocalText;
  /** The letters that L and X stand for, when it is not the Latin alphabet without I, O and Q. */
  letters?: string;
  /** The digits that N and X stand for, in Western form whatever the numerals of the sample. */
  digits?: string;
  /** The rule for the last character, when it is computed from the others. */
  check?: CheckId;
  /**
   * For a registration spread over several layers: every layer that is part of it, in reading
   * order. `pattern` and `sample` then describe the whole registration, without the segments that
   * only repeat another one. Without `segments` they describe
   * the layer with the role "serial".
   */
  segments?: SerialSegment[];
}

/**
 * A set of plates of one design system, and which plate of it this is. All templates with the same
 * `id` agree on `order` and `names`. A family is a group of series of one country that are meant to be
 * seen together: `order` counts the series within it, and a member means the same in each of them.
 */
export interface Series {
  family: { id: string; order: number; names: LocalText };
  id: string;
  order: number;
  names: LocalText;
  member: { id: string; order: number; names: LocalText };
}

/** The two plates of a standard format, in their order, and a real style that follows it. */
export const FORMAT_KINDS = ["neutral", "coloured", "style"] as const;
export type FormatKind = (typeof FORMAT_KINDS)[number];

/** The standard format, a size with a structure, that a blank plate shows. All with the same `id` agree on `order` and `names`. */
export interface PlateFormat {
  id: string;
  /** Place among the formats of its region. */
  order: number;
  names: LocalText;
  kind: FormatKind;
}

export interface Template {
  format: "platewright-template";
  version: 1;
  id: string;
  names: LocalText;
  /** ISO 3166-1 alpha-2; or a code from FICTIONAL_COUNTRIES or BLANK_COUNTRIES. */
  country: string;
  /** ISO 3166-2, for example "US-CA". The eras of Dreamlands and the groups of the blank plates have codes of the same form. */
  subdivision?: string;
  /** Set for the plates of SCENE_COUNTRIES, and only for them. */
  scene?: Scene;
  /** The finer place or milieu within the scene, which several plates share. All with the same `id` agree on `names`. */
  setting?: { id: string; names: LocalText };
  /** Set for the plates of FORMAT_COUNTRY, and for those of STYLE_COUNTRY that follow a format. */
  plateFormat?: PlateFormat;
  /** Set when the plate belongs to a set of one design system. */
  series?: Series;
  category: Category;
  fidelity: Fidelity;
  era?: string;
  serial: SerialFormat;
  sources: string[];
  notes?: string;
  /** The day (YYYY-MM-DD) on which every measurable property was checked against `sources`. */
  verified?: string;
  design: { plate: Plate; layers: Layer[] };
}

export interface Collection {
  format: "platewright-collection";
  version: 2;
  exportedAt: string;
  designs: Design[];
}
