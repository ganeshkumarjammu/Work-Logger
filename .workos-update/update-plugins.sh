#!/usr/bin/env bash
# Updates the Work OS plugins in an Obsidian vault (macOS / Linux). Works offline; nothing is sent anywhere.
# Copies only main.js, manifest.json and styles.css. Never touches notes, templates or plugin settings (data.json).
# Replaced files are kept in <vault>/.obsidian/plugin-backups/<date-time>/ first.
#
#   ./update-plugins.sh                    pick the vault from Obsidian's list
#   ./update-plugins.sh "/path/to/vault"   a vault you name
#   DRY_RUN=1 ./update-plugins.sh          show what would change, change nothing
set -euo pipefail

MANAGED="work-os-logger task-hub focus-logger periodic-notes"
FILES="main.js manifest.json styles.css"
SOURCE="$(cd "$(dirname "$0")/.." && pwd)"
SRC_PLUGINS="$SOURCE/.obsidian/plugins"
DRY="${DRY_RUN:-}"

[ -d "$SRC_PLUGINS" ] || { echo "No plugins next to this script ($SRC_PLUGINS)."; exit 1; }

version() { [ -f "$1" ] && sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$1" | head -1 || true; }
newer() { [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | tail -1)" = "$1" ]; }

VAULT="${1:-}"
if [ -z "$VAULT" ]; then
  for list in "$HOME/Library/Application Support/obsidian/obsidian.json" "$HOME/.config/obsidian/obsidian.json"; do
    [ -f "$list" ] || continue
    i=0
    CANDIDATES=()
    while IFS= read -r p; do
      [ -d "$p/.obsidian/plugins/work-os-logger" ] && [ "$(cd "$p" && pwd)" != "$SOURCE" ] && CANDIDATES+=("$p")
    done < <(grep -o '"path":"[^"]*"' "$list" | sed 's/"path":"\(.*\)"/\1/')
    if [ "${#CANDIDATES[@]}" -gt 0 ]; then
      echo "Vaults on this computer that use Work OS:"
      for p in "${CANDIDATES[@]}"; do i=$((i + 1)); echo "  [$i] $p"; done
      read -r -p "Which vault should be updated? (number, or Enter to type a path) " pick
      if [[ "$pick" =~ ^[0-9]+$ ]] && [ "$pick" -ge 1 ] && [ "$pick" -le "${#CANDIDATES[@]}" ]; then VAULT="${CANDIDATES[$((pick - 1))]}"; fi
    fi
  done
  [ -n "$VAULT" ] || read -r -p "Full path of the vault folder (the one that contains .obsidian): " VAULT
fi
[ -d "$VAULT/.obsidian" ] || { echo "'$VAULT' is not an Obsidian vault (no .obsidian folder)."; exit 1; }
VAULT="$(cd "$VAULT" && pwd)"
DST_PLUGINS="$VAULT/.obsidian/plugins"
BACKUP="$VAULT/.obsidian/plugin-backups/$(date +%Y-%m-%d_%H%M%S)"

echo "Updating: $VAULT"
echo "From:     $SOURCE"
[ -n "$DRY" ] && echo "Dry run: nothing will be changed."
[ "$VAULT" = "$SOURCE" ] && echo "This vault is the update folder itself (you pulled into it), so its plugin files are already the new ones."

changed=0
installed=""
for id in $MANAGED; do
  src="$SRC_PLUGINS/$id"; dst="$DST_PLUGINS/$id"
  [ -f "$src/manifest.json" ] || continue
  newv="$(version "$src/manifest.json")"; oldv="$(version "$dst/manifest.json")"
  if [ -n "$oldv" ] && newer "$oldv" "$newv" && [ -z "${FORCE:-}" ]; then
    echo "  $id: vault has $oldv, newer than $newv here. Skipped (FORCE=1 to go back)."; continue
  fi
  todo=""
  for f in $FILES; do
    [ -f "$src/$f" ] || continue
    cmp -s "$src/$f" "$dst/$f" 2>/dev/null || todo="$todo $f"
  done
  if [ -z "$todo" ]; then echo "  $id $newv: up to date"; continue; fi
  echo "  $id: ${oldv:-new} -> $newv ($todo )"
  [ -z "$oldv" ] && installed="$installed $id"
  changed=$((changed + 1))
  [ -n "$DRY" ] && continue
  mkdir -p "$dst"
  for f in $todo; do
    if [ -f "$dst/$f" ]; then mkdir -p "$BACKUP/$id"; cp "$dst/$f" "$BACKUP/$id/$f"; fi
    cp "$src/$f" "$dst/$f"
  done
done

# turn on plugins installed just now (one you switched off yourself stays off)
cp_json="$VAULT/.obsidian/community-plugins.json"
[ -f "$cp_json" ] || echo "[]" > "$cp_json"
for id in $installed; do
  grep -q "\"$id\"" "$cp_json" && continue
  echo "  Turning on: $id"
  [ -n "$DRY" ] && continue
  if grep -q '"' "$cp_json"; then sed -i.bak "s/\]\s*$/, \"$id\"]/" "$cp_json"; else echo "[\"$id\"]" > "$cp_json"; fi
  rm -f "$cp_json.bak"
done

# privacy: no Sync or Publish
core="$VAULT/.obsidian/core-plugins.json"
if [ -f "$core" ] && grep -Eq '"(sync|publish)"[[:space:]]*:[[:space:]]*true' "$core"; then
  echo "  Switched off Obsidian Sync / Publish in this vault (keeps notes on this computer)."
  [ -z "$DRY" ] && sed -E -i.bak 's/"(sync|publish)"[[:space:]]*:[[:space:]]*true/"\1": false/g' "$core" && rm -f "$core.bak"
fi

if [ -n "$DRY" ]; then echo "Dry run finished. Run again without DRY_RUN=1 to apply."
elif [ "$changed" -eq 0 ]; then echo "Everything is already up to date."
else
  [ -d "$BACKUP" ] && echo "Old files kept in: $BACKUP"
  echo "Done. In Obsidian press Cmd+R / Ctrl+R (or reopen it) to load the new version."
fi
