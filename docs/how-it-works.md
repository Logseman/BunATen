[← BunATen](../README.md)

# How BunATen works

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
     translations in the build, nor anyone with BunATen disabled;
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
   - the lobby's name over its buttons («Partidas», "Private Lobby L6448"): made
     smaller when it is longer than the room between the button's rounded ends;
   - tournament lobbies (`#csmain`): the name on one line ("Tournament C4664"); the
     details as one list of names and values (schedule, the rules with a dot between
     each, join fee, conditions; at 95%, so they and the row under them fit the
     pane); in that row, the queue and in-game counts at 130% (the game's 150%) with
     room at both ends, and the join button's label ("NOT ALLOWED") on one line;
   - Mensuales/Totales tables: labels at 85%, on one line;
   - Registros/Observar lists: the section name no longer repeated on each row;
     the date or time, then the rule, smaller and grey; watch-list players as
     `name · rank · R rating` on one line (long names cut with "…");
     the log-pane link, the AI selector and the watch filters smaller;
   - the table (`/3/`), while playing, watching or replaying:
     - bottom bar: AutoGanar, AutoDescarte and NoLlamar share the four slots on
       the right, so their labels don't run into each other; on `/4/` the four
       switches in `/3/`'s order (AutoSort, AutoWin, AutoDrop, NoCall), taken by
       their place in the box rather than by id, since the game's ids for them
       change between its versions;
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
       player list as `Dan 4 · R 1823 · Name` (the game's bold for the top dans kept);
       in the list of deals, only Tsumo (green) and Ron (red) in colour on both clients
       (`/4/` also boxed the round winds, in blue and red).

## Popup

Popup modes (open Tenhou tabs reload automatically):

- **Enable** (stored as `community`): as above, for every language with files in
  `translations/`. The language is picked with the game's own language button.
- **Disable** (stored as `off`): Tenhou's own text, and none of BunATen's other changes.

The mode is kept in two places: in `storage.local`, which the content scripts read, and
in the enabled rulesets, which redirect the string tables. Browsers set a manifest's
rulesets back to the manifest's setting (`community` on) when the extension is updated
or loaded again, while `storage.local` keeps the mode, so `background.js` sets the
rulesets to match the saved mode whenever the extension or the browser starts. Without
it, Off would serve the community tables again after an update, with the popup still
showing Off. `tools/test_extension.js` checks this (Off, then the browser restarted).

The popup itself carries no heading and no explanations; the [README](../README.md#using-it)
and this page are where they live.

BunATen's own words (the popup's, and the in-game menu's: Extras, Game history, Hide names) are
keys of their own, `<English>@bunaten`, in `translations/<lang>.hardcoded.json`, so they are
translated in the same sheets as the game's hardcoded text (the "BunATen" areas); a language
without them shows the English. They follow the game's language: `content/menu.js` reads it as
the game does (`localStorage.lang`, its language button; else the browser's) and keeps it in
`storage.local` (`gameLang`) for the popup, which can't read the game's; before Tenhou has been
opened, the popup takes the browser's. The build writes them to `content/words.js` for the popup
and `content/menu.js`: a script listed for both worlds is put in a page once, so `content/menu.js`
(isolated world) can't share `content/dicts.js` (page world). The languages named in the popup
("(English, Spanish)") are named in its language. The seat names of Hide names are the game's own
keys (下家, 対面, 上家). The debug recorder's counter on the page stays in English. The extension is named "BunATen" (the manifest's
description: translation and UI enhancements to Tenhou's Web and Desktop 4K clients), as is its
toolbar button on hover.

Permissions: `declarativeNetRequest`, `storage` (the popup mode and options, and the game menu's), host access to
`tenhou.net` and `cdn.tenhou.net`. Content scripts run only on `tenhou.net/3/*` and `/4/*`.

## Tiles

The popup's **Tiles** options, for the `/3/` client (`content/tiles.js`) and the Desktop 4K
client, which draws its tiles another way (`content/tiles4.js`, below):

- **Faces: Stock / MJ**: Tenhou's own faces, or the MJ set (`extension/tiles/mj/*.svg`,
  public domain, by Shizhao on Wikimedia Commons, with the card behind each drawing removed;
  the White dragon stays Tenhou's blank tile).
- **Backs: Stock / EMA**: Tenhou's plain backs, or a picture on the face-down tiles
  (`extension/tiles/backs/ema.png`, 480×544: the back of an upright tile, edge to edge, at twice
  the largest size the game draws it; the EMA's lettering in blue on mustard yellow). `content/bridge.js` hands it to the page as a `data:` URL,
  so the page's canvas can still be read back.
- **Lighten tiles**: the faces and the tiles' upper side lighter, with either set; on both clients.
- **Numbers on tiles**: 1–9 in the top right corner of the suit tiles (the red fives in red)
  and E/S/W/N on the winds, with either set, in bold Noto Sans (the bundled `fonts/latin.woff2`,
  loaded by the page). Each number sits in a square cleared of the drawing: the square is cut
  from the blank White tile (lightened like the rest), so it keeps the face's own shading;
  where a drawing reaches the corner, the square cuts into it.

Both apply in community mode only; Off leaves the tiles as Tenhou serves them, whatever the
options say. Changing them reloads open Tenhou tabs.

How the game draws tiles: it loads PNG sheets from `https://cdn.tenhou.net/5/img/vieww<view><set><size>.png`.

- Set `00` holds the faces, 10 × 4 cells: rows man, pin, sou, honours; column 0 the red
  five, 1–9 the numbers; honours East, South, West, North, White, Green, Red in columns
  1–7 (the other cells are the game's own helpers and are never touched).
- One sheet per view: 4 the hand, 0 your discards, 2 the player across (faces turned
  180°), 1 and 3 the side players (turned 90°, toward the table's centre). `<size>` is the
  tile width the game picked for the window, so each sheet comes in several sizes.
- Each cell is a whole tile: a face and a thickness, both computed from the tile width
  (`Q` in the game script: thickness `⌊12w/31⌋` in the hand, on top; at the bottom in the
  other views). The game repaints the thickness of every tile from the blank White tile,
  tinted in the tile-back colour against the set `95` sheet of the same view and size. Tenhou's
  set `95` sheets are that White tile itself, so the tint changes nothing: the black stripe at
  the end of each tile's side (the back's layer) is drawn into every cell.
- Face-down tiles: cell row 3, column 0 of the set `00` sheets of views 0 (lying flat, bottom
  and top), 1 (lying flat, both sides) and 2 (standing: the hand across, seen from behind).
  The standing side hands have sheets of their own, set `48` of views 5 and 7, where the back
  is only a strip. Each back is tinted in the tile-back colour against its set `98` twin, the
  same back in a light colour (view 4's `98` sheet is view 2's twin): back + (twin − back) ×
  colour.

`content/tiles.js` catches the game's `img.src` for those sheets (the getter keeps
answering with Tenhou's URL, and the image reports itself incomplete until its sheet is
ready, so the game waits as for a slow download), fetches Tenhou's sheet and rebuilds it:

- MJ: each cell is redrawn from the blank White tile, with the face drawn inside the
  face area only, turned for the view, 3% from its edges.
- Lighten: every pixel of the face moves up by the same amount (half the way from the
  face colour to white), so the dark edges keep their contrast and the tiles stay apart.
  With Tenhou's faces, only the face's own colour moves, not the printed design. The
  thickness is lightened the same way in light pixels only (the tile back's own colour
  stays), on the White tile and in the set `95` sheet alike, so the game's tint still works.
- Backs: each face-down tile is first tinted the way the game would, in the picture's colour
  (the average of its left and right edges), so the tile's edges and the side hands' strips
  take that colour with Tenhou's shading. The picture then covers the back itself (where the
  twin is far lighter than the plain back), stretched over it as the tile is (the table is
  seen at an angle), turned for the side players, and shaded like the twin. The `98` twins
  get the same tile, so the game's tint in the player's tile-back colour changes nothing on
  them. The black stripe on the face-up tiles' sides takes the picture's colour too, at
  `BACK_SIDE` (46%) of it, as dark as the face-down tiles' edge; the set `95` sheets become the
  rebuilt White tile, so the game copies that side to every tile unchanged.

The rebuilt sheet is handed to the game as a `blob:` URL; `data-tb-tiles` on `<html>`
counts the sheets rebuilt and `data-tb-backs` the backs drawn (used by `tools/test_extension.js`).

How the Desktop 4K client draws tiles: not from image sheets. For the window's size it
downloads atlases (`https://cdn.tenhou.net/4/res/9/_obj0_<w>x<h>*.dat` and `2/_obj1_*.dat`,
named in answers from `wss://b-wk.mjv.jp`): binary files with an index of sprites, one per tile
in every place it can be drawn, already in perspective. A sprite's id packs kind, slot, tile
and seat: kind 116 the hand, 107 the discards, 121 the wall, 110 the calls; the tile numbered
as on `/3/`'s sheets (0, 10, 20 the red fives, 1–9 man, 11–19 pin, 21–29 sou, 30–33 the winds,
34 White, 35 Green, 36 Red), 37 a back, 38 and 39 the shading that the tile-back colour tints.
Each sprite's pixels are zlib-compressed. To draw a tile the game (`client4_1141.js`: `Ac.zb`)
decompresses the blank tile of its place (34), the face drawn over it (an XOR layer with a
small palette) and the shading, and makes the result an `ImageData`, which it keeps.

`content/tiles4.js` watches those decompressions (`window.Zlib.Inflate`, wrapped: each reads
from an offset that the atlas's own index names) and changes the `ImageData` made right after
them, before the game keeps it (`window.ImageData`, wrapped). Lighten: as on `/3/`, the light
pixels move up by the same amount, half the way from the face's colour (the tile's lightest
pixels) to white; the ink and the dark back layer stay. A tile the game has tinted (a
highlight) is left as it is. `data-tb-tiles4` counts the tiles changed.

MJ faces on `/4/`: the face's XOR layer is emptied as the game decompresses it (its palette
made all zeros), so the game composes a blank tile, and the MJ face is drawn into that
`ImageData` in perspective. Where a tile's face is, per place (the blank tile of one hand,
discard, call or wall position of one seat; measured once): its flat area, grown from the blank
tile's most common light shade across neighbours whose brightness changes little, up to the
bevels; its four corners are that area's extremes along the diagonals. Which way the tile is
turned comes from Tenhou's 1 Man at that place (the black 一 above the red 萬). The face is
mapped onto the corners with a projective map; each pixel takes 3 x 3 samples of the MJ face
(rasterized at twice the set's size), darkened with the face's own light. A tile whose face is
not ready yet, or whose place could not be measured, keeps Tenhou's face. `data-tb-tiles4-mj`
counts the faces drawn.

Backs on `/4/`: every tile's back layer (the shading, 38 or 39, that the game composes in the
tile-back colour: brightness x (1 - cover + cover x colour)) is composed again in the picture's
colour (its edges' average, as on `/3/`), so the face-up tiles' back layer and the face-down
tiles' edges take it. On a face-down tile (37) the picture is then drawn onto the back, in
perspective as the MJ faces are: where the back is, per place, is the flat area of its back
layer (for tiles lying down, its light top, not a wall stack's lower tile), its corners the
area's extremes along the diagonals. The picture is upright for the player and the one across,
turned a quarter for the side players, as on `/3/`. The side players' standing hands show
only a strip of their backs, which keeps the colour alone. `data-tb-backs4` counts the backs
drawn.

Numbers on `/4/`: the square of `/3/` (0.24 of the face's height, in its top right corner) in
the face's own square, from the same per-place geometry as the MJ faces (measured for Tenhou's
faces too). It is cleared first: the blank tile there, in the colour of the face's own ground
(per colour, the face against the blank tile across its flat area, where it is lightest:
Tenhou's faces are printed on a lighter ground, and a highlight tints it). An MJ face leaves
the square out; the number (Noto Sans, bold, rasterized once) is then drawn into it like the
faces, darkened with the face's light. `data-tb-numbers4` counts the tiles numbered.

## Yaku and abortive draws in WRC romaji

Players call the yaku by their Japanese names (Tan'yao, not "All Simples"), and the WRC and the
EMA have no official translations of them. So the yaku, dora and abortive draws are shown with
the transcriptions of the WRC Rules 2025 (section 13.3), except in Japanese, Chinese and Korean,
which keep the game's own names (Chinese characters; `KANJI_YAKU` in `content/hardcoded.js`). The names
are in `translations/romaji/wrc.json`; the few Tenhou has and WRC doesn't (yakuhai by tile and
wind, the double-yakuman variants, the dora) follow the same style.

A language whose community translation names them (its `translations/<lang>.hardcoded.json`:
English and Spanish) can show those names instead: under **Enable** the popup
offers **Translated yaku names**, listing those languages (from `build-info.json`). It has no
effect in the other languages. Open Tenhou tabs reload when it is switched.

## In-game extras: game history and Hide names

During a game, `content/menu.js` (isolated world) puts an **Extras** button in the window's top right
corner: on a wide window, the black margin beside the table, which the game leaves empty during
a game. Its menu lists in-game features, each switched on or off there and kept in
`storage.local`. Only features that take effect at once belong in it: nothing in it reloads the
page, which would leave the game. The button takes the game's own style on each client:

- `/3/`: a plain `button` where the lobby keeps its settings button (`button[name=cfg]`, which
  the game hides during a game), at the size of `/4/`'s rather than the game's (its buttons
  are twice as large): text at 0.86rem, which follows the window as `/4/`'s does. The menu
  uses the settings' checkboxes (`input.checkboxt`).
- `/4/`: the markup and classes of the game's own dropdowns (`span.dropdown >
  button.adr.btn + div`, the gear menu's `.checkbox`), at the window's corner rather than beside
  the gear, with the gear's font size. The script opens and closes it itself (the game closes
  its own dropdowns on any click).

It shows only in a game: on `/3/`, while the table is up and none of the lobby's or the login
screen's top buttons are; on `/4/`, while the game's gear is and the lobby's tabs are not (the
lobby shows the gear too once logged in). Not in replays (the viewer lists the hands itself),
not when BunATen is disabled, and not when the popup's **In-game extras** is unticked. Clicks,
taps and wheel turns in the button, the menu and the history stop there, since the game takes
clicks on the table as moves; a click elsewhere closes the menu.

**Game history** (on by default) lists the hands played so far down the right side under the
button, the newest at the bottom, one line each ("East 1", with the honba when there is one:
"East 1 Honba 1"), so the side stays clear. Each line is a button that opens what happened in
that hand, and closes it again: the result as the replay viewer's list of hands gives it,
without the viewer's points ("Tsumo: A", "Ron: A → B" where B dealt in, or the draw, abortive
ones by name), and each player's change in points, a line each, gains in cyan and losses in red
(`#0FF`, `#F00`: the game's own result screen). All are closed at first; an open hand stays open
as the next ones come in. Of the result, only Tsumo and Ron are in colour, as in the replays'
list of deals.
It takes the margin's width, with the text smaller when the margin is narrow (on `/4/` the table
is 4:3, so the margin is thinner); with next to no margin it lies over the table's edge. Where
both names of a ron do not fit, "→ B" goes to the next line; a name still too long is cut short.

The results come from `content/history.js` (page context). The game's connection to its server
(a WebSocket to `*.mjv.jp`) carries the game as JSON messages with the fields of a game log: it
wraps `WebSocket` with a subclass that adds a `message` listener to that connection (the game's
own handling is left as it is) and keeps `UN` (the names), `TAIKYOKU` (a new game), `INIT` and
`REINIT` (the round and honba of the hand in progress), `AGARI` (who, fromWho, sc) and
`RYUUKYOKU` (type, sc). Seats count from the player's own, so seat 0 is "You". The words come
from `content/dicts.js`, as in `content/hardcoded.js` (東 = "East ", 本場 = "Honba {n}", ツモ, ロン,
流局, 私, the abortive draws). It runs before `content/hardcoded.js`, which takes the dictionaries
away from the page once it has read them; the page's translation leaves the menu and the history
alone (`#tb-game-menu`), as the debug recorder does, since they are in the player's language
already and hold players' names. The rows go to `content/menu.js` as JSON in a
`tenhou-i18n-history` event, when a hand ends and when it asks (`tenhou-i18n-history-request`).
They are kept in `sessionStorage`, so a reload in the middle of a game (which goes back to the
game) keeps them. Only results are kept: what every player has already been shown. Nothing is
read while BunATen is disabled.

**Hide names** (off by default) shows the other players by their seat as seen from the
player's own: Shimocha (seat 1, on the right), Toimen (2, across), Kamicha (3, on the left; with
three players, seat 2 is the left one), or 下家, 対面, 上家 when the game is in Japanese.
`content/history.js` hands over each name with its seat (`tenhou-i18n-players`) as soon as `UN`
comes in, before the game draws the names; left out are the player's own, guests (NoName) and a
name two players share, which would say nothing of a seat. `content/anon.js` (page context, after
`content/hardcoded.js`) puts the seat in place of each such name wherever it stands as a word of
its own (the whole text, or next to a space or a punctuation mark: ": A 7900", "Against:A"):

- canvas text (the `/3/` plates): it wraps `fillText`, `strokeText` and `measureText` outside
  `content/hardcoded.js`'s wrappers, so the game measures and lays out the seat as it would the
  name. When the option changes, a `resize` event has the game draw the table again.
- page text (the `/4/` plates, the results and end of the game): text nodes, now and as they
  come (a `MutationObserver`), each remembered with the game's text so it can be put back when
  the option is switched off (unless the game has changed it since).

The history (`content/history.js`) names them by seat too while it is on. `content/menu.js`
switches it (`tenhou-i18n-anon`), only with the menu button there to switch it off again. When the
game's screen goes (back to the lobby), it has `content/anon.js` put the names back and forget them
(`tenhou-i18n-players-forget`); when a game's screen comes up it asks for them again
(`tenhou-i18n-players-request`; `content/history.js` keeps them for the game). A name inside a
longer word is left alone; a name that is also one of the game's words ("Ron") would be replaced
there too.

The menu's own words ("Extras", "Game history", "Hide names"), like the popup's, are BunATen's
own text: see [the popup](#popup) for where they come from.

## Debug recorder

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

Players' names and chat are left out of the export, since a report may be posted in public:
the chat of private and tournament lobbies is never read, and every name the recorder has seen
is `[player]` in every string of the export (values and keys). It learns them from the game's
player list (`content/history.js`, all four seats, the player's own too) and from any text in an
element that holds a name: the header's username (`#iddisp`), the player popups, the watch list,
a replay's player menu. Until the export they stay in the tab's `sessionStorage`, as the page
itself shows them. A replay's anonymous labels in translation ("Player B" for Bさん) can remain:
they are nobody's name.

Comparing exports between browsers, and the layout tests built on the recorder, are
in [development.md](development.md#debug-recorder-and-layout-tests).

## Safari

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

## Browser support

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

## Limits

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
The daily check (see [Checks](development.md#checks)) opens an issue when that happens; re-run
step 1 of the [workflow](development.md#workflow) then.
