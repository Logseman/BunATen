#!/usr/bin/env python3
"""Assemble the browser extension from community translations.

Input:
  extension/                 manifest, popup (static source)
  translations/<lang>.json   community tables, as written by csv_to_json.py
  translations/<lang>.hardcoded.json   translations of text hardcoded in the game
  output/hardcoded_keys.json every hardcoded text unit (from build_tables.py)
  data/raw/<lang>.json       live tables captured by extract_browser.js
                             (base check, and the text the fonts are cut to)
  fonts/                     Noto source fonts + OFL.txt (cut down by build_fonts.py;
                             needs pip install fonttools brotli, or pass --no-fonts)
Output:
  dist/extension/            unpacked extension for Chrome and Edge (load it in the browser)
  dist/Bunaten-Chromium-<version>.zip
  dist/extension-firefox/    the same for Firefox
  dist/Bunaten-Gecko-<version>.zip

extension/manifest.json declares the background script both ways; each build keeps its
browser's: Chrome a service worker (and no Firefox settings or toolbar theme_icons), Firefox
a background script (Firefox has no service workers in extensions; and no Chrome minimum
version, offscreen permission or offscreen page theme.html). The Safari app is made from the
Chrome build (tools/safari_variant.py, tools/build_safari.sh).

Each bundled table is served in place of
  https://cdn.tenhou.net/4/res/lang/string<date>_<lang>.json
through a declarativeNetRequest redirect, for both tenhou.net/3/ and /4/.

Usage: python3 tools/build_extension.py [--translations translations] [--raw data/raw] [--out dist] [--no-fonts]
"""
import argparse
import hashlib
import json
import os
import shutil
import sys
import zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_tables import LANGS, escape_template  # noqa: E402
import build_fonts  # noqa: E402

URL_RE = r"^https://cdn\.tenhou\.net/4/res/lang/string[0-9]+_{lang}\.json([?#].*)?$"


def rule(rule_id, lang, path):
    return {
        "id": rule_id,
        "priority": 1,
        "action": {"type": "redirect", "redirect": {"extensionPath": path}},
        "condition": {"regexFilter": URL_RE.format(lang=lang), "resourceTypes": ["xmlhttprequest"]},
    }


