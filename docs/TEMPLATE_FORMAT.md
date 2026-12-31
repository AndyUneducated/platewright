# Template format

One template is one file: `templates/<continent>/<country>/<id>.json`. The schema is `src/model/schemas/template.schema.json`; `npm run validate` checks it and the extra rules below. For a walk-through see [ADDING_TEMPLATES.md](ADDING_TEMPLATES.md).

## Metadata

| Field | Meaning |
|---|---|
| `format`, `version` | Always `"platewright-template"` and `1` |
| `id` | Kebab-case, unique, starts with the country code: `us-tx-standard`. When the coverage plan lists vehicle classes for a country, the id is `<country>-<class id>` |
| `names` | `{ "en", "zh" }`, both required |
| `country` | ISO 3166-1 alpha-2, upper case. For fictional plates `XF` (Dreamlands) or `XW` (Homeworld, the planet of the World Atlas project); for blank plates `XB` (standard sizes), `XS` (standard formats), `XR` (the style of a real plate, without its registration) or `XV` (the same from an invented plate) |
| `subdivision` | Optional ISO 3166-2 code, `US-TX`. The places of Homeworld are `XW-RA` (Ranova), `XW-VE` (Vedra), `XW-IL` (Ilmara), `XW-CN` (China's overseas territories) and `XW-US` (California); the eras of Dreamlands are `XF-RE`, `XF-MO`, `XF-NF` and `XF-FF`. Required for a blank plate, where it is the [group](#blank-plates) |
| `scene`, `setting` | Where a plate of Dreamlands is at home. Required for `XF`, not allowed elsewhere. See [below](#eras-scenes-and-settings) |
| `series` | Optional, for a set of plates of one design system. See [below](#sets) |
| `plateFormat` | The standard format of a blank plate. Required for `XS`, allowed for `XR`. See [below](#blank-plates) |
| `category` | `passenger commercial motorcycle electric government diplomatic police military temporary historic other` |
| `fidelity` | `faithful`: size, layout, colours, typeface character and recognisable artwork all match. `likeness`: recognisable, but something notable is simplified or uncertain. `fictional`, `blank` |
| `era` | Optional: when plates of this kind are or were issued, `"2011-present"`. See [below](#era) |
| `serial.pattern` | `L` letter, `N` digit, `X` either (letters and digits alike as `L` and `N`), `H` Chinese province character. `\` makes the next character literal, the rest is literal. Empty when the format cannot be expressed; the Random button is then hidden |
| `serial.sample` | The text on the plate. Must match the pattern and the `serial` layer |
| `serial.letters` | Optional. The letters that `L` and `X` stand for, as one string: `"АВЕКМНОРСТУХ"`. The default is the Latin alphabet without I, O and Q. Letters without capitals, such as hangul or Arabic, are fine here |
| `serial.digits` | Optional. The digits that `N` and `X` stand for, in Western form whatever the numerals of the sample: `"123456789"` for plates without a zero |
| `serial.check` | Optional. The rule that computes the last letter from the rest; see [below](#check-letters) |
| `serial.segments` | Optional, for a registration spread over several layers. See [below](#serial-numbers-on-several-layers) |
| `serial.hint` | Short description in `en` and `zh` |
| `sources` | URLs you consulted. At least one for a real plate |
| `notes` | What is approximated and why. Required for a real plate |
| `verified` | Optional date, `"2026-12-27"`: the day you compared the size, colours, lettering, layout and serial format with the pages in `sources`, one by one, and fixed what differed. Leave it out when you could not open the sources or a property could not be checked |
| `design` | `{ "plate": { "width", "height", "cornerRadius" }, "layers": [] }` |

Folders: `africa asia europe north-america oceania south-america` with the lower-case country code, `fictional/xf`, `fictional/xw`, `blank/xb`, `blank/xs`, `blank/xr` and `blank/xv`.

## Era

Written for people, and read by the Templates page: a plate that is no longer issued stands under "Historic". So `era` has to say whether it is.

| Form | Meaning |
|---|---|
| `"2011-present"`, `"1996-"`, `"present"`, `"1996 series"` | Still issued |
| `"current in 2025"`, `"2025 (current design)"` | Seen in use in that year, first year unknown; counts as still issued |
| `"1992-2023"`, `"1994-2010s"`, `"until 2022"` | No longer issued. The end is the year in which the next design replaced it |
| `"2022-2022"` | Issued for one year only |
| `"1970s"` | Issued in that decade and not after it, years not known more closely |
| `"1998-?"` | No longer issued, end year unknown. Say in `notes` what the statement rests on |

`c.` may stand before a year, a month too, and a remark in brackets at the end. A bare year, `"2016"`, does not say whether the plate is still issued: it counts as current, and `npm run validate` warns. Do not guess an end; leave the warning when no source has one.

## Eras, scenes and settings

Every plate of Dreamlands (`XF`) has all three. They decide on which page and shelf it stands.

`subdivision` is its era: `XF-RE` Retro (worlds that look back, up to about 1970 in feeling), `XF-MO` Modern (invented countries and cities of roughly our own time), `XF-NF` Future (the years 2200 to 3000), `XF-FF` Far future (after the year 3000). Give the year in `notes` for the last two. The field `era` is something else: when a plate was issued.

`scene` is one of these:

| `scene` | Shelf | What belongs there |
|---|---|---|
| `land` | Land | Countries, cities and roads |
| `sea` | Sea | On and under water |
| `sky` | Sky | Air and clouds |
| `orbit` | Orbit | Orbits, stations, moons near a planet |
| `worlds` | Other worlds | The surfaces of other planets and their moons |
| `deep` | Deep space | Interplanetary and interstellar space, ships |
| `minds` | Minds and creatures | Machines, living things and other species as issuers or bearers |
| `rites` | Rites and games | Ceremony, sport, pilgrimage, mourning, festival, play |
| `issuers` | Issuers that are not people | Rivers, tides, colonies, cities and other things that grant the identity themselves |
| `living` | Living plates | Plates that are alive or change: they grow, moult, breed, age |
| `unread` | Plates without a reader | Written for a reader who does not exist, cannot see, or must not read |
| `laws` | Number and nature | The registration is proved or measured, not assigned: mathematics and physics as the authority |
| `tongues` | The end of language | Peoples without numerals or letters: colour, rhythm, silence, erasure |
| `senses` | Taste, smell and touch | Plates that are not read by eye; the picture is their recipe or chart |
| `small` | The very small | Microbes, spores, dust, tiny machines, with all the paperwork |

`setting` is the finer place or milieu within the scene, named so that several plates can share it:

```json
"subdivision": "XF-NF",
"scene": "worlds",
"setting": { "id": "mars", "names": { "en": "Mars", "zh": "火星" } }
```

An `id` has the same names in every template, and within one era it belongs to one scene. When a scene has more than 30 plates in an era, the page shows a shelf for each setting instead; settings with fewer than 3 plates share one. So aim for settings of 3 to 12 plates, not for one setting per plate.

## Blank plates

`subdivision` is the group in which a blank plate stands.

| Collection | Groups |
|---|---|
| `XB` Standard sizes, by shape | `XB-LO` long, `XB-NA` North American shape (about 2:1, one line), `XB-SQ` two lines or square, `XB-SM` motorcycle and small |
| `XS` Standard formats and `XR` Real styles, by region: `XS-EU`, `XR-EU` | `EU` Europe, `NA` North America, `EA` East Asia, `SA` South and Southeast Asia, `ME` Middle East, `LA` Latin America, `OC` Oceania, `AF` Africa, `GE` general |
| `XV` Invented styles, by manner | `XV-RE` retro, `XV-LA` landscape, `XV-MI` minimal and formal, `XV-TE` graphic and technical |

`names` are the group or region, then the format or style, then the variant: "Europe · EU single line · neutral". The interface shows the size, so it is not part of the name. `category` is `other`. No country's name, emblem or flag is on the plate; the text says `STATE NAME`, `ABC 123` and the like.

A standard format is a size with a structure, and always two templates:

```json
"country": "XS",
"subdivision": "XS-EU",
"plateFormat": { "id": "eu-long", "order": 1, "names": { "en": "EU single line", "zh": "欧盟单行" }, "kind": "neutral" }
```

- `kind` is `neutral` (black, white and grey) or `coloured` (the colours that system typically has). Both plates have the same `order`, `names`, region and size, and no other format of the region has the same `order`.
- A plate of `XR` that is a style of a format has the same `plateFormat` with the kind `style`. It then stands before the others of its region.
- A format of a region has `sources` and `notes` that say where size and structure come from. One in `XS-GE` is a proposal of this project: `sources` is empty, and `notes` say that it is no standard and why it is shaped so.

## Sets

A series is a set of plates that share one design system, such as one unified format drawn for eight places. Each plate of it names the family of sets, the series, and which of the set it is:

```json
"series": {
  "family": { "id": "china", "order": 1, "names": { "en": "China", "zh": "中国" } },
  "id": "cn-unified-03",
  "order": 3,
  "names": { "en": "Unified format 3 (theme colour)", "zh": "统一式 3（主题色）" },
  "member": { "id": "beijing", "order": 5, "names": { "en": "Beijing", "zh": "北京" } }
}
```

A family is a group of series that share members and are meant to be seen together. The Templates page shows the families of a country under "Sets", and each family as one row for each series with the members in their order, or one row for each member with the series in theirs. `id` is in kebab-case, `order` a whole number from 1.

- All templates with one `family.id` belong to one country and have the same family `order` and `names`.
- All templates with one `series.id` belong to one family, have the same `order` and `names`, and have different `member.id`s. No two series of a family have the same `order`; those of different families may.
- One `member.id` has the same `order` and `names` in every series of a family. That is what lines the rows up. The same id in another family is another member.
- A series may lack a member. In a family of at most 12 members its place in the row stays empty; in a larger one each row only holds the members of its series.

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
- `letters` and `digits` override `serial.letters` and `serial.digits` for one segment.
- The `pattern` and `sample` of `serial` itself describe the whole registration: the samples of the segments joined in order, without mirrors. Only spaces may differ.
- Random fills each segment on its own, and then the mirrors.

### The same registration in two scripts

A segment with a `mirror` repeats another segment. It follows when the user types there or presses Random. It can still be edited, which changes nothing else.

```json
"serial": {
  "pattern": "NNNN LLL",
  "sample": "7653 TNJ",
  "letters": "HJNT",
  "hint": { "en": "4 digits + 3 letters, repeated in Arabic", "zh": "4 位数字 + 3 位字母，并以阿拉伯文重复" },
  "segments": [
    { "layer": "serial", "pattern": "NNNN", "sample": "7653" },
    { "layer": "letters", "pattern": "LLL", "sample": "TNJ" },
    { "layer": "digits-ar", "pattern": "", "sample": "٧٦٥٣", "mirror": { "of": "serial", "numerals": "arab" } },
    { "layer": "letters-ar", "pattern": "", "sample": "ح ن ط",
      "mirror": { "of": "letters", "letters": { "H": "هـ", "J": "ح", "N": "ن", "T": "ط" }, "reverse": true, "separator": " " } }
  ]
}
```

| Property of `mirror` | Meaning |
|---|---|
| `of` | Layer id of the segment it repeats. That segment must not be a mirror itself |
| `numerals` | Digits to write: `latn` 0123, `arab` ٠١٢٣ (Arabic countries), `arabext` ۰۱۲۳ (Persian and Urdu forms). Without it digits stay as they are |
| `letters` | What stands for each letter. A key may also be a whole code, `{ "KH": "خ" }`; the longest key wins. Capitals and small letters count as the same. Characters without an entry are copied |
| `reverse` | `true` turns the order round. Needed when the Arabic letters stand above their Latin partners, because Arabic runs the other way (Saudi Arabia). Leave it out when each script keeps its own reading order (Oman) |
| `separator` | Text between the characters, instead of the spaces of the source. `" "` keeps Arabic letters from joining |
| `run` | Repeats only one run of digits or letters, counted from 1: in `234D56` run 2 is `D`. For a source that is one layer while its copy is spread over several (Djibouti) |

- A number counts as one unit: `reverse` and `separator` never take its digits apart.
- `pattern` of a mirror is empty and `sample` is exactly what the mirror makes of the source's sample.
- `letters` must cover every letter that the pattern of the source can produce. If the sources give only some pairs, restrict `letters` of the source to those and say so in `notes`.
- The inline symbol of the source is not copied.

## Check letters

`"check": "sg"` says that the last letter is computed. Random then writes the right one, and the Plate text panel mentions a wrong one without blocking it. The pattern, or that of the last segment that is not a mirror, must end in `L`; this letter may lie outside `serial.letters`.

| Rule | Computes |
|---|---|
| `sg` | Singapore: last two prefix letters as A = 1 to Z = 26 (0 first when there is only one) and the number padded to four digits, times 9 4 5 4 3 2; the sum modulo 19 picks from `AZYXUTSRPMLKJHGEDCB` |

The rules are in `src/model/check.ts`. A new one is a function in `CHECKS` plus its name in `design.schema.json`, whose definition of `serial` templates and designs share, with real plates as tests.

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

Warnings: an `era` that does not say whether the plate is still issued, among others. Errors: schema, folder and file name, unique ids, both languages, known country, subdivision, font and asset, clean `svg` markup, one `base` and one `serial`, sample against pattern (all digits in one set of numerals), mirrors (source, letter map, derived sample), check letter, sources and notes, what the templates of a series have to agree on, era, scene and setting of a Dreamlands plate, group of a blank plate, both plates of a standard format and what they have to agree on, and what the templates of a setting have to agree on, `verified` (a real date, not in the future, with at least one source), layers inside the plate (0.5 mm tolerance, `art` excepted), text that overflows without `squeeze`, characters no font can draw, segments that do not fit their layers, U+FFFC without `inline` and the reverse.

Warnings: stretched artwork, text squeezed below 70 percent, a Chinese name without Chinese characters.
