#!/usr/bin/env python3
"""Writes Docs/Support.md from the runtime's sources, so the list cannot fall behind the code."""
import pathlib
import re

root = pathlib.Path(__file__).resolve().parent.parent
runtime = root / "Runtime/SwiftUI"
modifiers = {"works": {}, "ignored": {}, "nothing to show": {}}
views = {}
for file in sorted(runtime.glob("*/**/*.swift")):
    folder = file.relative_to(runtime).parts[0]
    text = file.read_text()
    if folder == "Unsupported":
        kind = "nothing to show" if file.stem == "NoVisibleEffect" else "ignored"
        area = file.stem.removeprefix("Unsupported")
    else:
        kind, area = "works", folder
    for body in re.findall(r"^extension View \{\n(.*?)^\}", text, re.M | re.S):
        for name in re.findall(r"^    (?:@\w+ )*public func ([a-z]\w*)", body, re.M):
            modifiers[kind].setdefault(name, area)
    conforms = r"[^{\n]*\b(?:View|_Primitive|Shape|InsettableShape|DynamicViewContent)\b"
    for name in re.findall(rf"^public struct ([A-Z]\w*)(?:<[^{{]*?>)?:{conforms}", text, re.M):
        views[name] = folder
    for name in re.findall(rf"^extension ([A-Z]\w*):{conforms}", text, re.M):
        if name != "Never":
            views[name] = folder

partial = sorted(set(modifiers["works"]) & set(modifiers["ignored"]))


def grouped(names):
    areas = {}
    for name, area in names.items():
        areas.setdefault(area, []).append(name)
    return "".join(f"- **{a}**: {', '.join(f'`{n}`' for n in sorted(areas[a]))}\n" for a in sorted(areas))


ignored = {n: a for n, a in modifiers["ignored"].items() if n not in partial}
(root / "Docs/Support.md").write_text(
    f"""# Supported SwiftUI

Written by `Scripts/support-table.py`. Do not edit it by hand.

Listed means the name exists and has an implementation. It does not mean every overload exists or that every detail matches iOS. Layout that is checked against iOS is in `Conformance/`.

## Views ({len(views)})

{grouped(views)}
## Modifiers that work ({len(modifiers['works'])})

{grouped(modifiers['works'])}
These also have overloads that are ignored: {', '.join(f'`{n}`' for n in partial)}.

## Modifiers that are ignored, with a warning ({len(ignored)})

{grouped(ignored)}
## Modifiers with nothing to show in a preview ({len(modifiers['nothing to show'])})

{', '.join(f'`{n}`' for n in sorted(modifiers['nothing to show']))}
"""
)
