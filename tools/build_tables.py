#!/usr/bin/env python3
"""Build translator-facing tables from what extract_browser.js captured.

Input  (data/raw/):  <lang>.json string tables, client3_*.js and client4_*.js
Output (output/):
  master.csv                 every string in all 11 languages, side by side
  translate/<lang>.csv       one sheet per target language for translators
  issues.csv                 machine-detected problems per language
  hardcoded_strings.csv      Japanese text built into the game scripts
                             (cannot be translated through the tables)
  coverage.md                summary per language
  hardcoded_keys.json        every h: key, for the browser extension
  tenhou_translations.xlsx   all of the above as one workbook

Array-valued entries are split into one row per item, keyed "15[0]", "15[1]"...
tools/csv_to_json.py reassembles them.

For a language with a community table in translations/<lang>.json, the
"current" column and the statuses come from that table instead of Tenhou's.

Rows keyed "h:<text>" are text hardcoded in the game scripts (yaku, ranks, rule
labels...). The game cannot load translations for these; the browser extension
replaces them on the page. Their translations live in
translations/<lang>.hardcoded.json.

Usage: python3 tools/build_tables.py [data_dir] [output_dir] [translations_dir]
"""
import csv
import glob
import json
import os
import re
import sys

LANGS = ["ja", "en", "zh", "ko", "ru", "fr", "it", "es", "vi", "pt", "de"]
TARGETS = LANGS[1:]
LANG_NAMES = {
    "ja": "Japanese", "en": "English", "zh": "Chinese", "ko": "Korean",
    "ru": "Russian", "fr": "French", "it": "Italian", "es": "Spanish",
    "vi": "Vietnamese", "pt": "Portuguese", "de": "German",
}

# UI area for each ID range, worked out from the Japanese text and from where
# the IDs are used in the client scripts.
AREAS = [
    (0, 0, "Settings: audio"),
    (10, 51, "Settings dialog"),
    (150, 169, "In-game buttons and toggles"),
    (180, 190, "Call (naki) labels"),
    (200, 205, "Game logs (牌譜)"),
    (210, 213, "Spectating (観戦)"),
    (214, 226, "Lobby: tables and entry requirements"),
    (230, 232, "Help tips"),
    (240, 241, "Stats"),
    (250, 278, "Tournaments and events"),
    (280, 291, "Lobby menus, stats and tools"),
    (300, 301, "Lobby: room / tournament labels"),
    (310, 331, "Login and player ID"),
    (340, 351, "Lobby selection"),
    (360, 365, "Promotion certificate, shop, furiten, reconnect"),
    (1000, 1099, "Server messages: login, registration, reports"),
    (1100, 1199, "Server messages: queueing restrictions"),
    (1200, 1299, "Server messages: training"),
    (2000, 2999, "Game log loading"),
]

CJK = re.compile(r"[぀-ヿ㐀-鿿豈-﫿ｦ-ﾟ]")
KANA = re.compile(r"[぀-ヿｦ-ﾟ]")
PLACEHOLDER = re.compile(r"\$[A-Z_]+|#{2,}")
TAG = re.compile(r"<\s*(/?)\s*([a-zA-Z]+)[^>]*?(/?)>")
VOID_TAGS = {"br", "hr", "input", "img"}

# IDs the game builds its stats tables from (lobby panes "Monthly/Total stats").
# It pastes them into a small template and then rewrites the whole HTML: every
# "," becomes a new cell, every "|" a new row, ">(" opens and ")<" closes a
# nested table. One of these characters in a translation breaks the table, and
# can crash the lobby before the game selector is drawn ("Saldo (P)" did).
# Stored as character references, the game's rewrite skips them and the browser
# still shows the character. Only these IDs are escaped: the game inserts them
# as HTML, so a reference displays as the character.
TEMPLATE_IDS = {"280", "282", "283", "284", "285"}
TEMPLATE_CHARS = {",": "&#44;", "|": "&#124;", "(": "&#40;", ")": "&#41;"}
_TEMPLATE_REFS = {v: k for k, v in TEMPLATE_CHARS.items()}


def _map_template(table, fn):
    changed = []
    for id_ in sorted(TEMPLATE_IDS & set(table), key=int):
        v = table[id_]
        items = v if isinstance(v, list) else [v]
        new = [fn(x) if isinstance(x, str) else x for x in items]
        if new != items:
            changed.append(id_)
            table[id_] = new if isinstance(v, list) else new[0]
    return changed


def escape_template(table):
    """Escape , | ( ) in TEMPLATE_IDS in place, for the game. Returns the IDs changed."""
    return _map_template(table, lambda s: "".join(TEMPLATE_CHARS.get(c, c) for c in s))


