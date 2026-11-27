#!/usr/bin/env python3
"""Check whether Tenhou has changed what the extension was built against.

Compares what tenhou.net serves now with data/manifest.json (written by
tools/extract_browser.js):
  - the game scripts: /3/latest.js and /4/latest.js redirect to the current
    version (NNNN.js); a new version, or new bytes under the same name
  - the date in the string-table file name (string20220614_<lang>.json), which
    the scripts hardcode
  - the 11 string tables, by SHA-256

For a changed script it lists the hardcoded Japanese text added or removed (the
h: keys of the sheets, as tools/build_tables.py splits them) and the string IDs
the script starts or stops using. For a changed table, the IDs added, removed
or changed. Only plain HTTP requests: no browser, nothing sent to the game server.

Writes a Markdown report (stdout, or --out). The report ends with a fingerprint
of what was seen, so a caller can tell one change from the next.

Usage: python3 tools/check_upstream.py [--data data] [--out report.md] [--save-dir DIR]
Exit status: 0 nothing changed, 1 something changed, 2 could not check.
"""
import argparse
import csv
import glob
import hashlib
import json
import os
import re
import sys
import tempfile
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_tables import LANGS, analyse_client, hardcoded_atoms  # noqa: E402

UA = "tenhou-i18n-upstream-check"
TABLE_URL = "https://cdn.tenhou.net/4/res/lang/string{date}_{lang}.json"
TABLE_DATE = re.compile(r"string(\d{8})_")


def fetch(url):
    """(final URL, bytes)."""
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.geturl(), r.read()


def sha(b):
    return hashlib.sha256(b).hexdigest()


def known_state(manifest):
    """What data/manifest.json recorded: scripts per client, table date and hashes."""
    scripts, tables = {}, {}
    for entry in manifest.get("languages", []):
        for s in entry.get("scripts", []):
            if re.search(r"/3/\d+\.js$", s["url"]):
                scripts["3"] = s
        for lang, t in entry.get("tables", {}).items():
            tables[lang] = t
    for s in manifest.get("client4Scripts", []):
        if re.search(r"/4/\d+\.js$", s["url"]):
            scripts["4"] = s
    dates = {m.group(1) for t in tables.values() for m in [TABLE_DATE.search(t["url"])] if m}
    return scripts, (dates.pop() if len(dates) == 1 else None), tables


def local_script(raw_dir, client, url):
    name = os.path.basename(url)
    p = os.path.join(raw_dir, f"client{client}_{name}")
    if os.path.exists(p):
        return p
    files = sorted(glob.glob(os.path.join(raw_dir, f"client{client}_*.js")))
    return files[-1] if files else None


def used_ids(path, table_ids):
    refs, _, src = analyse_client(path, table_ids)
    return {i for i, r in refs.items() if r["count"]}, src


def text_diff(old_path, new_body, table_ids):
    """Hardcoded text units and string-table references added/removed."""
    ra, old_src = used_ids(old_path, table_ids)
    with tempfile.NamedTemporaryFile("wb", suffix=".js", delete=False) as f:
        f.write(new_body)
    try:
        rb, new_src = used_ids(f.name, table_ids)
    finally:
        os.unlink(f.name)
    a, b = set(hardcoded_atoms(old_src)), set(hardcoded_atoms(new_src))
    return sorted(b - a), sorted(a - b), sorted(rb - ra, key=int), sorted(ra - rb, key=int)


def table_diff(old, new):
    added = sorted(set(new) - set(old), key=int)
    removed = sorted(set(old) - set(new), key=int)
    changed = sorted((k for k in set(old) & set(new) if old[k] != new[k]), key=int)
    return added, removed, changed


