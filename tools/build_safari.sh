#!/usr/bin/env bash
# Wrap the built extension (dist/extension) in a macOS app for Safari, for testing.
# Safari only loads web extensions that ship inside an app; Xcode's
# safari-web-extension-converter generates that app. It wraps the Safari copy
# made by tools/safari_variant.py (dist/extension-safari), which puts the
# page-context scripts into the page itself: Safari has no "world": "MAIN".
#
# Needs macOS with Xcode (the full app, not only the command-line tools), and
# dist/extension from tools/build_extension.py.
#
# Output:
#   dist/extension-safari/            the Safari copy of the extension
#   dist/safari/                      the generated Xcode project
#   dist/safari-converter.log, dist/safari-xcodebuild.log
#   dist/Tenhou-i18n-Safari-<version>.zip   the app, ad-hoc signed (no Apple developer account)
#
# To use the app: unzip it, move it to /Applications, open it once, then in
# Safari: Settings → Advanced → "Show features for web developers"; Settings →
# Developer → "Allow unsigned extensions" (Safari forgets this at each quit);
# Settings → Extensions → enable "Tenhou i18n" and allow it on tenhou.net and
# cdn.tenhou.net.
#
# Usage: tools/build_safari.sh [dist/extension]
set -euo pipefail

ext="${1:-dist/extension}"
out="$(dirname "$ext")"
proj="$out/safari"
app_name="Tenhou i18n"
# The converter names the app target after the app name ("Tenhou-i18n") under the
# prefix of this identifier, and the extension under this identifier; they must
# match exactly, case included, or the build fails (ValidateEmbeddedBinary).
bundle_id="invalid.community.Tenhou-i18n"

if [ "$(uname)" != "Darwin" ]; then
  echo "error: this needs macOS with Xcode" >&2; exit 1
fi
if [ ! -f "$ext/manifest.json" ]; then
  echo "error: $ext/manifest.json missing; run python3 tools/build_extension.py first" >&2; exit 1
fi
version=$(python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['version'])" "$ext/manifest.json")
safari_ext="$out/extension-safari"
python3 "$(dirname "$0")/safari_variant.py" "$ext" "$safari_ext"

rm -rf "$proj"
# The converter lists the manifest keys Safari does not support; keep that output.
xcrun safari-web-extension-converter "$safari_ext" \
  --project-location "$proj" --app-name "$app_name" --bundle-identifier "$bundle_id" \
  --swift --macos-only --copy-resources --no-open --no-prompt --force 2>&1 | tee "$out/safari-converter.log"

xcodeproj=$(find "$proj" -maxdepth 3 -name '*.xcodeproj' | head -1)
if [ -z "$xcodeproj" ]; then
  echo "error: the converter made no Xcode project (see $out/safari-converter.log)" >&2; exit 1
fi
scheme=$(xcodebuild -list -json -project "$xcodeproj" | python3 -c "import json,sys; print(json.load(sys.stdin)['project']['schemes'][0])")

# Ad-hoc signing: runs on this Mac and, with "Allow unsigned extensions", in Safari.
xcodebuild -project "$xcodeproj" -scheme "$scheme" -configuration Release \
  -derivedDataPath "$proj/build" \
  MARKETING_VERSION="$version" CURRENT_PROJECT_VERSION="$version" \
  CODE_SIGN_IDENTITY="-" CODE_SIGN_STYLE=Manual DEVELOPMENT_TEAM="" \
  CODE_SIGNING_REQUIRED=NO ENABLE_HARDENED_RUNTIME=NO \
  build > "$out/safari-xcodebuild.log" 2>&1 || {
    grep -E "error:|failed|FAILED|Identifier" "$out/safari-xcodebuild.log" | head -40 >&2
    echo "error: xcodebuild failed; full log in $out/safari-xcodebuild.log" >&2
    exit 1
  }

app=$(find "$proj/build/Build/Products/Release" -maxdepth 1 -name '*.app' | head -1)
if [ -z "$app" ]; then
  echo "error: xcodebuild made no .app" >&2; exit 1
fi
zip="$out/Tenhou-i18n-Safari-$version.zip"
rm -f "$zip"
ditto -c -k --keepParent "$app" "$zip"
echo "app: $app"
echo "zip: $zip"
