# Platewright

Design licence plates in the browser. Pick a template from a systematically planned library or start from a blank plate, edit every part, save your designs and export them at real-world size.

**Live site: https://andyuneducated.github.io/platewright/**

- **Templates** with real dimensions, grouped by continent, country and state. Choosing one makes a copy; the template never changes.
- **A layer editor** for computers and phones: text, shapes, pictures, colours, gradients, drag, resize, undo.
- **Exports at physical size**: SVG, PNG with the right resolution, and vector PDF. Text is always outlined, so a file looks the same everywhere.
- **Editable files**: `.plate.svg` opens in any image viewer and opens again in Platewright with every layer.
- **No account and no server.** Designs stay in your browser. Back them up or move them with "Export collection".
- Four themes, and an English and a Simplified Chinese interface.

Designs are illustrations and must not be used as real registration plates.

## Development

Needs Node 22 or later.

```sh
npm install
npm run dev          # http://localhost:5173/platewright/
```

| Command | What it does |
|---|---|
| `npm run typecheck`, `npm run lint` | Static checks |
| `npm test` | Unit tests, including validation of every template |
| `npx playwright install chromium firefox webkit`, then `npm run e2e` | End-to-end tests in three browsers, on computer and phone viewports. `-- --project=desktop` runs one of them |
| `npm run build` | Production build in `dist/` |
| `npm run validate` | Checks every template file |
| `npm run render -- <id>` | Draws a template to `out/render/<id>.png` |
| `npm run new-template -- <id>` | Creates a template file in the right folder |
| `npm run coverage` | Rewrites [docs/COVERAGE.md](docs/COVERAGE.md) |
| `npm run fonts-doc` | Rewrites [docs/FONTS.md](docs/FONTS.md) |

A push to `main` runs all checks and, when they pass, deploys to GitHub Pages.

## How templates work

A template is one JSON file: metadata plus a list of layers in millimetres. Adding one needs no code. [docs/ADDING_TEMPLATES.md](docs/ADDING_TEMPLATES.md) walks through it, and is written so that an AI coding agent can follow it alone.

## Documentation

- [docs/DESIGN.md](docs/DESIGN.md): how everything fits together, and why
- [docs/ADDING_TEMPLATES.md](docs/ADDING_TEMPLATES.md) and [docs/TEMPLATE_FORMAT.md](docs/TEMPLATE_FORMAT.md)
- [docs/FILE_FORMAT.md](docs/FILE_FORMAT.md): the files users export and import
- [docs/ROADMAP.md](docs/ROADMAP.md), [docs/STATUS.md](docs/STATUS.md), [docs/COVERAGE.md](docs/COVERAGE.md)
- [docs/FONTS.md](docs/FONTS.md): bundled fonts and their licences
- [src/assets/flags/README.md](src/assets/flags/README.md): the country flags, from [country-flag-icons](https://gitlab.com/catamphetamine/country-flag-icons) (MIT)

## Licence

All rights reserved; see [LICENSE](LICENSE). The repository is public so that it can be read, and the site is free to use: what you design with it is yours. Copying or reusing the code, the templates or the artwork needs permission. Fonts, flags and third-party artwork keep their own licences.
