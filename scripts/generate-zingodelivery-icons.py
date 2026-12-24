#!/usr/bin/env python3
"""Generate simple placeholder PNG icons for the ZingoDelivery Android apps.

Uses only the Python standard library so it works in Termux without Pillow.
These are intentionally simple scaffolding assets and can be replaced by
designer-provided icons later.
"""

from __future__ import annotations

import math
import os
import struct
import zlib


def chunk(kind: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)


def write_png(path: str, width: int, height: int, pixels: bytearray) -> None:
    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)
        raw.extend(pixels[y * stride : (y + 1) * stride])
    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    png += chunk(b"IEND", b"")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as handle:
        handle.write(png)


def blend(bg: tuple[int, int, int], fg: tuple[int, int, int], alpha: float) -> tuple[int, int, int]:
    return tuple(int(round(bg[i] * (1 - alpha) + fg[i] * alpha)) for i in range(3))


def icon_pixels(size: int, color: tuple[int, int, int], transparent: bool) -> bytearray:
    pixels = bytearray(size * size * 4)
    cx = cy = size / 2
    for y in range(size):
        for x in range(size):
            idx = (y * size + x) * 4
            if transparent:
                r = g = b = 0
                a = 0
            else:
                # Subtle vertical gradient.
                t = y / max(size - 1, 1)
                base = blend(color, (10, 20, 30), 0.35 * t)
                r, g, b = base
                a = 255

            # White rounded delivery box + upward chevron inside the safe zone.
            nx = (x - cx) / size
            ny = (y - cy) / size
            box = abs(nx) < 0.24 and -0.02 < ny < 0.26
            lid = abs(nx) < 0.28 and -0.10 < ny <= -0.02
            chevron = (
                -0.18 < ny < -0.06
                and abs(abs(nx) - (ny + 0.24)) < 0.045
            )
            if box or lid or chevron:
                r, g, b = 255, 255, 255
                a = 255
            elif transparent:
                # Soft translucent badge behind the mark.
                dist = math.sqrt(nx * nx + ny * ny)
                if dist < 0.36:
                    r, g, b = 255, 255, 255
                    a = int(255 * max(0.0, 0.20 * (1 - dist / 0.36)))
                    if a == 0:
                        r = g = b = 0

            pixels[idx : idx + 4] = bytes((r, g, b, a))
    return pixels


def main() -> None:
    base = os.path.join(os.path.dirname(__file__), "..", "apps")
    apps = [
        ("customer-mobile", (14, 116, 144)),
        ("rider-mobile", (194, 65, 12)),
    ]
    for app_dir, color in apps:
        assets = os.path.join(base, app_dir, "assets", "images")
        write_png(os.path.join(assets, "icon.png"), 1024, 1024, icon_pixels(1024, color, False))
        write_png(os.path.join(assets, "adaptive-icon.png"), 1024, 1024, icon_pixels(1024, color, True))
        print(f"Generated icons for {app_dir}")


if __name__ == "__main__":
    main()
