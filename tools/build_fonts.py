#!/usr/bin/env python3
"""Cut the Noto source fonts in fonts/ down to what the extension needs.

The extension's sans and serif are Noto Sans CJK and Noto Serif CJK (Latin included), with
Noto Sans as a last fallback for the letters they lack.

The sources are variable fonts covering whole scripts (2-17 MB each). The game
only uses two weights, normal (400) and bold (700), and a few hundred
characters per language, so each font is:
  - limited to weights 400-700 (and normal width),
  - cut to the characters it has to draw (see FONTS below),
  - written as WOFF2.
Results are cached in <out>/.fontcache by source hash + characters, so a
rebuild with unchanged text takes no time.

Called by build_extension.py; can also be run alone to see sizes:
  python3 tools/build_fonts.py
Needs: pip install fonttools brotli
"""
import hashlib
import io
import json
import os
import re
import shutil
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_tables import LANGS  # noqa: E402

# Latin, Vietnamese, Cyrillic, Greek and common punctuation: kept whole, so new
# translations in these scripts never hit a missing character.
SCRIPT_RANGES = [(0x20, 0x24F), (0x300, 0x36F), (0x370, 0x3FF), (0x400, 0x52F), (0x1E00, 0x1EFF),
                 (0x2000, 0x206F), (0x20A0, 0x20CF), (0x2100, 0x215F)]
# Kana, CJK punctuation and full-width forms: kept whole in the Japanese font.
KANA_RANGES = [(0x3000, 0x303F), (0x3041, 0x3096), (0x30A1, 0x30FA), (0xFF01, 0xFF5E)]
ASCII = [(0x20, 0x7E)]

FONTS = {
    # id: (family name used by the extension, source file, axes to keep[, font whose characters
    # are left out]). The family names say what each one is for; the sources are the Noto CJK
    # fonts (Noto Sans JP = Noto Sans CJK JP, Noto Serif JP = Noto Serif CJK JP), Latin included.
    "latin": ("TB Noto Sans", "NotoSansJP-VariableFont_wght.ttf", {"wght": (400, 700)}),
    "ja": ("TB Noto Sans JP", "NotoSansJP-VariableFont_wght.ttf", {"wght": (400, 700)}),
    "zh": ("TB Noto Sans SC", "NotoSansSC-VariableFont_wght.ttf", {"wght": (400, 700)}),
    "ko": ("TB Noto Sans KR", "NotoSansKR-VariableFont_wght.ttf", {"wght": (400, 700)}),
    # The Noto CJK fonts have about half the Latin-script letters of Noto Sans (most of
    # Vietnamese, rarer Latin, Greek and Cyrillic letters are missing): Noto Sans comes last in
    # every stack, cut to just the characters the CJK font lacks, so a translation never falls
    # back to a system font.
    "latinfb": ("TB Noto Sans Latin", "NotoSans-VariableFont_wdthwght.ttf", {"wdth": 100, "wght": (400, 700)}, "latin"),
    # Not part of a stack: headers, voiced calls, plates, round name and the win result's yaku
    # (see content/hardcoded.js), for every language with fonts.
    "serif": ("TB Noto Serif", "NotoSerifJP-VariableFont_wght.ttf", {"wght": (400, 700)}),
    # Noto Serif after it, cut to the letters Noto Serif CJK lacks (most of Vietnamese, rarer
    # Latin, Greek, Cyrillic), so serif text never falls back to sans or a system font.
    "seriffb": ("TB Noto Serif Latin", "NotoSerif-VariableFont_wdthwght.ttf", {"wdth": 100, "wght": (400, 700)}, "serif"),
}
# Font order for each game language. Japanese players get no font change, and
# only languages the extension brings translations for get fonts at all.
# Any Japanese still on screen (text not translated yet) is drawn by Noto Sans JP.
STACKS = {
    "zh": ["latin", "zh", "ja", "latinfb"],
    "ko": ["latin", "ko", "ja", "latinfb"],
    "default": ["latin", "ja", "latinfb"],
}
LICENSE = "OFL.txt"


def _flat(v):
    return v if isinstance(v, str) else "".join(v)


def _chars(*texts):
    s = set()
    for t in texts:
        s |= set(re.sub(r"<[^>]*>", "", t))
    return {c for c in s if not c.isspace() or c == " "}


def _ranges(ranges):
    return {chr(c) for a, b in ranges for c in range(a, b + 1)}


def needed_chars(tables, hardcoded_keys, hardcoded):
    """Characters each font must draw.

    tables: {lang: table as the extension serves it (community or Tenhou's)}
    hardcoded_keys: every hardcoded text unit (Japanese originals)
    hardcoded: {lang: {key: translation}}
    """
    def text_of(lang):
        t = tables.get(lang, {})
        return [_flat(v) for v in t.values()] + list(hardcoded.get(lang, {}).values())

    cjk = re.compile(r"[　-ヿ㐀-鿿豈-﫿＀-￯]")
    other_cjk = set()
    for l in LANGS:
        if l not in ("zh", "ko"):
            other_cjk |= {c for c in _chars(*text_of(l)) if cjk.match(c)}
    return {
        "latin": _ranges(SCRIPT_RANGES),
        "latinfb": _ranges(SCRIPT_RANGES),  # less what "latin" has (see build)
        "serif": _ranges(SCRIPT_RANGES),
        "seriffb": _ranges(SCRIPT_RANGES),  # less what "serif" has (see build)
        "ja": _chars(*text_of("ja"), *hardcoded_keys) | other_cjk | _ranges(KANA_RANGES) | _ranges(ASCII),
        "zh": _chars(*text_of("zh")) | _ranges(ASCII),
        "ko": _chars(*text_of("ko")) | _ranges(ASCII),
    }


