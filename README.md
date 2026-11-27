# Tenhou community translations

Tools to pull the UI text out of the Tenhou web client
([tenhou.net/3/](https://tenhou.net/3/) and the Desktop 4K client at
[tenhou.net/4/](https://tenhou.net/4/)) in all 11 languages it ships, hand it to
translators as spreadsheets, and deliver their work to players as a **browser
extension**. With the extension installed, a player picks a language with the
game's own language button and the whole UI appears in that community's
translation: the game's text tables *and* the text the game hardcodes in
Japanese (yaku, ranks, rule names, han/fu, seat winds…).

Unofficial; not affiliated with C-EGG or Tenhou.

## How the game's translations work

Both clients download their UI text from three JSON tables at start-up:

```
https://cdn.tenhou.net/4/res/lang/string20220614_<lang>.json   for en, ja, and the selected language
```

`<lang>` is one of `ja en zh ko ru fr it es vi pt de` (the 11 entries of the
in-game language menu). Each table maps a numeric string ID to a string, or to
a list of strings. For each ID the game shows the selected language, else
English, else Japanese, else `[str:<lang><id>]`. Japanese is the source; it has
all 211 IDs.

Much of what players see is **not** in these tables: yaku names, ranks
(七段…), rule labels (東南, 喰赤…), seat winds, round names (東2局), han/fu/points,
the dialog OK/CANCEL buttons and the start-up notice. That text is hardcoded in
the game scripts and stays Japanese (or English) in every language; the game
cannot load translations for it. The extension translates it on the page
instead (see [The extension](#the-extension)). The raw literals are in
`output/hardcoded_strings.csv`, for reporting to Tenhou.

## What's here

```
tools/extract_browser.js   load the game in headless Chromium, capture the tables and screenshots
tools/build_tables.py      tables -> translator spreadsheets, issue list, coverage report
tools/csv_to_json.py       filled-in spreadsheet -> <lang>.json (game table) + <lang>.hardcoded.json (validated)
tools/build_extension.py   translations/ + fonts/ -> dist/extension/ and a .zip
tools/build_fonts.py       cut the Noto fonts down to the text the extension serves (used by build_extension.py)
tools/release_notes.py     release notes for a build (used by the release workflow)
tools/check_translations.py  check translations/ before it ships (used by CI and the release workflow)
tools/check_upstream.py    compare what Tenhou serves now with data/manifest.json (used by the watch workflow)
.github/workflows/         ci.yml: checks every pull request and push (see Checks)
                           release.yml: builds and publishes a release for each new version
                           upstream.yml: daily check for Tenhou changes, opens an issue
                           safari.yml: builds the Safari app on macOS, attaches it to the run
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
extension/                 extension source (Manifest V3: manifest, popup, content scripts, icons)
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

## For translators

Open your language's sheet in `tenhou_translations.xlsx` (or `output/translate/<lang>.csv`).
It has two kinds of rows:

- **Numeric keys** (`10`, `15[0]`…, 277 rows): the game's string table.
- **`h:` keys** (`h:立直`, `h:七段`, `h:OK`…, 384 rows): text hardcoded in the game. Yaku come
  first in the game's own order, then hand values, ranks, labels, single characters,
  English labels and alert messages. Only players with the extension see these translations.

| Column | Meaning |
|---|---|
| `key` | String ID. `15[0]`, `15[1]`… are items of one list (e.g. the three screen-orientation choices). `h:<text>` = hardcoded text |
| `area` | The broad part of the UI |
| `client` | Where it is used: `T3` (tenhou.net/3/, what most players use), `T4` (the Desktop 4K client, Premium only), or both. T3 matters most |
| `screen` | The screen it is on (Login, Lobby › Registros, Settings › Interfaz, Win result…) |
| `where_it_appears` | What the text is, there (a button, a heading, a note under an option…) |
| `ja (source)` | The original Japanese |
| `en (reference)` | The English text |
| `current` | What your language's table has now (empty = missing) |
| `shown_in_game_now` | What players actually see, after the fallback. `[en]` / `[ja]` means a fallback |
| `status` | `translated`, `missing`, `same_as_en`, `same_as_ja`, `contains_japanese`, `empty`; `hardcoded` = an `h:` row with no translation yet |
| `notes` | Placeholders and HTML tags to keep |

The `client`, `screen` and `where_it_appears` columns come from `translations/where.csv`, one
line per key. When a Tenhou update adds strings, `build_tables.py` says how many have no
description yet; add a line for each (key, client, screen, where), so the next sheets carry it.
| `new_translation` | **Write here.** Leave empty to keep `current` |
| `comment` | Free notes for reviewers; ignored by the tools |

- Keep placeholders exactly: `$DAN`, `$UNAME`, `$YYYY`, `$MM`, `$DD`, `###`.
- Don't edit the `key` column, and don't copy the `[ja]` / `[en]` / `[original]`
  prefixes from `shown_in_game_now`: they mark a fallback and would show in the game.
  Columns may be reordered; the tools find them by header.
- Some keys contain the game's icon (`h:\ue800 問題`, an invisible private-use
  character). Keep it at the start of the translation, or the icon disappears.
- Save as `.xlsx` or `.csv` (from Numbers: File → Export To → Excel).
- Keep HTML tags (`<br>`, `<b>…</b>`, `<small>…</small>`, `<a href=…>…</a>`) and close what you open.
- `same_as_en` is only a hint: many players keep terms like Pon, Chii and Riichi.
- `h:` rows: write `<empty>` to make a piece disappear (e.g. 局 in "東2局" if your
  language says "East 2"). Spaces you type are kept: the table centre is drawn piece
  by piece (東, 2, 局), so `Este ` with a trailing space reads "Este 2".
  Single characters (四, 鳳, 喰, 赤…) are pieces of compact labels such as 四鳳南喰赤
  (4-player, Phoenix table, South round, open tanyao, red fives); keep them short.
- To see a string in context, use its `area` column and the screenshots from step 1
  of the workflow (each screen in each language), or take your own in the game.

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
   With no edits, the table output is byte-identical to the one Tenhou serves.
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
`tenhou-i18n-<version>.zip` attached; the notes (from `tools/release_notes.py`)
list the languages included, install steps and the commits since the last
release. Pushes that keep the version are skipped.

To release a new build: raise `"version"` in `extension/manifest.json` and push.
Versions 0.x are marked as pre-releases. The repository is private, so only
people with access can download releases. The workflow can also be started by
hand (*Actions → Release extension → Run workflow*). Release notes can be edited
on GitHub afterwards, e.g. to add known issues. A release is not published if
`tools/check_translations.py --strict` fails.

## Checks

**On every pull request and push to `main`** (`.github/workflows/ci.yml`):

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
3. The Python and JavaScript files parse.
4. The extension builds and `tools/test_extension.js` passes, against the live
   game, for every bundled language (about two minutes each), and
   `tools/test_firefox.js` passes in Firefox, and `tools/test_webkit.js` passes for the
   Safari copy in WebKit. Screenshots of a
   failed run are attached to it. This step needs tenhou.net to be up.

Run 1 and 2 locally before pushing:
```bash
python3 tools/check_translations.py --strict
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

## The extension

Manifest V3. It follows the game's own language setting: the player presses the
language button in the Tenhou UI, the game stores the choice and reloads, and
the extension serves that language. There is no separate language setting.

Four mechanisms:

1. **String tables.** A `declarativeNetRequest` rule redirects the game's request
   for `string<date>_<lang>.json` to the community copy bundled in the extension.
   The game itself loads it; nothing on the page is modified.
2. **Hardcoded text.** A content script (`content/hardcoded.js`, in the page's
   context from `document_start`) replaces hardcoded text with the
   `<lang>.hardcoded.json` translation:
   - page text, through a `MutationObserver`. A text node is translated when it is
     exactly a known key, or when it is made only of known keys plus numbers and
     punctuation (四鳳南喰赤 → "4J Fénix Sur Kuitan Rojos"). Any unknown Japanese,
     such as a sentence or a player's name, leaves the node unchanged. Player-name
     elements (`popup_un*`) and inputs are never touched;
   - canvas text (table centre, name plates), by wrapping `fillText`,
     `strokeText` and `measureText`. Exact matches only;
   - `alert()` messages, exact matches only.

   Two rules on top of the dictionary:
   - **Seat winds are never translated.** A wind next to a player's name or
     score (`<span>東</span> Bさん`, `東 25000`, canvas `"東 "`) stays as the game
     shows it; a round wind (`東1局`, canvas `東` + `1` + `局`) and rule labels
     (四鳳南喰赤) use the translation. On the canvas the round name is drawn piece
     by piece, so give winds a trailing space (`"Este "`) to read "Este 1".
   - **Two numbers are never glued together.** A piece translated to `<empty>`
     between two numbers (局 in 東1局0本場) leaves a space instead.
   - **`{n}` moves a number after a word.** In a translation, `{n}` stands for the
     number just before the piece: 本場 = `Honba {n}` turns 東1局0本場 into
     "Este 1 Honba 0" (with 局 = `<empty>`). Where no number precedes it, `{n}`
     is dropped.
   - **Spacing between composed pieces.** Two translated pieces that would touch
     get a space ("Solo Este" + "(4 manos…)" → "Solo Este (4 manos…)"), except
     before an ordinal sign: 位 = `º` turns 1位 into "1º".

   - **Desktop 4K client (`/4/`).** It loads the same tables as `/3/`. There the
     extension drops «…» marks (wanted around section names on `/3/`), and the
     lobby tabs, which the game cuts to two characters ("Me" for "Mensuales"),
     show the whole name. So do the settings tabs; the settings popup is wider
     (30.5em instead of 18em) to keep them on one row, and the table
     and tiles tab's one-letter selectors (H S V A B, R G B) get a named row each
     from the label keys `H@mesa` …, `R@fichas` … (`LABEL_KEYS` in
     `tools/build_tables.py`); the tab pages grow to fit them.
     On `/3/`, «» stay on the pane titles but are dropped from the row prefixes
     of the log and watch lists ("Registros | 11/20 | …").

   - **Context keys.** A key like `OK@login` translates the same text in one
     place only (here, the start button on the login screen), falling back to
     the plain key (`OK`) elsewhere or when a language leaves it empty. The
     places are listed in `CONTEXTS` (`content/hardcoded.js`) and `CONTEXT_KEYS`
     (`tools/build_tables.py`).
   - **Whole-name keys.** A key like `四般東@whole` applies only when that text
     stands alone as a whole name, never as the start of a longer one. The
     classic tables (no open tanyao, no red fives) are named by leaving 喰 and 赤
     out, so `四般東@whole` = "4J Novato Este No Kuitan No Aka" leaves 四般東喰赤
     to be composed as usual. The keys are listed in `WHOLE_KEYS`
     (`tools/build_tables.py`).

   The replay viewer's anonymised players (`Aさん` … `Dさん`) are keys of their
   own, so a language can put the letter where it belongs ("Jugador B").

   As with the game's tables, a language without a translation for some text falls
   back to the English community translation, then to the original.

3. **Fonts.** For every language the build brings translations for (Spanish and English so far),
   text is drawn in **Noto Sans CJK** (Noto Sans JP), Latin letters included, and a few
   things in **Noto Serif CJK** (Noto Serif JP): the win value and the win result's yaku,
   the round name in the table centre, the rank on the players' plates, the draw and
   end-of-game headings, and the calls voiced on the table. The two are one family, so
   headers and text match. Chinese and Korean add Noto Sans SC/KR (the same family) for
   their own characters. The Noto CJK fonts have about half the Latin-script letters of
   Noto Sans (most of Vietnamese and rarer Latin, Greek and Cyrillic letters are missing),
   so Noto Sans comes last, cut to just those letters (and Noto Serif after Noto Serif CJK):
   a translation never falls back to a system font, and nothing the CJK fonts can draw shows in it (0.5.0 and earlier: Noto
   Sans and Noto Serif).
   The touch is
   deliberately light:
   - **Japanese players see no change at all**, nor do languages without community
     translations in the build, nor anyone in Off mode;
   - only the font family changes, never weights or layout, and sizes with one
     exception: text the game sets in its calligraphy font (cwTeX-Q-Kai-T: the
     table centre, the dan on the plates; canvas on `/3/`, page elements on `/4/`,
     where `content/bridge.js` adds 85% copies of the fonts) is drawn at 85%, since
     that font's Latin letters and digits are smaller than Noto's at the same size;
     a translated dan wider than its plate is drawn smaller to fit;
   - the game's fonts stay in the list after Noto, so its icons (a private icon font)
     still appear, and elements drawn in the icon font alone are left untouched;
   - page text gets a style rule from `content/bridge.js`; on the table canvas, Noto is
     put in front of the font list the game sets (`content/hardcoded.js`).

   The sources in `fonts/` are cut at build time to weights 400–700 (the game only uses
   normal and bold) and to the characters needed, then converted to WOFF2. Only the fonts
   the bundled languages use go in (Spanish and English: 673 KB):

   | Font | Used as | Characters kept | Size |
   |---|---|---|---|
   | Noto Sans CJK JP | sans (`TB Noto Sans`) | Latin, Cyrillic, Greek ranges, as far as it has them | 75 KB |
   | Noto Sans CJK JP | Japanese still on screen (`TB Noto Sans JP`) | all Japanese the game shows, plus all kana and full-width forms | 283 KB |
   | Noto Sans | last fallback (`TB Noto Sans Latin`) | the letters of those ranges the CJK font lacks | 100 KB |
   | Noto Serif CJK JP | serif (`TB Noto Serif`) | Latin, Cyrillic, Greek ranges, as far as it has them | 108 KB |
   | Noto Serif | serif fallback (`TB Noto Serif Latin`) | the letters of those ranges the CJK serif lacks (most of Vietnamese) | 105 KB |
   | Noto Sans CJK SC / KR | Chinese, Korean | the text the extension serves | 164 / 87 KB |

   Chinese and Korean are cut from the text actually served (community or Tenhou's), so
   they grow a little as communities translate more; rebuild after each change. Text
   not known at build time (player names, chat) falls back to the system font for any
   character a cut-down font lacks. The fonts are under the SIL Open Font License;
   `fonts/OFL.txt` ships inside the extension. The CJK fonts reserve only the name
   "Source", which the cut-down fonts don't use.

4. **Lobby layout** (translated languages only; Japanese players see the
   game unchanged). Translated text is longer than the Japanese it replaces, so
   `content/hardcoded.js` adds a small stylesheet and rearranges a few elements.
   On `/3/` all of the below; on `/4/` the header, which shares its rows with
   `/3/` (`GRID_CSS`), and the rules on hover: the 4K client has no such feature,
   so `t4RuleHover` builds the same text as `/3/` for the hovered Entrar button
   of the grid (the dan bonus from the dans in the header); the table as on
   `/3/` (centre and plates at 85%, dans fitted, the centre counters, the rule
   name on two lines, the win result's header and points); and the «Partidas»
   grid: rule names smaller, column titles bold, space between the buttons,
   queue counts in amber and player counts in white as on `/3/`; in Mensuales and
   Totales the game-mode selector on one line with the same colours, the list
   it opens as on `/3/` (half size, counts in a column, classic tables greyed),
   and the Totales caption centred; Observar (and Registros) rows as on `/3/`, the
   row's url hidden (right-click on the row still copies it), the filters smaller,
   and the first filter cycling － 4J 3J Ⓟ as on `/3/` (Ⓟ: games with a player whose
   name starts with a circled letter, Tenhou's professionals; `/4/` has no such
   option, so the extension adds it and hides the other rows); Registros as on
   `/3/` (smaller link and AI selector, help text centred); Herramientas as on
   `/3/` (buttons centred and larger, and the Rankings button `/4/` lacks):
   - header: one grid of two lines, padded from the sides: the counts
     (Conectados, Esperando, Terminando) with the 4J rating, the username and
     Caduca with the 3J one, each line on one baseline. The username is the
     largest text; counts and Caduca small, the date ending under the last digit
     of Terminando's count; each rating row as `4J: R 1376 · Dan 2 · 535/800pt`
     (4J/3J in bold), its columns lined up, the rating in light blue (#9AA8D9);
   - rules shown while a join button is hovered: dan bonus and game length on
     the first line, then scoring (uma, honba, kan dora), then the yes/no rules,
     smaller, with a space between label and value; they take the header's
     place without changing its height, so the rooms don't move;
   - rule selectors: the rule name small, the queue count in amber (#FC6), the
     playing count unchanged; each Entrar button aligned with its selector;
     the game-mode list they open at half size, counts in a right-hand column,
     the classic tables (no Kuitan, no Aka; shown by the 喰断ナシ switch) on a
     light grey background;
   - message dialogs (text only: Conexión cerrada, room requirements…) in a
     narrower box at 120% instead of 150%; lists and forms keep their size;
   - Mensuales/Totales tables: labels at 85%, on one line;
   - Registros/Observar lists: the section name no longer repeated on each row;
     the date or time, then the rule, smaller and grey; watch-list players as
     `name · rank · R rating` on one line (long names cut with "…");
     the log-pane link, the AI selector and the watch filters smaller;
   - the table (`/3/`), while playing, watching or replaying:
     - bottom bar: AutoGanar, AutoDescarte and NoLlamar share the four slots on
       the right, so their labels don't run into each other;
     - plates: a dan wider than its plate is drawn smaller; unranked reads
       `新人@plate` (es "Sin R.");
     - centre: the tiles left spaced from the honba count with an amber glow, the
       riichi counter apart from the honba one; the rule name shown on hover
       translated, on two lines (players, tier and length; then the rules);
     - win result: the value as a header ("4 Han 30 fu", or the limit name in light
       blue, Yakuman in amber, and in green for an All Green), the points on a
       smaller line below ("4000 puntos por rival"); yaku names on one line with
       their values aligned, both columns scaled down together when needed,
       yakuman names in amber;
     - replay and watch menus: the lists of deals, turns and players smaller; the
       player list as `Dan 4 · R 1823 · Name` (the game's bold for the top dans kept).

Popup modes (open Tenhou tabs reload automatically):

- **Community translations**: as above, for every language with files in `translations/`.
  The language is picked with the game's own language button.
- **Off**: Tenhou's own text.

The popup itself carries no explanations; this section and the two below are where they live.

Permissions: `declarativeNetRequest`, `storage` (the popup mode and debug recorder setting), host access to
`tenhou.net` and `cdn.tenhou.net`. Content scripts run only on `tenhou.net/3/*` and `/4/*`.

Install for testing: Chrome / Edge → `chrome://extensions` → Developer mode →
*Load unpacked* → `dist/extension`. Firefox → `about:debugging` → *This Firefox* →
*Load Temporary Add-on* → `dist/extension/manifest.json`. Firefox asks for host
permissions separately; grant them in the add-on's settings.

Safari (macOS) only loads extensions packaged inside an app. To get the app:
- from a release: `Tenhou-i18n-Safari-<version>.zip`, next to the Chrome zip (the
  release workflow builds it on macOS and adds it once that build finishes);
- for any branch, without a Mac with Xcode: *Actions → Build for Safari → Run workflow*, then download
  `tenhou-i18n-safari` from the run (the workflow also runs on pull requests that touch
  the extension);
- with Xcode: `python3 tools/build_extension.py`, then `tools/build_safari.sh`, which
  writes `dist/Tenhou-i18n-Safari-<version>.zip`.

Then unzip the app, move it to Applications, and open it once. In Safari, turn on
Settings → Advanced → *Show features for web developers*, then Settings → Developer →
*Allow unsigned extensions*. The app is ad-hoc signed, without an Apple developer
account, and Safari turns that setting off each time it quits. Finally, enable
*Tenhou i18n* in Settings → Extensions and allow it on `tenhou.net` and
`cdn.tenhou.net`. If macOS refuses to open an app downloaded from GitHub, run
`xattr -dr com.apple.quarantine "/Applications/Tenhou i18n.app"`.

Safari has no `"world": "MAIN"` for manifest content scripts, so the Safari app
wraps a copy made by `tools/safari_variant.py`. In it, `content/recorder.js`, `content/dicts.js` and
`content/hardcoded.js` become one web-accessible `content/page.js`, which an
isolated-world loader adds to the page at `document_start`.

Safari also does not follow the `declarativeNetRequest` redirect that serves the
string tables (WebKit's redirects to extension files): with it alone, the game showed
Tenhou's own Spanish table ("Espera", "Últimas", "Expira") while yaku, ranks and the
layout were the extension's. In the Safari copy the page script answers the game's
request for its table itself, with the community table that `content/bridge.js` reads
from the extension. The Safari copy passes `tools/test_extension.js` in Chromium, and
CI runs it there too. To tell which table you're seeing, open the settings dialog:
the community table titles it *Ajustes*, Tenhou's *Configuración*.

Status: tested against the live game in all three browser engines, in CI:
- Chromium, with `tools/test_extension.js`, on both the `/3/` client and the Desktop 4K
  client (`/4/`), for both copies;
- Firefox (Gecko), with `tools/test_firefox.js` (`brew install geckodriver` on a Mac; the
  test uses its own throwaway profile, muted);
- WebKit, with `tools/test_webkit.js`: the Safari copy put together the way Safari runs it
  (Playwright's WebKit can't load extensions). Safari's own extension setup (its
  `safari-web-extension://` files, the extension's isolated world) is not covered there:
  check fonts in Safari itself with the debug recorder's export, which includes a font check. Played by
hand, logged in, in Chrome, Safari (macOS) and Firefox: it works in all three. The
manifest targets Firefox 128+, the first version with the APIs it uses (main-world
content scripts, `declarativeNetRequest` redirects).

**Chrome is the reference.** The Chrome version is the one the extension was built up
on; the Safari copy is derived from it. Where the browsers show something differently,
Safari and Firefox are fixed to match Chrome, unless Chrome itself is wrong (Japanese
left on screen, text that doesn't fit).

### WRC romaji for yaku and abortive draws

Many players call the yaku by their Japanese names (Tan'yao, not "All Simples"). Under
**Community translations** the popup offers **Yaku and abortive draws in WRC romaji**: the
yaku, dora and abortive draws are then shown with the transcriptions of the WRC Rules 2025
(section 13.3) instead of the language's own names, in the Latin-script languages (English,
French, Italian, Spanish, Vietnamese, Portuguese, German). The names are in
`translations/romaji/wrc.json`; the few Tenhou has and WRC doesn't (yakuhai by tile and
wind, the double-yakuman variants, the dora) follow the same style. Open Tenhou tabs
reload when it is switched.

### Debug recorder

To find what is left (untranslated text, text that doesn't fit, a screen that differs
from Chrome's), tick **Debug recorder** in the popup and use the game as usual. It
can be switched on and off mid-game; nothing reloads. A small counter at the bottom
left shows what it has noted (clicks go through it). **Export** in the popup saves it
as a JSON file; **Clear** starts afresh. Nothing is sent anywhere, and nothing is
recorded while the game is in Japanese.

`content/recorder.js` runs in the page before `content/hardcoded.js`, so it sees the
text as shown, after translation. Every 1.5 s it notes:
- page text still in Japanese, and where it is. Player names and seat winds are
  marked apart: they stay in Japanese on purpose;
- canvas text drawn in Japanese, and `alert()` messages in Japanese;
- text wider or taller than its box;
- each screen (named by the ids of what is visible, the same in every browser): every
  visible piece of text, its position and size relative to the window, and how many
  lines it takes.

Then:
```bash
python3 tools/compare_debug.py chrome.json                      # what Chrome missed
python3 tools/compare_debug.py chrome.json safari.json firefox.json --out report.md
```
With several exports, Chrome's comes first. The report lists, for each browser, what
it misses that Chrome doesn't, and screen by screen the text that differs, wraps onto
more or fewer lines, overflows, or is more than 12% wider or narrower. Visit roughly
the same screens in each browser, at a similar window size. Counts, times and player
lists differ from one moment to the next, so there only the layout is compared.

Two more tools cover what a single replay doesn't, with the recorder on and a screenshot of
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

What it cannot translate:
- the start-up notice (news fetched from `/ads/eventinfo.js`, changes often) and
  text inside images (banners, tile faces);
- screens behind a login (lobby, rule lists, stats) were not exercised by the
  automated test. The same mechanism applies there, and their hardcoded text is in
  the sheets, but check them by hand after logging in.

Known edge cases:
- a chat message made only of game terms (e.g. "立直") would be translated too;
- a real player name that is exactly a dictionary key (e.g. a player called "東")
  would be translated where the game draws names on the canvas. Names in page
  text are never touched.

If Tenhou publishes a new table (a new date in the file name) or a new script,
the rules still match, so a community table could hide new or changed strings.
The daily check (see [Checks](#checks)) opens an issue when that happens; re-run
step 1 then.

## Findings (tables served on 2026-11-19 and unchanged on 2026-11-23, scripts `/3/1912.js`, `/4/1141.js`)

211 string IDs, 277 items once lists are split. See `output/coverage.md` and `output/issues.csv`.

| Language | IDs present | Items translated | Missing | Same as English | Japanese left in |
|---|---|---|---|---|---|
| English | 207/211 | 256/277 | 13 | 0 | 7 |
| Chinese | 198/211 | 252/277 | 20 | 4 | 0 |
| Korean | 199/211 | 240/277 | 19 | 6 | 12 |
| Russian | 199/211 | 249/277 | 19 | 1 | 7 |
| French | 199/211 | 210/277 | 21 | 38 | 7 |
| Italian | 199/211 | 207/277 | 19 | 43 | 7 |
| Spanish | 199/211 | 201/277 | 19 | 49 | 7 |
| Vietnamese | 198/211 | 221/277 | 22 | 26 | 3 |
| Portuguese | 198/211 | 223/277 | 22 | 24 | 7 |
| German | 198/211 | 218/277 | 22 | 31 | 6 |

Notable:
- **Japanese only, in every language:** 214 (table ranks 一般/上級/特上/鳳凰…), 1029 (wrong ID or password), 1103 (特昇卓 hours).
- **English is the fallback for everyone**, so its gaps spread: 20 (input-assist tap options) is missing from English, Vietnamese, Portuguese and German, so those four show Japanese.
- **Desktop mouse/keyboard options 45–51, CHAT 290, TOOLS 291** exist only in English (plus 45 in Chinese), so every other language shows English. Only the 4K client uses them.
- **French ID 15** (screen orientation) has its three options merged into one string, `"Pivot automatique, Vertical, Horizontal"`, instead of a list of 3.
- **Broken HTML:** e.g. English 43 is `<span …>…<span>` instead of `…</span>`.
- **Typos:** e.g. Spanish 225 starts "YNo cumples…".
- **Unused IDs:** 34 and 39–41 (connection settings) are not referenced by either client.
- **205 distinct Japanese literals are hardcoded** in the scripts (`hardcoded_strings.csv`): 325 display units once split, plus 26 English-only labels such as OK/CANCEL and the 4K client's Player/Round/Step (351 `h:` rows in all). The replay screenshots show the effect: without the extension, a Spanish round result shows only "Tsumo" from the tables; yaku, han/fu and points stay Japanese.
