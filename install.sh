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
(cd "$SRC/herdr/config" && find . -type f) | while read -r f; do
  put "$SRC/herdr/config/$f" "$HOME/.config/herdr-app/${f#./}"
done

# Helper scripts (per-agent work, daily notes, + menu programs)
for f in "$SRC"/herdr/bin/*; do put "$f" "$HOME/.local/bin/$(basename "$f")" 755; done

# Daily agent notes timer (systemd user units, Linux only)
if command -v systemctl >/dev/null 2>&1; then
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
