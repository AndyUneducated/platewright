# Status

Updated at the end of every milestone and whenever work stops. Read this first when resuming.

| Milestone | State | Notes |
|---|---|---|
| M0 Foundation | done | Editor, templates and saved views, export and import, tooling, 24 seed templates (7 blank, 14 real, 3 fictional), tests, CI and Pages. |
| M1 China, United States | not started | |
| M2 Canada, Mexico, Australia, Japan, Koreas | not started | |
| M3 Europe | not started | |
| M4 Rest of Asia, Oceania | not started | |
| M5 Rest of the Americas, Africa | not started | |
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