def unescape_template(table):
    """Undo escape_template in place, for people to read and edit."""
    return _map_template(table, lambda s: re.sub("|".join(map(re.escape, _TEMPLATE_REFS)),
                                                 lambda m: _TEMPLATE_REFS[m.group(0)], s))


def area_of(id_):
    n = int(id_)
    for lo, hi, name in AREAS:
        if lo <= n <= hi:
            return name
    return "Other"


def key_sort(k):
    m = re.fullmatch(r"(\d+)(?:\[(\d+)\])?", k)
    return (int(m.group(1)), int(m.group(2) or -1))


def flatten(table):
    """{"15": ["a","b"]} -> {"15[0]": "a", "15[1]": "b"}; also returns lengths."""
    flat, lengths = {}, {}
    for id_, v in table.items():
        if isinstance(v, list):
            lengths[id_] = len(v)
            for i, s in enumerate(v):
                flat[f"{id_}[{i}]"] = s
        else:
            flat[id_] = v
    return flat, lengths


def html_problems(s):
    """Unbalanced HTML tags, e.g. '<span>…<span>' where '</span>' was meant."""
    stack, problems = [], []
    for close, name, selfclose in TAG.findall(s):
        name = name.lower()
        if name in VOID_TAGS or selfclose:
            continue
        if not close:
            stack.append(name)
        elif stack and stack[-1] == name:
            stack.pop()
        else:
            problems.append(f"unexpected </{name}>")
    problems += [f"unclosed <{n}>" for n in stack]
    return problems


def tag_names(s):
    return sorted(n.lower() for _, n, _ in TAG.findall(s))


# ---------------------------------------------------------------- code refs

def analyse_client(path, table_ids):
    """Map string ID -> how the client script references it."""
    src = open(path, encoding="utf-8").read()
    refs = {}
    # Enum of string IDs: `var F,H=F||(F={});H.mj=0;H.rj=10;...`. Scripts have
    # several such enums; take the one whose values best match the table IDs.
    best = None
    for m in re.finditer(r"var ([\w$]+),([\w$]+)=\1\|\|\(\1=\{\}\);", src):
        outer, inner = m.group(1), m.group(2)
        defs = re.findall(r"(?<![\w$])" + re.escape(inner) + r"\.([\w$]+)=(\d+)[;,]", src[m.end():m.end() + 8000])
        score = len({i for _, i in defs} & table_ids)
        if defs and (best is None or score > best[0]):
            best = (score, outer, defs)
    if best and best[0] >= len(table_ids) // 2:
        _, outer, defs = best
        for sym, id_ in defs:
            n = len(re.findall(r"(?<![\w$])" + re.escape(outer) + r"\." + re.escape(sym) + r"(?![\w$])", src))
            refs[id_] = {"symbol": sym, "count": n}
    # Lookup function: the one that builds "[str:"+lang+id+"]"
    lk = None
    fm = re.search(r"function ([\w$]+)\(([\w$]+)\)\{[^{}]*\"\[str:\"", src)
    if fm:
        member = re.search(r"\.([\w$]+)=" + re.escape(fm.group(1)) + r"[;,}]", src[fm.end():fm.end() + 3000])
        if member:
            alias = re.search(r"var ([\w$]+)=[\w$]+\." + re.escape(member.group(1)) + r"[;,]", src)
            if alias:
                lk = alias.group(1)
    if lk:
        for id_ in re.findall(r"(?<![\w$.])" + re.escape(lk) + r"\((\d+)\)", src):
            refs.setdefault(id_, {"symbol": "", "count": 0})["count"] += 1
        # Server messages arrive as numeric codes and are looked up dynamically
        # (`I(n)` inside the server-message handler).
        dynamic = bool(re.search(r"case 10\d\d:.{0,400}?(?<![\w$.])" + re.escape(lk) + r"\([a-z]\)", src, re.S))
    else:
        dynamic = False
    return refs, dynamic, src


def usage(refs, dynamic, id_):
    r = refs.get(id_)
    if r and r["count"]:
        return "yes"
    if dynamic and int(id_) >= 1000:
        return "yes (server message code)"
    return "no"


# ---------------------------------------------------------------- hardcoded

STR_LIT = re.compile(r'"((?:[^"\\\n]|\\.)*)"|\'((?:[^\'\\\n]|\\.)*)\'')


