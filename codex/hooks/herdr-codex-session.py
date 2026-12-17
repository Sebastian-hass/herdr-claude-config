#!/usr/bin/env python3
"""Codex SessionStart hook for the Herdr app: records which Codex thread runs in which Herdr terminal
(~/.local/state/herdr-agent-work/codex-terminals.json), so herdr-agent-work --terminal, the Herdr
panels and the daily notes find it. Does nothing outside a Herdr terminal (no HC_TERMINAL_ID).
"""

import fcntl
import json
import os
import sys
import time

STATE = os.path.expanduser("~/.local/state/herdr-agent-work/codex-terminals.json")


def main():
    terminal = os.environ.get("HC_TERMINAL_ID")
    if not terminal:
        return
    try:
        event = json.load(sys.stdin)
    except ValueError:
        return
    session = event.get("session_id")
    if not session:
        return
    os.makedirs(os.path.dirname(STATE), exist_ok=True)
    with open(STATE + ".lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        try:
            data = json.load(open(STATE))
        except (OSError, ValueError):
            data = {}
        data[terminal] = {"session": session, "cwd": event.get("cwd"), "at": int(time.time())}
        tmp = f"{STATE}.{os.getpid()}.tmp"
        with open(tmp, "w") as f:
            json.dump(data, f)
        os.replace(tmp, STATE)


if __name__ == "__main__":
    main()
