[← BunATen](../README.md)

# Findings: Tenhou's own tables

Tables served on 2026-11-19 and unchanged on 2026-11-23, scripts `/3/1912.js`, `/4/1141.js`.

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