def hardcoded_literals(src):
    out = {}
    for m in STR_LIT.finditer(src):
        s = m.group(1) if m.group(1) is not None else m.group(2)
        if not CJK.search(s):
            continue
        e = out.setdefault(s, {"count": 0, "context": ""})
        e["count"] += 1
        if not e["context"]:
            a, b = max(0, m.start() - 90), min(len(src), m.end() + 60)
            e["context"] = src[a:b].replace("\n", " ")
    return out


# Hardcoded English text the player can see (most uppercase literals in the
# scripts are protocol tags such as HELO or AGARI, so this list is curated).
VISIBLE_ASCII = [
    "OK", "CANCEL", "CLOSE", "AGREE", "LOGIN", "LOGOUT", "NEXT", "NEW!", "Loading ...",
    "CONNECTION CLOSED", "DOWNLOAD ERROR", "SELECT GAME", "SELECT PRODUCT", "Caution",
    "Custom URL", "Analyzer URL:", "Voice:", "Email:", "Password:", "Tools", "Player",
    "Round", "Step", "FullScreen on/off", "Analyze/AI", "OpenURL", "showPlayerInfo",
    "L-click/→/wheel-down ... next", "R-click/←/wheel-up ... prev",  # /4/ replay help (?)
    "CHAT:",  # the label of the chat input (private and tournament lobbies)
]

# Text the scripts build at run time rather than write as one literal: the replay
# viewer anonymises players as "ABCD".substr(i, 1) + "さん". As keys of their own
# they can be translated whole ("Jugador B"), letter where the language wants it.
COMPOSED_LABELS = ["Aさん", "Bさん", "Cさん", "Dさん"]

# Context keys: the same text in one specific place, translated on its own there
# (see CONTEXTS in extension/content/hardcoded.js). Empty = use the plain key.
CONTEXT_KEYS = {
    "OK@login": "login screen start button (falls back to OK)",
    "LOGOUT@t3": "/3/ lobby logout button, narrow (falls back to LOGOUT)",
    "新人@plate": "/3/ table: unranked on a player's plate, short (falls back to 新人)",
    "···@chat": "private and tournament lobbies, chat pane: the button that opens the chat input (the game shows ···)",
}

# Whole-name keys: the text is translated this way only when it is the whole name
# (a run of Japanese on its own), never as the start of a longer one. The classic
# tables (no open tanyao, no red fives) are named by leaving 喰 and 赤 out, so
# 四般東 must not catch the start of 四般東喰赤.
WHOLE = "@whole"
WHOLE_KEYS = {k + WHOLE: "rule name of a classic table: no Kuitan, no Aka (shown with the 喰断ナシ switch)"
              for k in ("四般東", "四般南", "四上東", "四上南", "四特東", "四特南", "四鳳東", "四鳳南")}

# Label keys: names the extension puts next to controls the game labels with one
# letter (content/hardcoded.js: SETTING_LABELS). Falls back to the English note.
LABEL_KEYS = {
    "H@mesa": "T4 settings, table: hue of the background (H)",
    "S@mesa": "T4 settings, table: saturation of the background (S)",
    "V@mesa": "T4 settings, table: brightness of the background (V)",
    "A@mesa": "T4 settings, table: vignette, shade at the edges (A)",
    "B@mesa": "T4 settings, table: shade over the whole table (B)",
    "R@fichas": "T4 settings, tiles: red of the tile backs (R)",
    "G@fichas": "T4 settings, tiles: green of the tile backs (G)",
    "B@fichas": "T4 settings, tiles: blue of the tile backs (B)",
}

# BunATen's own words, which the extension shows itself: the popup ("popup") and the in-game
# Extras menu ("extras"). Keys of their own, "<English>@bunaten", translated like the hardcoded
# text (translations/<lang>.hardcoded.json); a key with no translation shows its English.
BUNATEN = "@bunaten"
BUNATEN_KEYS = {k + BUNATEN: v for k, v in {
    "Enable": ("popup", "popup: the choice that turns BunATen on"),
    "Disable": ("popup", "popup: the choice that turns BunATen off (Tenhou as it is)"),
    "Translated yaku names": ("popup", "popup: option under Enable, the language's own yaku names instead of romaji"),
    "Tiles": ("popup", "popup: heading of the tile options"),
    "Faces": ("popup", "popup, Tiles: the tile faces selector"),
    "Backs": ("popup", "popup, Tiles: the tile backs selector"),
    "Stock": ("popup", "popup, Tiles: Faces and Backs choice, Tenhou's own tiles"),
    "Lighten tiles": ("popup", "popup, Tiles: option, lighter tile faces"),
    "Numbers on tiles": ("popup", "popup, Tiles: option, a number or wind letter in each tile's corner"),
    "In-game extras": ("popup", "popup: option that shows the Extras button in games"),
    "Debug recorder": ("popup", "popup: option that records untranslated text for bug reports"),
    "Export": ("popup", "popup, Debug recorder: button that saves the report"),
    "Clear": ("popup", "popup, Debug recorder: button that empties the report"),
    "Click again to clear": ("popup", "popup, Debug recorder: the Clear button after one click"),
    "Cleared": ("popup", "popup, Debug recorder: the Clear button once done"),
    "Extras": ("extras", "in game, top right: the button that opens BunATen's menu"),
    "Game history": ("extras", "in game, Extras menu: option, the hands played so far down the right side"),
    "Hide names": ("extras", "in game, Extras menu: option, the other players shown by their seat"),
}.items()}

