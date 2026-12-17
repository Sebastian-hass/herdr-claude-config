#!/bin/sh
# Installs this Herdr app + Claude Code setup into the current user's home.
# Every file it would overwrite is first copied to <file>.bak-<timestamp>.
# Usage: ./install.sh [--dry-run]
set -eu

DRY=0
[ "${1:-}" = "--dry-run" ] && DRY=1
SRC=$(cd "$(dirname "$0")" && pwd)
STAMP=$(date +%Y%m%d-%H%M%S)

put() { # put <source> <target> [mode]
  if [ "$DRY" -eq 1 ]; then echo "would install $2"; return; fi
  mkdir -p "$(dirname "$2")"
  if [ -e "$2" ] && ! cmp -s "$1" "$2"; then cp -p "$2" "$2.bak-$STAMP"; echo "backup  $2.bak-$STAMP"; fi
  cp "$1" "$2"
  [ -n "${3:-}" ] && chmod "$3" "$2"
  echo "install $2"
}

# Herdr app: mods, layout, keys, programs, icons
(cd "$SRC/herdr/config" && find . -type f ! -name 'keys*.json') | while read -r f; do
  put "$SRC/herdr/config/$f" "$HOME/.config/herdr-app/${f#./}"
done
# Key bindings: cmd-based on macOS (keys.macos.json), ctrl/alt-based on Linux (keys.json)
if [ "$(uname)" = Darwin ]; then KEYS=keys.macos.json; else KEYS=keys.json; fi
put "$SRC/herdr/config/$KEYS" "$HOME/.config/herdr-app/keys.json"

# Helper scripts (per-agent work, daily notes, + menu programs)
for f in "$SRC"/herdr/bin/*; do put "$f" "$HOME/.local/bin/$(basename "$f")" 755; done

# Notes vault (Obsidian): ~/herdr-notas, agent notes under agentes/<day>/
VAULT="$HOME/herdr-notas"
if [ "$DRY" -eq 1 ]; then echo "would create vault $VAULT"
elif [ ! -d "$VAULT/agentes" ] || [ ! -d "$VAULT/.obsidian" ]; then
  mkdir -p "$VAULT/agentes" "$VAULT/.obsidian"
  [ -e "$VAULT/.obsidian/app.json" ] || printf '{\n  "newFileLocation": "root",\n  "alwaysUpdateLinks": true\n}\n' > "$VAULT/.obsidian/app.json"
  echo "vault   $VAULT"
fi

# Daily agent notes timer: launchd agent on macOS, systemd user units on Linux
if [ "$(uname)" = Darwin ]; then
  PLIST="$HOME/Library/LaunchAgents/com.herdr.agent-diary.plist"
  TMP=$(mktemp)
  sed "s|__HOME__|$HOME|g" "$SRC/herdr/launchd/com.herdr.agent-diary.plist" > "$TMP"
  put "$TMP" "$PLIST" 644
  rm -f "$TMP"
  if [ "$DRY" -eq 0 ]; then
    mkdir -p "$HOME/Library/Logs"
    launchctl bootout "gui/$(id -u)/com.herdr.agent-diary" 2>/dev/null || true
    launchctl bootstrap "gui/$(id -u)" "$PLIST" && echo "launchd com.herdr.agent-diary loaded"
  fi
elif command -v systemctl >/dev/null 2>&1; then
  for f in "$SRC"/herdr/systemd/*; do put "$f" "$HOME/.config/systemd/user/$(basename "$f")"; done
  [ "$DRY" -eq 1 ] || { systemctl --user daemon-reload && systemctl --user enable --now herdr-agent-diary.timer; }
fi

# Claude Code: hooks, statusline, skill, RTK notes
for f in "$SRC"/claude/hooks/*; do put "$f" "$HOME/.claude/hooks/$(basename "$f")" 755; done
put "$SRC/claude/statusline/statusline.js" "$HOME/.claude/statusline/statusline.js"
put "$SRC/claude/skills/notas-agentes/SKILL.md" "$HOME/.claude/skills/notas-agentes/SKILL.md"
put "$SRC/claude/RTK.md" "$HOME/.claude/RTK.md"

echo
echo "Not merged automatically: copy the hooks and statusLine of claude/settings.example.json"
echo "into ~/.claude/settings.json (your own settings stay as they are)."
