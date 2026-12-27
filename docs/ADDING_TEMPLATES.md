# Adding a template

Adding a plate means writing one JSON file. No code changes. An AI coding agent can do all of it alone with the steps below. The complete field reference is [TEMPLATE_FORMAT.md](TEMPLATE_FORMAT.md).

## Procedure

1. **Pick the plate.** [COVERAGE.md](COVERAGE.md) lists what is missing. For countries with vehicle classes, `templates/_coverage/plan.json` gives the exact id to use.
2. **Research it.** Find the plate size, character height, colours, layout, serial format and current legends. Good sources: the issuing authority, the text of the regulation, Wikipedia's "Vehicle registration plates of ..." pages. Note every URL. When sources disagree or are silent, say so in `notes`.
3. **Create the file.**
   ```sh
   npm run new-template -- us-tx-standard
   npm run new-template -- us-tx-classic --from us-tx-standard   # start from an existing layout
   ```
4. **Edit the JSON.** Work from the bottom layer up: base, art, bands, border, legends, serial, emblem, stickers, bolts.
5. **Render it and look at the picture.** This is the step that matters most.
   ```sh
   npm run render -- us-tx-standard        # out/render/us-tx-standard.png
   npm run render -- --country us          # plus a contact sheet of the whole country
   ```
   Open the PNG. Compare it with what your sources describe. Adjust and render again until it is right. Most plates need two or three rounds.
6. **Validate, then update the coverage page.**
   ```sh
   npm run validate
   npm run coverage
   npm test
   ```
7. **Commit** the JSON file and `docs/COVERAGE.md`.

## Worked example: Ontario

**Research.** Size 12 x 6 inches, so 305 x 152 mm. White plate, blue lettering, four letters and three digits, a crown between them, ONTARIO on top, YOURS TO DISCOVER below.

**Metadata.**

```json
{
  "format": "platewright-template",
  "version": 1,
  "id": "ca-on-standard",
  "names": { "en": "Ontario", "zh": "安大略省" },
  "country": "CA",
  "subdivision": "CA-ON",
  "category": "passenger",
  "fidelity": "faithful",
  "era": "1997-present",
  "serial": {
    "pattern": "LLLL NNN",
    "sample": "CKWT 482",
    "hint": { "en": "4 letters + 3 digits", "zh": "4 位字母 + 3 位数字" }
  },
  "sources": ["https://en.wikipedia.org/wiki/Vehicle_registration_plates_of_Ontario"],
  "notes": "Barlow Condensed stands in for the Ontario dies. The crown is an original drawing.",
  "design": { "plate": { "width": 305, "height": 152, "cornerRadius": 12 }, "layers": [] }
}
```

**Base and border.** The base covers the plate. The border is a rectangle with a stroke and no fill, inset by 3.5 mm.

```json
{ "id": "base", "role": "base", "type": "rect", "visible": true, "x": 0, "y": 0, "width": 305, "height": 152, "fill": "#FFFFFF" },
{ "id": "border", "role": "border", "type": "rect", "visible": true, "x": 3.5, "y": 3.5, "width": 298, "height": 145, "radius": 9, "stroke": "#1A3E8C", "strokeWidth": 1.2 }
```

**Legends.** `size` is the height of the capitals. ONTARIO is 19 mm tall and starts 16 mm from the top, so it ends at 35 mm. The box is centred: `x = (305 - 165) / 2 = 70`.

```json
{ "id": "province", "role": "legend-top", "type": "text", "visible": true, "x": 70, "y": 16, "width": 165, "size": 19, "text": "ONTARIO", "font": "barlow-semi-condensed", "align": "middle", "letterSpacing": 2.5, "fit": "squeeze", "fill": "#1A3E8C" }
```

**Serial.** 66 mm tall, from y = 46 to y = 112, in a box that leaves 12 mm on each side. `squeeze` keeps longer text inside.

```json
{ "id": "serial", "role": "serial", "type": "text", "visible": true, "x": 12, "y": 46, "width": 281, "size": 66, "text": "CKWT 482", "font": "barlow-condensed", "align": "middle", "letterSpacing": 3.5, "fit": "squeeze", "fill": "#1A3E8C" }
```

**Crown.** A shared asset, recoloured, in the gap between letters and digits.

```json
{ "id": "crown", "role": "emblem", "type": "asset", "asset": "crown", "visible": true, "x": 173.8, "y": 73, "width": 14, "height": 11.9, "colors": { "fill": "#1A3E8C" } }
```

**Look.** The first render showed the crown touching the T: the gap was narrower than expected. A narrower font and a smaller crown fixed it. The numbers alone did not reveal that; the picture did.

The finished file is `templates/north-america/ca/ca-on-standard.json`. Other good models: `cn-new-energy-small` (gradient), `fr-standard` (two bands), `jp-private` (two rows, several text groups), `us-ny-standard` (scenery), `br-mercosur` (flag, emblem, code), `gb-rear` (an optional hidden part).

## Choosing a font

Run `npm run render` with two or three candidates and compare. [FONTS.md](FONTS.md) lists them all.

| Plate | Try |
|---|---|
| China | `barlow-condensed`; the province character is condensed automatically |
| United States, Canada, Australia | `barlow-semi-condensed`, `saira-semi-condensed`, `barlow-condensed` for long serials |
| Germany, Mercosur and others with FE-Schrift | `share-tech-mono` with a stroke in the same colour, 2.4 to 3.4 mm |
| DIN 1451 | `gidole` with a stroke in the same colour |
| United Kingdom, wide gothic lettering | `overpass` |
| Japan | `mplus-rounded` |
| State names | `oswald`, `source-serif`, `yellowtail`, `kaushan-script` |

A stroke makes letters taller by its width. Make `size` smaller by the same amount and move `y` down by half of it.

## Drawing artwork

- Draw it yourself from simple shapes. Never copy an official file or somebody's vector drawing. A recognisable, simplified version is the goal.
- Put it in an `svg` layer. If several plates need it, add it to `templates/_assets/<name>.svg` with a `viewBox`, and declare replaceable colours: `<svg viewBox="0 0 20 20" data-colors="fill:#111111">`.
- Keep it small: a few kilobytes, one decimal place.
- Lettering belongs in `text` layers, not in artwork, so that users can edit it.

## Common mistakes

- Treating `size` as a font size. It is the height of the capitals, so letters come out about 40 percent larger than you might expect.
- Placing the crown, dot or seal by calculation only. Text widths depend on the font; check the picture.
- Forgetting that a user will edit the serial. Leave room, use `squeeze`, and do not rely on one exact width.
- Claiming `faithful` when the artwork or layout is a guess. Use `likeness`.
- Listing a source you did not open.

## Checklist

- [ ] Real size in millimetres, real character height where it is published
- [ ] `names`, `hint` in English and Chinese
- [ ] `pattern` matches `sample`; `sample` is not a real person's plate or an offensive word
- [ ] Related layers share a role; layer ids are descriptive
- [ ] `notes` name the stand-in font and everything approximated; `sources` are pages you read
- [ ] The rendered PNG was looked at: nothing clipped, nothing overlapping, colours right
- [ ] `npm run validate` shows no errors and no unexplained warnings
- [ ] `npm run coverage` was run, `npm test` passes