HTML_TAG = re.compile(r"<[^>]*>")


def _atom_kind(before, after, piece):
    if re.search(r"alert\(\s*$", before) or "alert(" in before[-12:]:
        return "message"
    return "label"


def hardcoded_atoms(src):
    """Split the Japanese literals of a client script into display units.

    The game shows text as separate pieces: lists joined with ';' or spaces are
    split at run time, some strings are per-character lookup tables
    ("東南西北".substr(i,1)), and many literals are HTML fragments. Returns
    {atom: {"count": n, "kind": ..., "literal": source literal}}.
    """
    atoms = {}

    def add(a, kind, lit):
        a = re.sub(r"^\d+>", "", a.strip().strip("　"))
        if "|" in a:
            # Table templates such as the 4K lobby grid: "|喰断ナシ+|喰アリ赤+|三喰赤+"
            # ('|' = new row, ',' and '+' = new cell). Each cell is shown on its own.
            for cell in re.split(r"[|,+]", a):
                add(cell, kind, lit)
            return
        if not a or not CJK.search(a) or len(a) > 120:
            return
        e = atoms.setdefault(a, {"count": 0, "kind": kind, "literal": lit})
        e["count"] += 1

    for m in STR_LIT.finditer(src):
        lit = m.group(1) if m.group(1) is not None else m.group(2)
        if not CJK.search(lit):
            continue
        lit = lit.replace("\\n", "\n").replace("\\'", "'").replace('\\"', '"')
        before, after = src[max(0, m.start() - 20):m.start()], src[m.end():m.end() + 30]
        sp = re.match(r"\s*\.split\(\"(.+?)\"\)", after)
        if sp:
            for a in lit.split(sp.group(1)):
                add(a, "list", lit)
            continue
        if (re.match(r"\s*\.(substr|charAt)\(", after) or (len(lit) >= 20 and not KANA.search(lit))) \
                and not re.search(r"\s|<", lit):
            for ch in lit:
                add(ch, "character", lit)
            continue
        kind = _atom_kind(before, after, lit)
        # A literal can start or end inside a tag: "'>４人打 東風戦</div><div class=A id='#x-"
        text = re.sub(r"^[^<>]*?['\"]?>", "", lit) if re.match(r"^[^<]*?['\"]>", lit) else lit
        for piece in HTML_TAG.split(text):
            piece = piece.split("<")[0]
            for line in piece.split("\n"):
                add(line, kind, lit)
                # whole label and its space-separated words, e.g. "４人打 東風戦"
                if kind == "label" and " " in line.strip():
                    for w in line.split():
                        add(w, kind, lit)
    return atoms


# ---------------------------------------------------------------- main

