# Roadmap

Templates are planned country by country, not picked at random. Every country is in one of three tiers.

## Tiers

- **Tier 1, in depth.** Every state, province or territory and the main vehicle classes, at the `faithful` level:
  China (vehicle classes; Hong Kong, Macau and Taiwan as separate entries), United States (50 states and DC), Canada (provinces and territories), Mexico (states), Australia (states and territories), Japan (vehicle classes), South Korea, North Korea, United Kingdom, Germany, France, Italy, Spain, Netherlands, Switzerland.
- **Tier 2, standard plate plus notable variants.** The remaining larger countries, for example Russia, India, Brazil, Argentina, Turkey, Saudi Arabia, United Arab Emirates, South Africa, Egypt, Nigeria, New Zealand, Singapore, Thailand, Indonesia, and the rest of Europe.
- **Tier 3, one representative plate each.** Every other country, so that all countries are covered.
- **Fictional** and **Blank** collections alongside.

The machine-readable plan is `templates/_coverage/plan.json`; `docs/COVERAGE.md` is generated from it.

## Milestones

- **M0 Foundation.** Repository, GitHub Pages deployment, editor, file formats, template format and tooling, four themes, English and Chinese interface, export, collection, blank templates and a seed set of templates.
- **M1** China and the United States (all states and DC).
- **M2** Canada, Mexico, Australia, Japan, South Korea, North Korea.
- **M3** Europe: Tier 1 countries in depth, every other European country at least once.
- **M4** Rest of Asia, and Oceania. Complex-script text shaping (Arabic, Thai, Indic).
- **M5** Rest of the Americas, and Africa.
- **M6** A larger fictional collection, full-page template browser polish, final review.

A milestone is done when its templates validate and render, all tests pass, the site is deployed and the live site has been checked on a computer-sized and a phone-sized viewport.

## Phase 2: accuracy, fidelity, depth

Phase 1 (M0 to M6) put every country on the map. Phase 2 makes the plates right and adds depth. Three measures, all reported by `npm run coverage`:

- **Coverage**: required plates done, from `templates/_coverage/plan.json`.
- **Accuracy**: share of real templates with a `verified` date. A template is verified when its size, colours, lettering, layout, serial format and letter set have each been compared with the pages in `sources` and corrected. Guesses stay unverified and say so in `notes`.
- **Fidelity**: share of real templates marked `faithful`. A plate moves from `likeness` to `faithful` only when it is verified, its dimensions come from a regulation or a measured drawing, and its lettering uses the closest face we may ship.

### Milestones

- **M7 Review fixes and speed.** Findings of the code review: thumbnails drawn at build time, PNG export that respects device limits, recovery from a damaged draft, a race when templates are chosen quickly, import size limit, numerals in mixed patterns, word spacing. End-to-end tests in Chromium, Firefox and WebKit.
- **M8 Accuracy pass, Tier 1.** Every Tier 1 template verified against sources. Missing official details added: German registration and inspection seals, the Chinese new-energy mark, state graphics redrawn closer, Korean and Japanese numerals.
- **M9 Depth, Tier 1.** Motorcycle, commercial, dealer, diplomatic, temporary and electric plates where they differ; one earlier series per country or state where it is well documented (for example China 1986 series, United Kingdom before 2001, East Germany, US state issues before the current one).
- **M10 Accuracy pass, Tier 2 and 3.** Every `likeness` template verified or its uncertainty written down; letter sets checked; dual-script plates get linked random serials.
- **M11 Depth, Tier 2.** Subdivisions of federations whose plates differ by region (India, Brazil before Mercosur, Russia region codes, Malaysia, Indonesia, Nigeria, Pakistan, Argentina, Austria, Switzerland cantons), plus motorcycle and diplomatic plates.
- **M12 Finish.** Computed check letters, sRGB profile in PDF, offline use, remaining review items.

Each milestone ends as before: validate, render and look, full test suite, deploy, check the live site.

## Phase 3: second pass

Started 2026-12-28. Same three measures. The aim is to close what Phase 2 left open.

- **M13 Reliable tests.** The Firefox end-to-end job on GitHub passes without retries; the cause of its timeouts is found and fixed, not hidden.
- **M14 Second accuracy pass.** Every template still without `verified` gets another attempt with other kinds of source (regulations in the country's language, collectors' measured drawings, straight-on photographs). Templates for which no picture can be found at all say so in the first words of `notes` and are reviewed for removal.
- **M15 Missing classes.** Motorcycle and diplomatic plates for every Tier 1 and Tier 2 country that issues distinct ones; the remaining dual-script plates linked with `mirror` (Morocco, Ethiopia).
- **M16 The plan tracks depth.** `templates/_coverage/plan.json` lists the classes of every Tier 1 and Tier 2 country, so the coverage table shows a missing class as missing.
- **M17 Housekeeping.** Neutral name for the shared `mx-qr` asset, unused artwork removed, contact sheets of every country looked at once more.

## Phase 4: depth from documents (2026-12-28)

- **M18 Plates seen, now made.** The candidates listed at the end of Phase 3, each made only after a picture or official drawing was opened.
- **M19 Faithful from documents.** Tier 1 `likeness` templates are raised to `faithful` only when the plate size comes from a regulation, standard or dimensioned official drawing opened in the session; detailed artwork that is strongly simplified keeps a plate at `likeness`.

## Phase 5: North America and China in depth (2026-12-28)

- **M20 Depth.** Every US state and Canadian province gets earlier issues, vehicle classes (commercial, trailer, dealer, antique, disabled, electric, government, police, temporary) and authority-issued special plates; US national plates (GSA Fleet, agencies, military, diplomatic); mainland China's special-purpose plates (fire and rescue, armed police, military, embassy and consulate, cross-border, police, historical series). No plate built on a third party's mark.
- **M21 Corrections** found in Phase 4.
- **M22 Faithful from documents, Tier 2**, by the Phase 4 rule, tightened: an official size document and a comparison with an official drawing or a large photograph.

## Phase 6: the owner's directions (2026-12-30)

In this order. Every real plate keeps the rules of the earlier phases: a picture or official drawing opened in the session, honest `fidelity`, `sources` and `notes`, no plate built on a third party's mark.

- **M23 Australia, complete and deep.** All eight states and territories: every general issue of the reflective era, every vehicle class, the authorities' own slogan, colour and prestige series; the Commonwealth, defence and diplomatic plates; the external territories.
- **M24 United Kingdom, complete and deep.** Great Britain and Northern Ireland by period and class; the Crown Dependencies (Jersey, Guernsey with Alderney and Sark, Isle of Man); every overseas territory.
- **M25 Germany, Austria, India in depth.** Classes, seals and state variants; India's states and union territories and its colour classes.
- **M26 Military, police and other special plates.** China's forces by branch; Japan's Self-Defense Forces; South Korea's military and police; Russia's armed forces and interior ministry; military, police, customs and other state plates across Europe.
- **M27 Homeworld sets.** Common formats for Ilmara, Vedra and Ranova as was done for China's places, fewer of them, marked with `series`.
- **M28 The far future.** Invented plates of centuries and millennia ahead, without limits on the idea.
