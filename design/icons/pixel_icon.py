"""Pixel-art app icon for LazyPoe2: a bronze goddess statue head (original artwork).

Run: python design/icons/pixel_icon.py
Writes, next to this script:
  - preview.svg            every variant, enlarged and at real size
  - icon-<variant>.png     1024x1024 source for `tauri icon` (nearest-neighbour upscale)
  - tray-<variant>.png     the hand-tuned 16x16 version, upscaled to 32x32 for the tray
"""

import math
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).parent

PALETTES = {
    "bronze": {
        "K": "#140c05",  # outline
        "D": "#2e1b09",  # hair shadow
        "H": "#5e3d18",  # hair
        "h": "#8c6129",  # hair light
        "g": "#c08e45",  # hair shine
        "S": "#4a2e12",  # skin deep shadow
        "s": "#7c5426",  # skin shadow
        "m": "#b07c3c",  # skin
        "l": "#d9a960",  # skin light
        "w": "#f6dca0",  # highlight
        "L": "#1e1206",  # features
        "r": "#6a3416",  # lips
        "p": "#3a2a18",  # tile
        "P": "#22180c",  # tile dark
        "B": "#c9a24e",  # tile border
        "b": "#7a5c24",  # tile border shadow
    },
    "silver": {
        "K": "#0d0d0e",
        "D": "#2a2a2e",
        "H": "#55555c",
        "h": "#85858c",
        "g": "#c4c4ca",
        "S": "#3a3a40",
        "s": "#6a6a72",
        "m": "#a2a2a8",
        "l": "#cfcfd4",
        "w": "#f4f4f6",
        "L": "#141418",
        "r": "#5a4a4e",
        "p": "#2a2c34",
        "P": "#16171c",
        "B": "#c9a24e",
        "b": "#7a5c24",
    },
}

LIGHT = (-0.55, -0.65, 0.52)
_len = math.sqrt(sum(c * c for c in LIGHT))
LIGHT = tuple(c / _len for c in LIGHT)
BAYER = [[0, 2], [3, 1]]


def shade(nx, ny, x, y, ramp):
    """Pick a colour from a dark-to-light ramp from a sphere-like normal, with 2x2 dithering."""
    nz = math.sqrt(max(0.0, 1 - nx * nx - ny * ny))
    i = max(0.0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2])
    level = i * (len(ramp) - 1) + (BAYER[y % 2][x % 2] - 1.5) / 4 * 0.9
    return ramp[min(len(ramp) - 1, max(0, round(level)))]


