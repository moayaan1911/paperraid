"""Generate PaperRaid logo (dark neon theme). One-time helper."""
from PIL import Image, ImageDraw, ImageFont
import os, math

OUT = os.path.join(os.path.dirname(__file__), "..", "assets")
os.makedirs(OUT, exist_ok=True)

BG = (13, 17, 23, 0)  # transparent
GREEN = "#3fb950"
CYAN = "#39c5cf"
PINK = "#ff6b9d"
ORANGE = "#ffa657"
WHITE = "#e6edf3"

FONT_CANDIDATES = [
    "/System/Library/Fonts/Supplemental/Arial.ttf",
    "/System/Library/Fonts/Helvetica.ttc",
    "/Library/Fonts/Arial.ttf",
]

def font(size, bold=False):
    for path in FONT_CANDIDATES:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except Exception:
                pass
    return ImageFont.load_default()

SIZE = 512
img = Image.new("RGBA", (SIZE, SIZE), BG)
d = ImageDraw.Draw(img)

cx, cy = SIZE // 2, SIZE // 2

# --- shield (raid shield concept)
# shield outline polygon (rounded-ish via many points)
def shield_points(cx, cy, w, h):
    pts = []
    steps = 60
    # top-left -> top-right arc, then taper to bottom point
    for i in range(steps + 1):
        t = i / steps
        # top edge: from -w/2 to w/2
        x = -w / 2 + t * w
        y = -h / 2
        pts.append((cx + x, cy + y))
    # right side taper to bottom point
    for i in range(steps + 1):
        t = i / steps
        x = w / 2 - t * w / 2
        y = -h / 2 + t * h
        pts.append((cx + x, cy + y))
    # left side back up
    for i in range(steps + 1):
        t = i / steps
        x = -w / 2 + t * w / 2
        y = h / 2 - t * h
        pts.append((cx + x, cy + y))
    return pts

# glow behind shield
for rad, alpha in [(210, 40), (180, 70), (150, 100)]:
    glow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((cx - rad, cy - rad, cx + rad, cy + rad), fill=(63, 185, 80, alpha))
    img = Image.alpha_composite(img, glow)
    d = ImageDraw.Draw(img)

# shield body (gradient-ish: two-tone)
shield = shield_points(cx, cy + 10, 260, 300)
d.polygon(shield, fill=(22, 27, 34, 255), outline=GREEN, width=8)

# inner document lines (paper lines)
lx = cx
for i, (y, w_, color) in enumerate([
    (cy - 30, 120, GREEN),
    (cy + 5, 150, CYAN),
    (cy + 40, 130, PINK),
    (cy + 75, 100, ORANGE),
]):
    d.line([(lx - w_ / 2, y), (lx + w_ / 2, y)], fill=color, width=10)

# "raid" slash - diagonal strike across shield
d.line([(cx - 130, cy - 120), (cx + 130, cy + 150)], fill=PINK, width=14)

# small spark/check at top
d.polygon([(cx, cy - 165), (cx + 18, cy - 145), (cx - 18, cy - 145)], fill=GREEN)

img.save(os.path.join(OUT, "logo.png"))
print("saved logo.png", img.size)
