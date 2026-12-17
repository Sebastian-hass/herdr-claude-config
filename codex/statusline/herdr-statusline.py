#!/usr/bin/env python3
"""Codex footer like the Claude statusline (claude/statusline/statusline.js), as a Codex statusline
provider: a stdio MCP server Codex reads about once a second (newline-delimited JSON-RPC).

  model (reasoning)  ~/path  git(branch ✗)  ⑂N  PR N  ctx ━━━──── N%  5h ━──── N% ⟳hh:mm  7d ...

⑂N / PR N are the worktrees and pull requests this Codex thread created, from
~/.local/bin/herdr-agent-work (it reads the thread's rollout incrementally).

Install: codex mcp add herdr-statusline -- python3 -u ~/.codex/statusline/herdr-statusline.py
         and [tui] status_line_provider = { server = "herdr-statusline", tool = "statusline" }
(install.sh does both). Protocol: the create-statusline system skill of Codex.
"""

import json
import os
import subprocess
import sys
import time
from datetime import datetime

URI = "ui://herdr-statusline/footer"
TOOL = {
    "name": "statusline",
    "title": "Herdr statusline",
    "description": "Model, folder, git branch, this agent's worktrees and PRs, context and usage limits.",
    "inputSchema": {"type": "object", "properties": {}},
    "_meta": {"openai/ui": {"entrypoints": [{"type": "statusline", "resourceUri": URI}]}},
}
HOME = os.path.expanduser("~")
AGENT_WORK = f"{HOME}/.local/bin/herdr-agent-work"
TTL = 3.0  # seconds a git or herdr-agent-work answer is reused (Codex reads every second)
BAR = 10
_cache = {}


def cached(key, fn):
    hit = _cache.get(key)
    if hit and time.monotonic() - hit[0] < TTL:
        return hit[1]
    value = fn()
    _cache[key] = (time.monotonic(), value)
    return value


def run(cmd, cwd=None, timeout=1.5):
    try:
        r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=timeout)
        return r.stdout.strip() if r.returncode == 0 else None
    except Exception:
        return None


def git_state(cwd):
    branch = run(["git", "-C", cwd, "rev-parse", "--abbrev-ref", "HEAD"])
    if branch == "HEAD":
        sha = run(["git", "-C", cwd, "rev-parse", "--short", "HEAD"])
        branch = f"detached@{sha}" if sha else None
    dirty = bool(run(["git", "-C", cwd, "status", "--porcelain"])) if branch else False
    return branch, dirty


def agent_counts(thread):
    out = run([sys.executable, "-I", AGENT_WORK, "summary", "--session", thread, "--counts"], timeout=2.5)
    try:
        return json.loads(out).get("counts") if out else None
    except ValueError:
        return None


def short_path(cwd):
    p = "~" + cwd[len(HOME):] if cwd == HOME or cwd.startswith(HOME + "/") else cwd
    parts = [x for x in p.split("/") if x]
    return "…/" + "/".join(parts[-3:]) if len(parts) > 3 else p


def usage_color(pct):
    return "red" if pct >= 80 else "yellow" if pct >= 60 else "green"


def text(s, color=None):
    return {"type": "text", "props": {"color": color}, "children": [s]} if color else {"type": "text", "children": [s]}


def bar(label, pct, extra=None):
    n = max(0, min(100, round(pct)))
    filled = round(n / 100 * BAR)
    color = usage_color(n)
    children = [f"{label} ", text("━" * filled, color), text("─" * (BAR - filled), "status-metadata"), " ", text(f"{n}%", color)]
    if extra:
        children += [" ", text(extra, "status-metadata")]
    return {"type": "text", "children": children}


def reset_at(epoch):
    if not epoch:
        return None
    d = datetime.fromtimestamp(epoch)
    days = (d.date() - datetime.now().date()).days
    hhmm = d.strftime("%H:%M")
    if days <= 0:
        return f"⟳{hhmm}"
    if days < 7:
        return f"⟳{['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'][d.weekday()]} {hhmm}"
    return f"⟳{d.day}/{d.month} {hhmm}"


