#!/usr/bin/env bash
set -euo pipefail

# Scan skills/ for directories containing SKILL.md and regenerate
# the "skills" array in .claude-plugin/plugin.json.
#
# Preserves all other fields in plugin.json.

PLUGIN_JSON=".claude-plugin/plugin.json"

if [ ! -f "$PLUGIN_JSON" ]; then
  echo "Error: $PLUGIN_JSON not found" >&2
  exit 1
fi

# Find all skill directories (those containing SKILL.md)
# and build a JSON array of their paths.
if [ -d "skills" ]; then
  skills_json=$(find skills -name SKILL.md -print0 | \
    xargs -0 -I{} dirname {} | \
    sort | \
    jq -R -s '[split("\n")[] | select(length > 0) | "./" + .]')
else
  skills_json="[]"
fi

# Update only the "skills" field, preserve everything else.
jq --argjson skills "$skills_json" '.skills = $skills' \
  "$PLUGIN_JSON" > "${PLUGIN_JSON}.tmp" && mv "${PLUGIN_JSON}.tmp" "$PLUGIN_JSON"

# jq reprints the whole file in its own style, which expands every array to
# one element per line. `npm run lint` runs `prettier --check .`, and prettier
# keeps short arrays on one line, so without this the two disagree on any
# array short enough for prettier to collapse and CI fights itself: the
# generator reformats, lint rejects, a fix is reverted on the next run.
# Prettier is the repo's lint gate, so let it have the last word.
# Distinguish "prettier is not installed" (fine: warn and carry on, the
# release tree has no node_modules) from "prettier ran and failed" (not
# fine: fail, so CI cannot commit a manifest lint will reject).
PRETTIER="node_modules/.bin/prettier"
if [ -x "$PRETTIER" ]; then
  "$PRETTIER" --write "$PLUGIN_JSON" >/dev/null
  echo "Formatted $PLUGIN_JSON with prettier."
else
  echo "Warning: $PRETTIER not found, skipping format. Run 'npm ci' and" >&2
  echo "'npm run format' if 'npm run lint' reports a style issue." >&2
fi

echo "Updated $PLUGIN_JSON with $(echo "$skills_json" | jq 'length') skill(s)."
