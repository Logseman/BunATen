[← BunATen](../README.md)

# Translating BunATen

BunATen has documented each and every text string in Tenhou's UI.

We provide [CSV files](/output/translate) for each of the untranslated languages.

## The spreadsheet

There are two kinds of rows:

- **Numeric keys** (`10`, `15[0]`…, 277 rows): the game's string table.
- **`h:` keys** (`h:立直`, `h:七段`, `h:OK`…, 404 rows): text hardcoded in the game. Yaku come
  first in the game's own order, then hand values, ranks, labels, single characters,
  English labels and alert messages. Only players with the extension see these translations.
  Last come BunATen's own words, keys ending in `@bunaten` (`h:Enable@bunaten`…, area
  "BunATen: popup" and "BunATen: in-game Extras"): the popup and the in-game Extras menu.
  The English reference is the text; untranslated, they show in English.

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
| `new_translation` | **ONLY WRITE HERE.** Leave empty to keep `current`: fill in only the rows you change |
| `comment` | Free notes for reviewers; ignored by the tools |

The `client`, `screen` and `where_it_appears` columns come from `translations/where.csv`, one
line per key. 

## Notes

- Keep placeholders as they are: `$DAN`, `$UNAME`, `$YYYY`, `$MM`, `$DD`, `###`.
- Don't edit the `key` column, and don't copy the `[ja]` / `[en]` / `[original]`
  prefixes from `shown_in_game_now`: they mark a fallback and would show in the game.
- Some keys contain the game's icon (`h:\ue800 問題`, an invisible private-use
  character). Keep it at the start of the translation, or the icon disappears.
- Columns may be reordered for ease of use.
- Save as `.xlsx` or `.csv`.
- Keep HTML tags (`<br>`, `<b>…</b>`, `<small>…</small>`, `<a href=…>…</a>`) untouched.
- `same_as_en` is only a hint: many players keep terms like Pon, Chii and Riichi.
- An empty `new_translation` never erases anything; there is no need to copy `current` into it.
- `h:` rows: write `<empty>` to make a piece disappear (e.g. 局 in "東2局" if your
  language says "East 2"). Spaces you type are kept: the table centre is drawn piece
  by piece (東, 2, 局), so `Este ` with a trailing space reads "Este 2".
  Single characters (四, 鳳, 喰, 赤…) are pieces of compact labels such as 四鳳南喰赤
  (4-player, Phoenix table, South round, open tanyao, red fives); keep them short.
- To see a string in context, use its `area` column, or take your own references in the game.
