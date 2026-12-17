# Herdr app + Claude Code setup

My setup for running several Claude Code agents side by side in the
Herdr app: per-agent worktrees, MRs, diffs and daily notes.

## What it does

- **Per-agent counters in the Claude statusline.** `⑂N` is the worktrees that
  agent created and `MR N` the merge requests it opened. Both come from the
  agent's own transcript (subagents included), not from the repository.
  Ctrl-click them to open the details in Herdr.
- **Herdr panels that follow the focused agent:**
  - **Changes** (`agent-changes`): diffs of everything that agent changed, in
    every repo and worktree it touched. With no agent focused it behaves like
    Herdr's own Changes panel.
  - **MR** (`mr`): the agent's MRs in any repo, with pipeline, approvals, open
    threads and merge status (GitLab, through `glab`).
  - **Notes** (`notes`): the agent's daily note in an Obsidian vault
    (`~/herdr-notas/agentes/<day>/`).
- **Daily notes.** At 18:30 a systemd user timer asks each idle agent that
  worked that day to run `/notas-agentes diario`: it writes what it did and
  links related notes of the other agents. If the laptop was asleep, it
  catches up the missed day.
- **Mascot layout** (`layouts/mascots.json`): agents sidebar with mascots, tabs
  and a Files panel with editing.

## Requirements

- Herdr app and its `hc` CLI
- Claude Code, Python 3, Node.js, git
- `glab` (GitLab CLI) for the MR panel; `jq` for the status hook
- Linux with systemd for the 18:30 timer (the rest works without it)

## Install

```sh
git clone https://github.com/Sebastian-hass/herdr-claude-config.git
cd herdr-claude-config
./install.sh --dry-run   # see what would change
./install.sh             # every overwritten file is backed up as *.bak-<time>
```

Then merge `claude/settings.example.json` into `~/.claude/settings.json`
(the `hooks` and `statusLine` keys), and pick the `mascots` layout in Herdr.

## Layout

| Path | Installs to |
|---|---|
| `herdr/config/` | `~/.config/herdr-app/` (mods, layout, keys, programs, icons) |
| `herdr/bin/` | `~/.local/bin/` (`herdr-agent-work`, `herdr-agent-diary`, …) |
| `herdr/systemd/` | `~/.config/systemd/user/` |
| `claude/` | `~/.claude/` (hooks, statusline, `notas-agentes` skill) |

## How the per-agent tracking works

`herdr-agent-work` reads the transcript of a Claude session in
`~/.claude/projects/*/<session>.jsonl` and its `subagents/`, incrementally, and
records:

- worktrees created by `git worktree add` (with simple `$VAR` and `cd` tracking)
  or `EnterWorktree`;
- MRs created by `glab mr create`, a `glab-mr` `create-mr.sh` script,
  `glab api -X POST …/merge_requests` or `git push -o merge_request.create`;
- files edited with the Edit/Write tools.

A Herdr terminal is mapped to the conversation it shows through
`~/.claude/sessions/<pid>.json` and the terminal title, so attached
`claude --bg` jobs resolve too.

## License

Apache License 2.0 (`LICENSE`). Several mods are derived from the Herdr app's
own mods; see `NOTICE`.
