# BunATen

**Tenhou in your language, all of it.** BunATen is a browser extension that shows the
[Tenhou](https://tenhou.net/3/) riichi mahjong client in community-made translations,
including the parts the game itself never translates: yaku, han and fu, ranks, rule
names, the table centre.

<sub>*Bun* (文) and *A*: the two halves of the usual translation sign, on *Ten*hou.
Unofficial and independent; not affiliated with or endorsed by C-EGG, which runs Tenhou.</sub>

| Tenhou in Spanish, as shipped | The same screen with BunATen |
|---|---|
| <img src="docs/img/result-before.png" alt="A win result in Tenhou's Spanish setting: yaku, han, fu and points are all in Japanese; only Tsumo and OK are translated" width="400"> | <img src="docs/img/result-after.png" alt="The same win result with BunATen: 4 Han 30 fu, 2000-3900 puntos, and the yaku listed in Spanish" width="400"> |

## What it does

- **Follows the game's own language button.** Pick your language in Tenhou's menu, as
  usual; there is no separate setting.
- **Translates the hardcoded text.** Tenhou's language files cover menus and dialogs,
  but yaku, hand values, ranks (七段…), rule labels (四鳳南喰赤…), round names (東2局) and
  many buttons are built into the game in Japanese. BunATen translates them in place.
- **Fixes the layout for longer text.** Translations are longer than Japanese, so the
  lobby header, rule pickers, lists, result screens and the table centre are rearranged to
  fit, and the text is set in Noto fonts that cover every language.
- **Works on both clients**: the standard web client (`tenhou.net/3/`) and the Desktop 4K
  client (`tenhou.net/4/`).
- **Optional WRC romaji**: yaku and abortive draws in the WRC Rules 2025 transcriptions
  (Tan'yao, Pinfu…) instead of translated names.

What it leaves alone: **player names** and **seat winds** are never translated, and
**Japanese players see no change at all**.

## Languages

| Language | Status |
|---|---|
| English | Complete |
| Spanish | Complete |
| Chinese, Korean, Russian, French, Italian, Vietnamese, Portuguese, German | Not yet: Tenhou's own translation, with the hardcoded text in Japanese. [Help translate](#help-translate) |

## Install

Download the latest version from the [Releases](../../releases) page. BunATen is not in
the browser stores yet, so it is installed by hand.

**Chrome / Edge**
1. Download `bunaten-<version>.zip` and unzip it.
2. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unzipped folder. Remove any older version first.

**Firefox** (128 or later)
1. Download `bunaten-<version>.zip` and unzip it.
2. Open `about:debugging` → *This Firefox* → **Load Temporary Add-on** and choose
   `manifest.json` in the unzipped folder.
3. In the add-on's settings, allow it on `tenhou.net` and `cdn.tenhou.net`.

Firefox removes a temporary add-on when it quits, so repeat step 2 after a restart.

<details>
<summary><b>Safari</b> (macOS)</summary>

Safari only loads extensions packaged inside an app, and this one is not from the App
Store, so a few extra steps are needed.

1. Download `BunATen-Safari-<version>.zip`, unzip it, move *BunATen* to Applications and
   open it once. If macOS refuses to open it, run
   `xattr -dr com.apple.quarantine "/Applications/BunATen.app"` in Terminal.
2. In Safari: Settings → Advanced → turn on *Show features for web developers*; then
   Settings → Developer → turn on *Allow unsigned extensions*. Safari turns this setting
   off each time it quits, so turn it back on after a restart.
3. Settings → Extensions → enable *BunATen* and allow it on `tenhou.net` and
   `cdn.tenhou.net`.

</details>

## Using it

Open Tenhou and pick your language with the game's language button. That's all.

The toolbar button opens a small panel:

- **Community translations**: BunATen is on.
  - **Yaku and abortive draws in WRC romaji**: use the WRC romaji names instead of the
    translated ones (Latin-script languages).
- **Off**: Tenhou exactly as it ships.
- **Debug recorder**: notes what's still untranslated or doesn't fit while you play, for
  [bug reports](#reporting-a-problem). **Export** saves it as a file; **Clear** starts
  afresh.

Open Tenhou tabs reload by themselves when you change the mode.

## Privacy and permissions

BunATen sends nothing anywhere: no accounts, no analytics. The debug recorder's notes stay
in your browser until you export them yourself.

It asks for access to `tenhou.net` and `cdn.tenhou.net` only (to serve the translations
there), and for storage of its own settings. It runs only on the Tenhou game pages.

## Known limitations

- **Not translated**: the start-up news notice (it changes often) and text inside images
  (banners, tile faces).
- **Not checked yet**: custom tournament lobbies.
- A chat message made up only of game terms (for example "立直") is translated too.
- A player whose name is exactly a game term (for example a player called "東") may see it
  translated where the game draws names on the table.
- When Tenhou updates its game, new text may show in Japanese until BunATen catches up.
  A daily check spots these updates.

## Reporting a problem

[Open an issue](../../issues/new) with your browser, the language, the window size and a
screenshot. If you can, turn on the **Debug recorder**, go back to the screen, and attach
the file from **Export**: it shows exactly what was left untranslated or didn't fit.

## Help translate

Each language is a spreadsheet: no programming needed. You can start from Tenhou's
existing translation, fix what's wrong and fill in what's missing, including the yaku,
ranks and rule names the game hardcodes. Open an issue to say which language you'd like
to take on, and see the [translators' guide](docs/translating.md).

## For developers

- [How it works](docs/how-it-works.md): the string tables, the hardcoded-text dictionary,
  fonts, layout, Safari, browser support.
- [Development](docs/development.md): repository layout, the extraction and build
  workflow, releases, CI, and the test tools.
- [Findings](docs/findings.md): what's missing or broken in Tenhou's own tables.

## Credits

- Fonts: [Noto Sans and Noto Serif](https://fonts.google.com/noto) (including their CJK
  versions), under the SIL Open Font License (`fonts/OFL.txt`).
- Romaji: the transcriptions of the World Riichi Championship Rules 2025.
- Tenhou (天鳳) is made and run by C-EGG.
