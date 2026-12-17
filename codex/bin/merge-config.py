#!/usr/bin/env python3
"""Adds the keys of codex/config.example.toml to a Codex config.toml where they aren't set yet,
keeping everything else (comments, order, other keys). Prints the keys it added.
Usage: merge-config.py <config.toml> <example.toml> <home>"""
import re
import sys

cfg, example, home = sys.argv[1:4]
HEADER = re.compile(r"^\[([^\]]+)\]\s*$")


def tables(lines):
    """table name -> (header line index or None for the root, [key names])"""
    out, name, start = {}, "", None
    out[""] = (None, [])
    for i, line in enumerate(lines):
        m = HEADER.match(line.strip())
        if m:
            name = m.group(1).strip()
            out.setdefault(name, (i, []))
            continue
        k = re.match(r"^\s*([\w.-]+)\s*=", line)
        if k:
            out[name][1].append(k.group(1))
    return out


want, name = {}, ""
for line in open(example).read().replace("__HOME__", home).splitlines():
    m = HEADER.match(line.strip())
    if m:
        name = m.group(1).strip()
    elif re.match(r"^[\w.-]+\s*=", line):
        want.setdefault(name, []).append(line)

lines = open(cfg).read().splitlines() if open(cfg).read() else []
added = []
for table, keylines in want.items():
    have = tables(lines)
    missing = [l for l in keylines if l.split("=", 1)[0].strip() not in (have.get(table, (None, []))[1])]
    if not missing:
        continue
    if table in have and have[table][0] is not None:
        at = have[table][0] + 1
        lines[at:at] = missing
    else:
        lines += ([""] if lines else []) + [f"[{table}]"] + missing
    added += [f"{table}.{l.split('=', 1)[0].strip()}" for l in missing]
open(cfg, "w").write("\n".join(lines) + "\n")
print(" ".join(added))
