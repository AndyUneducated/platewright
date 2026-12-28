# Status

Updated at the end of every milestone and whenever work stops. Read this first when resuming.

| Milestone | State | Notes |
|---|---|---|
| M0 Foundation | done | Editor, templates and saved views, export and import, tooling, 24 seed templates (7 blank, 14 real, 3 fictional), tests, CI and Pages. |
| M1 China, United States | done | Deployed. |
| M2 Canada, Mexico, Australia, Japan, Koreas | done | Deployed. |
| M3 Europe | done | Deployed, including the in-depth sets for GB, DE, FR, IT, ES, NL, CH. |
| M4 Rest of Asia, Oceania | done | Deployed. Pitcairn and Tokelau issue no plates (marked in the plan). |
| M5 Rest of the Americas, Africa | done | Deployed. |
| M6 Fictional, polish | done | 27 fictional templates. Polish pass applied everywhere: inline separators, serial.segments, serial.letters, Ethiopic inscriptions, FE-Schrift-like face. |
| M7 Review fixes and speed | done | Build-time thumbnails, PNG limits, damaged-storage recovery, word spacing, end-to-end tests in Chromium, Firefox and WebKit. |
| M8 Accuracy, Tier 1 | done | See the accuracy table in docs/COVERAGE.md. Unverified plates say why in `notes`. |
| M9 Depth, Tier 1 | done | Motorcycle, commercial, diplomatic, temporary and earlier series. |
| M10 Accuracy, Tier 2 and 3 | done | One pass. Countries without a published size stay unverified. |
| M11 Depth, Tier 2 | done | The coverage plan now lists the classes of every Tier 1 and Tier 2 country. |
| M12 Finish | partly | Done: linked serials (`mirror`), `serial.digits`, check letters. Open: sRGB profile in PDF, offline use, pentagonal plates. |
| M13 Reliable tests | done | Firefox on GitHub: 44 passed, none flaky, 1.6 minutes (run 52265025219). Cause: one skipped box per tile made Playwright's trace snapshots quadratic in the number of templates. |
| M14 Second accuracy pass | done | 1256 of 1271 real templates verified. The 15 left say why in `notes`. |
| M15 Missing classes | done | Motorcycle and diplomatic plates for the Tier 1 and Tier 2 countries that issue distinct ones and have a picture; Morocco and Ethiopia linked with `mirror`. |
| M16 The plan tracks depth | done | 964 required plates, all present. |
| M17 Housekeeping | done | Decided against renaming `mx-qr` and against deleting unused artwork: saved designs and exported files refer to assets by name. |
| M18 Plates seen, now made | done | 42 plates added, each after a picture or an official drawing opened in that session: 7 in Europe, 20 in Asia, 11 in the Americas, Africa and Oceania, 4 with the Tier 1 work. |
| M19 Faithful from documents | done | Tier 1: 349 of 443 faithful (was 246 of 438). A plate is raised only when its size comes from a regulation, standard or dimensioned official drawing opened in that session. Switzerland 40, United States 27, Italy 7, Japan 8, Mexico 7, Netherlands 5, China 3, South Korea 2, Canada 2, France 1. |

## Log

- 2026-12-26: Repository created. Design, roadmap and UI mockup committed.
- 2026-12-26: M0 implemented and deployed. Everything in its scope is in place.

## Next

Phase 2 in docs/ROADMAP.md: M7 (review fixes and speed), then M8 (accuracy pass, Tier 1).

## Known limits

- **Accuracy.** docs/COVERAGE.md has the current figures. `verified` often rests on the proportions of photographs with an assumed width, not on a regulation; `notes` says so, and such plates stay `likeness`. Eight templates with no picture behind them were removed on 2026-12-28 (ug-government, nz-diplomatic, in-consular, pk-government, pk-sindh-commercial, jp-consular; earlier ae-du-police, az-motorcycle); five that follow a regulation's text without a picture stay, unverified (uy-motorcycle, uy-diplomatic, uy-official, co-motorcycle, pr-standard).
- **Lettering.** Official plate typefaces are proprietary. Every template uses an open lookalike, and there is no close match for Korean plate digits.
- **Serials.** Plates that show one number in two scripts keep both in step only where the template links them with `mirror`; so far Saudi Arabia, Afghanistan, Yemen, Oman, Sudan, Djibouti, Morocco, Ethiopia (region letters), Iraq, the UAE diplomatic plate, Serbia and North Macedonia. Check letters are computed for Singapore only.
- **PDF.** Colours carry no embedded sRGB profile (docs/DESIGN.md section 6).
- **PNG.** The largest picture depends on the device. By Safari's documented limit, a 520 x 110 mm plate at 600 DPI is refused with a message on iPhones and iPads.
- **Backups** above 200 MB cannot be imported again.
- **First visit.** The interface, with the metadata of every template, is one file of about 213 kB compressed (311 kB if sources and notes were still in it). It is now most of what the template browser waits for on a slow connection.
- **Testing.** Firefox and WebKit are tested in Playwright's builds, not in the shipped Safari and Firefox, and nothing has been tested on a real phone.
- **Offline.** There is no service worker; the site needs a connection for templates and fonts it has not loaded yet.
- **Licence.** The repository has no LICENSE file yet.

## Log, continued

- 2026-12-26 23:50: M1 templates reviewed (contact sheets looked at) and committed locally. In parallel, uncommitted work in the tree: template batches for M2, M3, M5, and a code change under src/ adding text features (scaleX, skew, arc, OpenType features, inline separator assets, multi-layer serials), more fonts and HarfBuzz shaping. Whoever resumes: nothing in the working tree is committed by its author. For each batch run `npm run validate`, `npm run render -- --all`, look at out/render/_sheet-<cc>.png, fix problems, then stage files by name and commit. For the src change also run typecheck, lint, unit tests, build and e2e before committing. Regenerate docs/COVERAGE.md (`npm run coverage`) right before pushing so CI's check passes.
- 2026-12-26 23:53: Pushed and deployed (CI green): M1 complete (China, Hong Kong, Macau, Taiwan, all US states and DC) and M2 complete (Canada, Mexico, Australia, Japan, South Korea, North Korea), plus most of M3 (all of Europe except the in-depth work on GB, DE, FR, IT, ES, NL, CH). 291 templates live. The usage limit was reached at this point. Uncommitted in the working tree, possibly unfinished, to be reviewed before committing: Europe tier 1 depth (templates/europe/{gb,de,fr,it,es,nl,ch}), rest of the Americas, Africa, and the src/ change (text features, fonts, HarfBuzz). Not started: M4 (rest of Asia, Oceania), M6. docs/COVERAGE.md in the tree is regenerated by authors; regenerate it from a clean checkout of what is committed before each push.
- 2026-12-27 01:40: Resumed after the usage limit reset. 450 templates deployed (CI green). In progress and uncommitted: Africa, M4 batches, fictional batch, and the src/ change (text features: scaleX, skew, arc, OpenType features, inline separator assets, multi-layer serials, narrow spaces, serial letter sets; more fonts; HarfBuzz shaping; fix for notches in stroked text). To push while authors are still writing: check out HEAD in a separate worktree, run `npm run coverage` there, and commit that docs/COVERAGE.md.
- 2026-12-27 02:00: 791 templates deployed, all 369 required plates done, CI green. The HarfBuzz text engine and the new text features are deployed. Remaining: finish and review the polish pass (serial.segments, serial.letters, Ethiopic inscriptions, FE-Schrift-like font) for Asia, Europe, Africa and South America, then run the full suite, push, and check the live site.
- 2026-12-27 02:05: All milestones done. 791 templates, 369 of 369 required plates. Open follow-ups, none blocking: verify letter sets and `likeness` plates against photos or official sources; a word-spacing option for text; rename the shared `mx-qr` asset to a neutral name; Korean digit font; computed check letters (Singapore); Safari, Firefox and real-device testing; an sRGB profile in PDF; decide on a LICENSE file.
- 2026-12-27: Phase 2 pass finished and pushed: 1236 templates. Every country folder was checked against its sources by an author agent and reviewed on contact sheets. Next: add the classes the authors proposed to templates/_coverage/plan.json so coverage tracks them; second accuracy pass on templates still without `verified`.
- 2026-12-28: Phase 3 (M13 to M17) done and deployed: 1305 templates. Plates the authors saw pictures of but did not make, candidates for a next round: Slovakia white CD; Serbia and Slovenia mopeds; Bulgaria CC and CT; Italy diplomatic since 2024 (no picture yet); Portugal CC and FM; Papua New Guinea and Vanuatu diplomatic; Vietnam military two-row and motorcycle; Laos diplomatic, police, motorcycle; Maldives, Cambodia, Brunei, Sri Lanka, Lebanon, Armenia, Kyrgyzstan diplomatic; Bahrain motorcycle, police, royal court; Yemen regional series since 2018; cn-fire-rescue-motorcycle (dimensioned drawing exists); North Korea international organisations and Kaesong; Macau EX; Chile electric motorcycle; Guatemala current motorcycle; Uruguay 2001 taxi and official; Argentina 1985 diplomatic; Paraguay 2000 diplomatic; Botswana electric; Niger commercial; Seychelles hire car. Official sizes that need a person to open the page: ACT number plate determinations (legislation.act.gov.au) and the New Zealand 1995 registration notice. `me-standard` may be 2 mm too low (rules say 520 x 112 mm).
- 2026-12-28, later: M18 and M19 done: 1347 templates, 980 required plates. The main session set five upgrades back to `likeness` (ca-on-diplomatic, ca-qc-diplomatic, kr-large, us-wy-standard, nl-classic). Follow-ups found: `jp-motorcycle` and `jp-motorcycle-commercial` lack the class code of the current form 13 and have a 6 mm frame instead of 8 mm; `bh-standard`, `bh-short` and `bh-diplomatic` differ from the sizes in Bahrain's Decision 154/2015; `bg-diplomatic` characters are about 4 mm too small; `tx-motorcycle` layout may be wrong; the old `ch-<canton>.svg` shields are unused but kept for saved designs. Pages for a person to open: Massachusetts and Arizona motorcycle plate manuals (403), MOLIT notice annex ZIP on law.go.kr, wetten.overheid.nl BWBR0009071 annex, French order of 1 July 1996 (NOR EQUS9600829A), NOM-001-SCT-2-2000, Sri Lanka gazette 2352/29, the EJPD circular of 2 November 1972, ACT numberplate determinations.
