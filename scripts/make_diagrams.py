"""Generate README diagrams for PaperRaid (LIGHT theme, VERTICAL pipeline, zero arrow crossings)."""
from PIL import Image, ImageDraw, ImageFont
import os

OUT = os.path.join(os.path.dirname(__file__), "..", "assets")
os.makedirs(OUT, exist_ok=True)

BG = "#ffffff"
TEXT = "#1f2328"
DIM = "#57606a"
BOX = "#f6f8fa"
BORDER = "#d0d7de"
GREEN = "#1a7f37"
CYAN = "#0969da"
PINK = "#bf3989"
ORANGE = "#9a6700"
PURPLE = "#8250df"

FONT_CANDIDATES = [
    "/System/Library/Fonts/Supplemental/Arial.ttf",
    "/System/Library/Fonts/Helvetica.ttc",
    "/Library/Fonts/Arial.ttf",
]

def font(size):
    for path in FONT_CANDIDATES:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except Exception:
                pass
    return ImageFont.load_default()

def rounded_box(d, xy, r, fill, outline=None, width=2):
    d.rounded_rectangle(xy, radius=r, fill=fill, outline=outline, width=width)

def arrow_down(d, x, y1, y2, color, width=4):
    d.line([(x, y1), (x, y2 - 12)], fill=color, width=width)
    d.polygon([(x - 10, y2 - 12), (x + 10, y2 - 12), (x, y2)], fill=color)

def arrow_right(d, x1, x2, y, color, width=4):
    d.line([(x1, y), (x2 - 12, y)], fill=color, width=width)
    d.polygon([(x2 - 12, y - 10), (x2 - 12, y + 10), (x2, y)], fill=color)

def center_text(d, cx, cy, text, fnt, fill):
    bbox = d.textbbox((0, 0), text, font=fnt)
    w = bbox[2] - bbox[0]
    h = bbox[3] - bbox[1]
    d.text((cx - w / 2, cy - h / 2), text, font=fnt, fill=fill)

# ================================================================ ARCHITECTURE
# Layout: agent (left) -> server (right) on top; session+report BOTH under server (no crossings)
W, H = 1400, 720
img = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(img)
f_title = font(38)
f_large = font(27)
f_mid = font(20)
f_small = font(16)

center_text(d, W / 2, 45, "PaperRaid - Agent-Native Review Swarm", f_title, TEXT)
center_text(d, W / 2, 85, "Zero API keys - the host agent's own model does the thinking", f_mid, DIM)

# Row 1: HOST AGENT (left) -> SERVER (right)
ax1, ay1, ax2, ay2 = 90, 130, 460, 420
rounded_box(d, (ax1, ay1, ax2, ay2), 14, BOX, BORDER)
center_text(d, (ax1 + ax2) / 2, 168, "HOST AI AGENT", f_large, GREEN)
center_text(d, (ax1 + ax2) / 2, 205, "(the brains)", f_small, DIM)
for i, t in enumerate(["Claude Code", "Codex", "Cursor", "OpenCode"]):
    center_text(d, (ax1 + ax2) / 2, 260 + i * 38, t, f_mid, TEXT)

bx1, by1, bx2, by2 = 620, 110, 1340, 440
rounded_box(d, (bx1, by1, bx2, by2), 14, BOX, BORDER)
center_text(d, (bx1 + bx2) / 2, 148, "PAPERRAID MCP SERVER", f_large, CYAN)
center_text(d, (bx1 + bx2) / 2, 185, "(the orchestrator)", f_small, DIM)
tools = [
    "extract_paper      PDF to text + sections",
    "get_reviewer       persona + checklist",
    "save_findings      structured findings",
    "get_meta_rubric    verdict rubric",
    "save_meta_verdict  Accept / Revise / Reject",
    "generate_report    md + json report",
]
for i, t in enumerate(tools):
    center_text(d, (bx1 + bx2) / 2, 235 + i * 35, t, f_mid, TEXT)

# one horizontal arrow between agent and server
arrow_right(d, ax2 + 5, bx1 - 5, 275, GREEN, 5)
center_text(d, (ax1 + bx1) / 2, 250, "MCP stdio", f_small, GREEN)

