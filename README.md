# ASSIST Explorer

An official, indicative interactive guide, system builder and simulator for the **ASSIST Notification System** by [Miracle Electronics](https://miracle-electronics.com/assist/).

Everything in the app is generated from the published ASSIST documentation — it is a learning and pre-planning aid, not a substitute for it.

## Live demo

Open **[`index.html`](index.html)** directly in any browser — no server, no build step, no network access needed.
The entire app (CSS, JS, artwork and logo) is embedded in that single file, so it also works straight off
GitHub Pages, an intranet share, a USB stick, or as an emailed attachment.

| Tab | What it does |
|---|---|
| **Overview** | How ASSIST works: components, priorities, call flow, hero wiring-topology diagram |
| **Build & Simulate** | Name the site, then add Buttons (alone or with Local Indicators) and System Indicators on a live wiring diagram, configure each device in a modal, watch rule checks, cable/power budgets and the A4 project report update live; press ▶ Simulate to raise real priority calls with tones |
| **Installer Guide** | Mounting, cabling rules, terminal wiring diagrams, configuration, tools checklist, troubleshooting — distilled from the Installer Manual |
| **Project Report** | Print/PDF-ready A4 report: your site name and the preparation line under the title, then summary, BOM, device schedule, rule-check status, assumptions, signature lines and Annex A (the wiring diagram on its own landscape page) |

## Screenshots

| Overview | Build & Simulate |
|---|---|
| ![Overview](docs/screenshots/overview.png) | ![Builder](docs/screenshots/builder.png) |
| Device settings | Project report (A4) |
| ![Device settings modal](docs/screenshots/modal.png) | ![Project report](docs/screenshots/report.png) |
| Installer guide | Terminal wiring, up close |
| ![Installer guide](docs/screenshots/installer.png) | ![Bus and Local Indicator wiring cards](docs/screenshots/installer-wiring.png) |

*Every screenshot above was captured from the `index.html` in this repository, so it always matches the code.*

## On a phone

The layout is desktop-first, so **landscape is the orientation to use** — in landscape the hero topology
diagram, the live wiring diagram, the terminal wiring cards and the Annex A preview all fit the screen, and
any table wider than the display (bill of materials, device schedule, specifications) scrolls sideways
instead of being cut off. Portrait works as well, it just scrolls more.

![Builder on a phone in landscape](docs/screenshots/mobile-landscape.png)

## Repository layout

```
index.html          ← the finished, self-contained app (this is all you need to use/publish it)
src/parts/          ← build sources
  part1.html          head, CSS, page markup
  part2.js.html       data model, brand content, SVG artwork library
  part3.js.html       builder state, wiring-diagram renderer, validation, simulation
  part4.js.html       installer content, report/BOM/CSV, app shell
smoke-test.js       ← 238-assertion headless test-suite (jsdom) exercising the real app code
build.sh            ← concatenates src/parts into index.html
assets/             ← logo source PNG (also embedded base64 in index.html)
docs/screenshots/   ← README images
```

## Development

```bash
npm install        # only jsdom needed for the tests
./build.sh         # rebuild index.html from src/parts
npm test           # run the smoke suite (should report 238 passed, 0 failed)
```

## Publishing on GitHub

**A. Push from the command line** (this archive ships with the first commit already made):

```bash
cd assist-explorer
git remote add origin https://github.com/<you>/assist-explorer.git
git push -u origin main
```

**B. Or upload through the web UI** — in a new empty repository click *uploading an existing file* and
drag in the **contents** of the folder (not the folder itself), so `index.html` lands in the root.

**C. Then publish the site** — *Settings → Pages → Source: Deploy from a branch → `main` / `root` → Save*.
The app is live at `https://<you>.github.io/assist-explorer/` a minute later; there is no build step and no
`dist/` folder to configure, because the whole app is one self-contained `index.html`.

> Want the repo to be public? The bundled `assets/miracle-logo.png` is Miracle Electronics artwork — fine for a
> private or employer-sanctioned repo, but consider removing it (and the base64 copy in `index.html`) before
> publishing the code where anyone can see it. The written content is paraphrased from their public
> documentation, and the app is labelled as unofficial-guidance accordingly.

## Source documentation

Content is transcribed from publicly available Miracle Electronics ASSIST documentation v1.01:
[product page](https://miracle-electronics.com/assist/),
[Installer Manual](https://miracle-electronics.com/wp-content/uploads/2025/11/TEC-SD-00179-1.01.pdf),
[Quick Guide](https://miracle-electronics.com/wp-content/uploads/2025/11/TEC-SD-00178-1.01.pdf) and the product data sheets
([Controller](https://miracle-electronics.com/wp-content/uploads/2025/10/SM-PDS-00129-ASSIST-System-Controller-Product-Data-Sheet.pdf),
[Button](https://miracle-electronics.com/wp-content/uploads/2025/10/SM-PDS-00130-ASSIST-Button-Product-Data-Sheet.pdf),
[Local Indicator](https://miracle-electronics.com/wp-content/uploads/2025/10/SM-PDS-00131-ASSIST-Local-Indicator-Product-Data-Sheet.pdf),
[System Indicator](https://miracle-electronics.com/wp-content/uploads/2025/10/SM-PDS-00132-ASSIST-System-Indicator-Product-Data-Sheet.pdf)).
Every figure the app states is traceable to those documents — where the documentation gives only a hard limit
(the maximum of 11 devices per bus port, 100 m backbone, 20 devices per controller), the app asserts that limit and nothing
"recommended" on top of it. Verify all limits against current official documentation before installation or quoting.

Miracle Electronics product literature remains their copyright and is linked, not mirrored, here. No trademark
claim is made: Miracle Electronics is the company name and ASSIST is its product range.