def main():
    data = sys.argv[1] if len(sys.argv) > 1 else "data"
    out = sys.argv[2] if len(sys.argv) > 2 else "output"
    tr_dir = sys.argv[3] if len(sys.argv) > 3 else "translations"
    raw = os.path.join(data, "raw")
    os.makedirs(os.path.join(out, "translate"), exist_ok=True)

    tables = {}
    for l in LANGS:
        with open(os.path.join(raw, f"{l}.json"), encoding="utf-8") as f:
            tables[l] = json.load(f)
    # Where the community has a table, the sheets show it: it is what the
    # extension serves, and what the next round of translation starts from.
    community = set()
    for l in TARGETS:
        p = os.path.join(tr_dir, f"{l}.json")
        if os.path.exists(p):
            with open(p, encoding="utf-8") as f:
                tables[l] = json.load(f)
            community.add(l)
    # Translators see and type the plain characters; csv_to_json.py escapes them.
    for l in LANGS:
        unescape_template(tables[l])
    flat, lengths = {}, {}
    for l in LANGS:
        flat[l], lengths[l] = flatten(tables[l])

    clients = {}
    for tag in ("client3", "client4"):
        files = sorted(glob.glob(os.path.join(raw, f"{tag}_*.js")))
        if files:
            clients[tag] = (os.path.basename(files[-1]),) + analyse_client(files[-1], set(tables["ja"]))

    ja_ids = sorted(tables["ja"], key=int)
    all_ids = sorted(set().union(*[set(t) for t in tables.values()]), key=int)
    # Keys: every array item any language has (ja defines the expected shape).
    keys = sorted(set().union(*[set(f) for f in flat.values()]), key=key_sort)

    def id_of(k):
        return k.split("[")[0]

    def displayed(l, k):
        """What the game shows for this key: lang -> en -> ja fallback, per ID."""
        id_ = id_of(k)
        for src in (l, "en", "ja"):
            if tables[src].get(id_):
                if "[" in k:
                    return flat[src].get(k, ""), src
                return tables[src][id_], src
        return f"[str:{l}{id_}]", "none"

    # ------------------------------------------------ issues and statuses
    issues = []
    status = {l: {} for l in TARGETS}

    for l in TARGETS:
        for id_ in all_ids:
            if id_ not in tables[l]:
                fb = displayed(l, id_)[1]
                issues.append((l, id_, "missing", f"not in the {LANG_NAMES[l]} table; the game shows the {LANG_NAMES.get(fb, fb)} text instead"))
            elif id_ in lengths["ja"] and lengths[l].get(id_) != lengths["ja"][id_]:
                got = lengths[l].get(id_, "a single string")
                issues.append((l, id_, "array_length", f"Japanese has {lengths['ja'][id_]} items, {LANG_NAMES[l]} has {got}"))
        for k in keys:
            id_ = id_of(k)
            ja, en = flat["ja"].get(k), flat["en"].get(k)
            if id_ not in tables[l]:
                status[l][k] = "missing"
                continue
            if k not in flat[l]:
                status[l][k] = "missing"
                continue
            v = flat[l][k]
            st = "translated"
            if v == "" and ja:
                st = "empty"
            elif l != "zh" and CJK.search(v) and ja is not None and v == ja:
                st = "same_as_ja"
            elif l == "zh" and KANA.search(v):
                st = "same_as_ja" if v == ja else "contains_kana"
            elif l not in ("zh", "en") and CJK.search(v):
                st = "contains_japanese"
            elif l == "en" and CJK.search(v):
                st = "contains_japanese"
            elif l != "en" and en is not None and v == en and re.search(r"[A-Za-z]{2}", v):
                st = "same_as_en"
            status[l][k] = st
            if st in ("same_as_ja", "contains_japanese", "contains_kana", "empty"):
                issues.append((l, k, st, f"value: {v[:80]}"))
            for p in html_problems(v):
                issues.append((l, k, "broken_html", p))
            if ja is not None:
                want, got = sorted(PLACEHOLDER.findall(ja)), sorted(PLACEHOLDER.findall(v))
                if want != got:
                    issues.append((l, k, "placeholder", f"Japanese has {want}, {LANG_NAMES[l]} has {got}"))
            if en is not None and l != "en" and "<a" in en and "<a" not in v:
                issues.append((l, k, "lost_link", "English has a link (<a href>) that this text dropped"))
    # Japanese-only IDs: missing from every target.
    for id_ in ja_ids:
        if all(id_ not in tables[l] for l in TARGETS):
            issues.append(("all", id_, "japanese_only", "only the Japanese table has this ID; every language shows Japanese"))
    # Source-side checks on ja itself.
    for k, v in flat["ja"].items():
        for p in html_problems(v):
            issues.append(("ja", k, "broken_html", p))

    # ------------------------------------------------ notes for translators
    def notes(k):
        n = []
        id_ = id_of(k)
        if "[" in k:
            i = int(k.split("[")[1][:-1])
            n.append(f"item {i + 1} of {lengths['ja'].get(id_, '?')} in a list")
        ja = flat["ja"].get(k, "")
        ph = sorted(set(PLACEHOLDER.findall(ja)))
        if ph:
            n.append("keep placeholders " + " ".join(ph))
        tags = sorted(set(tag_names(flat["en"].get(k, "") or ja)))
        if tags:
            n.append("contains HTML: " + ",".join(f"<{t}>" for t in tags))
        if id_ in TEMPLATE_IDS:
            n.append("stats table: , | ( ) are fine here, they are escaped for the game automatically")
        return "; ".join(n)

    def use_cols(id_):
        return [usage(clients[c][1], clients[c][2], id_) if c in clients else "" for c in ("client3", "client4")]

    use_headers = [f"used_in_/3/ ({clients['client3'][0]})" if "client3" in clients else "used_in_/3/",
                   f"used_in_/4/ ({clients['client4'][0]})" if "client4" in clients else "used_in_/4/"]

    # ------------------------------------------------ hardcoded text (h: keys)
    atoms = {}
    for c in ("client3", "client4"):
        if c in clients:
            for a, e in hardcoded_atoms(clients[c][3]).items():
                d = atoms.setdefault(a, dict(e, client3=0, client4=0))
                d[c] = e["count"]
    for a in VISIBLE_ASCII:
        d = atoms.setdefault(a, {"kind": "english", "literal": a, "client3": 0, "client4": 0})
        for c in ("client3", "client4"):
            if c in clients and re.search(r"[\"'>]" + re.escape(a) + r"[\"'<]", clients[c][3]):
                d[c] = 1
    for a, note in CONTEXT_KEYS.items():
        atoms.setdefault(a, {"kind": "label", "literal": note, "client3": 1, "client4": 1})
    for a, note in LABEL_KEYS.items():
        atoms.setdefault(a, {"kind": "label", "literal": note, "client3": 0, "client4": 1})
    for a, note in WHOLE_KEYS.items():
        atoms.setdefault(a, {"kind": "label", "literal": note, "client3": 1, "client4": 1})
    for a, (kind, note) in BUNATEN_KEYS.items():
        atoms.setdefault(a, {"kind": kind, "literal": note, "client3": 1, "client4": 1})
    for a in COMPOSED_LABELS:
        d = atoms.setdefault(a, {"kind": "label", "literal": '"ABCD".substr(i,1)+"さん" (anonymised player name)',
                                 "client3": 0, "client4": 0})
        for c in ("client3", "client4"):
            if c in clients and '"ABCD".substr(' in clients[c][3]:
                d[c] = 1
    hard = {}  # lang -> {atom: text}
    for l in LANGS:
        p = os.path.join(tr_dir, f"{l}.hardcoded.json")
        hard[l] = json.load(open(p, encoding="utf-8")) if os.path.exists(p) else {}
    ja_value_key = {}
    for k, v in flat["ja"].items():
        ja_value_key.setdefault(v, k)

    def hard_area(a):
        e = atoms[a]
        lit = e["literal"]
        if e["kind"] == "list":
            if "立直" in lit or "ドラ" in lit:
                return "Hardcoded: yaku and dora"
            if "段" in lit or "級" in lit:
                return "Hardcoded: ranks"
            if "滿貫" in lit:
                return "Hardcoded: hand values"
            return "Hardcoded: lists"
        return {"character": "Hardcoded: single characters", "message": "Hardcoded: alert messages",
                "english": "Hardcoded: English labels", "popup": "BunATen: popup",
                "extras": "BunATen: in-game Extras"}.get(e["kind"], "Hardcoded: labels")

    def hard_notes(a, l=None):
        n = []
        if atoms[a]["kind"] == "character":
            n.append("single character used inside composed labels (e.g. 四鳳南喰赤); keep it short")
        elif len(a) == 1:
            n.append("short label, may be drawn next to a number (東 + 2 + 局); a trailing space is kept")
        if a in ja_value_key:
            k = ja_value_key[a]
            sugg = flat[l].get(k) if l and id_of(k) in tables[l] else None
            n.append(f"same Japanese as table key {k}" + (f" ({l} table: {sugg})" if sugg else ""))
        if atoms[a]["kind"] in ("popup", "extras"):
            n.append("BunATen's own text, " + atoms[a]["literal"] + "; untranslated, it shows in English")
            return "; ".join(n)
        if atoms[a]["literal"] != a:
            n.append("source: " + atoms[a]["literal"].replace("\n", " ")[:80])
        n.append("<empty> = show nothing")
        return "; ".join(n)

    area_order = ["Hardcoded: yaku and dora", "Hardcoded: hand values", "Hardcoded: ranks", "Hardcoded: labels",
                  "Hardcoded: lists", "Hardcoded: single characters", "Hardcoded: English labels",
                  "Hardcoded: alert messages", "BunATen: popup", "BunATen: in-game Extras"]
    hard_keys = sorted(atoms, key=lambda a: (area_order.index(hard_area(a)), atoms[a]["literal"].find(a)
                                             if atoms[a]["kind"] == "list" else 0, a))

    with open(os.path.join(out, "hardcoded_keys.json"), "w", encoding="utf-8") as f:
        json.dump(hard_keys, f, ensure_ascii=False, indent=0)
        f.write("\n")

    def hard_used(a):
        return ["yes" if atoms[a][c] else "no" for c in ("client3", "client4")]

    # Where each string appears (translations/where.csv: client, screen, description), for
    # translators. A key with no description yet (new in a Tenhou update) gets empty cells.
    where_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "translations", "where.csv")
    where = {}
    if os.path.exists(where_path):
        with open(where_path, encoding="utf-8", newline="") as f:
            where = {r["key"]: [r["client"], r["screen"], r["where"]] for r in csv.DictReader(f)}

    def where_of(k):
        return where.get(k, ["", "", ""])
    WHERE_HEADER = ["client", "screen", "where_it_appears"]

    # ------------------------------------------------ master.csv
    master_rows = []
    for k in keys:
        id_ = id_of(k)
        master_rows.append([k, area_of(id_)] + where_of(k) + use_cols(id_) + [flat[l].get(k, "") if id_ in tables[l] else "" for l in LANGS] + [notes(k)])
    for a in hard_keys:
        master_rows.append(["h:" + a, hard_area(a)] + where_of("h:" + a) + hard_used(a) + [a] + [hard[l].get(a, "") for l in TARGETS] + [hard_notes(a)])
    master_header = ["key", "area"] + WHERE_HEADER + use_headers + LANGS + ["notes"]
    undescribed = [r[0] for r in master_rows if not r[4]]
    if undescribed:
        print(f"note: {len(undescribed)} strings have no description in translations/where.csv yet, e.g. {undescribed[:3]}")
    write_csv(os.path.join(out, "master.csv"), master_header, master_rows)

    # ------------------------------------------------ translate/<lang>.csv
    tr_header = ["key", "area"] + WHERE_HEADER + ["ja (source)", "en (reference)", "current", "shown_in_game_now", "status", "notes", "new_translation", "comment"]
    tr_rows = {}
    for l in TARGETS:
        rows = []
        for k in keys:
            id_ = id_of(k)
            cur = flat[l].get(k, "") if id_ in tables[l] else ""
            shown, src = displayed(l, k)
            shown_s = shown if isinstance(shown, str) else json.dumps(shown, ensure_ascii=False)
            if src != l:
                shown_s = f"[{src}] {shown_s}"
            rows.append([k, area_of(id_)] + where_of(k) + [flat["ja"].get(k, ""), flat["en"].get(k, ""), cur, shown_s, status[l][k], notes(k), "", ""])
        for a in hard_keys:
            cur = hard[l].get(a, "")
            en = hard["en"].get(a, "")
            if cur:
                shown_s = "" if cur == "<empty>" else cur
            elif en and l != "en":
                shown_s = "[en] " + ("" if en == "<empty>" else en)
            else:
                shown_s = "[original] " + a
            rows.append(["h:" + a, hard_area(a)] + where_of("h:" + a) + [a, en, cur, shown_s, "translated" if cur else "hardcoded",
                         hard_notes(a, l), "", ""])
        tr_rows[l] = rows
        write_csv(os.path.join(out, "translate", f"{l}.csv"), tr_header, rows)

    # ------------------------------------------------ issues.csv
    issues = list(dict.fromkeys(issues))
    issues.sort(key=lambda r: (LANGS.index(r[0]) if r[0] in LANGS else -1, key_sort(r[1]), r[2]))
    write_csv(os.path.join(out, "issues.csv"), ["lang", "key", "issue", "detail"], issues)

    # ------------------------------------------------ hardcoded_strings.csv
    ja_values = {}
    for k, v in flat["ja"].items():
        ja_values.setdefault(v, k)
    lits = {}
    for c in ("client3", "client4"):
        if c in clients:
            for s, e in hardcoded_literals(clients[c][3]).items():
                d = lits.setdefault(s, {"client3": 0, "client4": 0, "context": e["context"]})
                d[c] = e["count"]
    hc_rows = [[s, d["client3"], d["client4"], ja_values.get(s, ""), d["context"]]
               for s, d in sorted(lits.items(), key=lambda x: -(x[1]["client3"] + x[1]["client4"]))]
    write_csv(os.path.join(out, "hardcoded_strings.csv"),
              ["literal", "count_in_/3/", "count_in_/4/", "same_text_as_table_key", "code_context"], hc_rows)

    # ------------------------------------------------ coverage.md
    cov = []
    n_keys = len(keys)
    cov.append("| Language | IDs present | Items translated | Missing | Same as English | Japanese left in | Other issues |")
    cov.append("|---|---|---|---|---|---|---|")
    for l in TARGETS:
        st = list(status[l].values())
        jp = sum(s in ("same_as_ja", "contains_japanese", "contains_kana") for s in st)
        other = sum(1 for i in issues if i[0] == l and i[2] in ("broken_html", "placeholder", "array_length", "lost_link", "empty"))
        src = ", community" if l in community else ""
        cov.append(f"| {LANG_NAMES[l]} (`{l}`{src}) | {len(tables[l])}/{len(all_ids)} | {st.count('translated')}/{n_keys} | "
                   f"{st.count('missing')} | {st.count('same_as_en')} | {jp} | {other} |")
    counts = {}
    for i in issues:
        counts[i[2]] = counts.get(i[2], 0) + 1
    with open(os.path.join(out, "coverage.md"), "w", encoding="utf-8") as f:
        f.write(f"# Coverage\n\n{len(all_ids)} string IDs, {n_keys} translatable items once lists are split.\n\n")
        f.write("\n".join(cov) + "\n\n")
        f.write("Issue counts: " + ", ".join(f"{k} {v}" for k, v in sorted(counts.items())) + "\n\n")
        f.write(f"Hardcoded Japanese literals in the client scripts: {len(lits)} distinct.\n\n")
        f.write(f"Hardcoded text units (h: rows, translated by the extension): {len(hard_keys)}. Translated: "
                + ", ".join(f"{l} {sum(1 for a in hard_keys if hard[l].get(a))}" for l in TARGETS) + "\n")
    print("\n".join(cov))
    print("issues:", counts, "| hardcoded literals:", len(lits), "| h: rows:", len(hard_keys))

    # ------------------------------------------------ workbook
    write_xlsx(os.path.join(out, "tenhou_translations.xlsx"), master_header, master_rows,
               tr_header, tr_rows, issues, hc_rows, cov)


