"""Render the demon pixel grid (demon-grid.txt) into the app and tray icon PNGs.

Usage: python demon_icon.py  ->  demon-1024.png, demon-32.png, demon-16.png
"""

import struct
import zlib
from pathlib import Path

HERE = Path(__file__).parent


def load_grid():
    head, body = (HERE / "demon-grid.txt").read_text().split("----\n")
    palette = {}
    for line in head.splitlines():
        key, value = line.split()
        if value != ".":
            palette[key] = tuple(int(value[i : i + 2], 16) for i in (1, 3, 5))
    rows = [r for r in body.splitlines() if r]
    pixels = [[palette.get(c) for c in row] for row in rows]
    return pixels


def write_png(path, rgba_rows):
    h, w = len(rgba_rows), len(rgba_rows[0])
    raw = b"".join(b"\x00" + b"".join(bytes(px) for px in row) for row in rgba_rows)

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    path.write_bytes(png)


def upscale(pixels, scale):
    out = []
    for row in pixels:
        line = [(c + (255,)) if c else (0, 0, 0, 0) for c in row for _ in range(scale)]
        out.extend([line] * scale)
    return out


def downscale(pixels, size, gain=1.25):
    """Box-filter the grid down to size x size, brightening reds so they survive at tray size."""
    n = len(pixels)
    out = []
    for y in range(size):
        line = []
        y0, y1 = y * n // size, (y + 1) * n // size
        for x in range(size):
            x0, x1 = x * n // size, (x + 1) * n // size
            cells = [pixels[j][i] for j in range(y0, y1) for i in range(x0, x1)]
            solid = [c for c in cells if c]
            a = len(solid) / len(cells)
            if not solid or a < 0.3:
                line.append((0, 0, 0, 0))
                continue
            r, g, b = (min(255, round(sum(c[k] for c in solid) / len(solid) * gain)) for k in range(3))
            line.append((r, g, b, 255 if a > 0.6 else round(a * 255)))
        out.append(line)
    return out


def main():
    pixels = load_grid()
    write_png(HERE / "demon-1024.png", upscale(pixels, 8))
    write_png(HERE / "demon-32.png", downscale(pixels, 32))
    write_png(HERE / "demon-16.png", downscale(pixels, 16, gain=1.4))


main()
