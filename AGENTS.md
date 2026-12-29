# Guide for AI coding agents

Platewright is a static licence plate designer: Vite, React 18, strict TypeScript, no server. Read [docs/DESIGN.md](docs/DESIGN.md) before changing code; it is binding. If you must deviate, change it in the same commit. [docs/STATUS.md](docs/STATUS.md) says what is done and what is next.

## The common task: adding a template

Follow [docs/ADDING_TEMPLATES.md](docs/ADDING_TEMPLATES.md). It is a data-only change: one JSON file in `templates/`, no code.

```sh
npm run new-template -- us-tx-standard
npm run render -- us-tx-standard      # then LOOK at out/render/us-tx-standard.png
npm run validate
npm run coverage
```

## Checks before every commit

```sh
npm run typecheck && npm run lint && npm test && npm run validate && npm run build
npm run e2e                           # when src/ changed
```

`npm test` compares docs/FONTS.md with the font registry, and CI checks that docs/COVERAGE.md is current.

## Where things are

| Path | Contents |
|---|---|
| `src/model/` | Types, JSON Schemas, pure editing operations, undo history, serial patterns |
| `src/render/` | `renderDesign`, the SVG sanitiser, the asset library |
| `src/text/`, `src/fonts/` | Text outlines, font registry and loading |
| `src/export/` | SVG, PNG, PDF, import |
| `src/state/`, `src/storage/`, `src/actions.ts` | Stores, IndexedDB, multi-step actions |
| `src/ui/`, `src/styles.css`, `src/i18n/` | Interface and its strings |
| `templates/<continent>/<country>/<id>.json` | Templates |
| `templates/_assets/` | Shared artwork |
| `templates/_coverage/plan.json` | Every country, its tier, required states and vehicle classes |
| `scripts/` | Template tooling |
| `tests/unit/`, `tests/e2e/` | Vitest and Playwright |

## Rules

- Everything in the repository is in English, except Chinese names in templates and `src/i18n/zh.ts`.
- Only `renderDesign` draws plates. Never draw one another way, not even for a thumbnail.
- `src/model/`, `src/render/`, `src/text/` and `src/fonts/` must run in Node: no DOM.
- Editing operations are pure; they return a new `Design`.
- New interface text goes into both `en.ts` and `zh.ts`.
- Fonts must be OFL-1.1 or Apache-2.0. Artwork, on plates and in the interface, is drawn by us or copied from a third party when its licence permits redistribution (public domain, CC0, MIT, CC BY or similar); keep the licence text and an attribution next to the files, and for plate artwork name the page it came from in the template's `sources`. A picture with no stated licence is not copied.
- Be honest in `fidelity`, `sources` and `notes`. List only pages you really consulted.
- Stage files by name instead of `git add -A`, and never commit `node_modules`, `dist` or `out`.
