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
