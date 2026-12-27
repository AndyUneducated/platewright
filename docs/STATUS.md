# Status

Updated at the end of every milestone and whenever work stops. Read this first when resuming.

| Milestone | State | Notes |
|---|---|---|
| M0 Foundation | done | Editor, templates and saved views, export and import, tooling, 24 seed templates (7 blank, 14 real, 3 fictional), tests, CI and Pages. |
| M1 China, United States | done locally, not pushed | China (20), Hong Kong, Macau, Taiwan and all 50 states plus DC are committed locally (2026-12-26 23:50). Push once docs/COVERAGE.md is regenerated from committed files only. |
| M2 Canada, Mexico, Australia, Japan, Koreas | in progress | Australia, Japan, South Korea, North Korea committed locally. Canada and Mexico are still being written in templates/north-america/{ca,mx} (uncommitted). |
| M3 Europe | in progress | Three author batches writing under templates/europe/ (and templates/asia/{am,az,ge,tr}); uncommitted until reviewed. |
| M4 Rest of Asia, Oceania | not started | Waits for the text work below (HarfBuzz shaping and fonts for Arabic, Thai, Indic, Khmer, Myanmar). |
| M5 Rest of the Americas, Africa | in progress | Author batches writing under templates/{north-america,south-america,africa}/; uncommitted until reviewed. |
| M6 Fictional, polish | not started | |

## Log

- 2026-12-26: Repository created. Design, roadmap and UI mockup committed.
- 2026-12-26: M0 implemented and deployed. Everything in its scope is in place.

## Next

M1: China (vehicle classes) and the United States (all states and DC). The missing plates are listed in docs/COVERAGE.md; the procedure is in docs/ADDING_TEMPLATES.md.

## Known limits

- PDF colours carry no embedded sRGB profile (docs/DESIGN.md section 6).
- Arabic joins letters without marks or special ligatures. Thai and Indic scripts have no font yet (M4).
- Germany has no registration seals between district and letters; the Chinese new-energy mark is left out. Revisit both when those countries are covered in depth.
- End-to-end tests run in Chromium only.
- 2026-12-26 23:50: M1 templates reviewed (contact sheets looked at) and committed locally. In parallel, uncommitted work in the tree: template batches for M2, M3, M5, and a code change under src/ adding text features (scaleX, skew, arc, OpenType features, inline separator assets, multi-layer serials), more fonts and HarfBuzz shaping. Whoever resumes: nothing in the working tree is committed by its author. For each batch run `npm run validate`, `npm run render -- --all`, look at out/render/_sheet-<cc>.png, fix problems, then stage files by name and commit. For the src change also run typecheck, lint, unit tests, build and e2e before committing. Regenerate docs/COVERAGE.md (`npm run coverage`) right before pushing so CI's check passes.
