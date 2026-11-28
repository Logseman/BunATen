[← BunATen](../README.md)

# Translating BunATen

BunATen shows Tenhou in a community's own translation. Each language has two parts:
the game's own string table (the text Tenhou already translates, often partially or
with mistakes), and the text the game hardcodes in Japanese (yaku, han/fu, ranks, rule
names, the table centre…), which only BunATen translates.

You don't need to know any programming: the work is a spreadsheet. Open an issue
saying which language you'd like to take on, and you'll get the current sheet for it.
Your finished sheet is turned into the files the extension ships (see the
[workflow](development.md#workflow)).

## The spreadsheet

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
| `new_translation` | **Write here.** Leave empty to keep `current` |
| `comment` | Free notes for reviewers; ignored by the tools |

The `client`, `screen` and `where_it_appears` columns come from `translations/where.csv`, one
line per key. When a Tenhou update adds strings, `build_tables.py` says how many have no
description yet; add a line for each (key, client, screen, where), so the next sheets carry it.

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
  of the [workflow](development.md#workflow) (each screen in each language), or take your own in the game.