def dump(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--translations", default="translations")
    ap.add_argument("--raw", default="data/raw")
    ap.add_argument("--src", default="extension")
    ap.add_argument("--keys", default="output/hardcoded_keys.json", help="from build_tables.py")
    ap.add_argument("--fonts", default="fonts", help="source fonts (see tools/build_fonts.py)")
    ap.add_argument("--no-fonts", action="store_true", help="build without bundled fonts")
    ap.add_argument("--out", default="dist")
    a = ap.parse_args()

    ext = os.path.join(a.out, "extension")
    if os.path.exists(ext):
        shutil.rmtree(ext)
    shutil.copytree(a.src, ext)
    manifest = json.load(open(os.path.join(ext, "manifest.json"), encoding="utf-8"))

    live, community = {}, {}
    for l in LANGS:
        p = os.path.join(a.raw, f"{l}.json")
        if os.path.exists(p):
            live[l] = json.load(open(p, encoding="utf-8"))
        p = os.path.join(a.translations, f"{l}.json")
        if os.path.exists(p):
            raw = open(p, "rb").read()
            community[l] = (json.loads(raw), hashlib.sha256(raw).hexdigest())
    if "ja" not in live:
        sys.exit(f"error: {a.raw}/ja.json missing; run tools/extract_browser.js first")

    # Community tables must use the IDs and list shapes of the Japanese table.
    for l, (t, _) in community.items():
        for k, v in t.items():
            if k not in live["ja"]:
                sys.exit(f"error: translations/{l}.json: ID {k} is not in the Japanese table")
            if isinstance(live["ja"][k], list) != isinstance(v, list) or (
                    isinstance(v, list) and len(v) != len(live["ja"][k])):
                sys.exit(f"error: translations/{l}.json: ID {k} does not match the Japanese list shape")
        # csv_to_json.py already does this; a hand-edited table may not have.
        escaped = escape_template(t)
        if escaped:
            print(f"note: translations/{l}.json: escaped , | ( ) for the stats tables in ID {', '.join(escaped)}; "
                  "rerun csv_to_json.py to store it that way")

    # Hardcoded text: dictionaries for content/hardcoded.js
    if not os.path.exists(a.keys):
        sys.exit(f"error: {a.keys} missing; run tools/build_tables.py first")
    keys = json.load(open(a.keys, encoding="utf-8"))
    known = set(keys)
    hard = {}
    for l in LANGS:
        p = os.path.join(a.translations, f"{l}.hardcoded.json")
        if os.path.exists(p):
            d = json.load(open(p, encoding="utf-8"))
            unknown = [k for k in d if k not in known]
            if unknown:
                print(f"warning: translations/{l}.hardcoded.json: {len(unknown)} keys the game scripts no longer have, "
                      f"e.g. {unknown[:3]}", file=sys.stderr)
            hard[l] = {k: v for k, v in d.items() if k in known and v}
    os.makedirs(os.path.join(ext, "content"), exist_ok=True)
    with open(os.path.join(ext, "content", "dicts.js"), "w", encoding="utf-8") as f:
        f.write("// Generated by tools/build_extension.py. Do not edit.\n")
        f.write("globalThis.__TENHOU_I18N_DICTS__ = ")
        # WRC romaji for the yaku and abortive draws (every language but Japanese; the popup's
        # "Translated yaku names" keeps a language's own names where it has them)
        rp = os.path.join(a.translations, "romaji", "wrc.json")
        romaji = {k: v for k, v in json.load(open(rp, encoding="utf-8")).items() if not k.startswith("_")} if os.path.exists(rp) else {}
        unknown = [k for k in romaji if k not in known]
        if unknown:
            sys.exit(f"error: {rp}: keys the game scripts don't have: {unknown[:5]}")
        json.dump({"keys": keys, "langs": hard, "romaji": romaji}, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    # BunATen's own words ("<English>@bunaten" keys) for the popup and content/menu.js, a file of
    # their own: a script listed for both worlds is put in a page once, so content/menu.js
    # (isolated world) can't share content/dicts.js (page world).
    words = {l: {k: v for k, v in d.items() if k.endswith("@bunaten")} for l, d in hard.items()}
    with open(os.path.join(ext, "content", "words.js"), "w", encoding="utf-8") as f:
        f.write("// Generated by tools/build_extension.py. Do not edit.\n")
        f.write("globalThis.__BUNATEN_WORDS__ = ")
        json.dump({l: w for l, w in words.items() if w}, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")

    # Fonts, cut to the text this build serves (community table where there is one).
    served = {l: community[l][0] if l in community else live.get(l, {}) for l in LANGS}
    fonts = None
    if not a.no_fonts:
        # Only languages this build brings translations for get fonts.
        fonts = build_fonts.build(a.fonts, os.path.join(ext, "fonts"), os.path.join(a.out, ".fontcache"),
                                  build_fonts.needed_chars(served, keys, hard), set(community) | set(hard))
    # Read by content/bridge.js (isolated world, not visible to the page): fonts, community languages.
    with open(os.path.join(ext, "content", "fonts.js"), "w", encoding="utf-8") as f:
        f.write("// Generated by tools/build_extension.py. Do not edit.\n")
        f.write("globalThis.__TB_FONTS__ = ")
        json.dump({"faces": fonts["faces"], "stacks": fonts["stacks"], "serif": fonts.get("serif")} if fonts else None, f,
                  ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
        # the languages with a community table, for the Safari copy (see PAGE_TABLES in
        # content/hardcoded.js): build-info.json is not readable from a content script
        f.write(f"globalThis.__TB_COMMUNITY__ = {json.dumps(sorted(community))};\n")

    community_rules = []
    for n, (l, (t, _)) in enumerate(sorted(community.items()), start=1):
        dump(os.path.join(ext, "tables", "community", f"{l}.json"), t)
        community_rules.append(rule(n, l, f"/tables/community/{l}.json"))
    dump(os.path.join(ext, "rules", "community.json"), community_rules)
    dump(os.path.join(ext, "build-info.json"), {
        "version": manifest["version"],
        "community": sorted(community),
        "hardcoded": sorted(hard),
        "fonts": {k: v["family"] for k, v in fonts["faces"].items()} if fonts else {},
        "community_sha256": {l: h for l, (_, h) in sorted(community.items())},
    })

    # One build per browser, each with only its own manifest keys (a key meant for the other
    # browser is a warning on its extensions page).
    ext_ff = os.path.join(a.out, "extension-firefox")
    if os.path.exists(ext_ff):
        shutil.rmtree(ext_ff)
    shutil.copytree(ext, ext_ff, ignore=shutil.ignore_patterns("_metadata"))
    bg = manifest.get("background", {})
    chrome = {k: v for k, v in manifest.items() if k != "browser_specific_settings"}
    firefox = {k: v for k, v in manifest.items() if k != "minimum_chrome_version"}
    if "theme_icons" in chrome.get("action", {}):  # Firefox's light/dark toolbar icons
        chrome["action"] = {k: v for k, v in chrome["action"].items() if k != "theme_icons"}
    # Chrome's offscreen page for the same (theme.html, see background.js)
    firefox["permissions"] = [p for p in manifest.get("permissions", []) if p != "offscreen"]
    for f in ("theme.html", "theme.js"):
        os.remove(os.path.join(ext_ff, f))
    if bg:
        worker = bg.get("service_worker") or (bg.get("scripts") or [None])[0]
        chrome["background"] = {"service_worker": worker}
        firefox["background"] = {"scripts": bg.get("scripts") or [worker]}
    for d, m in ((ext, chrome), (ext_ff, firefox)):
        with open(os.path.join(d, "manifest.json"), "w", encoding="utf-8") as f:
            json.dump(m, f, ensure_ascii=False, indent=2)
            f.write("\n")

    os.makedirs(a.out, exist_ok=True)
    zips = []
    for d, name in ((ext, f"Bunaten-Chromium-{manifest['version']}.zip"), (ext_ff, f"Bunaten-Gecko-{manifest['version']}.zip")):
        zpath = os.path.join(a.out, name)
        with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
            for root, dirs, files in os.walk(d):
                dirs[:] = [x for x in dirs if x != "_metadata"]  # written by Chrome when loaded unpacked
                for f in sorted(files):
                    full = os.path.join(root, f)
                    z.write(full, os.path.relpath(full, d))
        zips.append(zpath)
    print(f"community translations: {', '.join(sorted(community)) or 'none'}")
    print(f"hardcoded-text translations: {', '.join(f'{l} ({len(d)})' for l, d in sorted(hard.items())) or 'none'}")
    print(f"unpacked: {ext} (Chrome, Edge), {ext_ff} (Firefox)\nzip:      {zips[0]}\n          {zips[1]}")


if __name__ == "__main__":
    main()
