#!/usr/bin/env python3
"""PHASE FLIP — OG 공유 카드(1200x630) 생성 스크립트."""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import math

W, H = 1200, 630
BG = (5, 6, 8)
CYAN = (125, 249, 255)
MAGENTA = (255, 61, 154)
AMBER = (255, 209, 102)

FONT_KR = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf"
FONT_MONO = "/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf"
FONT_MONO_B = "/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf"


def radial(w, h, color, cx, cy, r, power=2.0):
    img = Image.new("RGB", (w, h), (0, 0, 0))
    px = img.load()
    for y in range(h):
        for x in range(w):
            d = math.hypot(x - cx, y - cy) / r
            if d >= 1:
                continue
            v = (1 - d) ** power
            px[x, y] = (int(color[0] * v), int(color[1] * v), int(color[2] * v))
    return img


def spaced_text(draw, xy, text, font, fill, tracking=0):
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=font, fill=fill)
        x += draw.textlength(ch, font=font) + tracking
    return x - tracking - xy[0]


img = Image.new("RGB", (W, H), BG)

# 은은한 배경 글로우
glow = radial(W, H, (34, 14, 32), W * 0.76, H * 0.50, W * 0.62, 2.0)
img = Image.blend(img, glow, 0.85)
glow2 = radial(W, H, (10, 34, 42), W * 0.18, H * 0.40, W * 0.60, 2.0)
img = Image.blend(img, glow2, 0.55)

# 격자
grid = Image.new("RGB", (W, H), (0, 0, 0))
gd = ImageDraw.Draw(grid)
step = 60
for x in range(0, W + step, step):
    gd.line([(x, 0), (x, H)], fill=(11, 13, 17))
for y in range(0, H + step, step):
    gd.line([(0, y), (W, y)], fill=(11, 13, 17))
img = Image.blend(img, grid, 0.5)

draw = ImageDraw.Draw(img, "RGBA")

# 프레임
draw.rectangle([26, 26, W - 27, H - 27], outline=(255, 255, 255, 26), width=1)
tl = 34
for (cx, cy, dx, dy) in [(26, 26, 1, 1), (W - 27, 26, -1, 1), (26, H - 27, 1, -1), (W - 27, H - 27, -1, -1)]:
    draw.line([(cx, cy), (cx + dx * tl, cy)], fill=MAGENTA + (170,), width=2)
    draw.line([(cx, cy), (cx, cy + dy * tl)], fill=MAGENTA + (170,), width=2)

f_title = ImageFont.truetype(FONT_MONO_B, 86)
f_kor = ImageFont.truetype(FONT_KR, 27)
f_kor_s = ImageFont.truetype(FONT_KR, 22)
f_small = ImageFont.truetype(FONT_MONO, 15)
f_tag = ImageFont.truetype(FONT_MONO, 13)

LEFT = 88

# 상단 라벨
draw.ellipse([LEFT, 118, LEFT + 8, 126], fill=MAGENTA + (255,))
spaced_text(draw, (LEFT + 18, 110), "GRAVITY FLIP ARCADE  ·  1 TAP", f_tag, (140, 148, 160), 3.0)

# 타이틀
y = 156
title = "PHASE FLIP"
tracking = 4
x = LEFT
for ch in title:
    draw.text((x + 1, y + 2), ch, font=f_title, fill=(0, 0, 0, 140))
    x += draw.textlength(ch, font=f_title) + tracking
x = LEFT
for i, ch in enumerate(title):
    col = (238, 242, 246, 255) if i < 6 else MAGENTA + (255,)
    draw.text((x, y), ch, font=f_title, fill=col)
    x += draw.textlength(ch, font=f_title) + tracking

# 구분선
draw.line([(LEFT, 282), (LEFT + 150, 282)], fill=CYAN + (210,), width=2)
draw.line([(LEFT + 150, 282), (LEFT + 196, 282)], fill=AMBER + (210,), width=2)

# 카피
draw.text((LEFT, 308), "한 번의 탭으로 중력을 뒤집어라.", font=f_kor, fill=(232, 238, 242, 255))
draw.text((LEFT, 352), "위·아래 두 레인 사이를 반전하며 레이저 장벽을 피하고 코어를 모아라.", font=f_kor_s,
          fill=(136, 143, 156, 255))

# 스펙 라인
draw.text((LEFT, 434), "1 TAP START", font=f_small, fill=(164, 172, 184, 255))
draw.text((LEFT + 200, 434), "60 FPS", font=f_small, fill=(164, 172, 184, 255))
draw.text((LEFT + 320, 434), "F ~ SSS+ RANK", font=f_small, fill=(164, 172, 184, 255))
draw.text((LEFT + 506, 434), "FREE", font=f_small, fill=(164, 172, 184, 255))
draw.line([(LEFT, 468), (LEFT + 580, 468)], fill=(255, 255, 255, 18), width=1)

# 주소
draw.text((LEFT, 492), "appl3juic2.github.io/phase-flip", font=f_small, fill=(98, 106, 118, 255))

# ---- 레인 그래픽 ----
FX0, FX1 = 742, 1128
FY0, FY1 = 128, 502
FMID = (FY0 + FY1) // 2
LANE_T = FY0 + (FMID - FY0) // 2
LANE_B = FMID + (FY1 - FMID) // 2
PLAYER_X = FX0 + 74

fl = Image.new("RGBA", (W, H), (0, 0, 0, 0))
fd = ImageDraw.Draw(fl)

# 레인 틴트
fd.rectangle([FX0, FY0, FX1, FMID], fill=(125, 249, 255, 16))
fd.rectangle([FX0, FMID, FX1, FY1], fill=(255, 61, 154, 16))

