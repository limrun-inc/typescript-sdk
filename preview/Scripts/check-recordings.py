#!/usr/bin/env python3
"""Fails if a change removes scenarios or accepts results further from iOS than the branch it is based on.

Usage: Scripts/check-recordings.py [base, by default origin/main]
Set ALLOW_WORSE=1 when a person has agreed to it. The problems are still listed.
"""
import os
import re
import subprocess
import sys
from pathlib import Path

home = Path(__file__).resolve().parent.parent
base = sys.argv[1] if len(sys.argv) > 1 else "origin/main"


def git(*arguments):
    return subprocess.run(["git", "-C", str(home), *arguments], capture_output=True, text=True, check=True).stdout


def numbers(text):
    return [float(n) for n in re.findall(r"[\d.]+", text)]


problems = []
for path in git("ls-tree", "-r", "--name-only", base, "Examples", "Conformance/KnownDifferences.txt",
                "Devices/KnownDifferences.txt",
                "Runtime/layer-exceptions.txt").splitlines():
    now = home / path
    kind = Path(path).suffix
    if kind in (".scenario", ".score", ".motion") and not now.exists():
        problems.append(f"{path} was removed")
    elif kind == ".score":
        old, new = numbers(git("show", f"{base}:./{path}")), numbers(now.read_text())
        if new[0] < old[0] - 0.3 or (new[2] == old[2] and new[1] < old[1]):
            problems.append(f"{path}: {now.read_text().strip()}, was pixels {old[0]} placed {old[1]:.0f} of {old[2]:.0f}")
    elif kind == ".motion":
        old, new = numbers(git("show", f"{base}:./{path}")), numbers(now.read_text())
        if new[0] < old[0] - 0.5:
            problems.append(f"{path}: motion {new[0]}, was {old[0]}")
    elif kind == ".scenario":
        lines = lambda text: [line for line in text.splitlines() if line.strip() and not line.strip().startswith("#")]
        missing = [line for line in lines(git("show", f"{base}:./{path}")) if line not in lines(now.read_text())]
        problems += [f"{path} no longer has “{line.strip()}”" for line in missing]
    elif kind == ".txt" and Path(path).parts[0] != "Examples":
        entries = lambda text: sum(1 for line in text.splitlines() if line.strip() and not line.startswith("#"))
        if entries(now.read_text()) > entries(git("show", f"{base}:./{path}")):
            problems.append(f"{path} has more entries than before")

print("\n".join(problems) or "Nothing got worse.")
sys.exit(1 if problems and not os.environ.get("ALLOW_WORSE") else 0)