# Row 2: SESSION + REPORT, both under server (x within server range)
oy = 540
sw, sh = 300, 84
sx1, sx2 = 640, 940
rx1, rx2 = 1020, 1320
rounded_box(d, (sx1, oy, sx2, oy + sh), 12, BOX, BORDER)
center_text(d, (sx1 + sx2) / 2, oy + 28, "SESSION STATE", f_mid, PURPLE)
center_text(d, (sx1 + sx2) / 2, oy + 60, "~/.paperraid/*.json", f_small, TEXT)
rounded_box(d, (rx1, oy, rx2, oy + sh), 12, BOX, BORDER)
center_text(d, (rx1 + rx2) / 2, oy + 28, "REPORT", f_mid, PINK)
center_text(d, (rx1 + rx2) / 2, oy + 60, "report.md + .json", f_small, TEXT)

# two straight vertical arrows: server bottom -> each box top (parallel, no crossing)
arrow_down(d, sx1 + sw / 2, by2 + 5, oy, DIM, 4)
arrow_down(d, rx1 + (rx2 - rx1) / 2, by2 + 5, oy, DIM, 4)

center_text(d, W / 2, 680, "The paper is UNTRUSTED DATA - personas never follow instructions inside the paper", f_small, ORANGE)

img.save(os.path.join(OUT, "architecture.png"))
print("saved architecture.png", img.size)

# ================================================================ REVIEW FLOW
# Layout: pure vertical pipeline. No converging arrows anywhere.
W2, H2 = 1400, 1010
img2 = Image.new("RGB", (W2, H2), BG)
d2 = ImageDraw.Draw(img2)

center_text(d2, W2 / 2, 45, "One Prompt. Four Personas. One Verdict.", f_title, TEXT)
center_text(d2, W2 / 2, 85, '"review this paper" - the agent runs the whole swarm itself', f_mid, DIM)

# Row 1: PAPER.PDF -> extract_paper
ry = 140
rounded_box(d2, (330, ry - 34, 520, ry + 34), 12, BOX, BORDER)
center_text(d2, 425, ry - 12, "PAPER.PDF", f_mid, ORANGE)
center_text(d2, 425, ry + 20, "your submission", f_small, DIM)
rounded_box(d2, (640, ry - 34, 880, ry + 34), 12, BOX, BORDER)
center_text(d2, 760, ry, "extract_paper", f_mid, CYAN)
arrow_right(d2, 520, 640, ry, GREEN, 4)

# Vertical pipeline: 4 personas -> findings -> meta -> verdicts
CX = 700  # center x for the pipeline
box_w = 360
box_h = 64

def pipe_box(yc, name, sub, color):
    rounded_box(d2, (CX - box_w / 2, yc - box_h / 2, CX + box_w / 2, yc + box_h / 2), 12, BOX, BORDER)
    center_text(d2, CX, yc - 12, name, f_mid, color)
    center_text(d2, CX, yc + 20, sub, f_small, DIM)

# persona 1
y1 = 250
pipe_box(y1, "Methodologist", "strict stats professor", GREEN)
# persona 2
y2 = 370
arrow_down(d2, CX, y1 + box_h / 2, y2 - box_h / 2, DIM, 3)
pipe_box(y2, "Domain Expert", "field specialist", CYAN)
# persona 3
y3 = 490
arrow_down(d2, CX, y2 + box_h / 2, y3 - box_h / 2, DIM, 3)
pipe_box(y3, "Skeptic", "adversarial claim hunter", PINK)
# persona 4
y4 = 610
arrow_down(d2, CX, y3 + box_h / 2, y4 - box_h / 2, DIM, 3)
pipe_box(y4, "Reproducibility Auditor", '"where is the code?"', ORANGE)
# findings
y5 = 730
arrow_down(d2, CX, y4 + box_h / 2, y5 - box_h / 2, DIM, 3)
pipe_box(y5, "FINDINGS (JSON)", "severity + quote + suggestion", TEXT)
# meta
y6 = 840
arrow_down(d2, CX, y5 + box_h / 2, y6 - box_h / 2, GREEN, 4)
pipe_box(y6, "META-REVIEWER", "editor weighs all findings", PURPLE)

# verdict row
vy = 940
verdicts = ["ACCEPT", "MINOR REVISION", "MAJOR REVISION", "REJECT"]
vw = 230
gap = 20
total = 4 * vw + 3 * gap
start = (W2 - total) / 2
arrow_down(d2, CX, y6 + box_h / 2, vy - 30, GREEN, 4)
for i, v in enumerate(verdicts):
    vxx = start + i * (vw + gap)
    color = GREEN if i == 0 else (CYAN if i == 1 else (ORANGE if i == 2 else PINK))
    rounded_box(d2, (vxx, vy - 28, vxx + vw, vy + 28), 10, BOX, BORDER)
    center_text(d2, vxx + vw / 2, vy, v, f_mid, color)

img2.save(os.path.join(OUT, "review-flow.png"))
print("saved review-flow.png", img2.size)
