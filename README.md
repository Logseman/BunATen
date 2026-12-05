# BunATen

## Buna-what?

BunATen is a browser extension for the [Tenhou](https://tenhou.net/3/) riichi mahjong client.<br>
  <sub>*Bun* (文) and *A*: the two halves of the standard translation sign, on *Ten*hou.</sub>

## What is it for?

- It cleans up Tenhou's UI, allowing for sensible spacing and better readability.
- It presents translations for every UI text string in Tenhou (except usernames and winds in the playing screen).
- It makes settings and toggles more consistent and easier to understand.
- It provides improvements on both the [Web client](https://tenhou.net/3/) and the [Desktop 4K one](https://tenhou.net/4/).
- It follows the language settings in Tenhou itself, providing a native experience.

## In-game screenshots

<table>
  <tr><th>Stock Tenhou</th><th>Spanish translation, translated yaku names</th></tr>
  <tr><td><img src="docs/img/result-before.png" alt="A win result in Tenhou's own Spanish: yaku, han, fu and points in Japanese; only Tsumo and OK translated" width="400"></td><td><img src="docs/img/result-after.png" alt="The same win result with BunATen in Spanish: 4 Han 30 fu, 2000-3900 puntos, Riichi, Mano 100% Oculta, Dragones Verdes" width="400"></td></tr>
  <tr><th>English translation, translated yaku names</th><th>English with yaku in WRC romaji (the default)</th></tr>
  <tr><td><img src="docs/img/result-english.png" alt="The same win result with BunATen in English: 4 Han 30 fu, 2000-3900 points, Riichi, Fully Concealed Hand, Green Dragon Set" width="400"></td><td><img src="docs/img/result-romaji.png" alt="The same win result with BunATen in English and WRC romaji: Riichi, Menzen tsumo, Yakuhai: hatsu, Aka-dora, Ura-dora" width="400"></td></tr>
</table>

## Non-game UI screenshots

The lobby and menus, signed in, with the game set to English.

<table>
  <tr><th>Stock Tenhou</th><th>BunATen</th></tr>
  <tr><th colspan="2">Lobby</th></tr>
  <tr><td><img src="docs/img/ui-lobby-stock.png" alt="The lobby: Tenhou's rule codes (四般東喰赤), SELECT GAME, 対戦 and LOGOUT" width="400"></td><td><img src="docs/img/ui-lobby-bunaten.png" alt="The lobby with BunATen: 4P Newbie East Kuitan Aka, Select game, «Games» and Log out, with a compact header" width="400"></td></tr>
  <tr><th colspan="2">Rules shown while hovering Join</th></tr>
  <tr><td><img src="docs/img/ui-rules-stock.png" alt="The rules line over the lobby while Join is hovered, in Japanese" width="400"></td><td><img src="docs/img/ui-rules-bunaten.png" alt="The same rules with BunATen: No Rank, East Only (4 extra hands, sudden death), Uma 10-20, and the yes/no rules in English" width="400"></td></tr>
  <tr><th colspan="2">Game picker</th></tr>
  <tr><td><img src="docs/img/ui-picker-stock.png" alt="The game picker: rule codes in Japanese, in large type" width="400"></td><td><img src="docs/img/ui-picker-bunaten.png" alt="The game picker with BunATen: full rule names in English (4P Newbie East Kuitan Aka Quick…), counts in a column" width="400"></td></tr>
  <tr><th colspan="2">Tools</th></tr>
  <tr><td><img src="docs/img/ui-tools-stock.png" alt="The Tools section: OpenURL, Documents, TileEfficiency, ランキング, Pay membership fee" width="400"></td><td><img src="docs/img/ui-tools-bunaten.png" alt="The Tools section with BunATen: Open URL, Manual and Efficiency trainer on one row, Rankings and Buy Premium on another, centred" width="400"></td></tr>
  <tr><th colspan="2">Settings: Tiles</th></tr>
  <tr><td><img src="docs/img/ui-tiles-stock.png" alt="The Tiles settings page: Tile back color, with three unlabelled R, G and B selectors" width="400"></td><td><img src="docs/img/ui-tiles-bunaten.png" alt="The Tiles settings page with BunATen: Tile back color, with a named row each for Red, Green and Blue" width="400"></td></tr>
</table>

## Languages

| Language | Status |
|---|---|
| English | Complete |
| Spanish | Complete |
| Portuguese, Chinese, Korean, Russian, French, Italian, Vietnamese, German | Not yet. Hardcoded text falls back to English. [Help translate](#help-translate). |

## Install

Download the latest version from the [Releases](../../releases) page; what each version changed is in the [changelog](CHANGELOG.md). <br>
At this point BunATen needs to be installed manually on your browser.

<details><summary><b>Chrome/Chromium flavours</b></summary>
  
1. Make sure to remove any older version first.<br>
2. Download `Bunaten-Chromium-<version>.zip` and unzip it.<br>
3. Open `chrome://extensions` (or `edge://extensions`) and turn on <b>Developer mode</b>.<br>
4. Click <b>Load unpacked</b> and choose the unzipped folder.
   </details>

<details><summary><b>Firefox/Gecko flavours</b></summary>

1. Download `Bunaten-Gecko-<version>.zip` and unzip it.<br>
2. Open `about:debugging` → *This Firefox* → **Load Temporary Add-on** and choose
   `manifest.json` in the unzipped folder.<br>
3. In the add-on's settings, Make sure it is allowed on `tenhou.net` and
   `cdn.tenhou.net`.
4. Firefox removes a temporary add-on when it quits, so repeat step 2 after a restart.
</details>

<details>
<summary><b>Safari</b></summary>

  1. Download `Bunaten-Webkit-<version>.zip`, unzip it, move *BunATen* to Applications and
   open it once. If macOS refuses to open it, go to the Privacy and Security menu and allow it to run, or write
   `xattr -dr com.apple.quarantine "/Applications/BunATen.app"` in the Terminal app.
2. In Safari: Settings → Advanced → turn on *Show features for web developers*; then
   Settings → Developer → turn on *Allow unsigned extensions*.
3. Settings → Extensions → enable *BunATen*. Make sure it is allowed on `tenhou.net` and
   `cdn.tenhou.net`.
4. Safari turns this setting off each time it quits, so turn it back on after a restart.
</details>

## Using it

1. With the extension installed, open Tenhou.
2. Turn on "Community translations".
  
Changing the settings triggers a browser refresh. **Do not change the settings while playing**!<br>
You can test any changes in the Test Play instances that Tenhou offers.

WRC Romaji names are used for yaku and abortive draw names.<br>
Some languages like English and Spanish have optional **Translated yaku names**.

Under **Tiles** you can change how the tiles look, on both the web client and Desktop 4K:

- **Faces**
- **Backs**
- **Lighten tiles**
- **Numbers on tiles**

During a game, the **Extras** button at the window's top right (in the black margin beside the
table) opens BunATen's in-game menu. Everything in it takes effect at once, without a refresh,
so it is safe to use while playing:

- **Game history**: the hands played so far, down the right side of the window, one line each
  (East 1 Honba 0). Click a hand to see what happened in it: "Tsumo: A", "Ron: A → B" where B
  dealt in, or the draw, with each player's change in points on a line of its own (gains in
  cyan, losses in red, as on the game's result screen). Click it again to close it.
- **Hide names** (off by default): the other players are shown by their seat instead of their
  name, on the table, in the results and in the history: **Shimocha** (on your right),
  **Toimen** (across) and **Kamicha** (on your left); 下家, 対面 and 上家 when the game is in
  Japanese. For streaming, or screenshots to share. Guests (NoName) keep theirs, and so does a
  name two players share. Back in the lobby, the names show again.

Untick **In-game extras** in the popup to hide the button altogether.

## Known limitations

- **Not checked yet**: custom tournament lobbies, paid lobbies (jansō).
- A chat message made up only of game terms (for example "立直") may be translated.
- A player whose name is exactly a game term (for example a player called "東") may have their name translated.

## Reporting a problem

[Open an issue](../../issues/new) with your browser, the language, and a screenshot. <br>
Ideally you should attach a **Debug recorder** report.

## Help translate

A spreadsheet is provided for each language, taking English as the reference. Follow the [translators' guide](docs/translating.md).

## Privacy and permissions

BunATen sends nothing anywhere: no account IDs or analytics. <br>
The debug recorder runs on your browser and its output is a local file. <br>
BunATen needs access to `tenhou.net` and `cdn.tenhou.net` only.

## For developers

- [How it works](docs/how-it-works.md): the string tables, the hardcoded-text dictionary,
  fonts, layout, Safari, browser support.
- [Development](docs/development.md): repository layout, the extraction and build
  workflow, releases, CI, and the test tools.
- [Findings](docs/findings.md): what's missing or broken in Tenhou's own tables.

## Credits

- **Fonts**: [Noto Sans and Noto Serif](https://fonts.google.com/noto) (including their CJK
  versions), under the SIL Open Font License (`fonts/OFL.txt`).
- **Romaji**: the transcriptions of the World Riichi Championship Rules 2025.
- **MJ tiles**: drawn by [Shizhao](https://commons.wikimedia.org/wiki/User:Shizhao) and released into the [public domain](https://commons.wikimedia.org/wiki/Category:SVG_Planar_illustrations_of_Mahjong_tiles).
- **EMA backs**: the lettering of the [European Mahjong Association](https://mahjong-europe.org/)'s logo.
- **Tenhou (天鳳)** is made and run by C-EGG.
