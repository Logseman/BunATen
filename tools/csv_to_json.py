#!/usr/bin/env python3
"""Turn a filled-in translator CSV back into a string table the game can load.

Starts from the language's current table -- the community one in
translations/<lang>.json if there is one, else the one Tenhou serves
(data/raw/<lang>.json); that is also what the sheet's `current` column shows --
applies every non-empty `new_translation` cell, rebuilds lists
("15[0]", "15[1]"... -> "15": [...]) and writes JSON in the same compact format the
game uses (string20220614_<lang>.json). An empty `new_translation` keeps the current
text, so a sheet with only some cells filled in changes only those; with none filled
in, the output is byte-identical to the table it started from.

If the sheet is older than translations/<lang>.json (its `current` column differs
from the file), unfilled rows keep the file's newer text, and a filled-in cell that
would replace text changed since the sheet was made is reported.

Rows keyed "h:<text>" (text hardcoded in the game scripts) go to a separate
<lang>.hardcoded.json next to it: {"立直": "Riichi", ...}. The value "<empty>"
means "show nothing". Only the browser extension uses this file. An empty
`new_translation` keeps the text in translations/<lang>.hardcoded.json (or, with no
such file, the sheet's `current`); keys the sheet no longer has are dropped.

Checks each new text against the Japanese source and reports:
  - placeholders ($DAN, $UNAME, ###) added or lost (repeating one is fine)
  - unbalanced HTML tags
  - list items still missing for an ID that is being added

In the stats-table IDs (TEMPLATE_IDS in build_tables.py) the characters , | ( )
are written as HTML character references (&#44; &#124; &#40; &#41;): the game
treats the plain characters as table syntax, and the lobby breaks.

Usage:
  python3 tools/csv_to_json.py output/translate/es.csv            # writes translations/es.json
  python3 tools/csv_to_json.py output/translate/es.csv -o es.json
  python3 tools/csv_to_json.py output/translate/es.csv --strict   # exit 1 on any warning

Exit status: 0 ok, 1 warnings with --strict, 2 errors.
"""
import argparse
import csv
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_tables import PLACEHOLDER, escape_template, flatten, html_problems, key_sort, unescape_template  # noqa: E402


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def read_csv(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def read_xlsx(path, lang):
    """The language's sheet from the workbook build_tables.py writes ("es (Spanish)")."""
    from openpyxl import load_workbook
    wb = load_workbook(path, read_only=True, data_only=True)
    names = [n for n in wb.sheetnames if n == lang or n.startswith(f"{lang} (")]
    if not names:
        sys.exit(f"error: no sheet for '{lang}' in {path}")
    it = wb[names[0]].iter_rows(values_only=True)
    header = [str(h) if h is not None else "" for h in next(it)]
    return [{h: ("" if v is None else str(v)) for h, v in zip(header, row)} for row in it]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("csv", help="translate/<lang>.csv, or tenhou_translations.xlsx, with new_translation filled in")
    ap.add_argument("--lang", help="language code (default: from the file name; required for .xlsx)")
    ap.add_argument("--raw", default="data/raw", help="directory with Tenhou's <lang>.json tables")
    ap.add_argument("--translations", default="translations",
                    help="directory with the community <lang>.json / <lang>.hardcoded.json to start from")
    ap.add_argument("-o", "--out", help="output file (default: translations/<lang>.json)")
    ap.add_argument("--strict", action="store_true", help="exit 1 if there are warnings")
    a = ap.parse_args()

    is_xlsx = a.csv.lower().endswith(".xlsx")
    if is_xlsx and not a.lang:
        sys.exit("error: give --lang for an .xlsx file (it holds every language)")
    lang = a.lang or os.path.splitext(os.path.basename(a.csv))[0]
    ja = load(os.path.join(a.raw, "ja.json"))
    en = load(os.path.join(a.raw, "en.json"))
    # Start from what the sheet's `current` column shows (build_tables.py): the
    # community table if there is one, else Tenhou's.
    base_path = os.path.join(a.translations, f"{lang}.json")
    if not os.path.exists(base_path):
        base_path = os.path.join(a.raw, f"{lang}.json")
    table = load(base_path) if os.path.exists(base_path) else {}
    unescape_template(table)  # compared with the plain text in the sheet; escaped again on writing
    base_flat = flatten(table)[0]
    hard_path = os.path.join(a.translations, f"{lang}.hardcoded.json")
    hard_base = load(hard_path) if os.path.exists(hard_path) else None
    print(f"{lang}: starting from {base_path}" + (f" and {hard_path}" if hard_base is not None else ""))

    warnings, errors, changed = [], [], 0
    rebuilt = set()
    rows = read_xlsx(a.csv, lang) if is_xlsx else read_csv(a.csv)
    if not rows or "new_translation" not in rows[0] or "key" not in rows[0]:
        sys.exit("error: the CSV needs 'key' and 'new_translation' columns")

    new = {}
    hard = {}  # hardcoded text: Japanese (or English) original -> translation
    has_current = "current" in rows[0]
    stale = []  # unfilled rows whose `current` is older than the file: the file's text is kept

    def check_stale(key, current, have, text):
        """Compare the sheet's `current` with the text the conversion starts from."""
        if not has_current or (current or "") == (have or ""):
            return
        if text is None or text.strip() == "":
            stale.append(key)
        elif text != have:
            warnings.append(f"{key}: changed in {base_path if not key.startswith('h:') else hard_path} "
                            f"since this sheet was made ({(current or '')[:30]!r} -> {(have or '')[:30]!r}); "
                            f"new_translation replaces it")

    for r in rows:
        key, text = r["key"].strip(), r["new_translation"]
        if key.startswith("h:"):
            # Kept exactly as typed: a trailing space can matter (canvas text is
            # drawn piece by piece, e.g. "東" + "2" + "局").
            if hard_base is not None:
                have = hard_base.get(key[2:])
                check_stale(key, r.get("current"), have, text)
            else:
                have = r.get("current") or ""
            value = text if text and text.strip() else (have or "")
            if re.match(r"\s*\[(ja|en|original)\]\s", value):
                warnings.append(f"{key}: starts with a fallback marker copied from shown_in_game_now: {value[:30]!r}")
            if value.strip():
                hard[key[2:]] = value
            continue
        check_stale(key, r.get("current"), base_flat.get(key), text)
        if text is None or text.strip() == "":
            continue  # keep the current text
        m = re.fullmatch(r"(\d+)(?:\[(\d+)\])?", key)
        if not m:
            errors.append(f"{key}: not a valid key")
            continue
        id_, idx = m.group(1), m.group(2)
        if id_ not in ja:
            errors.append(f"{key}: ID {id_} does not exist in the Japanese table")
            continue
        if (idx is None) == isinstance(ja[id_], list):
            errors.append(f"{key}: ID {id_} is {'a list' if isinstance(ja[id_], list) else 'a single string'} in the Japanese table")
            continue
        if re.match(r"\s*\[(ja|en|original)\]\s", text):
            warnings.append(f"{key}: starts with a fallback marker copied from shown_in_game_now: {text[:30]!r}")
        src = ja[id_][int(idx)] if idx is not None else ja[id_]
        # The same set: a placeholder may be repeated ("…: $DAN … the rank of $DAN").
        if set(PLACEHOLDER.findall(src)) != set(PLACEHOLDER.findall(text)):
            warnings.append(f"{key}: placeholders {sorted(set(PLACEHOLDER.findall(src)))} in Japanese, "
                            f"{sorted(set(PLACEHOLDER.findall(text)))} in the translation")
        for p in html_problems(text):
            warnings.append(f"{key}: {p}")
        new[key] = text

    # Apply, rebuilding lists to the Japanese length.
    for key in sorted(new, key=key_sort):
        id_ = key.split("[")[0]
        if "[" not in key:
            if table.get(id_) != new[key]:
                changed += 1
            table[id_] = new[key]
            continue
        n = len(ja[id_])
        cur = table.get(id_)
        if not isinstance(cur, list) or len(cur) != n:
            rebuilt.add(id_)
            # Fill from the current list where it lines up, else from English.
            base = cur if isinstance(cur, list) else []
            fallback = en.get(id_) if isinstance(en.get(id_), list) and len(en[id_]) == n else ja[id_]
            cur = [base[i] if i < len(base) else fallback[i] for i in range(n)]
            table[id_] = cur
        i = int(key.split("[")[1][:-1])
        if cur[i] != new[key]:
            changed += 1
        cur[i] = new[key]

    for id_, v in ja.items():
        if isinstance(v, list) and isinstance(table.get(id_), list) and len(table[id_]) != len(v):
            warnings.append(f"{id_}: list has {len(table[id_])} items, Japanese has {len(v)}")
        if id_ in rebuilt:
            todo = [f"{id_}[{i}]" for i in range(len(v)) if f"{id_}[{i}]" not in new]
            if todo:
                warnings.append(f"{id_}: list was missing or the wrong length; {', '.join(todo)} "
                                f"were filled from English/Japanese, translate them too")

    if stale:
        print(f"{lang}: this sheet is older than {a.translations}/: for {len(stale)} unfilled rows "
              f"(e.g. {', '.join(stale[:3])}) its `current` differs from the file, whose text was kept. "
              f"Re-run build_tables.py for a fresh sheet.")
    for e in errors:
        print("ERROR  ", e, file=sys.stderr)
    for w in warnings:
        print("WARNING", w, file=sys.stderr)
    if errors:
        sys.exit(2)

    # The stats tables break on a literal , | ( ) (see TEMPLATE_IDS in build_tables.py).
    escaped = escape_template(table)
    if escaped:
        print(f"{lang}: escaped , | ( ) for the stats tables in ID {', '.join(escaped)}")
    # Same key order and compact format as the served files.
    ordered = {k: table[k] for k in sorted(table, key=int)}
    out = a.out or os.path.join("translations", f"{lang}.json")
    os.makedirs(os.path.dirname(out) or ".", exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        f.write(json.dumps(ordered, ensure_ascii=False, separators=(",", ":")))
    print(f"{lang}: {len(new)} translations read, {changed} changed, {len(ordered)} IDs -> {out}")
    # Hardcoded text is not part of the game's tables; the browser extension uses it.
    hout = re.sub(r"\.json$", "", out) + ".hardcoded.json"
    if hard:
        with open(hout, "w", encoding="utf-8") as f:
            json.dump(dict(sorted(hard.items())), f, ensure_ascii=False, indent=1)
            f.write("\n")
        print(f"{lang}: {len(hard)} hardcoded-text translations -> {hout}")
    elif os.path.exists(hout):
        os.remove(hout)
        print(f"{lang}: no hardcoded-text translations; removed {hout}")
    if warnings and a.strict:
        sys.exit(1)


if __name__ == "__main__":
    main()
