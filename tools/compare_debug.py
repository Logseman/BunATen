#!/usr/bin/env python3
"""Report on debug-recorder exports (content/recorder.js), and compare browsers.

Turn on "Debug recorder" in the extension's popup, use the game, then press Export
in the panel at the bottom left. Each export is one browser tab and one language; it
can cover both clients (/3/ and /4/), and each entry says which.

  python3 tools/compare_debug.py EXPORT.json
      what that browser missed: Japanese left on the page, on the canvas and in
      alert() messages, and text that doesn't fit its box.

  python3 tools/compare_debug.py CHROME.json OTHER.json [OTHER2.json ...]
      the same for each, then each OTHER against CHROME, the reference: what the
      other browser misses that Chrome doesn't, and, screen by screen, text that
      differs, wraps onto more or fewer lines, overflows, or is a different size.
      The first file must be Chrome's (the reference); visit roughly the same screens
      in each browser, at a similar window size.

Writes Markdown to standard output (or to --out FILE).
"""
import argparse
import json
import re
import sys

# Areas filled with live data (player names, counts, times): their text differs from
# one moment to the next, so only their layout is compared.
LIVE = re.compile(r"#(?:klist|hlist|c31|lnn\d|iddisp|expdisp|a31)\b")
DIGITS = re.compile(r"\d+")
SIZE_TOLERANCE = 0.12   # relative width difference reported as "a different size"
SIZE_MIN = 0.01         # ... when it is also at least this share of the window width
MATCH_MIN = 0.8         # screens with different keys match if this share of their ids agree


def load(path):
    with open(path, encoding="utf-8") as f:
        d = json.load(f)
    if d.get("format") != 1:
        sys.exit(f"error: {path}: not a debug-recorder export (format 1)")
    d["_path"] = path
    return d


def name(d):
    return f"{d.get('browser', '?')} {' '.join(d.get('clients', []))} {d.get('lang', '?')} ({d['_path']})"


def esc(s):
    return str(s).replace("|", "\\|").replace("\n", " ")


def table(rows, head):
    if not rows:
        return "_none_\n"
    out = ["| " + " | ".join(head) + " |", "|" + "---|" * len(head)]
    out += ["| " + " | ".join(esc(c) for c in r) + " |" for r in rows]
    return "\n".join(out) + "\n"


def report(d):
    md = [f"## {name(d)}\n",
          f"Extension {d.get('version', '?')}, mode {d.get('mode', '?')}, window {d.get('viewport')}, "
          f"recorded {d.get('started', '?')[:16]} to {d.get('exported', '?')[:16]}, "
          f"{len(d.get('screens', {}))} screens.\n"]
    missed = [m for m in d["missed"] if not m.get("name") and not m.get("expected")]
    names = [m for m in d["missed"] if m.get("name")]
    expected = [m for m in d["missed"] + d["canvas"] if m.get("expected")]
    md.append(f"### Japanese left on the page ({len(missed)})\n")
    md.append(table([(m["text"], m["client"], m["where"], m["n"]) for m in sorted(missed, key=lambda m: -m["n"])],
                    ["text", "client", "where", "seen"]))
    if names:
        md.append(f"\n{len(names)} more in player names, left alone on purpose.\n")
    if expected:
        md.append(f"\n{len(expected)} more are seat winds on the page or canvas, kept in Japanese on purpose.\n")
    md.append(f"\n### Japanese on the canvas ({len([c for c in d['canvas'] if not c.get('expected')])})\n")
    md.append("Player names on the plates are expected here.\n\n")
    canvas = [c for c in d["canvas"] if not c.get("expected")]
    md.append(table([(c["text"], c["client"], c["where"], c["n"]) for c in sorted(canvas, key=lambda c: -c["n"])],
                    ["text", "client", "where", "drawn"]))
    if d["alerts"]:
        md.append(f"\n### alert() messages in Japanese ({len(d['alerts'])})\n")
        md.append(table([(a["text"], a["n"]) for a in d["alerts"]], ["text", "shown"]))
    f = d.get("fonts")
    if f:
        md.append("\n### Fonts\n")
        md.append("Which bundled fonts this browser can use on the page and on a canvas: text set in them "
                  "measures differently from the fallback. (WebKit's own list can say \"unloaded\" for a font "
                  "in use: the measurements are what count.)\n\n")
        fams = sorted(set(f.get("canvas", {})) | set(f.get("page", {})) - {"error"})
        md.append(table([(x, "yes" if f.get("checked", {}).get(x) else "no", "yes" if f.get("page", {}).get(x) else "**no**",
                          "yes" if f.get("canvas", {}).get(x) else "**no**") for x in fams if x != "error"],
                        ["font", "loaded (as the browser lists it)", "usable on the page", "usable on a canvas"]))
        if f.get("faces"):
            md.append("\nFaces: " + "; ".join(f["faces"]) + "\n")
        if f.get("drawn"):
            md.append("\nDrawn with:\n\n" + table(sorted(f["drawn"].items()), ["where | text", "font"]))
    md.append(f"\n### Text that doesn't fit ({len(d['overflow'])})\n")
    md.append(table([(o["text"], o["client"], o["where"], f"{o['dw']}×{o['dh']}", "cut off" if o["clipped"] else "spills out")
                     for o in sorted(d["overflow"], key=lambda o: -(o["dw"] + o["dh"]))],
                    ["text", "client", "where", "too wide × too tall (px)", ""]))
    return "\n".join(md)


