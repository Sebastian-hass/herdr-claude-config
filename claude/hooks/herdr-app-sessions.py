#!/usr/bin/env python3
"""Claude Code SessionStart/SessionEnd hook for the Herdr app.

Records which Claude conversation runs in which herdr-core terminal, so
`herdr-resume-agents` can resume it there after a reboot. Does nothing
outside a Herdr app terminal (no HC_TERMINAL_ID).
"""

import fcntl
import json
import os
import subprocess
import sys
import time

STATE = os.path.expanduser("~/.local/state/herdr-app-resume/sessions.json")
DROP = {"--resume", "-r", "--continue", "-c", "--session-id", "--fork-session"}
TAKES_VALUE = {"--resume", "-r", "--session-id"}


def launch_flags(terminal):
    """The flags Claude was started with in this terminal, minus the ones that pick a conversation."""
    try:
        out = subprocess.run(["hc", "get", terminal, "--json"], capture_output=True, text=True, timeout=5).stdout
        argv = (json.loads(out).get("foreground") or {}).get("argv") or []
    except Exception:
        return [], {}
    flags, skip = [], False
    for a in argv[1:]:
        if skip:
            skip = False
            if not a.startswith("-"):
                continue
        if a in DROP:
            skip = a in TAKES_VALUE
            continue
        if a.split("=", 1)[0] in DROP:
            continue
        flags.append(a)
    try:
        labels = json.loads(out).get("labels") or {}
    except Exception:
        labels = {}
    return flags, labels


def main():
    terminal = os.environ.get("HC_TERMINAL_ID")
    if not terminal:
        return
    event = json.load(sys.stdin)
    name, session = event.get("hook_event_name"), event.get("session_id")
    if not session:
        return
    os.makedirs(os.path.dirname(STATE), exist_ok=True)
    with open(STATE + ".lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        try:
            with open(STATE) as f:
                data = json.load(f)
        except (FileNotFoundError, json.JSONDecodeError):
            data = {}
        if name == "SessionStart":
            flags, labels = launch_flags(terminal)
            data[terminal] = {
                "session": session,
                "cwd": event.get("cwd") or os.getcwd(),
                "flags": flags,
                "space": labels.get("herdr.space"),
                "tab": labels.get("herdr.tab"),
                "at": time.strftime("%Y-%m-%dT%H:%M:%S"),
            }
        elif name == "SessionEnd":
            # "other" is how a killed Claude ends (reboot, closed terminal): keep it resumable.
            if event.get("reason") != "other" and data.get(terminal, {}).get("session") == session:
                del data[terminal]
        else:
            return
        tmp = STATE + ".tmp"
        with open(tmp, "w") as f:
            json.dump(data, f, indent=2)
        os.replace(tmp, STATE)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass
