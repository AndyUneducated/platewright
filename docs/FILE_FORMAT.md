# File formats

What Platewright writes and reads. The JSON Schemas in `src/model/schemas/` are authoritative; [DESIGN.md](DESIGN.md) section 3 explains the layer model.

## Editable design: `<name>.plate.svg`

A normal SVG 1.1 file. The size is in millimetres and all text is outlined, so any viewer, vector editor or print shop shows it correctly. The editable design travels in the metadata:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1"
     width="520mm" height="110mm" viewBox="0 0 520 110">
  <metadata>
    <pw:design xmlns:pw="https://andyuneducated.github.io/platewright/ns/1"><![CDATA[{"format":"platewright-design", ...}]]></pw:design>
  </metadata>
  <!-- the drawing -->
</svg>
```

- The JSON is a complete `Design`. `<` and `>` inside it are written as `\u003c` and `\u003e`, so it can never end the CDATA section.
- On import only the metadata is read. Changes made to the drawing in another program are ignored.
- Import also accepts the JSON as escaped text, because some editors rewrite CDATA that way. An editor that removes unknown metadata makes the file an ordinary picture.
- `serial` in the design holds the rules of its registration (pattern, segments, mirrors, check letter). Random and the fields for its parts work on another device without anything else.

A `Design` saved as a bare `.json` file can be imported too. A template file cannot.

## Plain exports

| Format | Details |
|---|---|
| SVG | With "Keep editable" off: the same drawing without the metadata, named `<name>.svg` |
| PNG | 150, 300 or 600 DPI. Pixels are `round(mm / 25.4 * DPI)`. A `pHYs` chunk stores the resolution, so the picture opens at its physical size. Outside the rounded corners it is transparent, or white when "Transparent background" is off |
| PDF | One page, exactly the size of the plate. Vector, no fonts. Colours are device RGB with sRGB values and no embedded profile |

Very large PNGs can exceed what a browser can draw, above all on a phone. The export then fails with a message that names the highest resolution that works on this device, or suggests SVG or PDF.

## Collection backup: `platewright-collection-<date>.json`

```json
{
  "format": "platewright-collection",
  "version": 2,
  "exportedAt": "2026-12-26T12:00:00.000Z",
  "designs": []
}
```

On import, designs are matched by `id`:

- identical: skipped
- not on this device, or older here: written
- newer here: the user chooses between the file and their own version

## Size

Files larger than 200 MB are refused before they are read. A picture inside a design takes 1 to 8 MB, so a backup reaches that only with dozens of pictures.

## Safety

Every imported document is validated against its schema, which rejects unknown properties, colours that are not hex values and pictures that are not embedded PNG or JPEG data. The markup of `svg` layers is rebuilt from an allow-list (`src/render/sanitize.ts`): no scripts, event attributes, styles, links or outside references survive. The renderer applies the same sanitiser again, so a document that skipped the import cannot do harm either.

## Versions

`version` is 2 for designs and collections. Version 1, used until 2026-12-28, did not hold the rules of the registration and is not read. A file with another version is refused with a message that says whether it is older or newer, instead of being half read. From version 2 on, a new version must bring a migration, because designs are meant to stay editable forever.
