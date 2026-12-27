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
| `serial.pattern` | `L` letter, `N` digit, `X` either, `H` Chinese province character. `\` makes the next character literal, the rest is literal. Empty when the format cannot be expressed; the Random button is then hidden |
| `serial.sample` | The text on the plate. Must match the pattern and the `serial` layer |
| `serial.hint` | Short description in `en` and `zh` |
| `sources` | URLs you consulted. At least one for a real plate |
| `notes` | What is approximated and why. Required for a real plate |
| `design` | `{ "plate": { "width", "height", "cornerRadius" }, "layers": [] }` |

Folders: `africa asia europe north-america oceania south-america` with the lower-case country code, `fictional/xf` and `blank/xb`.

## Layers

Layers are listed bottom to top. Lengths are millimetres from the top-left corner of the plate. Colours are `#RRGGBB` or `#RRGGBBAA`.

Every layer has `id` (unique in the file, short and descriptive), `role`, `type`, `visible`, `x` and `y`. Optional: `name`, `locked`, `rotation` in degrees about the centre, `opacity` from 0 to 1.

| `type` | Properties |
|---|---|
| `rect` | `width height`, optional `radius fill stroke strokeWidth` |
| `ellipse` | `width height`, optional `fill stroke strokeWidth` |
| `text` | `text font size width align fill`, optional `letterSpacing fit stroke strokeWidth` |
| `asset` | `asset width height`, optional `colors` |
| `svg` | `width height viewBox markup` |
| `image` | `width height href`: embedded PNG or JPEG. Avoid it in templates |

- A `fill` is a colour or `{ "type": "linear", "angle": 90, "stops": [{ "offset": 0, "color": "#FFFFFF" }, { "offset": 1, "color": "#2FB765" }] }`. Angle 0 runs left to right, 90 top to bottom.
- A stroke is centred on the edge of the shape.
- **Text `size` is the height of capitals and digits**, not a font size. The box is `width` by `size`, and capitals fill it from top to bottom. Take the character height from the specification and use it as is.
- `fit: "squeeze"` narrows the text when it is wider than the box. Use it for serials and legends so that edited text still fits.
- `asset` names a file in `templates/_assets/`. Names in `colors` are declared in that file's `data-colors`.
- `svg` markup may contain only `g path rect circle ellipse line polyline polygon defs linearGradient radialGradient stop clipPath use`. No text, no style sheets, no links. Give the layer the same proportions as its `viewBox`.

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

Errors: schema, folder and file name, unique ids, both languages, known country, subdivision, font and asset, clean `svg` markup, one `base` and one `serial`, sample against pattern, sources and notes, layers inside the plate (0.5 mm tolerance, `art` excepted), text that overflows without `squeeze`, characters no font can draw.

Warnings: stretched artwork, text squeezed below 70 percent, a Chinese name without Chinese characters.