def window_label(w):
    m = w.get("window_minutes")
    if not m:
        return "lim"
    return "7d" if m >= 10080 else f"{m // 1440}d" if m >= 1440 else f"{m // 60}h"


def render(state):
    thread = state.get("thread") or {}
    model = thread.get("model") or {}
    cwd = (thread.get("workspace") or {}).get("cwd") or HOME
    items = []

    name = model.get("display_name") or "Codex"
    if model.get("reasoning_level"):
        name += f" ({model['reasoning_level']})"
    items.append(text(name, "status-model"))
    items.append(text(short_path(cwd), "status-path"))

    branch, dirty = cached(("git", cwd), lambda: git_state(cwd))
    if branch:
        items.append({"type": "text", "children": [text("git(", "yellow"), text(branch, "status-branch"),
                                                    text(" ✗", "yellow") if dirty else None, text(")", "yellow")]})

    if thread.get("id"):
        counts = cached(("work", thread["id"]), lambda: agent_counts(thread["id"])) or {}
        if counts.get("worktrees"):
            items.append(text(f"⑂{counts['worktrees']}", "status-metadata"))
        if counts.get("mrs"):
            items.append(text(f"PR {counts['mrs']}", "blue"))

    ctx = ((thread.get("usage") or {}).get("context") or {})
    if ctx.get("used_percentage") is not None:
        size = ctx.get("context_window_size")
        label = f"/{size / 1e6:g}M" if size and size >= 1_000_000 else f"/{round(size / 1000)}k" if size else None
        items.append(bar("ctx", ctx["used_percentage"], label))

    for limit in (state.get("account") or {}).get("rate_limits") or []:
        for w in (limit.get("primary_limit"), limit.get("secondary_limit")):
            if w and w.get("used_percent") is not None:
                items.append(bar(window_label(w), w["used_percent"], reset_at(w.get("resets_at"))))
        break  # the first limit is the plan's own

    return {"type": "row", "props": {"gap": 2, "rowGap": 0, "wrap": "wrap"}, "children": items}


def respond(method, params):
    if method == "initialize":
        return {"protocolVersion": "2025-06-18", "capabilities": {"tools": {}, "resources": {}},
                "serverInfo": {"name": "herdr-statusline", "version": "1.0"}}
    if method == "ping":
        return {}
    if method == "tools/list":
        return {"tools": [TOOL]}
    if method == "tools/call":
        if params.get("name") != TOOL["name"]:
            raise ValueError("Unknown tool name")
        return {"content": [{"type": "text", "text": f"The statusline resource is {URI}."}]}
    if method == "resources/list":
        return {"resources": [{"name": "footer", "uri": URI, "mimeType": "application/json"}]}
    if method == "resources/templates/list":
        return {"resourceTemplates": []}
    if method == "resources/read":
        if params.get("uri") != URI:
            raise ValueError("Unknown resource URI")
        state = (params.get("_meta") or {}).get("com.openai/codex-statusline-state") or {}
        try:
            tree = render(state)
        except Exception as e:  # a broken footer stops Codex's reader: show the error instead
            tree = text(f"herdr-statusline: {e}", "red")
        return {"contents": [{"uri": URI, "mimeType": "application/json", "text": json.dumps(tree, ensure_ascii=False)}]}
    raise KeyError(method)


def main():
    for line in sys.stdin.buffer:
        reply = {"jsonrpc": "2.0", "id": None}
        try:
            request = json.loads(line)
            if not isinstance(request, dict) or not isinstance(request.get("method"), str):
                reply["error"] = {"code": -32600, "message": "Invalid request"}
            elif "id" not in request:
                continue
            else:
                reply["id"] = request["id"]
                reply["result"] = respond(request["method"], request.get("params") or {})
        except json.JSONDecodeError:
            reply["error"] = {"code": -32700, "message": "Parse error"}
        except KeyError:
            reply["error"] = {"code": -32601, "message": "Method not found"}
        except (TypeError, ValueError, AttributeError):
            reply["error"] = {"code": -32602, "message": "Invalid parameters"}
        print(json.dumps(reply), flush=True)


if __name__ == "__main__":
    main()
