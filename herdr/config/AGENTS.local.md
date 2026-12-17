# Personal setup notes

## Per-agent work (2026-12-14)

What each Claude or Codex agent did comes from `~/.local/bin/herdr-agent-work`, which reads the agent's own
transcript (Claude: `~/.claude/projects`; Codex: `~/.codex/sessions` rollouts, terminal → thread from
`~/.local/state/herdr-agent-work/codex-terminals.json`, written by the Codex SessionStart hook) (cached incrementally in `~/.cache/herdr-agent-work/`): worktrees it created, PRs it
opened, files it edited, and its daily note. `--terminal tX` resolves the conversation a terminal
shows (its own or an attached `claude --bg` job) from `~/.claude/sessions/<pid>.json` + the terminal title.

- `mods/agent-work`: worktrees window, plus the link handler for `herdr-agent://worktrees|mrs/<session>`
  (Ctrl-click on `⑂N` / `PR N` in the Claude statusline, `~/.claude/statusline/statusline.js`).
- `mods/mr` (titled PR): with an agent focused (or `props.session`), lists that agent's GitHub PRs in any repo
  (through `gh`); click for details. Without one, the PR of the focused folder's branch.
- `mods/agent-changes`: clone of the shipped `changes`; with an agent focused shows the diffs of what it
  changed in every repo/worktree it touched; otherwise behaves like `changes`. `layouts/mascots.json` uses it.
- `mods/notes`: with an agent focused, opens its daily note `~/herdr-notas/agentes/<day>/<day> <repo> <sid8>.md`.
- Daily notes: skill `~/.claude/skills/notas-agentes` (`/notas-agentes diario` writes and links them),
  sent at 18:30 by `~/.local/bin/herdr-agent-diary` (systemd user timer `herdr-agent-diary.timer` on Linux, launchd agent
  `~/Library/LaunchAgents/com.herdr.agent-diary.plist` on macOS,
  retries until 19:30, only to idle/done agents that worked that day).
