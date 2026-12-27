# Template format

One template is one file: `templates/<continent>/<country>/<id>.json`. The schema is `src/model/schemas/template.schema.json`; `npm run validate` checks it and the extra rules below. For a walk-through see [ADDING_TEMPLATES.md](ADDING_TEMPLATES.md).

## Metadata

| Field | Meaning |
|---|---|
| `format`, `version` | Always `"platewright-template"` and `1` |
| `id` | Kebab-case, unique, starts with the country code: `us-tx-standard`. When the coverage plan lists vehicle classes for a country, the id is `<country>-<class id>` |
| `names` | `{ "en", "zh" }`, both required |
| `country` | ISO 3166-1 alpha-2, upper case. `XF` for fictional, `XB` for blank |
| `subdivision` | Optional ISO 3166-2 code, `US-TX` |
| `category` | `passenger commercial motorcycle electric government diplomatic police military temporary historic other` |
| `fidelity` | `faithful`: size, layout, colours, typeface character and recognisable artwork all match. `likeness`: recognisable, but something notable is simplified or uncertain. `fictional`, `blank` |
| `era` | Optional: `"2011-present"` |
| `serial.pattern` | `L` letter, `N` digit, `X` either (letters and digits alike as `L` and `N`), `H` Chinese province character. `\` makes the next character literal, the rest is literal. Empty when the format cannot be expressed; the Random button is then hidden |
| `serial.sample` | The text on the plate. Must match the pattern and the `serial` layer |
| `serial.letters` | Optional. The letters that `L` and `X` stand for, as one string: `"АВЕКМНОРСТУХ"`. The default is the Latin alphabet without I, O and Q. Letters without capitals, such as hangul or Arabic, are fine here |
| `serial.segments` | Optional, for a registration spread over several layers. See [below](#serial-numbers-on-several-layers) |
| `serial.hint` | Short description in `en` and `zh` |
| `sources` | URLs you consulted. At least one for a real plate |
| `notes` | What is approximated and why. Required for a real plate |
| `verified` | Optional date, `"2026-12-27"`: the day you compared the size, colours, lettering, layout and serial format with the pages in `sources`, one by one, and fixed what differed. Leave it out when you could not open the sources or a property could not be checked |
| `design` | `{ "plate": { "width", "height", "cornerRadius" }, "layers": [] }` |

Folders: `africa asia europe north-america oceania south-america` with the lower-case country code, `fictional/xf` and `blank/xb`.

## Layers

Layers are listed bottom to top. Lengths are millimetres from the top-left corner of the plate. Colours are `#RRGGBB` or `#RRGGBBAA`.

Every layer has `id` (unique in the file, short and descriptive), `role`, `type`, `visible`, `x` and `y`. Optional: `name`, `locked`, `rotation` in degrees about the centre, `opacity` from 0 to 1.

| `type` | Properties |
|---|---|
| `rect` | `width height`, optional `radius fill stroke strokeWidth` |
| `ellipse` | `width height`, optional `fill stroke strokeWidth` |
| `text` | `text font size width align fill`, optional `letterSpacing wordSpacing fit scaleX skew arc features inline stroke strokeWidth` |
| `asset` | `asset width height`, optional `colors` |
| `svg` | `width height viewBox markup` |
| `image` | `width height href`: embedded PNG or JPEG. Avoid it in templates |

