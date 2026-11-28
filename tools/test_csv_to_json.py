#!/usr/bin/env python3
"""Check that converting a sheet back never loses community text.

For every language with a community table (translations/<lang>.json):
  - the unedited sheet, output/translate/<lang>.csv, converts back to
    translations/<lang>.json and <lang>.hardcoded.json byte for byte;
  - so does its sheet in output/tenhou_translations.xlsx (if openpyxl is installed);
  - a sheet with one table string, one list item and one h: row filled in changes
    exactly those, and nothing else.

Run after build_tables.py, so the sheets match translations/ (CI checks that too).

Usage: python3 tools/test_csv_to_json.py
Exit status: 0 ok, 1 a check failed.
"""
import csv
import glob
import json
import os
import subprocess
import sys
import tempfile

TOOLS = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(TOOLS)


def convert(sheet, out, lang):
    r = subprocess.run([sys.executable, os.path.join(TOOLS, "csv_to_json.py"), sheet, "--lang", lang, "-o", out],
                       cwd=ROOT, capture_output=True, text=True)
    if r.returncode not in (0, 1):
        raise RuntimeError(f"csv_to_json.py {sheet} failed:\n{r.stdout}{r.stderr}")


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def main():
    failed = []
    langs = sorted(os.path.basename(p)[:-5] for p in glob.glob(os.path.join(ROOT, "translations", "*.json"))
                   if not p.endswith(".hardcoded.json"))
    try:
        import openpyxl  # noqa: F401
        xlsx = os.path.join(ROOT, "output", "tenhou_translations.xlsx")
    except ImportError:
        xlsx = None
        print("note: openpyxl not installed; skipping the .xlsx")
    with tempfile.TemporaryDirectory() as tmp:
        for lang in langs:
            table = os.path.join(ROOT, "translations", f"{lang}.json")
            hard = os.path.join(ROOT, "translations", f"{lang}.hardcoded.json")
            sheet = os.path.join(ROOT, "output", "translate", f"{lang}.csv")

            # 1. Unedited sheets give the committed files back.
            for name, src in (("csv", sheet), ("xlsx", xlsx)):
                if not src:
                    continue
                out = os.path.join(tmp, f"{lang}.{name}.json")
                convert(src, out, lang)
                for want, got in ((table, out), (hard, out[:-5] + ".hardcoded.json")):
                    if os.path.exists(want) != os.path.exists(got) or \
                            (os.path.exists(want) and read(want) != read(got)):
                        failed.append(f"{lang} ({name}, unedited): {os.path.basename(got)} differs from {want}")

            # 2. A partly filled-in sheet changes only what it fills in.
            with open(sheet, encoding="utf-8-sig", newline="") as f:
                rows = list(csv.DictReader(f))
            picks = {}
            for r in rows:
                k = r["key"]
                kind = "h" if k.startswith("h:") else "list" if "[" in k else "str"
                if kind not in picks and r["current"]:
                    picks[kind] = k
                    r["new_translation"] = f"TEST {k}"
            partial = os.path.join(tmp, f"{lang}.csv")
            with open(partial, "w", encoding="utf-8", newline="") as f:
                w = csv.DictWriter(f, fieldnames=list(rows[0]))
                w.writeheader()
                w.writerows(rows)
            out = os.path.join(tmp, f"{lang}.partial.json")
            convert(partial, out, lang)
            before, after = json.loads(read(table)), json.loads(read(out))
            want = dict(before)
            for kind, k in picks.items():
                if kind == "str":
                    want[k] = f"TEST {k}"
                elif kind == "list":
                    id_, i = k[:-1].split("[")
                    want[id_] = list(want[id_])
                    want[id_][int(i)] = f"TEST {k}"
            for id_ in sorted(set(want) | set(after), key=int):
                if want.get(id_) != after.get(id_):
                    failed.append(f"{lang} (partial): ID {id_} is {str(after.get(id_))[:60]!r}, "
                                  f"expected {str(want.get(id_))[:60]!r}")
            if os.path.exists(hard):
                hbefore = json.loads(read(hard))
                hafter = json.loads(read(out[:-5] + ".hardcoded.json"))
                hwant = dict(hbefore)
                if "h" in picks:
                    hwant[picks["h"][2:]] = f"TEST {picks['h']}"
                if hwant != hafter:
                    bad = sorted(k for k in set(hwant) | set(hafter) if hwant.get(k) != hafter.get(k))
                    failed.append(f"{lang} (partial): hardcoded text differs for {bad[:5]}")
            print(f"{lang}: unedited sheet{'s' if xlsx else ''} round-trip; "
                  f"filling in {', '.join(picks.values())} changes only those")

    for f in failed:
        print("FAIL", f, file=sys.stderr)
    if not langs:
        print("no community tables in translations/; nothing to check")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