def fmt_list(xs, limit=40):
    if not xs:
        return "none"
    shown = ", ".join(f"`{x}`" for x in xs[:limit])
    return shown + (f" … and {len(xs) - limit} more" if len(xs) > limit else "")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", default="data", help="directory with manifest.json and raw/")
    ap.add_argument("--out", help="write the report here instead of stdout")
    ap.add_argument("--save-dir", help="save changed scripts and tables here, to inspect them")
    a = ap.parse_args()

    manifest = json.load(open(os.path.join(a.data, "manifest.json"), encoding="utf-8"))
    raw_dir = os.path.join(a.data, "raw")
    k_scripts, k_date, k_tables = known_state(manifest)
    if set(k_scripts) != {"3", "4"} or not k_date or set(k_tables) != set(LANGS):
        sys.exit("error: data/manifest.json lacks the /3/ and /4/ scripts, one table date or all 11 tables")

    table_ids = set(json.load(open(os.path.join(raw_dir, "ja.json"), encoding="utf-8")))
    findings, seen = [], {}
    new_keys = []  # keys Tenhou added: each needs a line in translations/where.csv

    def save(name, body):
        if a.save_dir:
            os.makedirs(a.save_dir, exist_ok=True)
            with open(os.path.join(a.save_dir, name), "wb") as f:
                f.write(body)

    try:
        live_dates = set()
        for client in ("3", "4"):
            url, body = fetch(f"https://tenhou.net/{client}/latest.js")
            if not re.search(rf"/{client}/\d+\.js$", url):
                raise RuntimeError(f"/{client}/latest.js led to {url}, not a versioned script")
            seen[f"/{client}/"] = (os.path.basename(url), sha(body))
            live_dates |= set(TABLE_DATE.findall(body.decode("utf-8", "replace")))
            old = k_scripts[client]
            if url == old["url"] and sha(body) == old["sha256"]:
                continue
            what = (f"new version **{os.path.basename(url)}** (was {os.path.basename(old['url'])})"
                    if url != old["url"] else f"**{os.path.basename(url)}** has new contents (same file name)")
            lines = [f"### `/{client}/` game script: {what}",
                     f"{len(body):,} bytes (was {old['bytes']:,}), SHA-256 `{sha(body)[:16]}…`"]
            lp = local_script(raw_dir, client, old["url"])
            if lp:
                added, removed, ref_add, ref_rm = text_diff(lp, body, table_ids)
                new_keys += [f"h:{t}" for t in added]
                lines += [f"- hardcoded text added (new `h:` keys): {fmt_list(added)}",
                          f"- hardcoded text removed: {fmt_list(removed)}",
                          f"- string IDs the script now references: {fmt_list(ref_add)}",
                          f"- string IDs no longer referenced: {fmt_list(ref_rm)}"]
                if not (added or removed or ref_add or ref_rm):
                    lines.append("- no change to the text it shows; probably code only (still check the layout: "
                                 "`content/hardcoded.js` depends on the game's elements and drawing)")
            save(f"client{client}_{os.path.basename(url)}", body)
            findings.append("\n".join(lines))

        if len(live_dates) != 1:
            raise RuntimeError(f"expected one table date in the scripts, found {sorted(live_dates) or 'none'}")
        date = live_dates.pop()
        seen["date"] = date
        if date != k_date:
            uses = sorted({os.path.relpath(p) for p in glob.glob("extension/**/*.js", recursive=True)
                           if k_date in open(p, encoding="utf-8").read()})
            findings.append(f"### String tables: new file date **{date}** (was {k_date})\n"
                            "The extension's redirect rule accepts any date, but "
                            + (f"{', '.join(f'`{u}`' for u in uses)} fetches the old file name directly."
                               if uses else "check the extension for the old date."))

        changed_tables = []
        for lang in LANGS:
            _, body = fetch(TABLE_URL.format(date=date, lang=lang))
            seen[lang] = sha(body)
            if sha(body) == k_tables[lang]["sha256"]:
                continue
            new = json.loads(body)
            lp = os.path.join(raw_dir, f"{lang}.json")
            old = json.load(open(lp, encoding="utf-8")) if os.path.exists(lp) else {}
            added, removed, changed = table_diff(old, new)
            new_keys += [str(i) for i in added]
            changed_tables.append(f"- **{lang}**: IDs added {fmt_list(added)}; removed {fmt_list(removed)}; "
                                  f"changed {fmt_list(changed)}")
            save(f"{lang}.json", body)
        if changed_tables:
            findings.append("### String tables changed\n" + "\n".join(changed_tables) +
                            ("\n\nThe Japanese table changed: new or reworded text for every language."
                             if seen["ja"] != k_tables["ja"]["sha256"] else ""))
        # where each new string appears, for the translators' sheets (build_tables.py)
        where_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "translations", "where.csv")
        described = set()
        if os.path.exists(where_path):
            with open(where_path, encoding="utf-8", newline="") as f:
                described = {r["key"] for r in csv.DictReader(f)}
        undescribed = sorted(set(k for k in new_keys if k not in described))
        if undescribed:
            findings.append("### Not yet in `translations/where.csv`\n"
                            f"New strings with no description of where they appear: {fmt_list(undescribed)}. "
                            "Add a line for each (key, client, screen, where), so the translators' sheets say where it is.")
    except (urllib.error.URLError, OSError, RuntimeError, ValueError) as e:
        print(f"error: could not check Tenhou: {e}", file=sys.stderr)
        sys.exit(2)

    fingerprint = sha(json.dumps(seen, sort_keys=True).encode())[:16]
    known = f"`/3/{os.path.basename(k_scripts['3']['url'])}`, `/4/{os.path.basename(k_scripts['4']['url'])}`, " \
            f"tables `string{k_date}` (extracted {manifest.get('extractedAt', '?')[:10]})"
    if findings:
        report = ("Tenhou now serves something different from what the extension was built against "
                  f"({known}).\n\n" + "\n\n".join(findings) +
                  "\n\n### What to do\n"
                  "1. Re-extract: `node tools/extract_browser.js data --log=2026112006gm-00a9-0000-692e9742`, "
                  "then `python3 tools/build_tables.py data output`.\n"
                  "2. Describe where each new `h:` key or string ID appears in `translations/where.csv`, translate them, "
                  "and rebuild `translations/` with `csv_to_json.py`.\n"
                  "3. Run `node tools/test_extension.js dist/extension --lang=<lang>` for each bundled language, "
                  "and check the lobby by hand after logging in.\n"
                  "4. Commit `data/` and `output/`; this check then reports no change.\n")
    else:
        report = f"No change: Tenhou serves what the extension was built against ({known}).\n"
    report += f"\n<!-- upstream-fingerprint: {fingerprint} -->\n"
    if a.out:
        open(a.out, "w", encoding="utf-8").write(report)
    else:
        sys.stdout.write(report)
    sys.exit(1 if findings else 0)


if __name__ == "__main__":
    main()