# 위 레인 장벽 글로우 (x = 944)
WX = 944
fd.rectangle([WX - 26, FY0, WX + 26, FMID], fill=MAGENTA + (120,))
# 아래 레인 코어 글로우
for CX_ in (866, 992, 1034):
    fd.ellipse([CX_ - 22, LANE_B - 22, CX_ + 22, LANE_B + 22], fill=AMBER + (120,))
# 플레이어 글로우
fd.ellipse([PLAYER_X - 34, LANE_B - 34, PLAYER_X + 34, LANE_B + 34], fill=CYAN + (130,))
# 플립 빔 글로우
fd.line([(PLAYER_X, LANE_T), (PLAYER_X, LANE_B)], fill=CYAN + (110,), width=16)

fl = fl.filter(ImageFilter.GaussianBlur(16))
img.paste(Image.alpha_composite(img.convert("RGBA"), fl).convert("RGB"), (0, 0))
draw = ImageDraw.Draw(img, "RGBA")

# 필드 프레임 · 레일 · 중앙선
draw.rectangle([FX0, FY0, FX1, FY1], outline=(255, 255, 255, 36), width=2)
draw.line([(FX0, FY0), (FX1, FY0)], fill=CYAN + (160,), width=3)
draw.line([(FX0, FY1), (FX1, FY1)], fill=MAGENTA + (170,), width=3)
for tx in range(FX0 + 8, FX1, 46):
    draw.line([(tx, FY0), (tx, FY0 + 7)], fill=(255, 255, 255, 60), width=1)
    draw.line([(tx, FY1), (tx, FY1 - 7)], fill=(255, 255, 255, 60), width=1)
for dx in range(FX0 + 6, FX1, 22):
    draw.line([(dx, FMID), (dx + 8, FMID)], fill=(255, 255, 255, 54), width=2)

# 위 레인 장벽
draw.rectangle([WX - 7, FY0 + 3, WX + 7, FMID - 3], fill=MAGENTA + (240,))
draw.rectangle([WX - 2, FY0 + 5, WX + 2, FMID - 5], fill=(255, 230, 243, 240))
draw.rectangle([WX - 14, FY0 - 2, WX + 14, FY0 + 2], fill=(255, 175, 214, 240))
draw.rectangle([WX - 14, FMID - 2, WX + 14, FMID + 2], fill=(255, 175, 214, 240))
# 이동 노치
for k in (-1, 0, 1):
    yy = (FY0 + FMID) // 2 + k * 46
    draw.line([(WX - 16, yy - 6), (WX - 26, yy), (WX - 16, yy + 6)], fill=(255, 235, 246, 150), width=2)

# 아래 레인 코어 (다이아몬드)
for CX_ in (866, 1006, 1048):
    s = 11
    draw.polygon([(CX_, LANE_B - s), (CX_ + s, LANE_B), (CX_, LANE_B + s), (CX_ - s, LANE_B)],
                 fill=AMBER + (250,))
    draw.polygon([(CX_, LANE_B - 5), (CX_ + 5, LANE_B), (CX_, LANE_B + 5), (CX_ - 5, LANE_B)],
                 fill=(255, 248, 224, 250))

# 플레이어: 아래 레인 현재 위치 + 위 레인 고스트 (플립 직후)
draw.line([(PLAYER_X, LANE_T), (PLAYER_X, LANE_B)], fill=CYAN + (110,), width=5)
draw.ellipse([PLAYER_X - 26, LANE_T - 26, PLAYER_X + 26, LANE_T + 26], outline=CYAN + (120,), width=2)
draw.ellipse([PLAYER_X - 15, LANE_T - 15, PLAYER_X + 15, LANE_T + 15], fill=CYAN + (70,))
# 수평 잔상
for i in range(1, 6):
    rr = 20 - i * 2
    draw.ellipse([PLAYER_X - i * 15 - rr, LANE_B - rr, PLAYER_X - i * 15 + rr, LANE_B + rr],
                 fill=CYAN + (max(8, 46 - i * 8),))
# 현재 오비
draw.ellipse([PLAYER_X - 23, LANE_B - 23, PLAYER_X + 23, LANE_B + 23], outline=CYAN + (255,), width=3)
draw.ellipse([PLAYER_X - 10, LANE_B - 10, PLAYER_X + 10, LANE_B + 10], fill=(255, 255, 255, 255))

# 파티클
sparks = [(PLAYER_X - 6, LANE_B - 34, 3), (PLAYER_X + 26, LANE_B - 26, 2), (PLAYER_X - 30, LANE_B + 20, 2),
          (PLAYER_X + 12, LANE_B + 34, 3), (WX - 28, FY0 + 40, 2), (866, LANE_B - 26, 2)]
for (sx, sy, sz) in sparks:
    col = AMBER + (210,) if sz % 2 else CYAN + (210,)
    draw.ellipse([sx - sz, sy - sz, sx + sz, sy + sz], fill=col)

# 상단 HUD 미니 (SCORE / RANK)
f_hud = ImageFont.truetype(FONT_MONO_B, 20)
f_hud_l = ImageFont.truetype(FONT_MONO, 10)
draw.text((FX0, FY0 - 28), "SCORE", font=f_hud_l, fill=(93, 99, 112, 255))
draw.text((FX0 + 52, FY0 - 33), "3,280", font=f_hud, fill=(255, 255, 255, 255))
draw.text((FX1 - 64, FY0 - 28), "RANK", font=f_hud_l, fill=(93, 99, 112, 255))
draw.text((FX1 - 38, FY0 - 37), "A", font=ImageFont.truetype(FONT_MONO_B, 26), fill=MAGENTA + (255,))

img.save("/workspace/projects/phase-flip/og.png", "PNG", optimize=True)
print("saved", img.size)
