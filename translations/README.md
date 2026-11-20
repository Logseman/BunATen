Community translations, bundled into the extension by `tools/build_extension.py`.
Generate them with `tools/csv_to_json.py`; do not edit by hand.

- `<lang>.json`: the game's string table for that language, in the exact format the
  game loads (also what you would send to Tenhou).
- `<lang>.hardcoded.json`: translations of text hardcoded in the game scripts
  (`{"立直": "Riichi", ...}`; `"<empty>"` hides the text). Only the extension uses it.
