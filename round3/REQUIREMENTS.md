# Licence plate designer: requirements (draft 1)

Status: draft for discussion. Nothing is built yet. Items marked **(proposed)** are suggestions that have not been confirmed.

## What it is

A static website, hosted on GitHub Pages from a new repository, for designing licence plates. You pick a template or start from a blank plate, type the characters, change colours, parts and positions, and see the plate drawn live. Good designs are saved to a personal collection and exported as images at real-world size.

It is a personal tool. It has no connection to the world-atlas project.

## Decided

### Language
- The site is English first. A Chinese interface is added later, with a switch in the header.
- README, documentation, code and code comments are written in English.

### Devices
- Works on computers and phones.
- Computer: three columns (templates, canvas, inspector), plus computer-only conveniences such as zoom, keyboard shortcuts and undo/redo.
- Phone: the plate stays at the top, one panel shows at a time, and a tab bar at the bottom switches between Templates, Text, Colours, Parts and Export.

### Themes
Four themes, chosen from the header and available on every device:
- **Night**: the dark mode. Charcoal and warm off-white with a dimmed accent, comfortable in a dark room.
- **Blue**: the whole interface in one solid blue.
- **Cream**: warm, eye-friendly paper tones.
- **White**: plain and bright.

### Editor
- Hybrid model. A template is made of parts (base plate, border, main characters, side band, top and bottom legends, emblem, stickers, bolt holes). Each part can be switched on or off, recoloured, restyled and nudged.
- On top of the parts you can add your own free elements (text, shapes, uploaded images) and drag and resize them.
- Character input shows the real format as a hint but never enforces it.
- **Templates are read-only.** Picking a template creates your own copy. Every change, including colours, applies to the copy. The template itself never changes.
- **Fully custom designs** start from one of several blank templates (different sizes and layouts), where everything is yours to set.

### Export
- Export only. Sharing and printing are left to the user.
- Output is at the template's real physical size: SVG (vector), PNG at 300 DPI, and PDF, with an optional transparent background.

### Collection
- Designs are saved in the browser. The whole collection can be exported to a file and imported again, for backup or moving to another device.

### Templates
- Both real-world and fictional templates, and a lot of them.
- Two levels of fidelity: priority countries are reproduced closely, the rest are recognisable likenesses.
- Coverage is planned systematically, country by country, not by picking examples at random. See the roadmap below.

### Adding templates with AI
This is a core requirement, not an afterthought. A future AI coding session must be able to add a template without touching the editor code.
- **(proposed)** One data file per template, in a folder tree by region and country. A template is pure data: size, colours, typeface, parts, default text, format hint, fidelity level, sources.
- **(proposed)** A published schema, and a command that validates every template file against it.
- **(proposed)** A command that renders any template to an image, so an AI session can look at its own result and correct it.
- **(proposed)** A shared library of reusable parts (bands, emblems, typefaces) that templates refer to by name.
- **(proposed)** A guide written for AI coding agents (`AGENTS.md` and `docs/ADDING_TEMPLATES.md`) with the steps, the schema, worked examples and a checklist.
- **(proposed)** A generated coverage table listing every country and subdivision with its status (missing, likeness, faithful), so the next gap to fill is always obvious.

## Template roadmap (proposed)

### Tiers
- **Tier 1, in depth.** Every subdivision and the main vehicle classes, at the faithful level:
  China (vehicle classes; Hong Kong, Macau and Taiwan as separate entries), United States (50 states and DC), Canada (provinces and territories), Mexico (states), Australia (states and territories), Japan (vehicle classes), South Korea, North Korea, United Kingdom, Germany, France, Italy, Spain, Netherlands, Switzerland.
- **Tier 2, standard plate plus notable variants.** The remaining larger countries, for example Russia, India, Brazil, Argentina, Turkey, Saudi Arabia, United Arab Emirates, South Africa, Egypt, Nigeria, New Zealand, Singapore, Thailand, Indonesia, and the rest of Europe.
- **Tier 3, one representative plate each.** Every other country, so that all countries are covered.
- **Fictional** and **Blank** collections alongside.

### Milestones
- **M0 Foundation.** Repository, GitHub Pages deployment, editor, template format and AI tooling, four themes, English interface, export, collection, blank templates and a small seed set.
- **M1** China and the United States (all states).
- **M2** Canada, Mexico, Australia, Japan, South Korea, North Korea.
- **M3** Europe: Tier 1 countries in depth, every other European country once.
- **M4** Rest of Asia and Oceania.
- **M5** Rest of the Americas, and Africa.
- **M6** Chinese interface, a larger fictional collection, polish.

## Open questions
1. The name of the site and repository ("Platewright" is a placeholder).
2. Whether the Tier 1 list and the milestone order match your priorities.
3. Whether a design you are proud of can be promoted to a personal template that appears in the template list.
