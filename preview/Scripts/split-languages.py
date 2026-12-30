"""Splits the data that Foundation has for every language into what each app needs and what few do.

Usage: python3 -I Scripts/split-languages.py <object file with the data> <output folder>

Foundation finds dates, numbers and names of all languages in one table of 34 MB. English and what all languages share
goes into `shared.dat`, which becomes part of every app. All else becomes a file of its own in `languages`, which the
library behind Foundation opens the first time an app needs it. The format is that of ICU's data files:
https://unicode-org.github.io/icu/userguide/icu_data/
"""

import json
import pathlib
import re
import struct
import sys

source, output = pathlib.Path(sys.argv[1]).read_bytes(), pathlib.Path(sys.argv[2])
start = source.index(b"CmnD") - 12
header_size = struct.unpack_from("<H", source, start)[0]
table = start + header_size
count = struct.unpack_from("<I", source, table)[0]
entries = [struct.unpack_from("<II", source, table + 4 + 8 * i) for i in range(count)]
names = [source[table + at : source.index(b"\0", table + at)].decode() for at, _ in entries]
places = [table + at for _, at in entries]


def is_shared(name):
    folder, _, file = name.partition("/")[2].rpartition("/")
    # Old text encodings, names of characters, changes between scripts, and words of languages without spaces.
    if folder in ("translit", "rbnf") or file.endswith((".cnv", ".dict", ".spp")) or file == "unames.icu":
        return False
    # Languages have two or three letters. Other files are for all of them.
    return re.match(r"en[_.]", file) or not re.match(r"[a-z]{2,3}[_.]", file)


# The last entry has no end in the table. It is the last file of the last folder, and nothing is lost if it is longer.
ends = places[1:] + [len(source)]
items = [(name, source[a:b]) for name, a, b in zip(names, places, ends)]
last = items[-1]
assert last[0].endswith(".res"), last[0]
# A resource says how long it is, in words of four bytes, in the fourth number after its first one.
size = struct.unpack_from("<H", last[1])[0]
words = struct.unpack_from("<8I", last[1], size)
items[-1] = (last[0], last[1][: size + 4 * words[4]])

shared = [item for item in items if is_shared(item[0])]
text, offsets = b"", []
for name, _ in shared:
    offsets.append(4 + 8 * len(shared) + len(text))
    text += name.encode() + b"\0"
body = bytearray(4 + 8 * len(shared)) + text
struct.pack_into("<I", body, 0, len(shared))
for i, (_, data) in enumerate(shared):
    body += b"\0" * (-(len(body) + header_size) % 16)
    struct.pack_into("<II", body, 4 + 8 * i, offsets[i], len(body))
    body += data
(output / "shared.dat").write_bytes(source[start : start + header_size] + body)

sizes = {}
for name, data in items:
    if is_shared(name):
        continue
    file = output / "languages" / name
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_bytes(data)
    sizes[name] = len(data)
(output / "languages" / "list.json").write_text(json.dumps(sizes, separators=(",", ":")))