def head(size):
    """The goddess head on a size x size grid (32 or 16)."""
    k = size / 32
    grid = [["." for _ in range(size)] for _ in range(size)]
    cx = (size - 1) / 2

    def put(x, y, c):
        if 0 <= x < size and 0 <= y < size:
            grid[y][x] = c

    # Statue bust base (shoulders cut flat, like a sculpture).
    for y in range(size):
        for x in range(size):
            yy, xx = y / k, (x - cx) / k
            if yy >= 27.5 and abs(xx) <= 4 + (yy - 27.5) * 2.4:
                put(x, y, shade(xx / 12, 0.55, x, y, "Ssml"))
    # Neck.
    for y in range(size):
        for x in range(size):
            yy, xx = y / k, (x - cx) / k
            if 21 <= yy < 29 and abs(xx) <= 3.3:
                put(x, y, shade(xx / 4.5, 0.2, x, y, "SSsm"))
    # Hair mass: a dome on top falling to the shoulders.
    for y in range(size):
        for x in range(size):
            yy, xx = y / k, (x - cx) / k
            top = (xx / 11.2) ** 2 + ((yy - 13) / 11.4) ** 2 <= 1
            fall = 13 <= yy <= 26.5 and abs(xx) <= 11 - (yy - 13) * 0.32
            if top or fall:
                nx, ny = xx / 12, (yy - 12) / 14
                c = shade(nx, ny, x, y, "DHhhg")
                # Wavy strands: darken every third column, shifted by a sine.
                if size == 32 and (x + round(1.6 * math.sin(y * 0.75))) % 3 == 0:
                    c = {"g": "h", "h": "H", "H": "D", "D": "D"}[c]
                put(x, y, c)
    # Face: an egg shape, narrower at the chin.
    for y in range(size):
        for x in range(size):
            yy, xx = y / k, (x - cx) / k
            dy = (yy - 15.2) / (8.6 if yy > 15.2 else 7.4)
            rx = 6.3 * (1 - max(0, dy) * 0.28)
            if (xx / rx) ** 2 + dy**2 <= 1:
                put(x, y, shade(xx / 7.2, dy * 0.8, x, y, "Ssmlw"))
    # Fringe: wavy hair over the forehead.
    for y in range(size):
        for x in range(size):
            yy, xx = y / k, (x - cx) / k
            if abs(xx) <= 7 and yy < 9.6 + 1.3 * math.sin(xx * 0.95 + 0.6) - abs(xx) * 0.08 and yy > 5:
                put(x, y, shade(xx / 9, -0.5, x, y, "DHhg"))

    # Hand-placed features (32x32 and 16x16 differ).
    if size == 32:
        for x, y, c in [
            # brows
            (11, 12, "s"), (12, 12, "s"), (13, 12, "s"), (18, 12, "S"), (19, 12, "S"), (20, 12, "S"),
            # closed eyes: lashes curve down
            (11, 14, "L"), (12, 15, "L"), (13, 15, "L"), (14, 14, "L"),
            (17, 14, "L"), (18, 15, "L"), (19, 15, "L"), (20, 14, "L"),
            # eyelid light
            (12, 14, "w"), (13, 14, "l"), (18, 14, "l"), (19, 14, "m"),
            # nose: lit ridge, shadowed side, nostrils
            (15, 15, "l"), (15, 16, "w"), (15, 17, "l"), (16, 16, "s"), (16, 17, "s"), (16, 18, "S"),
            (14, 19, "s"), (15, 19, "S"), (16, 19, "S"), (17, 19, "s"),
            # lips
            (14, 21, "r"), (15, 21, "L"), (16, 21, "L"), (17, 21, "r"),
            (13, 21, "s"), (18, 21, "S"), (15, 22, "r"), (16, 22, "r"),
            # chin light and cheek light
            (15, 23, "l"), (12, 17, "w"), (11, 18, "l"),
        ]:
            put(x, y, c)
    else:
        for x, y, c in [
            (5, 7, "L"), (6, 7, "L"), (9, 7, "L"), (10, 7, "L"),  # closed eyes
            (7, 8, "w"), (8, 9, "S"),  # nose
            (7, 10, "r"), (8, 10, "r"),  # lips
            (5, 8, "l"),  # cheek light
        ]:
            put(x, y, c)

    # Outline: empty pixels touching the figure become dark.
    filled = {(x, y) for y in range(size) for x in range(size) if grid[y][x] != "."}
    for y in range(size):
        for x in range(size):
            if grid[y][x] == "." and any((x + dx, y + dy) in filled for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                grid[y][x] = "K"
    return grid


def on_tile(grid):
    """Puts the head on a dark rounded tile with a gold border (reads well on any taskbar)."""
    size = len(grid)
    r = size // 6
    out = [row[:] for row in grid]
    for y in range(size):
        for x in range(size):
            # Rounded-corner test.
            cxr = min(max(x, r), size - 1 - r)
            cyr = min(max(y, r), size - 1 - r)
            d = math.hypot(x - cxr, y - cyr)
            if d > r + 0.3:
                out[y][x] = "."
                continue
            border = d > r - 0.7 or x in (0, size - 1) or y in (0, size - 1)
            if border:
                out[y][x] = "B" if x + y < size else "b"
            elif grid[y][x] == ".":
                out[y][x] = "p" if (x + y) % 2 == 0 and y < size // 2 else "P"
    return out


def shrink_into(grid, margin):
    """Places a grid inside a larger empty one (keeps room for the tile border)."""
    size = len(grid) + 2 * margin
    out = [["." for _ in range(size)] for _ in range(size)]
    for y, row in enumerate(grid):
        for x, c in enumerate(row):
            out[y + margin][x + margin] = c
    return out


def crop(grid, n):
    """Removes n empty rows/columns on each side."""
    return [row[n : len(row) - n] for row in grid[n : len(grid) - n]]


def rgba(hex_colour):
    return tuple(int(hex_colour[i : i + 2], 16) for i in (1, 3, 5)) + (255,)


def write_png(path, grid, palette, scale):
    size = len(grid) * scale
    rows = []
    for row in grid:
        line = bytearray([0])
        for c in row:
            px = (0, 0, 0, 0) if c == "." else rgba(palette[c])
            line += bytes(px) * scale
        rows.extend([bytes(line)] * scale)
    raw = b"".join(rows)

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    path.write_bytes(png)


def svg_grid(grid, palette, x0, y0, px):
    parts = []
    for y, row in enumerate(grid):
        for x, c in enumerate(row):
            if c != ".":
                parts.append(f'<rect x="{x0 + x * px}" y="{y0 + y * px}" width="{px}" height="{px}" fill="{palette[c]}"/>')
    return "".join(parts)


def main():
    big = head(32)
    small = head(16)
    variants = {
        "bronze": (big, small, "bronze"),
        "silver": (big, small, "silver"),
        "tile": (on_tile(shrink_into(crop(big, 0), 0)), on_tile(small), "bronze"),
    }
    # The tiled 32x32 version: head scaled into a frame with a 2px margin.
    variants["tile"] = (on_tile(shrink_into(head(28), 2)), on_tile(shrink_into(head(14) if False else crop(head(16), 1), 1)), "bronze")

    items = []
    col = 0
    for name, (g32, g16, pal_name) in variants.items():
        pal = PALETTES[pal_name]
        write_png(OUT / f"icon-{name}.png", g32, pal, 32)
        write_png(OUT / f"tray-{name}.png", g16, pal, 2)
        x0 = 30 + col * 310
        items.append(svg_grid(g32, pal, x0, 20, 8))
        items.append(svg_grid(g32, pal, x0 + 20, 300, 2))
        items.append(svg_grid(g32, pal, x0 + 100, 316, 1))
        items.append(svg_grid(g16, pal, x0 + 150, 316, 2))
        items.append(svg_grid(g16, pal, x0 + 200, 324, 1))
        label = {"bronze": "A · Bronze", "silver": "B · Argent", "tile": "C · Bronze sur tuile"}[name]
        items.append(
            f'<text x="{x0 + 128}" y="290" fill="#d8cfb8" font-family="Segoe UI, Arial" font-size="18" text-anchor="middle">{label}</text>'
        )
        col += 1
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="370" viewBox="0 0 960 370" shape-rendering="crispEdges">'
        '<rect width="960" height="370" fill="#16120d"/>' + "".join(items) + "</svg>"
    )
    (OUT / "preview.svg").write_text(svg, encoding="utf-8")


if __name__ == "__main__":
    main()
