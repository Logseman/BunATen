#!/usr/bin/env python3
"""Write the GitHub release notes for a build (Markdown, to stdout).

Reads dist/extension/build-info.json (written by build_extension.py) and the
git history. Used by .github/workflows/release.yml; can be run locally to
preview the notes after a build:

  python3 tools/release_notes.py [--dist dist] [--previous-tag v0.1.0]
"""
import argparse
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_tables import LANG_NAMES  # noqa: E402


def git(*args):
    try:
        return subprocess.run(["git", *args], capture_output=True, text=True, check=True).stdout.strip()
    except (subprocess.CalledProcessError, FileNotFoundError):
        return ""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dist", default="dist")
    ap.add_argument("--previous-tag", help="list commits since this tag (default: the latest tag before HEAD)")
    a = ap.parse_args()

    info = json.load(open(os.path.join(a.dist, "extension", "build-info.json"), encoding="utf-8"))
    version = info["version"]
    langs = sorted(set(info.get("community", [])) | set(info.get("hardcoded", [])))
    sha = os.environ.get("GITHUB_SHA") or git("rev-parse", "HEAD")

    out = []
    if langs:
        names = ", ".join(f"{LANG_NAMES.get(l, l)} (`{l}`)" for l in langs)
        out.append(f"Community translations in this build: **{names}**. Other languages keep Tenhou's own "
                   "translation, with BunATen's layout changes and English for the text Tenhou never "
                   "translates (yaku, ranks, some buttons). Japanese players see the game exactly as "
                   "Tenhou ships it.")
    else:
        out.append("No community translations in this build: the game looks as Tenhou ships it.")
    out.append("")
    out.append("### What's in it")
    for l in langs:
        parts = []
        if l in info.get("community", []):
            parts.append("the game's own translation file")
        if l in info.get("hardcoded", []):
            parts.append("text the game hardcodes in Japanese (yaku, ranks, rule names, han/fu…)")
        out.append(f"- {LANG_NAMES.get(l, l)}: " + " and ".join(parts) + ".")
    if info.get("fonts"):
        out.append("- Fonts: " + ", ".join(sorted(set(info["fonts"].values()))).replace("TB ", "")
                   + ", for the languages above only; sizes and layout are the game's own.")
    out.append("- Follows the game's language button: pick the language in Tenhou's own menu.")
    out.append("")
    out.append("### Install (Chrome / Edge)")
    out.append(f"1. Download `bunaten-{version}.zip` below and unzip it.")
    out.append("2. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.")
    out.append("3. **Load unpacked** → choose the unzipped folder. Remove any older version first.")
    out.append("")
    out.append("Firefox (128+): `about:debugging` → *This Firefox* → *Load Temporary Add-on* → `manifest.json`, "
               "then grant the site permissions in the add-on's settings. A temporary add-on is removed "
               "when Firefox quits.")
    out.append("")
    out.append("### Install (Safari, macOS)")
    out.append(f"`BunATen-Safari-{version}.zip` is added below once its macOS build finishes. The app is not "
               "from the App Store and is signed without an Apple developer account, so Safari only runs it "
               "with *Allow unsigned extensions* on.")
    out.append("1. Unzip it, move *BunATen* to Applications and open it once. If macOS refuses to open it: "
               "`xattr -dr com.apple.quarantine \"/Applications/BunATen.app\"`.")
    out.append("2. Safari → Settings → Advanced → *Show features for web developers*; then Settings → Developer → "
               "*Allow unsigned extensions* (Safari turns this off each time it quits).")
    out.append("3. Settings → Extensions → enable *BunATen* and allow it on `tenhou.net` and `cdn.tenhou.net`.")

    prev = a.previous_tag or git("describe", "--tags", "--abbrev=0", "HEAD^")
    log = git("log", "--no-merges", "--format=- %s (%h)", f"{prev}..HEAD" if prev else "HEAD")
    if log:
        out.append("")
        out.append(f"### Changes since {prev}" if prev else "### Changes")
        out.append(log)
    out.append("")
    out.append(f"Built from {sha[:7]}." if sha else "")
    print("\n".join(out).rstrip())


if __name__ == "__main__":
    main()