- A `fill` is a colour or `{ "type": "linear", "angle": 90, "stops": [{ "offset": 0, "color": "#FFFFFF" }, { "offset": 1, "color": "#2FB765" }] }`. Angle 0 runs left to right, 90 top to bottom.
- A stroke is centred on the edge of the shape.
- **Text `size` is the height of capitals and digits**, not a font size. The box is `width` by `size`, and capitals fill it from top to bottom. Take the character height from the specification and use it as is.
- `fit: "squeeze"` narrows the text when it is wider than the box. Use it for serials and legends so that edited text still fits.
- `scaleX` (0.1 to 10, default 1) makes characters wider or narrower than the font's own. Height, stroke, letter spacing and word spacing do not change.
- `skew` (degrees, -60 to 60, default 0) slants the characters, positive to the right.
- `arc` (mm, default 0) bends the line. It is the height of the arc over the full `width` of the box: how far the middle of the baseline rises above its ends. The middle stays in the box and the ends hang below it, so leave `arc` mm of room underneath. A negative value bends the other way.
- `features` lists OpenType feature tags to switch on, such as `["tnum"]`. A font without them ignores them. The bundled files keep few features, mainly `tnum`, `pnum` and `frac`; **none has `zero`**. For a slashed zero use `share-tech-mono`, whose zero always has one.
- `inline` draws a shared asset inside the text: `{ "asset": "diamond", "width": 9, "height": 9, "colors": { "fill": "#111111" } }`. Write `\uFFFC` in `text` where it belongs, and in `serial.pattern` and `serial.sample` too when it is part of the serial. It moves with the letters, unlike an `emblem` layer.
- `wordSpacing` (mm, default 0) is added to every space character, the narrow ones included. A negative value moves words closer together. Use it to set the gap between the groups of a serial exactly, instead of stacking spaces.
- Narrow gaps: `\u2005`, `\u2009` (thin space) or `\u202F`, `\u2006` and `\u200A` are 75, 50, 40 and 25 percent of an ordinary space. All other space characters are ordinary spaces. Letter spacing is added on both sides of a space, as for a letter.
- `asset` names a file in `templates/_assets/`. Names in `colors` are declared in that file's `data-colors`.
- `svg` markup may contain only `g path rect circle ellipse line polyline polygon defs linearGradient radialGradient stop clipPath use`. No text, no style sheets, no links. Give the layer the same proportions as its `viewBox`.

## Serial numbers on several layers

When parts of the registration have layers of their own, for example a province above the number, list **all** of them in `serial.segments`, in reading order:

```json
"serial": {
  "pattern": "LL NNN",
  "sample": "AB 123",
  "hint": { "en": "2 letters + 3 digits", "zh": "2 位字母 + 3 位数字" },
  "segments": [
    { "layer": "prefix", "pattern": "LL", "sample": "AB", "label": { "en": "Province", "zh": "省份" } },
    { "layer": "serial", "pattern": "NNN", "sample": "123" }
  ]
}
```

- `layer` is the id of a text layer. One segment must be the layer with the role `serial`; give the others `serial-2`.
- `sample` is exactly the text of that layer, and matches `pattern`. An empty `pattern` means Random leaves the layer alone.
- `label` is shown above the input. Without it the layer's name or role is used.
- `letters` overrides `serial.letters` for one segment.
- The `pattern` and `sample` of `serial` itself describe the whole registration: the samples of the segments joined in order. Only spaces may differ.
- Random fills each segment on its own. It cannot repeat the same number in two scripts.

## Roles

| Role | Use | Notes |
|---|---|---|
| `base` | Colour of the plate | Exactly one, first, a `rect` covering the whole plate |
| `border` | Printed or embossed frame, dividers | |
| `art` | Background scenery, stripes | May reach over the edge; the plate clips it |
| `band-left`, `band-right` | EU band, country band | Rectangle, stars and code all share the role |
| `legend-top`, `legend-bottom` | State name, motto, web address | |
| `serial` | Main registration text | Exactly one text layer |
| `serial-2` | Other registration text: office, class, kana, second row | Any number |
| `emblem` | Coat of arms, crown, separator symbol | |
| `sticker` | Validation stickers, inspection seals | |
| `bolt` | Bolt holes and bolts | |

The Parts panel switches all layers of a role together, so give related layers the same role. A layer may start with `visible: false`: an optional part, such as the UK identifier, that the user can switch on.

## What the validator checks

Errors: schema, folder and file name, unique ids, both languages, known country, subdivision, font and asset, clean `svg` markup, one `base` and one `serial`, sample against pattern (all digits in one set of numerals), sources and notes, `verified` (a real date, not in the future, with at least one source), layers inside the plate (0.5 mm tolerance, `art` excepted), text that overflows without `squeeze`, characters no font can draw, segments that do not fit their layers, U+FFFC without `inline` and the reverse.

Warnings: stretched artwork, text squeezed below 70 percent, a Chinese name without Chinese characters.
