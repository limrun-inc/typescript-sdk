#!/usr/bin/env python3
"""Makes the three fonts next to this file. Every letter is the same block, and only its width tells the fonts apart."""
import struct
from pathlib import Path

LETTERS = range(32, 127)


def table_checksum(data):
    data += b"\0" * (-len(data) % 4)
    return sum(struct.unpack(f">{len(data) // 4}I", data)) & 0xFFFFFFFF


def names(style):
    texts = {1: f"Blocks {style}", 2: "Regular", 3: f"Blocks-{style}", 4: f"Blocks {style}", 5: "Version 1.0",
             6: f"Blocks-{style}", 16: "Blocks", 17: style}
    records, strings = b"", b""
    for number, text in texts.items():
        data = text.encode("utf-16-be")
        records += struct.pack(">6H", 3, 1, 0x409, number, len(data), len(strings))
        strings += data
    return struct.pack(">3H", 0, len(texts), 6 + len(records)) + records + strings


def font(style, weight, width):
    count = len(LETTERS) + 1
    corners = [(50, 0), (50, 700), (width - 50, 700), (width - 50, 0)]
    box = (50, 0, width - 50, 700)
    steps = [(b[0] - a[0], b[1] - a[1]) for a, b in zip([(0, 0)] + corners, corners)]
    block = struct.pack(">5h", 1, *box) + struct.pack(">HH", 3, 0) + b"\1" * 4
    block += struct.pack(">4h", *[x for x, _ in steps]) + struct.pack(">4h", *[y for _, y in steps])
    block += b"\0" * (-len(block) % 4)
    # Every glyph is the block but the space, which is glyph 1.
    glyphs = [block, b""] + [block] * (count - 2)
    places = [sum(map(len, glyphs[:i])) for i in range(count + 1)]
    segments = struct.pack(">HHHHHHH", 4, 32, 0, 4, 4, 1, 0) + struct.pack(">HH", 126, 0xFFFF) + b"\0\0"
    segments += struct.pack(">HH", 32, 0xFFFF) + struct.pack(">hh", 1 - 32, 1) + struct.pack(">HH", 0, 0)
    tables = {
        b"OS/2": struct.pack(
            ">HhHHH11h10B4I4sHHHhhhHH2IhhHHH", 4, width, weight, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0,
            *[0] * 10, 1, 0, 0, 0, b"NONE", 64, 32, 126, 800, -200, 0, 800, 200, 1, 0, 500, 700, 0, 32, 1),
        b"cmap": struct.pack(">HHHHI", 0, 1, 3, 1, 12) + segments,
        b"glyf": b"".join(glyphs),
        b"head": struct.pack(">IIIIHHqq4hHHhhh", 0x10000, 0x10000, 0, 0x5F0F3CF5, 3, 1000, 0, 0, *box, 0, 8, 2, 1, 0),
        b"hhea": struct.pack(
            ">I3hH3h8hH", 0x10000, 800, -200, 0, width, 50, 50, width - 50, 1, 0, 0, 0, 0, 0, 0, 0, count),
        b"hmtx": struct.pack(">Hh", width, 50) * count,
        b"loca": struct.pack(f">{count + 1}I", *places),
        b"maxp": struct.pack(">IH13H", 0x10000, count, 4, 1, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0),
        b"name": names(style),
        b"post": struct.pack(">IIhhIIIII", 0x30000, 0, -100, 50, 0, 0, 0, 0, 0),
    }
    head = struct.pack(">IHHHH", 0x10000, len(tables), 128, 3, len(tables) * 16 - 128)
    place, rows, body = len(head) + 16 * len(tables), b"", b""
    for tag, data in tables.items():
        rows += tag + struct.pack(">III", table_checksum(data), place + len(body), len(data))
        body += data + b"\0" * (-len(data) % 4)
    whole = bytearray(head + rows + body)
    start = place + sum(len(d) + -len(d) % 4 for t, d in tables.items() if t < b"head")
    whole[start + 8:start + 12] = struct.pack(">I", (0xB1B0AFBA - table_checksum(bytes(whole))) & 0xFFFFFFFF)
    return bytes(whole)


for style, weight, width in [("Light", 300, 300), ("Regular", 400, 500), ("Bold", 700, 900)]:
    (Path(__file__).parent / f"Blocks-{style}.ttf").write_bytes(font(style, weight, width))
