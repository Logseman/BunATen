[← BunATen](../README.md)

# Developing BunATen

How the pieces fit together is in [how-it-works.md](how-it-works.md); the translators'
side is in [translating.md](translating.md).

## What's here

```
tools/extract_browser.js   load the game in headless Chromium, capture the tables and screenshots
tools/build_tables.py      tables -> translator spreadsheets, issue list, coverage report
tools/csv_to_json.py       filled-in spreadsheet -> <lang>.json (game table) + <lang>.hardcoded.json (validated)
tools/build_extension.py   translations/ + fonts/ -> dist/extension/ and a .zip
tools/build_fonts.py       cut the Noto fonts down to the text the extension serves (used by build_extension.py)
tools/release_notes.py     release notes for a build (used by the release workflow)
tools/check_translations.py  check translations/ before it ships (used by CI and the release workflow)
tools/test_csv_to_json.py  unedited sheets convert back to translations/ unchanged (used by CI)
tools/check_upstream.py    compare what Tenhou serves now with data/manifest.json (used by the watch workflow)
.github/workflows/         ci.yml: checks every pull request and push (see Checks)
                           release.yml: builds and publishes a release for each new version
                           upstream.yml: daily check for Tenhou changes, opens an issue
                           safari.yml: builds the Safari app on macOS, attaches it to the run (by hand)
tools/safari_variant.py    the Safari copy of the built extension (no main-world content scripts)
tools/build_safari.sh      wrap that copy in a macOS app with Xcode (used by safari.yml)
tools/test_extension.js    load the built extension in Chromium and check it against the live game
tools/test_firefox.js      the same in Firefox, through geckodriver (the extension as a temporary add-on)
tools/test_webkit.js       the Safari copy in WebKit (Safari's engine), put together as Safari runs it
tools/test_results.js      every kind of hand result (limits, yakuman, All Green, draws) at several window
                           sizes, from a replay whose log is edited in the test browser; nothing is played
tools/test_lobby.js        the screens behind a login (lobby sections, pickers, settings) at several window
                           sizes, with a test account signed in once in a kept profile; local only
tools/test_play.js         a T3 test game (Prueba pane, left of Partidas) played to the end by right-clicks,
                           with the recorder on: start, call prompts, draws, end of game; local only
tools/compare_debug.py     report on debug-recorder exports, and compare a browser with Chrome
extension/                 extension source (Manifest V3: manifest, popup, background script, content scripts, icons)
extension/tiles/mj/        the MJ tile faces (SVG, public domain), one per tile: 1Man…9Sou, 5Man-Aka…, Ton Nan Sha Pei, Hatsu Chun (the White dragon is Tenhou's own blank tile)
fonts/                     source fonts (variable): Noto Sans CJK JP/SC/KR (as Noto Sans JP/SC/KR),
                           Noto Serif CJK JP (Noto Serif JP), Noto Sans and Noto Serif; licence OFL.txt
translations/              community translations, bundled into the extension:
                             <lang>.json            the game's string table, in its own format
                             <lang>.hardcoded.json  text hardcoded in the game: {"立直": "Riichi", …}
data/raw/                  tables and game scripts exactly as the browser received them
data/screenshots/          each screen in each language (not in git: step 1 recreates them)
data/manifest.json         source URLs, SHA-256 hashes, script versions, extraction time
output/                    generated spreadsheets and reports (see below)
```

`output/`:

| File | What it is |
|---|---|
| `tenhou_translations.xlsx` | Everything in one workbook: one sheet per language, all languages side by side, issues, hardcoded text |
| `translate/<lang>.csv` | The per-language sheet as CSV (UTF-8) |
| `master.csv` | All 11 languages side by side, with UI area and whether each client uses the ID |
| `issues.csv` | Detected problems per language |
| `hardcoded_strings.csv` | Japanese literals built into the scripts, with code context |
| `hardcoded_keys.json` | Every hardcoded text unit (the `h:` rows), used by the extension build |
| `coverage.md` | Summary per language |

## Workflow

Requirements: Node 18+, Python 3.9+, `pip install openpyxl fonttools brotli`, and
`npm install && npx playwright install chromium`.

