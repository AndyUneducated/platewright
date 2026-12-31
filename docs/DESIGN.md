# Platewright design

Platewright is a static website for designing licence plates. You pick a template or a blank plate, edit it, save it to a local collection and export it at real-world size. It is hosted on GitHub Pages and has no server.

This document is binding. Code and templates follow it. If something here turns out to be wrong, change this document in the same commit as the code.

## 1. Goals, non-goals, anti-goals

Goals
- A fast, pleasant editor that works on a computer and on a phone.
- A very large, systematically planned template library: every country, with priority countries covered in depth (every state or province, main vehicle classes).
- Exports that are correct at physical size and identical to what is on screen.
- Designs stay editable forever: saved locally, and portable between devices in a file.
- Adding a template is a data-only change that an AI coding agent can do alone, check alone, and get right.

Non-goals
- Accounts, sync, sharing, printing. The user handles sharing and printing with the exported file.
- Pixel-exact reproduction of official artwork. "Faithful" means correct size, layout, colours, typeface character and recognisable artwork, redrawn by us or copied where the licence permits redistribution.

Anti-goals
- A template that is silently altered by editing. Templates are read-only; edits happen on a copy.
- An export that differs from the screen, or depends on fonts installed on the viewer's machine.
- Template authoring that requires touching editor code.

## 2. Stack

