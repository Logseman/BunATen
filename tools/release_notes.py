#!/usr/bin/env python3
"""Write the GitHub release notes for a build (Markdown, to stdout): the change log only,
the commits since the previous release. What BunATen does and how to install it is in
the README.

Used by .github/workflows/release.yml; can be run locally to preview the notes:

  python3 tools/release_notes.py [--previous-tag v0.6.3]
"""
import argparse
import subprocess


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
    log = git("log", "--no-merges", "--format=- %s (%h)", f"{prev}..HEAD" if prev else "HEAD")
    out = [f"### Changes since {prev}" if prev else "### Changes", log or "- No changes."]
    print("\n".join(out))


if __name__ == "__main__":
    main()
