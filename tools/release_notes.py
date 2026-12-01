#!/usr/bin/env python3
"""Write the GitHub release notes for a build (Markdown, to stdout): the change log only,
the commits since the previous release that change what players get (the paths in
CLIENT: the extension, its translations and fonts, and what the build makes them
from), without bare version bumps. Docs, README, workflows and tests are left out.
What BunATen does and how to install it is in the README.

Used by .github/workflows/release.yml; can be run locally to preview the notes:

  python3 tools/release_notes.py [--previous-tag v0.6.3]
"""
import argparse
import re
import subprocess

# What ends up in the extension: a commit that touches none of these doesn't change it.
CLIENT = ["extension", "translations", "fonts", "tools/build_extension.py", "tools/build_fonts.py",
          "data/raw", "output/hardcoded_keys.json"]


def git(*args):
    try:
        return subprocess.run(["git", *args], capture_output=True, text=True, check=True).stdout.strip()
    except (subprocess.CalledProcessError, FileNotFoundError):
        return ""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--previous-tag", help="list commits since this tag (default: the latest tag before HEAD)")
    a = ap.parse_args()

    prev = a.previous_tag or git("describe", "--tags", "--abbrev=0", "HEAD^")
    log = git("log", "--no-merges", "--format=- %s (%h)", f"{prev}..HEAD" if prev else "HEAD", "--", *CLIENT)
    log = "\n".join(l for l in log.splitlines() if not re.match(r"- Version \d+(\.\d+)* \(", l))
    out = [f"### Changes since {prev}" if prev else "### Changes", log or "- No changes."]
    print("\n".join(out))


if __name__ == "__main__":
    main()
