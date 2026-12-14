# Changelog

BunATen's versions are numbered **Major.Feature.Fix**: the middle number goes up when a version
brings something new, the last one for fixes and polish. Each section below is one feature
version, newest first, with the fix versions that followed it.

Dates are when each version number was set on `main`. Downloads are on the [Releases](../../releases)
page from v1.0.1 onwards; the earlier versions have none.

The project was called Tenhou-Beyond until 0.6.3.

"Web client" is [tenhou.net/3/](https://tenhou.net/3/). "Desktop 4K" is [tenhou.net/4/](https://tenhou.net/4/).

---

## 1.0: First stable release

### 1.0.2 (2026-12-14)

- A new icon: an A tile and a 文 tile with arrows between them, in place of the placeholder.
- On a light toolbar the button shows a version with red arrows on yellow tiles, which is
  easier to see. Chrome and Edge switch between the two with their light or dark mode,
  Firefox with its theme; Safari keeps the usual icon.

### 1.0.1 (2026-12-05)

- The popup and the in-game Extras menu follow the game's language. Spanish is translated
  ("Activar", "Historial de la partida"…); other languages show English until translated.
  Their words are in the translation sheets with the rest.
- The toolbar button's tooltip reads "BunATen".
- Debug reports leave out players' names (yours and the other players', now "[player]") and
  the chat of private and tournament lobbies, so they can be attached to a public issue.

### 1.0.0 (2026-12-05)

- BunATen is no longer a pre-release.
- Web client tournament lobby:
  - "NOT ALLOWED" stays on one line; it wrapped and was cut short.
  - The details and the row of counts under them fit the lobby; the row ran over the lobby
    buttons below.
  - IN QUEUE and IN GAME sit closer together, with room at both ends of the row.

---

## 0.9: Desktop 4K tiles and the in-game menu

### 0.9.2 (2026-12-05)

- The extension is now called **BunATen**, described as providing translation and UI
  enhancements to Tenhou's Web and Desktop 4K clients. The toolbar button's tooltip reads
  "BunATen: Tenhou translation and UI enhancements".
- Popup: the two modes read **Enable** and **Disable** (they were "Community translations" and
  "Off"; your setting carries over), and the popup no longer opens under a "BunATen" heading.
- Web client: the **Extras** button is as small as Desktop 4K's (it had the game's own, twice
  the size), and so are its options. Desktop 4K: the Extras menu is as wide as its options.
- Game history: a hand without honba reads "East 1"; "Honba 1" and up still show.
- Web client lobby: a long lobby name ("Private Lobby L6448") no longer runs over the ends of
  its button.

### 0.9.1 (2026-12-05)

- The in-game menu's button reads **Extras** (it showed 文), and the menu opens without a
  title. The popup's option for it is now **In-game extras**.
- Game history: an opened hand lists each player's change on a line of its own, gains in
  cyan and losses in red, as on the game's result screen.
- Game history: the hands with one honba read "Honba 1", like the others (they read
  "1 honba"). The debug recorder no longer reports the menu as untranslated text.
- Desktop 4K: the switches under the table are in the Web client's order again (AutoSort,
  AutoWin, AutoDrop, NoCall). A change on Tenhou's side had undone it.
- Popup: the Tiles heading no longer says "(web client and Desktop 4K)".

### 0.9.0 (2026-12-05)

- The **Tiles** options now work in Desktop 4K too: MJ faces, EMA backs, lighter tiles and
  numbers on tiles.
- New in-game menu: during a game, a **文** button in the window's top right corner (in the
  black margin beside the table) opens it. Its options take effect at once, without a refresh,
  so they are safe to change while playing. The popup's new **Game menu button** option hides
  the button.
  - **Game history** (on by default): the hands played so far, down the right side of the
    window, one line each ("East 1 Honba 0"). Click a hand to see what happened: "Tsumo: A",
    "Ron: A → B" where B dealt in, or the draw, with each player's change in points.
  - **Hide names** (off by default): the other players show as **Shimocha** (on your right),
    **Toimen** (across) and **Kamicha** (on your left), or 下家, 対面 and 上家 in Japanese. This
    covers the table, the start and result screens and the game history. For streaming, or
    screenshots to share. The names show again in the lobby.
- Desktop 4K replays: the list of deals no longer colours the round winds. Only Tsumo and Ron
  keep their colour, as in the Web client.

---

## 0.8: EMA backs, romaji yaku and tournaments

### 0.8.0 (2026-12-03)

- New **Backs** option under Tiles, for the Web client. **EMA** puts the European Mahjong
  Association's lettering on the face-down tiles, in blue on a mustard-yellow back. The
  sides of the face-up tiles take the same yellow.
- Yaku and abortive draws now show by their **WRC romaji** names by default (Menzen tsumo,
  Kyūshu Kyūhai), since there are no official translations. The popup's new **Translated
  yaku names** option shows the English or Spanish names instead; it replaces the old WRC
  romaji option. Chinese and Korean keep the game's own names.
- **Tournament lobbies**, in the Web client and Desktop 4K:
  - The lobby's name fits on one line ("Tournament C0022"). It read "Private Tournament
    (C+#)0022", spread over four lines. Private lobbies had the same problem.
  - The details form one list: schedule, rules (with a dot between each), join fee and
    conditions. The section names line up with their values.
  - The join fee reads as days of membership ("150 days of membership"). Lobbies limited to
    a list of players read "4 invited players".
  - The queue and in-game counts are set apart, and "GAMES" now reads "IN GAME" ("EN PARTIDA").
  - The chat button reads CHAT, and the box it opens asks for a "Message".
  - Before any rank, the ranking shows "- -" without an ordinal ending ("- -th").
- **Chip games**: chip counts read "1 chip" / "4 chips" ("1 ficha" / "4 fichas") under the
  scores, after a yaku's han and at the end of the game. They showed `<span></span>`.
- Wording:
  - Kuitan rules are named "Kuitan" (they read "Calls allowed").
  - The shop's subscription prices read as days of membership.
  - English dialogs say OK (they said Accept).
  - Spanish has AutoOrdenar (it was Ordenar).

---

## 0.7: Tile options

### 0.7.0 (2026-11-30)

- New **Tiles** options in the popup, for the Web client:
  - **Faces**: Stock or MJ (the public-domain set by Shizhao, with red fives added).
  - **Lighten tiles**: lighter faces, with the dark edges keeping their contrast.
  - **Numbers on tiles**: 1–9 on the suits and E S W N on the winds, in the face's corner.
  - With BunATen set to Off, the tiles stay as Tenhou serves them.
- One download per browser engine: `Bunaten-Chromium` (Chrome, Edge), `Bunaten-Gecko` (Firefox)
  and `Bunaten-Webkit` (Safari). Each has only its own manifest keys, so Chrome no longer shows a warning.
- Lobby header: the username beside the 4P rating and the expiry date beside the 3P one. The
  online count is larger, on its own line.
- Web client start screen: Start sits above the other buttons. The Tools buttons are centred on two rows.
- Portuguese: Tenhou's own table is fixed so the lobby no longer stays empty after login for
  players who have stats.

---

## 0.6: English and WRC romaji

### 0.6.0 (2026-11-25)

- **English** community translation.
- New popup option: **yaku and abortive draws in WRC romaji**, named as in the WRC Rules 2025.
- Noto Serif backs up the serif font, so Vietnamese and rarer Latin, Greek and Cyrillic letters
  appear in serif too.
- Spanish wording fixes.
- For translators: the sheets show the client, screen and place where each string appears.

### Fixes

- **0.6.1** (2026-11-27): Web client settings tidied: named colour rows, Interface on one page, one
  text size. The Premium note in Logs is split over two lines.
- **0.6.2** (2026-11-27): Firefox shows voiced calls in serif. Desktop 4K: the guest button is as wide as
  the ID buttons, and the switches under the table follow the Web client's order. The popup now
  shows only controls; the explanations moved to the README.
- **0.6.3** (2026-11-28): Renamed from Tenhou-Beyond to **BunATen**. The README was rewritten for players.
- **0.6.4** (2026-11-29): Off stays off after an update. In English, «Game Logs» and «Watch Games» are
  capitalised like the stats tabs.

---

## 0.5: Tested in every browser

### 0.5.0 (2026-11-23)

- Tested against the live game in all three browser engines: Chromium, Firefox and WebKit
  (Safari). The tests cover every kind of hand result, the lobby at six window sizes and a test
  game played to the end.
- Serif font for the round name in the table centre, the rank on the player plates and the
  calls voiced on the table.
- Desktop 4K win result: the yaku fit on one line.
- Web client: the test-game list is sized like the game-mode list. Settings check boxes grow to
  fit a wrapped label.
- Debug recorder: notes text that was left untranslated or doesn't fit, so browsers can be
  compared.

### Fixes

- **0.5.1** (2026-11-24): Noto Sans CJK and Noto Serif CJK are used everywhere. The yaku in a win
  result are in serif.

---

## 0.4: Desktop 4K and the game table

### 0.4.0 (2026-11-22)

- The **Desktop 4K** lobby and settings now match the Web client: header, game grid, Watch,
  Logs, Tools, the stats panes, full tab names and named colour rows.

### Fixes

- **0.4.1** (2026-11-22): Web client table: the centre and plates are sized for the Noto fonts, and
  dan names fit their plate. In the win result the hand value is a header, the yaku sit on one
  line, limit hands are in light blue and yakuman in amber.
- **0.4.2** (2026-11-22): Web client replay and watch menus: smaller player and deal lists, with
  Tsumo and Ron in green and red boxes.
- **0.4.3** (2026-11-22): Desktop 4K: the table, win result and replay menus match the Web client.
  Noto Serif is used for headings (win value, round name, draw and end of game) and for the Ron
  and Tsumo calls.
- **0.4.4** (2026-11-23): The Spanish end-of-game heading reads "Fin de partida". Dialog headings stay on one line. The
  Desktop 4K plates keep the serif font.
- **0.4.5** (2026-11-23): **Safari**: the extension builds as a Safari app, and the community
  translations load there. The guest lobby header shows the "register a new ID" notice. Dialog
  headings are sized to fit their dialog.

---

## 0.3: Web client lobby layout

### 0.3.0 (2026-11-22)

- The Web client lobby is laid out for translated text:
  - a compact header, with ratings shown as Dan · points · R;
  - smaller rule selectors, stats panes, and Watch and Logs lists.
- Context keys: the same Japanese text can be translated differently depending on where it appears.

### Fixes

- **0.3.1** (2026-11-22): The rule summary shown when hovering Join is smaller, with yes/no rules on
  their own line. The game-mode list is half size, with counts in a column. The watch list
  shows one line per player. Spanish rule wordings improved.
- **0.3.2** (2026-11-22): The header is one two-line grid. Classic tables (no Kuitan, no Aka) are
  shaded grey. Message and connection dialogs are smaller. Spanish dan and room names improved.

---

## 0.2: Spanish

### 0.2.0 (2026-11-21)

- **Spanish** community translation: every string in the game's own table, plus the text the
  game hardcodes in Japanese (yaku, ranks, rule names…).
- Fonts are applied only to languages that have a community translation.

### Fixes

- **0.2.1** (2026-11-21): Fixed the lobby showing up empty.
- **0.2.2** (2026-11-21): Spanish translation improvements.
- **0.2.3** (2026-11-21): Seat winds are left untranslated, round names are shown without 局, and
  "Jugador B" is translated.
- **0.2.4** (2026-11-21): Dialog buttons written as `<input>` are translated.
- **0.2.5** (2026-11-21): Spanish "Sin Kuitan, Sin Aka" and "Sala". The 3-player rows in the Desktop
  4K game grid are translated.
- **0.2.6** (2026-11-21): Spanish "EN COLA".

---

## 0.1: First build

### 0.1.0 (2026-11-20)

- A browser extension (Manifest V3) that replaces Tenhou's string tables with community ones.
  It also translates text the game hardcodes, on the page and on the canvas.
- It follows the language picked with the game's own language button.
- Bundled Noto fonts for every language except Japanese.
- Translator tooling: workbook, per-language sheets, and conversion back to the game's format.