def _sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def _cut(src, chars, axes):
    from fontTools import subset
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer

    def reload(font):
        b = io.BytesIO()
        font.save(b)
        b.seek(0)
        return TTFont(b)

    font = TTFont(src)
    o = subset.Options()
    o.layout_features = ["*"]
    o.name_IDs = ["*"]          # keeps the copyright and licence records
    o.notdef_outline = True
    s = subset.Subsetter(o)
    s.populate(text="".join(sorted(chars)))
    s.subset(font)              # cut first: much faster than limiting weights on the full font
    font = reload(instancer.instantiateVariableFont(reload(font), axes))
    font.flavor = "woff2"
    b = io.BytesIO()
    font.save(b)
    return b.getvalue()


def stack_ids(lang):
    return STACKS.get(lang, STACKS["default"])


def build(fonts_dir, out_dir, cache_dir, chars, langs):
    """Write the cut-down fonts that `langs` (game language codes) need to out_dir.
    Returns the build-info entry, or None when there is nothing to bundle."""
    langs = sorted(l for l in langs if l != "ja")
    wanted = {fid for l in langs for fid in stack_ids(l)}
    if wanted:
        wanted |= {"serif", "seriffb"}
    if not wanted or not any(os.path.exists(os.path.join(fonts_dir, FONTS[f][1])) for f in wanted):
        return None
    try:
        import fontTools  # noqa: F401
        import brotli  # noqa: F401
    except ImportError:
        sys.exit("error: building the fonts needs fontTools and brotli: pip install fonttools brotli "
                 "(or pass --no-fonts)")
    os.makedirs(out_dir, exist_ok=True)
    os.makedirs(cache_dir, exist_ok=True)
    files, sizes = {}, {}
    for fid, (family, src_name, axes, *less) in FONTS.items():
        if fid not in wanted:
            continue
        src = os.path.join(fonts_dir, src_name)
        if not os.path.exists(src):
            print(f"warning: {src} missing; {family} not bundled", file=sys.stderr)
            continue
        if less:  # a fallback: only what the font before it lacks
            from fontTools.ttLib import TTFont
            have = set(TTFont(os.path.join(fonts_dir, FONTS[less[0]][1]), lazy=True)["cmap"].getBestCmap())
            chars = dict(chars, **{fid: {c for c in chars[fid] if ord(c) not in have}})
        key = hashlib.sha256(json.dumps([_sha(src), sorted(chars[fid]), sorted(axes.items())],
                                        ensure_ascii=False).encode()).hexdigest()[:24]
        cached = os.path.join(cache_dir, f"{fid}-{key}.woff2")
        if not os.path.exists(cached):
            print(f"fonts: cutting {src_name} to {len(chars[fid])} characters...", flush=True)
            with open(cached, "wb") as f:
                f.write(_cut(src, chars[fid], axes))
        name = f"{fid}.woff2"
        shutil.copyfile(cached, os.path.join(out_dir, name))
        files[fid] = {"family": family, "file": f"fonts/{name}"}
        sizes[fid] = os.path.getsize(cached)
    lic = os.path.join(fonts_dir, LICENSE)
    if os.path.exists(lic):
        shutil.copyfile(lic, os.path.join(out_dir, LICENSE))
    else:
        print(f"warning: {lic} missing; the font licence must ship with the fonts", file=sys.stderr)
    stacks = {l: [files[f]["family"] for f in stack_ids(l) if f in files] for l in langs}
    print("fonts: " + ", ".join(f"{fid} {sizes[fid] // 1024} KB" for fid in files)
          + f" (total {sum(sizes.values()) // 1024} KB)")
    # the serif and its fallback, in order
    serif = [files[f]["family"] for f in ("serif", "seriffb") if f in files]
    return {"faces": files, "stacks": stacks, "serif": serif, "bytes": sum(sizes.values())}


if __name__ == "__main__":
    # Stand-alone: show what the fonts would weigh with the live tables.
    repo = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    tables = {l: json.load(open(os.path.join(repo, "data", "raw", f"{l}.json"), encoding="utf-8")) for l in LANGS}
    keys = json.load(open(os.path.join(repo, "output", "hardcoded_keys.json"), encoding="utf-8"))
    out = os.path.join(repo, "dist", "fonts-preview")
    build(os.path.join(repo, "fonts"), out, os.path.join(repo, "dist", ".fontcache"), needed_chars(tables, keys, {}),
          [l for l in LANGS if l != "ja"])
    print(f"written to {out}")
