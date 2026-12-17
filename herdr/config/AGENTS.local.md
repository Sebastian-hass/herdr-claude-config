# Personal setup notes

## Per-agent work (2026-12-14)

What each Claude agent did comes from `~/.local/bin/herdr-agent-work`, which reads the agent's own
transcript (cached incrementally in `~/.cache/herdr-agent-work/`): worktrees it created, MRs it
opened, files it edited, and its daily note. `--terminal tX` resolves the conversation a terminal
shows (its own or an attached `claude --bg` job) from `~/.claude/sessions/<pid>.json` + the terminal title.

- `mods/agent-work`: worktrees window, plus the link handler for `herdr-agent://worktrees|mrs/<session>`
  (Ctrl-click on `⑂N` / `MR N` in the Claude statusline, `~/.claude/statusline/statusline.js`).
- `mods/mr`: with an agent focused (or `props.session`), lists that agent's MRs in any repo; click for details.
- `mods/agent-changes`: clone of the shipped `changes`; with an agent focused shows the diffs of what it
  changed in every repo/worktree it touched; otherwise behaves like `changes`. `layouts/mascots.json` uses it.
- `mods/notes`: with an agent focused, opens its daily note `~/herdr-notas/agentes/<day>/<day> <repo> <sid8>.md`.
- Daily notes: skill `~/.claude/skills/notas-agentes` (`/notas-agentes diario` writes and links them),
  sent at 18:30 by `~/.local/bin/herdr-agent-diary` (systemd user timer `herdr-agent-diary.timer`,
  retries until 19:30, only to idle/done agents that worked that day).