def write_csv(path, header, rows):
    # utf-8-sig so Excel opens CJK/Cyrillic text correctly.
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)


def write_xlsx(path, master_header, master_rows, tr_header, tr_rows, issues, hc_rows, cov):
    try:
        from openpyxl import Workbook
        from openpyxl.styles import Alignment, Font, PatternFill
    except ImportError:
        print("openpyxl not installed; skipping the .xlsx")
        return
    fills = {
        "missing": "F4CCCC", "same_as_ja": "FCE5CD", "contains_japanese": "FCE5CD",
        "contains_kana": "FCE5CD", "empty": "F4CCCC", "same_as_en": "FFF2CC", "translated": "D9EAD3", "hardcoded": "D9D9D9",
    }
    wb = Workbook()
    ws = wb.active
    ws.title = "Overview"
    ws.append(["Tenhou web client: UI string tables"])
    ws["A1"].font = Font(bold=True, size=14)
    ws.append(["One sheet per language. Fill the 'new_translation' column; leave it empty to keep the current text."])
    ws.append(["Keys like 15[0] are items of a list. Keep $DAN/$UNAME/### placeholders and HTML tags."])
    ws.append([])
    for line in cov:
        if line.startswith("|---"):
            continue
        ws.append([c.strip().strip("`") for c in line.strip("|").split("|")])
    ws.column_dimensions["A"].width = 22

    def sheet(title, header, rows, widths, status_col=None):
        s = wb.create_sheet(title)
        s.append(header)
        for c in s[1]:
            c.font = Font(bold=True)
        for r in rows:
            s.append([v if not isinstance(v, str) or not v.startswith("=") else "'" + v for v in r])
        for i, w in enumerate(widths):
            s.column_dimensions[chr(65 + i)].width = w
        for row in s.iter_rows(min_row=2):
            for c in row:
                c.alignment = Alignment(wrap_text=True, vertical="top")
                c.number_format = "@"
            if status_col is not None:
                st = row[status_col].value
                if st in fills:
                    row[status_col].fill = PatternFill("solid", fgColor=fills[st])
        s.freeze_panes = "B2"
        s.auto_filter.ref = s.dimensions
        return s

    for l in TARGETS:
        sheet(f"{l} ({LANG_NAMES[l]})", tr_header, tr_rows[l], [9, 22, 10, 24, 40, 36, 36, 36, 36, 16, 26, 40, 24], status_col=9)
    sheet("All languages", master_header, master_rows, [9, 22, 10, 24, 40, 10, 10] + [28] * len(LANGS) + [26])
    sheet("Issues", ["lang", "key", "issue", "detail"], issues, [6, 9, 18, 90])
    sheet("Hardcoded (not translatable)", ["literal", "count_in_/3/", "count_in_/4/", "same_text_as_table_key", "code_context"],
          hc_rows, [40, 8, 8, 12, 100])
    wb.save(path)


if __name__ == "__main__":
    main()
