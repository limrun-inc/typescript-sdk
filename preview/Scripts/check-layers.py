#!/usr/bin/env python3
"""Checks that no folder of the runtime uses a folder in a higher layer.

Runtime/layers.txt sets the order. Runtime/layer-exceptions.txt lists the uses that remain, one "Folder Name" per line.
A new one fails, and so does one that is gone but still listed, so the list only gets shorter.
Run with --update to rewrite the exceptions.
"""
import collections
import pathlib
import re
import sys

root = pathlib.Path(__file__).resolve().parent.parent / "Runtime"
lines = [l for l in (root / "layers.txt").read_text().splitlines() if l and l[0] != "#"]
layer = {folder: number for number, line in enumerate(lines) for folder in line.split()}
declaration = re.compile(r"^(?:@\w+ |public |final |@MainActor )*(?:struct|class|enum|protocol|typealias) (\w+)", re.M)

texts = {}
owners = collections.defaultdict(set)
for file in sorted((root / "SwiftUI").glob("*/**/*.swift")):
    folder = file.relative_to(root / "SwiftUI").parts[0]
    if folder not in layer:
        sys.exit(f"Add the folder {folder} to Runtime/layers.txt")
    text = re.sub(r"//.*", "", file.read_text())
    # Text is no use of a type, unless it has code inside.
    text = re.sub(r'"(?:\\.|[^"\\\n])*"', lambda found: found[0] if "\\(" in found[0] else '""', text)
    # The modules below SwiftUI have some of the same names, and so do Combine's publishers.
    text = re.sub(r"\b(Graphics|Layers|Components|Publishers)\.\w+", "", text)
    texts[file] = (folder, text)
    for name in declaration.findall(text):
        owners[name].add(folder)

found = {}
for file, (folder, text) in texts.items():
    # Types inside others, such as a table's ScrollPosition, share names with SwiftUI's.
    inner = set(re.findall(r"^ +(?:(?:public|private|final|open) )*(?:struct|enum|class) (\w+)", text, flags=re.M))
    for name in set(re.findall(r"\b\w+\b", text)) - inner:
        # A name declared in two folders cannot be told apart by text alone.
        if len(owners.get(name, ())) == 1 and layer[next(iter(owners[name]))] > layer[folder]:
            found.setdefault(f"{folder} {name}", file.relative_to(root.parent))

exceptions = root / "layer-exceptions.txt"
if "--update" in sys.argv:
    exceptions.write_text("".join(f"{use}\n" for use in sorted(found)))
listed = set(exceptions.read_text().splitlines())
new, gone = sorted(set(found) - listed), sorted(listed - set(found))
for use in new:
    print(f"{found[use]}: {use.split()[0]} must not use {use.split()[1]}, which is in a higher layer")
for use in gone:
    print(f"Remove '{use}' from Runtime/layer-exceptions.txt. It is no longer needed.")
sys.exit(1 if new or gone else 0)