- Vite, React 18, TypeScript (strict). Plain CSS with custom properties; no CSS framework.
- State: a small store with an undo history (no heavy state library needed; `zustand` is acceptable).
- Storage: IndexedDB through `idb-keyval`.
- Text outlines: HarfBuzz (`harfbuzzjs`, WebAssembly) behind a `TextShaper` interface (see 5).
- PDF: `jspdf` + `svg2pdf.js`. PNG: canvas. Schema validation: `ajv`. Headless render for tooling: `@resvg/resvg-js`.
- Tests: Vitest (+ Testing Library) and Playwright.
- Deploy: GitHub Actions to GitHub Pages. The site has its own domain, plates.anning.org (set in the repository's Pages settings; the old address andyuneducated.github.io/platewright/ redirects to it), so Vite `base` is `/`. The namespace of the SVG metadata and the `$id` of the schemas keep the old address: they are names, not links, and files exported earlier must still be read. Routing is hash-based (`#/design`, `#/templates`, `#/mine`; the old address `#/saved` still leads to the last one).
- Everything in the repository is written in English. The interface ships in English and Simplified Chinese.

## 3. Document model: layers

A design is a plate plus an ordered list of layers, bottom first. Every length is in millimetres. The origin is the top-left corner of the plate.

```ts
interface Design {
  format: "platewright-design";
  version: 2;
  id: string;                 // uuid
  name: string;
  templateId?: string;        // where it came from; a record only, it may point at nothing
  plate: { width: number; height: number; cornerRadius: number };
  layers: Layer[];            // bottom to top
  serial?: SerialFormat;      // the rules of the registration, copied from the template (section 7)
  createdAt: string;          // ISO 8601
  updatedAt: string;
}

type Paint = string           // "#RRGGBB" or "#RRGGBBAA"
  | { type: "linear"; angle: number; stops: { offset: number; color: string }[] };

interface LayerBase {
  id: string;
  role?: Role;                // set on template parts, absent on free elements
  name?: string;              // shown in the layer list; defaults from role or type
  visible: boolean;
  locked?: boolean;
  x: number; y: number;       // top-left of the layer's box
  rotation?: number;          // degrees, about the box centre
  opacity?: number;           // 0..1
}

type Layer =
  | LayerBase & { type: "rect"; width: number; height: number; radius?: number; fill?: Paint; stroke?: string; strokeWidth?: number }
  | LayerBase & { type: "ellipse"; width: number; height: number; fill?: Paint; stroke?: string; strokeWidth?: number }
  | LayerBase & { type: "text"; text: string; font: FontId; size: number;      // size = height of capitals and digits in mm
                  width: number;                                               // box width; text is aligned inside it
                  align: "start" | "middle" | "end"; letterSpacing?: number;   // mm
                  wordSpacing?: number;                                        // mm added to every space, may be negative
                  fit?: "none" | "squeeze";                                    // squeeze: scale horizontally to stay within width
                  scaleX?: number;                                             // horizontal scale of the glyphs, 1 by default
                  skew?: number;                                               // slant in degrees, positive to the right
                  arc?: number;                                                // rise of the middle of the baseline in mm
                  features?: string[];                                         // OpenType feature tags
                  inline?: { asset: string; width: number; height: number; colors?: Record<string, string> };
                  fill: Paint; stroke?: string; strokeWidth?: number }
  | LayerBase & { type: "svg"; width: number; height: number; viewBox: [number, number, number, number]; markup: string }
  | LayerBase & { type: "asset"; asset: string; width: number; height: number; colors?: Record<string, string> }
  | LayerBase & { type: "image"; width: number; height: number; href: string }; // PNG or JPEG data: URL only

type Role = "base" | "border" | "art" | "band-left" | "band-right" | "legend-top" | "legend-bottom"
          | "serial" | "serial-2" | "emblem" | "sticker" | "bolt";
```

Rules
- Template parts and the user's free elements are the same thing: layers. A part is a layer with a `role`. This is why templates and fully custom designs share one editor.
- **A design is self-contained.** Random, the fields for the parts of a registration, their second script, the check letter and the format hint read `design.serial`, never the template it came from. So a plate works the same after any export, import or backup, and when its template is gone. `templateId` serves the highlighted tile and "About this template" only. Editing keeps `serial` in step: a segment goes with its layer, and what mirrored it becomes an ordinary segment.
- `serial` is the main registration text. The "Plate text" field edits its `text`. `serial-2` is a second text group on two-row plates.
- `svg` layers carry restricted inline SVG for artwork (state scenery, seals). The markup is sanitised on load, on import and by the validator: allowed elements are `g path rect circle ellipse line polyline polygon defs linearGradient radialGradient stop clipPath use`; no scripts, no event attributes, no `style` attributes with `url(`, no external references (`href` must start with `#`).
- `asset` layers reference the shared library in `templates/_assets/<name>.svg` (EU stars, common emblems, bolt). `colors` remaps named colours inside the asset.
- The colours an asset lets a layer replace are declared on the asset's root element: `data-colors="star:#FFCC00"`. Every use of that hex value in the file is swapped. Assets are otherwise ordinary SVG files.
- `svg` and `asset` artwork is stretched from its viewBox onto the layer's box.
- Safe `style` declarations inside `svg` markup are turned into attributes. A `<use>` may not point at content that contains another `<use>`.
- The base plate shape is always drawn first from `plate` and clips everything else. A `base` layer gives it its fill; without one it is white.
- **Text is measured by character height, not by font size.** The box of a text layer is `width` by `size`: capitals and digits run exactly from its top edge to its bottom edge, whatever the font. Official specifications give character heights, so they can be copied straight into a template, and changing the font never changes the height. Chinese, Japanese and Korean characters are scaled to fill the same height. Descenders hang below the box.
- **Letter shape.** `scaleX` widens or narrows the glyphs; letter and word spacing stay in mm. `skew` slants them about the middle of their height, so the text stays where it is. `fit: "squeeze"` comes on top of both.
- **Arc.** `arc` bends the baseline into a circular arc over the width of the box. The middle of the text stays in the box; with a positive value the ends hang up to `arc` mm below it, with a negative one they stand above it. Letters are turned, not distorted. The curve does not depend on the text, so it holds when the text is edited. The limit is a half circle.
- **Inline symbols.** Every U+FFFC in `text` is drawn as the shared asset in `inline`, centred on the capitals. It takes its `width` in the line, so it moves with the letters and takes part in alignment, `fit` and `arc`. `scaleX` and `skew` leave it alone. Text fields in the editor show it as ◈.
- **Spaces.** U+2005, U+2009, U+202F, U+2006 and U+200A are 75, 50, 50, 40 and 25 percent of an ordinary space. Every other space character is an ordinary space. `wordSpacing` is added to the advance of each of them, in mm, on top of letter spacing. Both follow the character height when a layer or the plate is resized.
- `angle` of a gradient: 0 runs left to right, 90 top to bottom.

Editing operations are pure functions over `Design` (`src/model/ops.ts`): add, remove, update, reorder, duplicate, move, resize, set text. Undo history stores designs, capped at 100 steps.

**Limits.** Every edit is kept inside the limits of the schema (`withinLimits` in `src/model/limits.ts`, applied by the editor's store), because a design beyond them would be taken for damaged at the next visit: positions of 5000 mm either way, sizes up to 5000 mm, texts of 500 characters, names of 200. An edit stops at the limit; a layer beyond the 2000th is refused with a message.

## 4. Rendering

One function, `renderDesign(design, options) => SVG string`, in `src/render/`. It is used for the canvas, thumbnails, every export and the command-line renderer. Nothing else draws plates. Output is plain SVG 1.1 with a `viewBox` in millimetres, so screen and export cannot diverge.

**Thumbnails of built-in templates are drawn at build time**, by the same function running in Node, as `thumbs/<template id>.svg` (`templateThumbs` in `vite-plugins.ts`, `scripts/lib/thumbs.ts`). A tile shows that file as an ordinary lazy image, so the browser of 800 templates needs no template file, no font and no text engine. The development server draws the same paths on request. A template that cannot be drawn gets a build warning and no file; validation, which CI runs before the build, is the gate. When a picture is missing, and for the plates of the collection, the page draws the thumbnail itself.

**The shadow of a thumbnail is not a filter.** The box of a thumbnail is exactly as large as the plate, with its corners, and draws an outline and a shadow without blur (`thumbBox` in `src/ui/rendered.tsx`, `.thumb` in `src/styles.css`). Until then every picture had two `drop-shadow` filters, which are worked out again at every repaint, and a page is repainted while its pictures arrive: with 156 pictures in a window of 2560 x 1300 at three pixels to a point, WebKit on two processors took 1.7 s a repaint and answered nothing for 5 s. A blurred `box-shadow` freed the page but took as long to draw. Only a plate that lets the background through, such as the comb and the bottle of Dreamlands, keeps the filter, because its shadow has to follow what is painted. The index marks these with `clear` (`isPlateOpaque`).

**Only what can be seen costs anything.** The list beside the editor (`src/ui/Blocks.tsx`) is divided into blocks of 60 tiles, and only the first block and those within one height of the panel have their tiles. The others are blank room of exactly the height they would have, measured on the first block, so the scroll bar does not jump. A block that holds the focus stays, so Tab goes on from it. Blocks that have their tiles but are out of sight use `content-visibility: auto`, except in WebKit (below). All tiles existed until there were 4046: 28 000 elements, made at every start, and laid out again whenever a phone showed the list, which took WebKit 0.4 s on a fast computer. The browser's own search in the page therefore finds only templates near the window; the search field finds all.

On the Templates page, shelves, with blocks of up to 60 tiles inside long ones, use `content-visibility: auto`. No tile has a box of its own, because that makes measuring the page quadratic in the number of templates, even when the boxes are nested. With 1236 of them in the column, and later with 1954 on the Templates page, one trace snapshot in the end-to-end tests took a second in Firefox on a fast computer, and tests timed out on CI. Only Chromium and Firefox get it: in WebKit, on Linux as well as on Apple systems, it can freeze the page for seconds while the list is first laid out. The Templates page tells the browser the exact height of what is skipped, so its scroll bar does not jump. A closed shelf holds only the tiles it shows.

Shelves of countries, rows of the catalogue and the entries of the country menu carry a flag, for decoration only. The flags are third-party files (`src/assets/flags/`, MIT), all in one script that is loaded by the Templates page, or when a continent is chosen in the editor, so there is no request per flag and the editor does not wait for them. Blank and fictional templates have none.

## 5. Text and fonts

- All text is drawn as outlines (SVG paths), on screen and in exports. No output depends on installed fonts.
- `TextShaper.shape(text, fontId, size, letterSpacing, options?) => { d, pieces, inlines, width, pending, missing }` is synchronous and uses the fonts loaded so far; `TextShaper.ensure(text, fontId)` loads what a text needs. `pending` marks a stand-in drawing, `missing` lists characters no bundled font has, `pieces` are the outlines letter by letter (used by `arc`) and `inlines` the places of the inline symbols.
- The implementation is HarfBuzz for every script, in the browser and in Node, so joined Arabic, stacked Thai marks, Indic conjuncts, kerning and OpenType features all come from the fonts. The WebAssembly file is fetched together with the first font, after the page has appeared.
- Letter spacing goes between letters with their marks, and never between joined Arabic letters or Devanagari and Bengali letters that share a head line.
- The first letter decides the direction of a line. In a right-to-left line, digits and Latin letters keep the order in which they were typed.
- Fonts are bundled, loaded on demand and cached. Only open-licensed fonts (OFL, Apache 2.0) are allowed. Each is registered in `src/fonts/registry.ts` with id, family, licence, source and scripts covered, and listed in `docs/FONTS.md`.
- Font files are the `.woff` subsets of the `@fontsource` packages, version 5 (version 6 ships only `.woff2`; WOFF 1 can be unpacked with what browsers have built in). The build copies them to `dist/fonts/`; only the subsets that contain the characters in use are downloaded.
- Condensed plate fonts set `cjkWidth`, which narrows Chinese, Japanese and Korean characters to match: on Chinese plates 京 is 45 mm wide and 90 mm tall.
- Each font declares a fallback chain by script, so a Latin plate font falls back to a CJK, kana, hangul, Cyrillic, Greek, Arabic, Hebrew, Thai, Indic or other script font when a glyph is missing. While a font is loading, the layer is drawn with a neutral fallback and redrawn when it arrives. When a font cannot be fetched, the user is told once for that font, until it has loaded, and can try again.
- Official plate typefaces are proprietary. Templates use the closest open lookalike and say so in the template's `notes`.

## 6. Files

### Editable design file: `<name>.plate.svg`
The portable, editable format, in the spirit of a PSD but openable anywhere.
- A valid, self-contained SVG 1.1 file. `width` and `height` are in `mm`, text is outlined, so any viewer, browser, vector editor or print shop shows the plate correctly.
- The editable source travels inside it: `<metadata>` holds a `<pw:design xmlns:pw="https://andyuneducated.github.io/platewright/ns/1">` element whose text is the `Design` JSON (CDATA).
- Opening the file in Platewright reads the metadata and restores every layer and the rules of its registration. The drawing itself is ignored on import.

### Plain exports
- **SVG**: same drawing; "Keep editable" (on by default) decides whether the metadata is included.
- **PNG**: rendered at a chosen DPI (300 by default; 150 and 600 offered). The file carries a `pHYs` chunk so its physical size is correct in print software. Optional transparent background outside the plate shape.
  Browsers limit the size of a canvas, and iOS Safari draws an empty picture beyond 4096 x 4096 pixels of area instead of failing. Sizes up to that are used as they are, larger ones are tried out on an empty canvas first, and more than 128 megapixels or 16384 pixels on a side is refused. After drawing, a plate that must be opaque is checked for being blank. The message names the highest resolution that works, or points to SVG and PDF.
- **PDF**: vector, one page exactly the size of the plate.
- **Sharing** (`src/export/deliver.ts`). On a touch device whose browser can share files, the main button opens the system's share sheet, where a picture can be saved to the photos; "Download" is the second button. Everything else downloads. Browsers allow the sheet only for some seconds after a tap (Safari: more than 3 and less than 7), so a file that took longer is announced with a Share button. Closing the sheet is no error; a sheet that fails gives way to a download.
- Colours are sRGB. In PDF they are written as plain device RGB without an embedded profile, so a colour-managed viewer may show them slightly differently.

### Collection backup: `platewright-collection-<date>.json`
`{ format: "platewright-collection", version: 2, exportedAt, designs: Design[] }`. Import merges by id and asks before replacing a newer plate. It waits for changes that are still being stored before it compares.

**Versions.** Designs and collections are at version 2; version 1 did not hold the rules of the registration and is not read. A file of another version is refused with a message that says whether it is older or newer. Designs of version 1 and personal templates that an early build stored in the browser are deleted at the start, without a message.

Import accepts `.plate.svg`, a single `Design` JSON and a collection file. Every imported document is validated against the schema and sanitised before use. Files above 200 MB are refused before they are read. A file that ends too early is called incomplete, not foreign. Of designs with the same id in one file the newest counts, and layers that share an id get ids of their own. See `docs/FILE_FORMAT.md`.

### What is stored on the device
Stored designs and the draft (the open design) are not trusted either: they may come from an older build, an interrupted write or a manual edit. They are checked in two steps (`src/startup.ts`), so that the schema validator does not delay the first plate:
1. At once, `src/model/precheck.ts` asks for everything the renderer and the interface rely on. Then `cleanDesign` replaces unknown fonts and sanitises artwork.
2. Half a second after the start the validator is loaded and checks everything against the schema.

A draft that fails is moved to the key `damaged-draft:<time>`, never deleted, and the app starts with the default template and a message. If step 2 finds the damage, edits made in that half second are lost. Stored designs that fail stay in storage but are left out of the list and of backups, with one message saying how many. Where the browser stores nothing at all, as in some private windows, the app says so once, keeps the collection in memory and repeats it on the Mine page and with every save. When storage is merely full, saving fails with a message and the list stays as it was; a draft that cannot be kept is reported once.

The draft is stored 200 ms after an edit. When the page goes away sooner, a browser no longer finishes a database write, so a copy goes to `localStorage`, which the next visit reads first.

Tabs do not know of each other. Each keeps its own plate, and the draft in storage is that of the last edit in any tab.

If drawing fails all the same, the crash screen offers "Start with a fresh plate", which moves the draft aside and reloads.

## 7. Templates

A template is one JSON file: `templates/<continent>/<country>/<id>.json`. Continents are `africa asia europe north-america oceania south-america`, plus `fictional` and `blank`. `<country>` is the lowercase ISO 3166-1 alpha-2 code.

```ts
interface Template {
  format: "platewright-template";
  version: 1;
  id: string;                        // kebab-case, globally unique, e.g. "us-ca-standard"
  names: { en: string; zh: string };
  country: string;                   // ISO 3166-1 alpha-2; "XF", "XW" fictional; "XB", "XS", "XR", "XV" blank
  subdivision?: string;              // ISO 3166-2, e.g. "US-CA"; for "XF" an era, e.g. "XF-NF"; for a blank plate its group, required there, e.g. "XS-EU"
  scene?: Scene;                     // "XF" only, required there: land, sea, sky, orbit, worlds, deep, minds, rites, issuers, living, unread, laws, tongues, senses, small
  setting?: { id: string; names: { en: string; zh: string } };  // "XF" only, required there: the finer place within the scene
  plateFormat?: PlateFormat;         // "XS", required there, and "XR": the standard format it shows or follows
  category: string;                  // passenger, commercial, motorcycle, electric, government, diplomatic, police, military, temporary, historic, other
  fidelity: "faithful" | "likeness" | "fictional" | "blank";
  era?: string;                      // e.g. "2011-present"
  series?: Series;                   // the set of one design system it belongs to
  serial: {
    pattern: string; sample: string; hint: { en: string; zh: string };
    letters?: string;                // what L and X stand for; default: Latin without I, O, Q
    digits?: string;                 // what N and X stand for, in Western form; default: 0123456789
    check?: "sg";                    // rule for the last letter, see src/model/check.ts
    segments?: { layer: string; pattern: string; sample: string; letters?: string; digits?: string; mirror?: SerialMirror;
                 label?: { en: string; zh: string } }[];
  };
  sources: string[];                 // URLs consulted
  notes?: string;                    // what is approximated and why
  verified?: string;                 // YYYY-MM-DD: when every property was compared with the sources
  design: { plate: Design["plate"]; layers: Layer[] };
}

interface Series {                   // "Unified format 3" of Homeworld's China, and which place this is
  family: { id: string; order: number; names: { en: string; zh: string } };  // the sets of one country that are seen together
  id: string; order: number; names: { en: string; zh: string };
  member: { id: string; order: number; names: { en: string; zh: string } };
}

interface PlateFormat {              // a standard format: a size with a structure
  id: string; order: number; names: { en: string; zh: string };  // order: among the formats of its region
  kind: "neutral" | "coloured" | "style";                        // the two plates of a format; a real style that follows it
}

interface SerialMirror {             // this segment repeats another one in a second script
  of: string;                        // layer id of that segment
  numerals?: "latn" | "arab" | "arabext";
  letters?: Record<string, string>;  // character or whole code to its counterpart
  reverse?: boolean;                 // opposite order
  separator?: string;                // between the characters
  run?: number;                      // only the nth run of digits or letters
}
```

- `serial.pattern`: `L` letter, `N` digit, `X` either, `H` CJK province or office character; a backslash makes the next character literal, and anything else is literal already. Random digits, of `N` and `X` alike, use the numerals of `sample`; a sample that matches has all its digits in one set of numerals. It produces random samples and the input hint. It is never enforced.
- `serial.segments` is for a registration spread over several text layers. It lists all of them in reading order, by layer id; the layer with the role `serial` is one of them. Random fills every segment, and the Plate text panel shows one input per segment. `pattern` and `sample` then describe the whole registration. Without `segments` they describe the `serial` layer.
- **Series.** Series that share members and are meant to be seen together form a family, such as the sets of Homeworld's China or those of Vedra. All templates of a family are in one country and agree on its `order` and `names`. All templates of a series are in one family and agree on its `order` and `names`; `order` is unique within the family. A member has the same `order` and `names` in every series of a family, and is in each at most once; the members of two families have nothing to do with each other. The index carries `series`, so that the Templates page needs no template file to group.
- **Mirrors.** A segment with `mirror` shows what another segment says, transliterated. `editText` in `src/model/ops.ts` changes a text and its mirrors in one step, so one undo takes back both; Random fills the source and derives the mirror. The mirror's own field stays editable and never writes back; the next edit of the source overwrites it. Mirrors are not part of `pattern` and `sample` of the whole registration.
- **Check letters.** `check` names a rule in `src/model/check.ts`. Random writes the right last letter. A wrong one gets a quiet note in the Plate text panel and is never corrected.
- **Loading parts.** Template files, the PDF writer, the importer, the text engine and fonts are fetched when they are needed (`loadTwice` in `src/load.ts`). A failed request is repeated once. Then the app looks which entry script the deployed `index.html` names (`src/updates.ts`): a new deployment removes the files of the old one, so a page that was opened before it must be reloaded. In that case the message says so and its Reload button stores the draft first; without storage it refuses to reload and asks for an export. Otherwise the message names the connection and offers to try again.
- Templates are read-only. Choosing one creates a new `Design` copied from `template.design` and `template.serial`. When several are chosen quickly, only the last one opens. Until its file has arrived the previous plate stays, with a message after 0.3 s; Save and Export wait for the new one, and do nothing when it cannot be loaded. The step can be undone, so the previous design is never lost.
- **Unsaved changes** (`src/model/changes.ts`, the only definition). A design has some when it was edited since it was made from a template, or since it was saved to or opened from the collection. Every edit gives it a new `updatedAt`, so for a design in the collection that date is compared with the stored one, and for any other with its own `createdAt`. Undoing back to that state leaves none; doing the opposite by hand does not count as undoing.
- **Replacing the open design** (`mayReplace` in `src/actions.ts`). Without unsaved changes, whatever is chosen opens without a word. With them the app asks first, on every path: templates and plates in both lists, both ways to open a plate on the Mine page, and an imported design. "Save" stores the design as the Save button does, and nothing opens when that fails. "Don't save" opens the new one, and a message says that Undo brings the old one back. Cancel, Escape and a click outside change nothing; an imported file is then not taken in. The question comes before a template is fetched, and again only when the plate was edited while the file was on its way. It is not asked for another state of the open design itself ("Continue editing" on the Mine page, a file with the same id): that opens with the same message about Undo. Reloading the page and importing a backup replace nothing and ask nothing.
- **The index.** Everything whose size grows with the number of templates is in one script, `src/templates/files.ts`: the index with what the lists show, sort by or search (`virtual:template-index`, built by `vite-plugins.ts`), and the address of every template file. It is not part of the first download. `loadLibrary` fetches it when the first component wants it, which is after the plate has been drawn; the first plate of a new visitor is known by its path and does not wait for it. Until it arrives the list and the Templates page say that they are loading, and when it cannot be fetched a message offers to try again. The index is text for `JSON.parse`, which engines read faster than script. Template files are fetched one at a time. Layers, `serial`, `verified`, `sources` and `notes` are only in them: the editor shows notes and sources of the open template under "About this template". A field belongs in the index only when a list needs it.
- **Guards.** The build fails when the index gets into the first download, or when the entry script exceeds 700 kB (`entryLimit` in `vite-plugins.ts`). `tests/unit/scale.test.tsx` counts the work of the tree, the menus, the search and the shelves for 2500 and 10 000 made-up templates and fails when it grows faster than their number.
- **There are no personal templates.** Every plate of the collection serves as one: "New from this" (`copyDesign`) opens a copy with a new id, the same name and no link to the stored plate, and Save adds it as another plate.
- Fictional templates come in two collections, which take the place of a country: `XF` "Dreamlands", whose subdivisions are four eras (Retro, Modern, Future for the years 2200 to 3000, Far future after 3000) and whose plates also have a `scene` and a `setting`; and `XW` "Homeworld", the invented planet of the World Atlas project, whose subdivisions are its places. Eras and places are named in `src/templates/subdivisions.ts`. Neither has a flag or counts as a country in the coverage.
- Blank templates come in four collections, which take the place of a country, and each of them in groups, which take that of a subdivision and are named in `src/templates/subdivisions.ts`: `XB` "Standard sizes" by shape; `XS` "Standard formats" and `XR` "Real styles" by region; `XV` "Invented styles" by manner. A size is a size and nothing else. A style keeps the size, colours, bands and frame of a real or invented plate with the registration removed. None has a flag or counts as a country in the coverage.
- **Standard formats** stand between the two: size and structure, that is border, place for a band or an emblem, lines and zones of the text, and the usual pattern of the registration. Each is a pair of plates of the same size, a neutral one in black, white and grey and one in colours typical of the system, and `plateFormat` says which. A field of its own and not `series`, because sets have a page, a switch and captions that a pair does not need, and because a real style in `XR` can name the format it follows, which a series cannot do across collections. Formats of a region have sources. Those of the group "General" are proposals of this project, have none and say so in `notes`.

### Tooling for people and AI agents
- `npm run validate`: schema, sanitiser, unique ids, known fonts and assets, layers inside the plate, bilingual fields present.
- `npm run render -- <id> [...]`: writes `out/render/<id>.png` so the author can look at the result. `--all` renders a contact sheet per country.
- `npm run new-template -- <id>`: scaffolds a file in the right folder.
- `npm run coverage`: regenerates `docs/COVERAGE.md` from `templates/_coverage/plan.json` (every country and required subdivision, with its tier) against the templates that exist, and counts how many real templates are `verified` and `faithful`, overall and per tier.
- `AGENTS.md` and `docs/ADDING_TEMPLATES.md` give the exact procedure, worked examples and a checklist.

## 8. Interface

The visual reference is `docs/mockups/workbench.html` (open it in a browser). Follow its layout, spacing, tokens and wording.

Views
- **Design**: the editor.
- **Templates**: the library, to look at and to choose from. See below.
- The list of templates beside the editor. Above it, chips choose the group (Mine, blank, continent, fictional). Below them a menu lists the countries of the group, and for a country with subdivisions a second one lists those, with an entry for the national plates. "All" and Mine have no menus; for blank and fictional plates it lists the collections, and the second one lists the groups of a blank collection, the eras of Dreamlands or the places of Homeworld. The list keeps blank plates by collection, group and format, so that the two plates of a format follow each other.
  - Mine is there when the collection is not empty and shows its plates as tiles; choosing one is "New from this". With "All" they appear, before the templates, only in the result of a search by name: otherwise the list of templates would move with every save.
  - Every entry carries the number of tiles it leads to, with the search applied. A change on one level resets the levels below it.
  - Search works inside the chosen place. When it finds nothing there but something elsewhere, the message names the place and offers to search all templates.
  - Names of subdivisions come from the coverage plan and, for those it does not require, from `src/templates/subdivisions.ts`.
- **Mine**: the collection, one list of plates; their number stands next to the link in the header. A card offers "Continue editing", which opens the stored plate itself, so that Save updates it; "New from this"; rename, export as a file, delete. Above the list: import a file or a backup, export all.

Templates page (`src/ui/TemplatesPage.tsx`; what is on it is decided in `src/templates/catalogue.ts` and `classes.ts`, without a DOM)
- **Catalogue**, on the left in a column that scrolls by itself: a tree of Mine (when the collection is not empty), the blank plates, the continents and the fictional ones; their countries or collections; under a country "Sets" when it has series, with one entry for each family when there are several, the national plates and its subdivisions, by name. Where `ORDERED` in `src/templates/subdivisions.ts` declares an order, as for the eras of Dreamlands and the groups of the blank plates, that one holds, here and in every menu and shelf. One node is selected. A click selects and opens a branch, its chevron only opens or closes it. By keyboard: arrows, Home, End, a letter; Enter selects.
- **Shelves**, on the right, are the plates of the node set by set: for a group its countries; for a country with subdivisions those, national plates first; for any other country or a subdivision its classes; for a place whose plates have scenes those; for any other collection or place one shelf. A country or subdivision with 6 plates or fewer is not divided. Two or more classes, or scenes, with fewer than 3 plates each are gathered on one shelf "Other" after the rest, in the order of the classes, where every caption starts with its class; a single small class keeps its shelf. A place with plates in series has them after its own, on one shelf for each family; the shelf is called "Sets" when there is only one, and leads to the page of that family.
- **Scenes and settings.** Whether a page goes by scene or by class depends on the plates, not on the collection: when all plates of the node have a scene, it has a shelf for each scene, in the order of `SCENES`, without empty ones. This is how the grouping keeps up with growth: a scene that shows more than 30 plates (`WHOLE_SCENE`) is replaced, in its place, by a shelf for each setting, called "Land · Cities", the largest first and then by name; settings with fewer than 3 plates are gathered on "Land · Other" after them, where every caption starts with the setting. What a filter leaves decides, so that a few plates are not spread over many shelves. Nobody has to divide a shelf by hand: every new plate brings its setting along.
- **Classes** follow from `category` and `era`: current (passenger, commercial, motorcycle, electric, other), police and official, military, diplomatic, temporary, historic (that category, and everything whose era names an end). The standard plate comes first, then by category and name; historic plates go by their first year. A bare year, "2016", does not say whether a plate is still issued and counts as current; `npm run validate` warns about it, with the same reader (`readEra`).
- **Sets.** Where a country has several families, "Sets" is an ordinary page with one shelf for each, set after set, whose title leads to the family. The page of a family, or "Sets" itself where there is only one, shows whole sets and can be switched:
  - *By format*: one shelf for each series with its members in order. If the family has at most 12 members in all, they are the columns of every shelf, and what a series lacks leaves a dashed place, so that columns stay columns (Vedra's coaches have no Talash). If it has more, every shelf holds the members of its own series without gaps: Ranova's sets belong to blocs of 7, 7 and 4 states and to 21 states of the whole island, and common columns would be mostly empty. The whole family decides, not what a filter leaves of it. On a computer the row takes as many columns as the longest shelf of the family when each tile still gets 128 px, so that a whole set is seen at once; the gaps are then smaller and the pictures lower in proportion. Otherwise the usual number applies.
  - *By place*: one shelf for each member with its series in order, without gaps and with the usual number of columns.
- **A shelf** has a head with the title (a link when it stands for a node), the number of plates and the button that opens it, and shows one full row until then, two on a phone. It opens in place and stays open for the session, for each node. The head sticks to the top of the page while its shelf is in sight. The button is in the head and not below the plates because of the rule that a pressed control does not move: a shelf that is closed from its middle is scrolled back to its beginning, which is where the head already stands.
- **Everything lines up.** All tiles of a page have the same width and height; a plate is fitted into its tile and centred, and the captions share a line. Rows fill from the left, and a short last row stays short. A page with standard formats has an even number of columns, one fewer than fit if need be, so that the neutral and the coloured plate of a format always stand side by side; the results of a search do not. The number of columns is measured on a computer (`src/ui/grid.ts`); on a phone it is 2, from 600 px 3, from 760 px 4, and on its side 4 or 5. A caption leaves out the place that the shelf names.
- **Search** looks at the whole library and shows a shelf for each country with 3 matches or more. After them, the matches of the other countries are gathered on one shelf for each group (a continent, Blank, Fictional), where every caption starts with the country. The catalogue counts matches and dims nodes without any; choosing one narrows the search to it. Clearing the search returns to the node. Plates of the collection come first, found by name. Accuracy and class do not apply to them.
- **Names of countries** come from a table of our own, `src/templates/countries.ts`, for the app and the scripts alike, never from `Intl.DisplayNames`: browsers disagree, and Safari calls China "China mainland". It also holds older and longer names, which are only searched ("Burma", "Turkey", "Ivory Coast").
- **The address** names the node: `#/templates/north-america/us/us-tx`, `#/templates/fictional/xw/sets`, `#/templates/fictional/xw/sets/vedra`. One that does not exist leads to the nearest node above it. `#/templates` leads to the node shown last, or the place chosen beside the editor, or the country of the open plate, or the blank plates. Back and a visit to the editor return to the page as far scrolled and as open as it was; a node that is chosen begins at its top.
- Choosing a node sets the place of the editor's list as well, and a change there leads this page to it at the next visit. The list does not know sets and shows their country.
- **On a phone** a bar under the header shows the path, shortened in its middle, with an arrow to the level above. It opens the catalogue as a sheet up to the header: choosing a leaf closes it, a branch does not. Accuracy and class are behind a "Filters" button.

Editor, computer (three columns)
- Left: template search, filter chips, place menus, tiles.
- Centre: canvas with the plate, width and height dimension lines, zoom and fit, and a small toolbar (select, add text, add shape, add image, undo, redo).
- Right: inspector. With nothing selected: plate text, plate colours, parts (toggle each role on or off, add a missing part), your own elements, export, notes and sources of the template (folded). With a layer selected: its properties (position, size, rotation, fill, stroke, font, text, alignment), and order, lock, hide, duplicate, delete. A layer list sits at the bottom.
- Every section of the inspector can be collapsed by its header, which is one button. All start expanded. The ids of collapsed sections are stored with theme and language. Collapsed content is not in the page. When a text inside has a notice (see below), the collapsed header shows a mark; double-clicking a text on the plate expands its section.
- 100% zoom means the plate fits the canvas. Pinching on a trackpad, or Ctrl/Cmd with the wheel, zooms.
- Number boxes accept a decimal point or comma. A number out of range is explained while it is typed and becomes the nearest allowed one on leaving the field; anything else gives way to the current value. The corner radius ends at half the shorter side, the arc at a half circle.
- Next to a text field the editor says, without correcting anything: that the letters are squeezed to less than 0.4 of their width (the tightest template keeps 0.69), that a text without squeezing is longer than the plate, which characters no font can draw, and that the limit of 500 characters is reached.
- Text fields are labelled by the segment or the layer's `name` ("English / 中文" shows the half in the language of the interface), otherwise by role. Equal labels are numbered.
- **Where one presses, nothing moves.** A control that is pressed, by pointer, finger or key, stays where it is on the screen, whatever the press changes.
  - First by layout: what a control brings up appears below it or in a place that is already there. A text whose part is switched off keeps its field, disabled; the buttons that add elements stand above the list of them; a plate renamed on the Mine page keeps its place until the page is opened again.
  - What still changes above a pressed control (a part made for the first time adds a field, a notice appears, the properties of a layer take the place of the overview above the layer list) is made up for by scrolling the panel by the difference before it is painted (`src/ui/still.ts`). When the content becomes too short to stay scrolled that far, the panel gets blank room at its end, which goes as soon as it is scrolled out of view; short properties of a layer get it below them, so that the layer list stays where it was. The browsers' own scroll anchoring is off meanwhile: Safari has none, and the others hold the top of the panel instead of the control. It is not off in general, because the lists of templates need it for tiles that have not been laid out yet.
  - A shelf of templates stands for the controls in its head, which sticks to the top. A new control in the side panels or on a page has to pass `still.spec.ts`. Limits: a panel at its very top cannot make up for content that disappears above the control, so nothing may do that; a control that the press itself removes cannot stay.
  - Selecting a layer shows its properties from the top, and leaving them brings the overview back as far scrolled as it was, on a phone for each tab.
- **The interface does not explain itself.** There are labels, values, units, the format of the registration, short empty states, notices about the plate at hand, errors, dialogs and messages, but no standing sentence that says how something works.
- Nothing is written above the plate but its width; the caption in the mockup is gone. Screen readers hear the name of the open design as the name of the canvas.
- Between 861 and 1080 px the side columns are narrower, so that the plate keeps a useful size.
- A dragged layer snaps to the centre lines of the plate; Alt turns that off, Shift keeps the drag straight.
- Direct manipulation: click to select, drag to move, handles to resize, arrow keys nudge 1 mm (Shift 10 mm, Alt 0.1 mm), Delete removes, Cmd/Ctrl+Z and Shift+Cmd/Ctrl+Z, Cmd/Ctrl+D duplicates. Pointer events, so the same code serves touch.

Editor, phone (below 860 px)
- Plate fixed at the top, one panel at a time below it, a five-item tab bar at the bottom: Templates, Text, Colours, Parts, Export. Touch targets at least 44 px. Selecting a layer on the plate opens its properties in the panel.
- A phone on its side is recognised by a window up to 500 px high, with a touch screen or up to 860 px wide; recent iPhones are 874 px wide and more. Header and plate stand on the left, tabs and panel on the right. The condition for the phone layout is in `src/styles.css` and in `src/ui/phone.ts`.
- With an on-screen keyboard open the app shrinks to the part of the page that can be seen (`visualViewport`). Header, tab bar, dimension line and Undo make room, so a small plate stays above the field, and the panel alone scrolls the field into view. A button in a panel does not take the focus then, because that would close the keyboard and move everything. Safari scrolls the window as well and then reports an `innerHeight` without the keyboard, so the covered part is measured against `clientHeight` and the window is scrolled back. On its side, Safari's own bars and the keyboard leave 50 to 100 px, and with a row of tabs nothing; there the app keeps at least 64 px.
- `viewport-fit=cover`, with `env(safe-area-inset-*)` on every edge in every layout (`--safe-top` and so on in `src/styles.css`): no control lies under a notch, a rounded corner or the home indicator.
- On a touch screen text in fields is at least 16 px, or Safari zooms in and stays there; a double tap does not zoom, and the page does not bounce. The keyboard's autocorrection is off in every field for plate text, numbers and searches.
- The browser's bars take the colour of the header, from `theme-color` and the background of the page. A manifest and an icon let the site be added to the home screen.
- The layout may not depend on the width of the system font: in the header the links are shortened before a button leaves the window, and the toolbar wraps. A test repeats the size checks with wide letters.
- The header keeps the links to Design, Templates and Mine, because Mine has no other entry point on a phone. To make room, the theme button shows only its swatch, and Export and Save live in the Export tab. Undo and Redo sit in the corner of the canvas.

Themes
- Night (dark), Blue, Cream, White, chosen from a menu in the header. Its button shows the swatch and name of the current theme; up to 1080 px wide the swatch alone. Tokens are in the mockup. First visit follows `prefers-color-scheme` (dark gives Night, light gives White). The choice is remembered.

Menus (`src/ui/Menu.tsx`)
- Themes and the places beside the editor use one component: a button that names the current choice, and a listbox. Arrow keys, Home, End, Page Up and Down move, Enter chooses, Escape closes and returns the focus to the button, a click outside closes. From 13 entries on there is a box to filter by typing, in both languages and by code. On a touch screen it does not take the focus, because the keyboard would cover the list.
- On a phone the lists of places open as a sheet at the bottom, which ends above an on-screen keyboard.

Language
- English and Simplified Chinese. First visit follows the browser language. A header button switches. All interface strings come from `src/i18n/en.ts` and `src/i18n/zh.ts`; a test fails when the keys differ.

Other
- A one-line notice in the footer of the Export panel: designs are illustrations and must not be used as real registration plates.
- Pictures above 100 MB or 100 megapixels are refused before they are decoded. An SVG file says when parts of it were left out.
- Keyboard focus is visible; controls have accessible names; reduced motion is respected.

## 9. Testing

Testing is continuous, not a final step. A milestone is not done until all of this passes.
- **Unit (Vitest)**: model operations and undo; render output for fixed designs; text shaping; sanitiser (hostile markup is stripped); export SVG is well-formed and round-trips through import with an identical design; PNG has the right pixel size and `pHYs`; collection export and import; serial pattern sampling, mirrored segments and check letters; i18n key parity.
- **Templates**: `npm run validate` over every file, run as a test too. Every template renders without error.
- **End to end (Playwright)**, in Chromium (computer and phone), Firefox (computer) and WebKit (computer and iPhone): load; choose a template; edit the text; toggle a part; add, drag and delete a free element; undo and redo; save, reload and find it on the Mine page; the question about unsaved changes, on every path that replaces a design (`leave.spec.ts`); export SVG, PNG and PDF; import the exported `.plate.svg` and get the same design; start a plate from one of the collection; switch theme and language; recover from damaged storage; refuse files and pictures that are too large; edge cases of text, numbers, files, storage, lost connections and window sizes (`edge.spec.ts`); that nothing moves under the pointer (`still.spec.ts`); the catalogue, its shelves and addresses (`catalogue.spec.ts`); open a sample of 64 templates from every continent. The tests lower the canvas limit through the global `__platewrightMaxCanvasArea`, which nothing in the interface sets, and wait for the performance mark `storage-checked`, which says that the check of what is stored is over.
- **CI**: typecheck, lint, unit, validate, build and end-to-end run on every push. The browsers share the end-to-end tests in parallel jobs, each testing the one build that is deployed. Deployment waits for typecheck, lint, unit, validate and build only; the end-to-end jobs report afterwards and do not hold it back, because the whole suite must pass locally before every push and a slow or late runner should not keep a version from the site. A failing end-to-end job is still looked into at once.
- After each deploy, the live site is opened and checked.

## 10. Milestones

See `docs/ROADMAP.md`. Progress is tracked in `docs/STATUS.md`, which is updated at the end of every milestone and whenever work stops.

## Approaches considered

- **Layered scene rendered to SVG (chosen).** One data model for templates and custom designs, exact vector export, small files, easy for an AI to write. Cost: text must be outlined ourselves.
- **Canvas-based editor (for example Fabric.js or Konva).** Rich interaction for free, but export is raster-first, vector output is second-class, and a template would be library-specific state that is harder to author by hand or by AI.
- **Fixed parametric templates only (as in the earlier world-atlas plate component).** Simplest, but cannot express free elements or fully custom plates, which are requirements.
