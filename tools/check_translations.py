#!/usr/bin/env python3
"""Check the community translations in translations/ before they ship.

csv_to_json.py checks each new text as it converts a sheet; this checks the
files as committed, with the same rules, so a hand edit or a stale file is
caught too. Run by CI and by the release workflow.

translations/<lang>.json (the game's table):
  - every ID exists in the Japanese table, with the same shape (string or list
    of the same length)                                                  error
  - for each item that differs from Tenhou's own table (data/raw/<lang>.json):
    the placeholders of the Japanese ($DAN, $UNAME, ###; repeating one is
    fine), balanced HTML, no
    fallback marker ([ja] / [en] / [original]) copied from the sheet   warning
  - , | ( ) escaped in the stats-table IDs, as csv_to_json.py stores them warning
  - written in the format csv_to_json.py writes (compact, IDs in order)  warning

translations/<lang>.hardcoded.json (text hardcoded in the game):
  - a JSON object of strings                                              error
  - every key is a known h: key (output/hardcoded_keys.json)             warning
  - no fallback marker; the game's icon kept at the start where the key has
    it (h:\\ue800 問題)                                                    warning
  - no HTML tags: the extension writes these as text, so a tag shows as it is
    ("0<span></span>"); <empty> shows nothing, a line break is a new line     warning
  - at most one |, between a counter's two forms (chip|chips)              warning
  - written in the format csv_to_json.py writes (sorted, indent 1)       warning

Usage: python3 tools/check_translations.py [--strict] [--translations DIR] [--raw DIR] [--keys FILE]
Exit status: 0 ok, 1 warnings with --strict, 2 errors.
"""
import argparse
import copy
import glob
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_tables import LANGS, PLACEHOLDER, escape_template, html_problems  # noqa: E402

FALLBACK = re.compile(r"\s*\[(ja|en|original)\]\s")
# The game's icon font sits in the Private Use Area (e.g. U+E800).
PUA = re.compile(r"^[\ue000-\uf8ff]")


def items(v):
    return v if isinstance(v, list) else [v]


def check_table(lang, path, ja, served, errors, warnings):
    raw = open(path, encoding="utf-8").read()
    try:
        table = json.loads(raw)
    except ValueError as e:
        errors.append(f"{path}: not valid JSON: {e}")
        return
    if not isinstance(table, dict):
        errors.append(f"{path}: not a JSON object")
        return
    for id_, v in table.items():
        if id_ not in ja:
            errors.append(f"{path}: ID {id_} is not in the Japanese table")
            continue
        src = ja[id_]
        if isinstance(src, list) != isinstance(v, list) or (isinstance(v, list) and len(v) != len(src)):
            shape = f"a list of {len(src)}" if isinstance(src, list) else "a single string"
            errors.append(f"{path}: ID {id_} is {shape} in the Japanese table")
            continue
        old = items(served.get(id_)) if id_ in served else []
        for i, (s, j) in enumerate(zip(items(v), items(src))):
            key = f"{id_}[{i}]" if isinstance(v, list) else id_
            if not isinstance(s, str):
                errors.append(f"{path}: {key} is not a string")
                continue
            if i < len(old) and old[i] == s:
                continue  # Tenhou's own text, untouched by the community
            if FALLBACK.match(s):
                warnings.append(f"{path}: {key} starts with a fallback marker copied from the sheet: {s[:30]!r}")
            # The same set: a placeholder may be repeated ("…: $DAN … the rank of $DAN").
            if isinstance(j, str) and set(PLACEHOLDER.findall(j)) != set(PLACEHOLDER.findall(s)):
                warnings.append(f"{path}: {key}: placeholders {sorted(set(PLACEHOLDER.findall(j)))} in Japanese, "
                                f"{sorted(set(PLACEHOLDER.findall(s)))} in the translation")
            for p in html_problems(s):
                warnings.append(f"{path}: {key}: {p}")
    if errors:
        return
    escaped = escape_template(copy.deepcopy(table))
    if escaped:
        warnings.append(f"{path}: , | ( ) not escaped in stats-table ID {', '.join(escaped)}; "
                        "rerun csv_to_json.py")
    ordered = {k: table[k] for k in sorted(table, key=int)}
    if raw != json.dumps(ordered, ensure_ascii=False, separators=(",", ":")):
        warnings.append(f"{path}: not in the format csv_to_json.py writes (edited by hand?); "
                        "regenerate it with csv_to_json.py")


