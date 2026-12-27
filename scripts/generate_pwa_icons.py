from pathlib import Path
import math
import struct
import zlib

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "icons"


def clamp(value, minimum=0.0, maximum=1.0):
    return max(minimum, min(maximum, value))


def mix(a, b, amount):
    return tuple(round(a[index] + (b[index] - a[index]) * amount) for index in range(3))


def distance_to_path(px, py, points):
    best = float("inf")
    position = points[0][0]
    for index in range(len(points) - 1):
        ax, ay = points[index]
        bx, by = points[index + 1]
        dx = bx - ax
        dy = by - ay
        length = dx * dx + dy * dy
        if length:
            amount = clamp(((px - ax) * dx + (py - ay) * dy) / length)
        else:
            amount = 0.0
        x = ax + amount * dx
        y = ay + amount * dy
        distance = (px - x) ** 2 + (py - y) ** 2
        if distance < best:
            best = distance
            position = x
    return math.sqrt(best), position


def render_icon(size):
    points = []
    for index in range(241):
        angle = 2 * math.pi * index / 240
        points.append((0.5 + 0.31 * math.cos(angle), 0.46 + 0.155 * math.sin(2 * angle)))
    wave = []
    for index in range(81):
        x = 0.25 + 0.5 * index / 80
        wave.append((x, 0.72 + 0.022 * math.sin((x - 0.25) * 4 * math.pi)))
    rows = []
    for y in range(size):
        row = bytearray()
        py = (y + 0.5) / size
        for x in range(size):
            px = (x + 0.5) / size
            radius = math.sqrt((px - 0.5) ** 2 + (py - 0.44) ** 2)
            light = clamp(1 - radius * 1.25)
            color = mix((11, 15, 23), (19, 27, 43), light)
            distance, position = distance_to_path(px, py, points)
            coverage = clamp((0.030 - distance) * size + 0.5)
            if coverage:
                line_color = mix((52, 211, 153), (56, 189, 248), clamp((position - 0.19) / 0.62))
                color = mix(color, line_color, coverage)
            if py > 0.64:
                wave_distance, _ = distance_to_path(px, py, wave)
                wave_coverage = clamp((0.009 - wave_distance) * size + 0.5) * 0.75
                if wave_coverage:
                    color = mix(color, (56, 189, 248), wave_coverage)
            row.extend((*color, 255))
        rows.append(bytes(row))
    return rows


def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)


def write_png(path, size):
    rows = render_icon(size)
    raw = b"".join(b"\x00" + row for row in rows)
    data = b"\x89PNG\r\n\x1a\n"
    data += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    data += chunk(b"IDAT", zlib.compress(raw, 9))
    data += chunk(b"IEND", b"")
    path.write_bytes(data)


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    write_png(OUTPUT / "icon-192.png", 192)
    write_png(OUTPUT / "icon-512.png", 512)
    svg = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="112" fill="#0b0f17"/>
  <rect x="16" y="16" width="480" height="480" rx="96" fill="#131b2b" stroke="#26344a" stroke-width="8"/>
  <path d="M97 236C97 154 158 154 206 236C254 318 315 318 315 236C315 154 366 154 415 236C366 318 315 318 254 236C206 154 158 154 97 236Z" fill="none" stroke="#34d399" stroke-width="28" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M97 236C158 236 206 318 254 236C315 154 366 154 415 236" fill="none" stroke="#38bdf8" stroke-width="28" stroke-linecap="round"/>
  <path d="M128 370C206 346 306 394 384 366" fill="none" stroke="#38bdf8" stroke-width="14" stroke-linecap="round" opacity=".75"/>
</svg>
'''
    (OUTPUT / "icon.svg").write_text(svg, encoding="utf-8")
    print("Created icons/icon-192.png, icons/icon-512.png and icons/icon.svg")


if __name__ == "__main__":
    main()