def match_screens(ref, other):
    """Pairs of (reference screen key, other screen key)."""
    pairs, used = [], set()
    for k in ref:
        if k in other:
            pairs.append((k, k))
            used.add(k)
    for k, s in ref.items():
        if k in other:
            continue
        a = set(s["ids"])
        best, score = None, 0
        for k2, s2 in other.items():
            if k2 in used:
                continue
            b = set(s2["ids"])
            j = len(a & b) / max(1, len(a | b))
            if j > score:
                best, score = k2, j
        if best and score >= MATCH_MIN:
            pairs.append((k, best))
            used.add(best)
    return pairs


def compare(ref, d):
    md = [f"## {d.get('browser')} against {ref.get('browser')}\n"]
    for key in ("lang", "mode"):
        if ref.get(key) != d.get(key):
            md.append(f"**Note:** different {key}: {ref.get(key)} vs {d.get(key)}. The comparison is likely to be noise.\n")
    vr, vd = ref.get("viewport") or [0, 0], d.get("viewport") or [0, 0]
    if vr[0] and vd[0] and abs(vr[0] - vd[0]) / vr[0] > 0.15:
        md.append(f"**Note:** window widths differ ({vr[0]} vs {vd[0]} px); sizes are compared relative to the width.\n")

    def keyset(entries):
        return {(e["client"], e["text"]) for e in entries if not e.get("name") and not e.get("expected")}

    for label, field in (("missed", "missed"), ("canvas", "canvas"), ("alerts", "alerts")):
        only = sorted(keyset(d[field]) - keyset(ref[field]))
        both = keyset(d[field]) & keyset(ref[field])
        title = {"missed": "page text", "canvas": "canvas text", "alerts": "alert() messages"}[label]
        md.append(f"### Japanese {title} only in {d.get('browser')} ({len(only)})\n")
        md.append(table([(t, c) for c, t in only], ["text", "client"]))
        if both:
            md.append(f"\n{len(both)} more are untranslated in Chrome too (see Chrome's report).\n")

    ov_ref = {(o["client"], o["where"]) for o in ref["overflow"]}
    ov_only = [o for o in d["overflow"] if (o["client"], o["where"]) not in ov_ref]
    md.append(f"\n### Text that doesn't fit only in {d.get('browser')} ({len(ov_only)})\n")
    md.append(table([(o["text"], o["client"], o["where"], f"{o['dw']}×{o['dh']}") for o in ov_only],
                    ["text", "client", "where", "too wide × too tall (px)"]))

    pairs = match_screens(ref["screens"], d["screens"])
    unmatched = [ref["screens"][k]["label"] for k in ref["screens"] if k not in {p[0] for p in pairs}]
    md.append(f"\n### Screens\n\n{len(pairs)} screens seen in both; {len(unmatched)} only in Chrome's export"
              f"{' (visit them in ' + str(d.get('browser')) + ' to compare)' if unmatched else ''}.\n")
    for kr, kd in pairs:
        sr, sd = ref["screens"][kr], d["screens"][kd]
        rows = []
        for where, er in sr["els"].items():
            ed = sd["els"].get(where)
            if ed is None:
                continue  # not seen there (yet): too noisy to report element by element
            live = bool(LIVE.search(where))
            if not live and DIGITS.sub("#", er["text"]) != DIGITS.sub("#", ed["text"]):
                rows.append((where, "text differs", er["text"], ed["text"]))
                continue
            if er["lines"] != ed["lines"]:
                rows.append((where, f"{er['lines']} line(s) in Chrome, {ed['lines']} here", er["text"], ""))
            elif ed["over"] and not er["over"]:
                rows.append((where, "overflows here only", er["text"], ""))
            elif er["w"] and abs(ed["w"] - er["w"]) >= SIZE_MIN and abs(ed["w"] - er["w"]) / er["w"] > SIZE_TOLERANCE:
                rows.append((where, f"width {ed['w'] / er['w']:.0%} of Chrome's", er["text"], ""))
        if rows:
            md.append(f"\n#### {sr['label']}\n")
            md.append(table(rows, ["where", "difference", "Chrome", d.get("browser")]))
    if unmatched:
        md.append("\nOnly in Chrome's export:\n\n" + "\n".join(f"- {u}" for u in unmatched) + "\n")
    return "\n".join(md)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("exports", nargs="+", help="debug-recorder exports; with several, Chrome's first")
    ap.add_argument("--out", help="write the report here instead of to standard output")
    a = ap.parse_args()
    ds = [load(p) for p in a.exports]
    if len(ds) > 1 and ds[0].get("browser") != "chrome":
        print(f"warning: the first export is from {ds[0].get('browser')}, not Chrome; it is used as the reference",
              file=sys.stderr)
    parts = ["# Debug recorder report\n"] + [report(d) for d in ds] + [compare(ds[0], d) for d in ds[1:]]
    text = "\n".join(parts)
    if a.out:
        with open(a.out, "w", encoding="utf-8") as f:
            f.write(text)
    else:
        sys.stdout.write(text)


if __name__ == "__main__":
    main()