HARD_TAG = re.compile(r"<\s*/?\s*[a-zA-Z][a-zA-Z0-9]*(\s[^>]*)?/?>")


def check_hardcoded(path, known, errors, warnings):
    raw = open(path, encoding="utf-8").read()
    try:
        d = json.loads(raw)
    except ValueError as e:
        errors.append(f"{path}: not valid JSON: {e}")
        return
    if not isinstance(d, dict) or not all(isinstance(v, str) for v in d.values()):
        errors.append(f"{path}: must be an object of strings ({{\"立直\": \"Riichi\", …}})")
        return
    unknown = [k for k in d if k not in known]
    if unknown:
        warnings.append(f"{path}: {len(unknown)} keys the game scripts no longer have "
                        f"(the extension ignores them): {', '.join(map(repr, unknown[:5]))}")
    for k, v in d.items():
        if FALLBACK.match(v):
            warnings.append(f"{path}: h:{k} starts with a fallback marker copied from the sheet: {v[:30]!r}")
        if v != "<empty>" and HARD_TAG.search(v):
            warnings.append(f"{path}: h:{k!r}: HTML in the translation ({HARD_TAG.search(v).group(0)}) is shown as text "
                            "(the extension writes hardcoded text as text); use <empty> for nothing, a new line for <br>")
        if v.count("|") > 1 or re.match(r"^\s*\||\|\s*$", v):
            warnings.append(f"{path}: h:{k!r}: | separates a counter's two forms (singular|plural, both filled in); "
                            f"this has {v.count('|')}: {v[:40]!r}")
        if PUA.match(k) and v != "<empty>" and not v.startswith(k[0]):
            warnings.append(f"{path}: h:{k!r}: the game's icon (U+{ord(k[0]):04X}) is missing from the start "
                            "of the translation, so the icon disappears")
    if raw != json.dumps(dict(sorted(d.items())), ensure_ascii=False, indent=1) + "\n":
        warnings.append(f"{path}: not in the format csv_to_json.py writes (edited by hand?); "
                        "regenerate it with csv_to_json.py")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--translations", default="translations")
    ap.add_argument("--raw", default="data/raw", help="tables as Tenhou serves them")
    ap.add_argument("--keys", default="output/hardcoded_keys.json", help="from build_tables.py")
    ap.add_argument("--strict", action="store_true", help="exit 1 if there are warnings")
    a = ap.parse_args()

    ja = json.load(open(os.path.join(a.raw, "ja.json"), encoding="utf-8"))
    known = set(json.load(open(a.keys, encoding="utf-8")))
    errors, warnings, checked = [], [], []

    for path in sorted(glob.glob(os.path.join(a.translations, "*.json"))):
        name = os.path.basename(path)
        m = re.fullmatch(r"([a-z]+)(\.hardcoded)?\.json", name)
        if not m or m.group(1) not in LANGS[1:]:
            errors.append(f"{path}: unexpected file; expected <lang>.json or <lang>.hardcoded.json "
                          f"with <lang> one of {' '.join(LANGS[1:])}")
            continue
        lang = m.group(1)
        if m.group(2):
            check_hardcoded(path, known, errors, warnings)
        else:
            sp = os.path.join(a.raw, f"{lang}.json")
            served = json.load(open(sp, encoding="utf-8")) if os.path.exists(sp) else {}
            check_table(lang, path, ja, served, errors, warnings)
        checked.append(name)

    for e in errors:
        print("ERROR  ", e, file=sys.stderr)
    for w in warnings:
        print("WARNING", w, file=sys.stderr)
    print(f"checked {len(checked)} files ({', '.join(checked) or 'none'}): "
          f"{len(errors)} errors, {len(warnings)} warnings")
    if errors:
        sys.exit(2)
    if warnings and a.strict:
        sys.exit(1)


if __name__ == "__main__":
    main()