1. Capture the live tables, scripts and screenshots (about 1–2 minutes per language):
   ```bash
   node tools/extract_browser.js data --log=2026112006gm-00a9-0000-692e9742
   ```
   `--log` adds replay-viewer screenshots of a real game (any public log ID from
   [tenhou.net/sc/raw](https://tenhou.net/sc/raw/) works; the viewer hides player
   names). `--langs=es,en` limits the languages. Nothing is ever submitted to the
   game server.
2. Build the spreadsheets and reports:
   ```bash
   python3 tools/build_tables.py data output
   ```
3. Translators fill in `new_translation`.
4. Convert one language back. This writes `translations/<lang>.json` (the game table) and
   `translations/<lang>.hardcoded.json` (the `h:` rows), and reports placeholder, HTML
   and list-length problems (`--strict` makes warnings fail):
   ```bash
   python3 tools/csv_to_json.py output/translate/es.csv
   ```
   ```bash
   python3 tools/csv_to_json.py output/tenhou_translations.xlsx --lang es
   ```
   It starts from the language's current table, the one the sheet's `current` column
   shows: `translations/<lang>.json` (and `<lang>.hardcoded.json`) if the language has
   one, else Tenhou's `data/raw/<lang>.json`. Only filled-in `new_translation` cells
   change it; an empty cell keeps the current text. So with no edits the output is
   byte-identical to the table it started from: the committed community files, or the
   table Tenhou serves (except that `, | ( )` in the stats-table IDs are always
   escaped; Tenhou's Portuguese table has some in ID 285). If the sheet is older than
   `translations/` (its `current` column differs from the file), empty cells keep the
   file's newer text, and a filled-in cell that replaces such text is reported.
   `python3 tools/test_csv_to_json.py` checks that the unedited sheets give the
   committed files back and a partly filled-in one changes only its filled-in cells
   (CI runs it).
   Re-run step 2 afterwards so the sheets' `current` column shows the new text.
5. Optional: check the new table in the real game before shipping (table only; for
   the hardcoded text, load the built extension):
   ```bash
   node tools/extract_browser.js preview --langs=es --preview=translations/es.json --log=2026112006gm-00a9-0000-692e9742
   ```
6. Build and test the extension:
   ```bash
   python3 tools/build_extension.py
   ```
   ```bash
   node tools/test_extension.js dist/extension --lang=es
   ```
   The first build cuts the fonts (about 15 seconds); later builds reuse them from
   `dist/.fontcache` unless the text changed. `--no-fonts` builds without fonts.
   The test starts the game in Japanese, presses the game's language button, picks the
   language, then checks the login screen, a replay's intro and first round result,
   that player names are untouched, the fonts, and both popup modes. For a language
   with translations it also checks the layout the extension sets up: on `/3/` the
   win result (header and points, serif, yaku on one line), the deal and player
   lists, and the end-of-game heading; on `/4/` the plates, the player and deal lists
   and the win result. It takes about two minutes.

The same `translations/<lang>.json` files are what you would send to Tenhou if
they agree to take the translations back.

## Releases

Every build gets a downloadable release on GitHub automatically
(`.github/workflows/release.yml`). When `main` receives a commit whose
`extension/manifest.json` has a version that has no release yet, GitHub builds
the extension and publishes release `v<version>` with
`Bunaten-Chromium-<version>.zip` (Chrome, Edge) and `Bunaten-Gecko-<version>.zip` attached (and, from a
macOS job, `Bunaten-Webkit-<version>.zip`);
the notes (from `tools/release_notes.py`) are the change log only: the commits since the last
release that change what players get (the extension, its translations and fonts, and what the
build makes them from; not docs, README, workflows or tests, nor bare version bumps). What
BunATen does and how to install it is in the README. Only a push that changes
`extension/manifest.json` starts the workflow, and it does nothing when that version is
already released. So if a release fails (say `check_translations.py --strict` fails),
the next push does not retry it: fix the cause, then run the workflow by hand.

To release a new build: raise `"version"` in `extension/manifest.json`, add the version
to `CHANGELOG.md` (written for players, like the sections already there) and push.
Versions 0.x are marked as pre-releases. The repository is private, so only
people with access can download releases. The workflow can also be started by
hand (*Actions → Release extension → Run workflow*). Release notes can be edited
on GitHub afterwards, e.g. to add known issues. A release is not published if
`tools/check_translations.py --strict` fails.

## Checks

**On pull requests** (`.github/workflows/ci.yml`). To save Actions minutes: a draft
pull request gets steps 1 to 4 only; step 5 runs once it is marked ready for review,
and on each push after that. A push to `main` is not checked again (start the workflow
by hand to check `main`), and a change to the documentation only (the Markdown files at
the top level, `docs/` and `translations/README.md`) runs no workflow at all.

1. `python3 tools/check_translations.py --strict`: the files in `translations/`, with
   the rules `csv_to_json.py` applies when it converts a sheet, so a hand edit is
   caught too. Errors: an ID the Japanese table lacks, or a list of the wrong
   length. Warnings (which fail with `--strict`), for text the community changed:
   placeholders lost or added (repeating one is fine), unbalanced HTML, a `[ja]` /
   `[en]` marker copied from the sheet, unescaped `, | ( )` in the stats tables, an
   `h:` key the game no longer has, the game's icon missing from a translation, and
   a file not in the format `csv_to_json.py` writes.
2. `output/` is up to date: `tools/build_tables.py` run again gives the same files
   (the `.xlsx` aside, whose timestamps change). If not, run step 2 of the workflow
   and commit `output/`.
3. `tools/test_csv_to_json.py`: each language's unedited sheet (`.csv` and `.xlsx`)
   converts back to its `translations/` files byte for byte, and filling in a few
   cells changes only those.
4. The Python and JavaScript files parse.
5. The extension builds and `tools/test_extension.js` passes, against the live
   game, for every bundled language (about two minutes each), and
   `tools/test_firefox.js` passes in Firefox, and `tools/test_webkit.js` passes for the
   Safari copy in WebKit. Screenshots of a
   failed run are attached to it. This step needs tenhou.net to be up.

Run 1 to 3 locally before pushing:
```bash
python3 tools/check_translations.py --strict
```
```bash
python3 tools/build_tables.py data output
```
```bash
python3 tools/test_csv_to_json.py
```

**Every day** (`.github/workflows/upstream.yml`), `tools/check_upstream.py` compares
what Tenhou serves with `data/manifest.json`: the `/3/` and `/4/` game scripts (what
`latest.js` points to, and their bytes), the date in the table file names, and the 11
string tables. Plain HTTP requests only; nothing is sent to the game server. On a
change it opens an issue labelled `upstream` saying what changed: for a script, the
hardcoded text added or removed (new `h:` keys) and the string IDs it starts or stops
using; for a table, the IDs added, removed or changed. A new change comments on the
open issue; the same one is not reported twice. The new files are attached to the
run. Once `data/` is re-extracted (workflow step 1) and committed, the next run
closes the issue. To check now: *Actions → Watch Tenhou for changes → Run workflow*,
or locally:
```bash
python3 tools/check_upstream.py
```

## Installing a development build

Install for testing: Chrome / Edge → `chrome://extensions` → Developer mode →
*Load unpacked* → `dist/extension`. Firefox → `about:debugging` → *This Firefox* →
*Load Temporary Add-on* → `dist/extension-firefox/manifest.json`. Firefox asks for host
permissions separately; grant them in the add-on's settings.

Safari (macOS) only loads extensions packaged inside an app. To get the app:
- from a release: `Bunaten-Webkit-<version>.zip`, next to the Chromium and Gecko zips (the
  release workflow builds it on macOS and adds it once that build finishes);
- for any branch, without a Mac with Xcode: *Actions → Build for Safari → Run workflow*, then download
  `Bunaten-Webkit` from the run (it runs only when started by hand: macOS minutes count ten
  times, so the app is otherwise built at release time);
- with Xcode: `python3 tools/build_extension.py`, then `tools/build_safari.sh`, which
  writes `dist/Bunaten-Webkit-<version>.zip`.

Then unzip the app, move it to Applications, and open it once. In Safari, turn on
Settings → Advanced → *Show features for web developers*, then Settings → Developer →
*Allow unsigned extensions*. The app is ad-hoc signed, without an Apple developer
account, and Safari turns that setting off each time it quits. Finally, enable
*Tenhou i18n* in Settings → Extensions and allow it on `tenhou.net` and
`cdn.tenhou.net`. If macOS refuses to open an app downloaded from GitHub, run
`xattr -dr com.apple.quarantine "/Applications/Tenhou i18n.app"`.

## Debug recorder and layout tests

What the recorder notes is described in [how-it-works.md](how-it-works.md#debug-recorder).
To compare exports (the popup's **Export**) from one or more browsers:
```bash
python3 tools/compare_debug.py chrome.json                      # what Chrome missed
python3 tools/compare_debug.py chrome.json safari.json firefox.json --out report.md
```
With several exports, Chrome's comes first. The report lists, for each browser, what
it misses that Chrome doesn't, and screen by screen the text that differs, wraps onto
more or fewer lines, overflows, or is more than 12% wider or narrower. Visit roughly
the same screens in each browser, at a similar window size. Counts, times and player
lists differ from one moment to the next, so there only the layout is compared.

Two tools cover what a single replay doesn't, with the recorder on and a screenshot of
each screen, at six window sizes (1024×768 to 2560×1440):
```bash
node tools/test_results.js dist/extension          # dist/results/report.md
node tools/test_lobby.js --profile=DIR --sign-in   # once: sign in to Tenhou in the window it opens
node tools/test_lobby.js --profile=DIR dist/extension   # dist/lobby/report.md
```
`test_results.js` answers the replay's log request (`/0/log/?<id>`) with a copy whose first
hand ends as each case says: mangan to sanbaiman, a counted yakuman, yakuman, All Green,
double yakuman, the longest yakuman names, and each kind of draw. `test_lobby.js` walks
both lobbies signed in: every section and tier, the game and mode pickers, the rules shown
over the header while a Join button is hovered, the room list, settings and rankings. It
never presses Join, log out or guest login. Tenhou allows one session per account, so it
runs one session after another, and the account must not be online anywhere else.

`node tools/test_play.js --profile=DIR dist/extension` plays a T3 test game with the same
profile: the Prueba pane (left of Partidas), "4J Novato Este Kuitan Aka" from its list,
then right-clicks on an empty part of the table, which T3 takes as "accept, pass or discard
the last drawn tile", until the end of the game (`dist/play/report.md`). It never uses a
Join button: only a test game, against the game's COM players.

A Chrome reference for a given game log, without playing:
```bash
node tools/test_extension.js dist/extension --log=GAME_LOG_ID --debug-export=chrome.json
```
