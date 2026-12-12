"""Colourful test pictures (pure Python, no libraries): slides, members, and a web gallery page."""
import os, struct, zlib, math, sys

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)

def png(path, w, h, pix):
    raw = bytearray()
    for y in range(h):
        raw.append(0)
        for x in range(w):
            raw.extend(pix(x, y))
    def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
                + chunk(b"IDAT", zlib.compress(bytes(raw), 6)) + chunk(b"IEND", b""))

def mix(a, b, t): return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))

PAIRS = [((255, 110, 199), (123, 92, 255)), ((255, 198, 92), (255, 95, 122)), ((95, 220, 168), (40, 120, 255)),
         ((120, 80, 255), (20, 200, 255)), ((255, 140, 60), (180, 40, 140)), ((60, 200, 140), (230, 230, 90)),
         ((250, 90, 90), (90, 60, 200)), ((40, 180, 230), (250, 120, 200)), ((230, 200, 255), (100, 60, 170)), ((255, 230, 120), (60, 160, 120))]

def scene(w, h, a, b, person):
    def pix(x, y):
        c = mix(a, b, (x / w + y / h) / 2)
        cx, cy = w / 2, h * (0.38 if person else 0.5)
        r = min(w, h) * (0.2 if person else 0.28)
        d = math.hypot(x - cx, y - cy)
        if d < r: return mix(c, (255, 255, 255), 0.55)
        if person and y > h * 0.62 and abs(x - cx) < w * 0.32 * min(1, (y - h * 0.62) / (h * 0.12) + 0.4):
            return mix(c, (20, 16, 30), 0.45)
        if not person and abs(d - r * 1.35) < 6: return mix(c, (255, 255, 255), 0.3)
        return c
    return pix

def make(name, w, h, i, person=False):
    p = os.path.join(OUT, name)
    if not os.path.exists(p): png(p, w, h, scene(w, h, *PAIRS[i % len(PAIRS)], person))

for i in range(4): make("slide-%d.png" % (i + 1), 640, 640, i)
for i, n in enumerate(["01_มะลิ", "02_ต้นกล้า", "03_ใบเตย"]): make(n + ".png", 480, 640, i + 4, True)
for i in range(3): make("web-%d.png" % (i + 1), 640, 560, i + 7)
with open(os.path.join(OUT, "gallery.html"), "w", encoding="utf-8") as f:
    f.write("<!doctype html><meta charset=utf-8><title>gallery</title>" + "".join('<img src="web-%d.png">' % (i + 1) for i in range(3)) + '<img src="tiny.png">')
make("tiny.png", 40, 40, 0)
print("fixtures ok")
