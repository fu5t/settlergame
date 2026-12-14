# Draws the village buildings that have no picture by the owner yet, in the style of the owner's art
# (isometric, thatch roofs, timber frames, stone bases, warm browns), one picture per stage:
# <type>0.png = building site, <type>1..3.png = levels; the Hut is hut2..hut4 by hall level (hall 1 and the
# house levels are the owner's own pictures; house0.png is the house's building site).
# Pictures are drawn at screen size (one pixel = one screen pixel at zoom 1, the same pixel size as the
# owner's pictures after the game shrinks them). Canvas: (48*size + 32) wide; the middle of the plot is at
# (width / 2, height - 12*size - 16). Pure magenta (255,0,255) and dark magenta (170,0,170) are banner
# cloth: the game paints them in the owner's realm colour.
# Usage: python3 scripts/building-gen.py src/art/buildings/gen   (needs numpy and Pillow)
import sys, math, os
import numpy as np
from PIL import Image

def hsh(*a):
  x = 0x9e3779b1
  for v in a:
    x = ((x ^ (int(v) & 0xffffffff)) * 0x85ebca6b) & 0xffffffff
    x ^= x >> 13
    x = (x * 0xc2b2ae35) & 0xffffffff
    x ^= x >> 16
  return (x & 0xffff) / 65535

THATCH = [(244, 196, 92), (226, 168, 62), (200, 138, 44), (160, 104, 34), (112, 72, 26)]
TIMBER = [(126, 80, 42), (96, 60, 30), (66, 42, 22)]
PLASTER = [(238, 218, 170), (224, 200, 150), (206, 180, 130)]
STONE = [(172, 166, 154), (146, 140, 128), (118, 112, 104), (84, 80, 76)]
PLANK = [(172, 116, 64), (152, 100, 54), (130, 84, 44), (94, 60, 32)]
SHINGLE = [(200, 124, 64), (174, 104, 52), (144, 84, 42), (102, 58, 30)]
SLATE = [(124, 132, 146), (100, 108, 122), (76, 82, 96), (54, 58, 70)]
OUTLINE = (46, 30, 18)
K = 1.45
BANNER = (255, 0, 255)
BANNER2 = (170, 0, 170)

def shade(c, f):
  return tuple(max(0, min(255, int(round(v * f)))) for v in c)

class Pic:
  def __init__(s, size):
    s.s = size
    s.W = 48 * size + 32
    s.H = {1: 96, 2: 160, 3: 224}[size]
    s.ax = s.W // 2
    s.ay = s.H - 12 * size - 16
    s.c = np.zeros((s.H, s.W, 4), np.uint8)

  def P(s, x, y, z):
    # Buildings are drawn a bit larger than their plot (K), like the owner's pictures.
    c = 8 * s.s
    x = c + (x - c) * K; y = c + (y - c) * K; z = z * K
    return (s.ax + (x - y), s.ay + (x + y) / 2 - 8 * s.s - z)

  def put(s, X, Y, col):
    if col is None: return
    X = int(X); Y = int(Y)
    if 0 <= X < s.W and 0 <= Y < s.H:
      s.c[Y, X, :3] = col[:3]
      s.c[Y, X, 3] = 255

  def rect(s, X, Y, w, h, col):
    for j in range(int(h)):
      for i in range(int(w)): s.put(X + i, Y + j, col)

  def face(s, O, U, V, tex, tri=False):
    p0 = np.array(s.P(*O))
    pu = np.array(s.P(O[0] + U[0], O[1] + U[1], O[2] + U[2])) - p0
    pv = np.array(s.P(O[0] + V[0], O[1] + V[1], O[2] + V[2])) - p0
    M = np.array([[pu[0], pv[0]], [pu[1], pv[1]]])
    if abs(np.linalg.det(M)) < 1e-6: return
    Mi = np.linalg.inv(M)
    pts = [p0, p0 + pu, p0 + pv, p0 + pu + pv]
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    Lu = math.hypot(U[0], U[1]) or abs(U[2]); Lv = math.sqrt(V[0] ** 2 + V[1] ** 2 + V[2] ** 2)
    su = math.hypot(*pu); sv = math.hypot(*pv)
    for Y in range(int(math.floor(min(ys))) - 1, int(math.ceil(max(ys))) + 1):
      for X in range(int(math.floor(min(xs))) - 1, int(math.ceil(max(xs))) + 1):
        a, b = Mi @ np.array([X + 0.5 - p0[0], Y + 0.5 - p0[1]])
        e = 1e-6
        if a < -e or b < -e or a > 1 + e or b > 1 + e: continue
        if tri and a + b > 1 + e: continue
        col = tex(a, b, Lu, Lv, su, sv, X, Y)
        s.put(X, Y, col)

  def line(s, A, B, col):
    (x0, y0), (x1, y1) = s.P(*A), s.P(*B)
    n = int(max(abs(x1 - x0), abs(y1 - y0))) + 1
    for k in range(n + 1):
      t = k / max(1, n)
      s.put(math.floor(x0 + (x1 - x0) * t), math.floor(y0 + (y1 - y0) * t), col)

  def stamp(s, x, y, z, rows, pal):
    """Paint a small sprite whose bottom-middle stands on world point (x, y, z)."""
    X, Y = s.P(x, y, z)
    h = len(rows); w = max(len(r) for r in rows)
    for j, r in enumerate(rows):
      for i, ch in enumerate(r):
        if ch in pal: s.put(round(X) - w // 2 + i, round(Y) - h + j, pal[ch])

  def outline(s):
    a = s.c[:, :, 3] > 0
    n = np.zeros_like(a)
    n[1:] |= a[:-1]; n[:-1] |= a[1:]; n[:, 1:] |= a[:, :-1]; n[:, :-1] |= a[:, 1:]
    m = n & ~a
    s.c[m] = (*OUTLINE, 255)

  def save(s, path):
    s.outline()
    Image.fromarray(s.c, 'RGBA').save(path, optimize=True)

# ---- wall and roof textures ----

def wall_tex(kind, L, H, light, decals=(), seed=0, plinth=3):
  def tex(a, b, Lu, Lv, su, sv, X, Y):
    u = a * L; v = b * H
    for d in decals:
      c = d(u, v)
      if c is not None: return shade(c, light)
    if kind in ('plaster', 'timber') and v < plinth:
      return shade(stone_px(u, v, seed), light)
    if kind == 'plaster' or kind == 'timber':
      top = v > H - 2
      post = u < 1.5 or u > L - 1.5 or (abs((u % 10) - 5) < 0.8 and 3 < u < L - 3)
      mid = abs(v - (plinth + (H - plinth) * 0.55)) < 0.8
      brace = False
      cell = int(u // 10)
      if (cell + seed) % 2 == 0 and v > plinth:
        fu = (u % 10) / 10; fv = (v - plinth) / max(1, (H - plinth) * 0.55)
        brace = fv < 1 and abs(fu - fv) < 0.1
      if top or post or mid or brace:
        return shade(TIMBER[1] if not top else TIMBER[2], light)
      base = PLASTER[0] if hsh(X, Y, 7) > 0.18 else PLASTER[1]
      return shade(base, light)
    if kind == 'plank':
      board = int(u // 3)
      if u % 3 < 0.7: return shade(PLANK[3], light)
      tone = PLANK[int(hsh(board, seed) * 3)]
      if hsh(board, int(v // 5), 3) > 0.93: tone = PLANK[3]
      return shade(tone, light)
    if kind == 'log':
      row = int(v // 3); f = v % 3
      if f < 0.9: return shade(TIMBER[2], light)
      if f > 2.2: return shade(PLANK[0], light)
      return shade(PLANK[1] if hsh(row, int(u // 7), seed) > 0.4 else PLANK[2], light)
    if kind == 'stone':
      return shade(stone_px(u, v, seed), light)
    if kind == 'darkstone':
      return shade(shade(stone_px(u, v, seed), 0.72), light)
    return shade((255, 0, 0), light)
  return tex

def stone_px(u, v, seed=0):
  row = int(v // 3)
  off = 3 if row % 2 else 0
  if v % 3 < 0.8: return STONE[3]
  if (u + off) % 6 < 0.8: return STONE[3]
  blk = int((u + off) // 6)
  return STONE[int(hsh(blk, row, seed) * 3)]

def roof_tex(kind, light):
  def tex(a, b, Lu, Lv, su, sv, X, Y):
    s = b * sv  # screen px from eave up the slope
    t = a * su  # screen px along the eave
    if s > sv - 1.6: return shade(TIMBER[1], light)  # ridge beam
    if kind == 'thatch':
      if s < 1.2: return shade(THATCH[4], light)
      band = int((s - 1.2) // 4); f = (s - 1.2) % 4
      jag = hsh(int(t), band) * 1.6
      if f < 0.6 + jag * 0.6: return shade(THATCH[3], light)
      n = hsh(int(t), band, 9)
      tone = THATCH[0] if (f > 2.6 and n > 0.4) else (THATCH[1] if n > 0.25 else THATCH[2])
      if hsh(int(t) // 2, int(s), 5) > 0.92: tone = THATCH[2]
      return shade(tone, light)
    pal = SHINGLE if kind == 'shingle' else SLATE
    row = int(s // 3); f = s % 3
    off = 2 if row % 2 else 0
    if f < 0.8: return shade(pal[3], light)
    if (t + off) % 4 < 0.8: return shade(pal[2], light)
    return shade(pal[0] if f > 2 else pal[1], light)
  return tex

def plain(col):
  return lambda *a: col

# ---- building parts ----

def box(p, x0, y0, w, d, z0, h, kind='plaster', decx=(), decy=(), seed=0, plinth=3):
  """Walls of a box: the left (lit) face at y = y0 + d and the right (shaded) face at x = x0 + w."""
  x1 = x0 + w; y1 = y0 + d
  p.face((x0, y1, z0), (w, 0, 0), (0, 0, h), wall_tex(kind, w, h, 1.0, decy, seed, plinth))
  p.face((x1, y0, z0), (0, d, 0), (0, 0, h), wall_tex(kind, d, h, 0.8, decx, seed + 1, plinth))

def flat_top(p, x0, y0, w, d, z, col):
  p.face((x0, y0, z), (w, 0, 0), (0, d, 0), plain(col))

def roof(p, x0, y0, w, d, zt, ridge='x', pitch=1.0, oh=2, kind='thatch', gable='plaster', hip=False):
  """A gable roof on a box (x0, y0, w, d) whose walls end at height zt."""
  x1 = x0 + w; y1 = y0 + d
  if ridge == 'x':
    half = d / 2 + oh
    rz = zt + pitch * d / 2
    ez = zt - pitch * oh
    # back slope, gable wall, front slope, bargeboard
    p.face((x0 - oh, y0 - oh, ez), (w + 2 * oh, 0, 0), (0, half, rz - ez), roof_tex(kind, 0.7))
    p.face((x1, y0, zt), (0, d, 0), (0, d / 2, pitch * d / 2), wall_tex(gable, d, pitch * d / 2, 0.8, (), 5, 0), tri=True)
    p.face((x0 - oh, y1 + oh, ez), (w + 2 * oh, 0, 0), (0, -half, rz - ez), roof_tex(kind, 1.0))
    p.line((x1 + oh, y1 + oh, ez), (x1 + oh, y0 + d / 2, rz), TIMBER[2])
    p.line((x1 + oh, y0 + d / 2, rz), (x1 + oh, y0 - oh, ez), TIMBER[2])
  else:
    half = w / 2 + oh
    rz = zt + pitch * w / 2
    ez = zt - pitch * oh
    p.face((x0 - oh, y0 - oh, ez), (0, d + 2 * oh, 0), (half, 0, rz - ez), roof_tex(kind, 0.6))
    p.face((x0, y1, zt), (w, 0, 0), (w / 2, 0, pitch * w / 2), wall_tex(gable, w, pitch * w / 2, 1.0, (), 6, 0), tri=True)
    p.face((x1 + oh, y0 - oh, ez), (0, d + 2 * oh, 0), (-half, 0, rz - ez), roof_tex(kind, 0.85))
    p.line((x1 + oh, y1 + oh, ez), (x0 + w / 2, y1 + oh, rz), TIMBER[2])
    p.line((x0 + w / 2, y1 + oh, rz), (x0 - oh, y1 + oh, ez), TIMBER[2])

def pyramid(p, x0, y0, w, d, zt, rise, kind='thatch', oh=2):
  cx, cy = x0 + w / 2, y0 + d / 2
  ez = zt - oh * 0.6
  A = (x0 - oh, y1_ := y0 + d + oh, ez)
  B = (x0 + w + oh, y0 + d + oh, ez)
  C = (x0 + w + oh, y0 - oh, ez)
  top = (cx, cy, zt + rise)
  def tri(P0, P1, light):
    p.face(P0, tuple(P1[i] - P0[i] for i in range(3)), tuple(top[i] - P0[i] for i in range(3)), roof_tex(kind, light), tri=True)
  tri(A, B, 1.0)
  tri(C, B, 0.82)

def door(u0, w, h, arch=False):
  def d(u, v):
    if u0 <= u < u0 + w and v < h:
      if u < u0 + 0.8 or u > u0 + w - 0.8 or v > h - 0.8: return TIMBER[2]
      if abs(v - h * 0.35) < 0.5: return (60, 56, 52)
      return PLANK[2] if int(u - u0) % 2 else PLANK[3]
    return None
  return d

def window(u0, v0, w=3, h=3, glow=False):
  def d(u, v):
    if u0 - 0.8 <= u < u0 + w + 0.8 and v0 - 0.8 <= v < v0 + h + 0.8:
      if u < u0 or u >= u0 + w or v < v0 or v >= v0 + h: return TIMBER[2]
      if abs(u - (u0 + w / 2)) < 0.5 or abs(v - (v0 + h / 2)) < 0.5: return TIMBER[1]
      return (236, 196, 110) if glow else (58, 62, 70)
    return None
  return d

def sign(u0, v0, col=(220, 190, 120)):
  def d(u, v):
    if u0 <= u < u0 + 4 and v0 <= v < v0 + 3:
      if u < u0 + 0.8 or u > u0 + 3.2 or v < v0 + 0.8 or v > v0 + 2.2: return TIMBER[2]
      return col
    return None
  return d

def banner_cloth(u0, v0, w=3, h=6):
  def d(u, v):
    if u0 <= u < u0 + w and v0 - h <= v < v0:
      if v >= v0 - 0.9: return TIMBER[2]
      return BANNER2 if (u < u0 + 0.9 or (v0 - v) > h - 1.2) else BANNER
    return None
  return d

def chimney(p, x, y, z0, h):
  box(p, x, y, 3, 3, z0, h, 'stone')
  flat_top(p, x, y, 3, 3, z0 + h, STONE[3])

def post(p, x, y, z0, h, col=TIMBER[1]):
  X, Y = p.P(x, y, z0)
  for k in range(int(h)): p.put(X, Y - k, col)
  p.put(X + 1, Y - h + 1, shade(col, 0.8))

def fence(p, A, B, z=0, h=4, posts=4, col=TIMBER[0]):
  n = max(1, int(round(math.hypot(B[0] - A[0], B[1] - A[1]) / posts)))
  for k in range(n + 1):
    t = k / n
    post(p, A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, z, h + 1, TIMBER[1])
  p.line((A[0], A[1], z + h), (B[0], B[1], z + h), col)
  p.line((A[0], A[1], z + h - 2), (B[0], B[1], z + h - 2), col)

def flag(p, x, y, z, h=10):
  post(p, x, y, z, h, TIMBER[2])
  X, Y = p.P(x, y, z + h)
  for j in range(4):
    for i in range(5 - (j % 2)):
      p.put(X + 1 + i, Y + j, BANNER2 if j == 3 else BANNER)

S_PAL = {
  'k': OUTLINE, 'b': PLANK[1], 'B': PLANK[3], 'l': PLANK[0], 'i': (90, 90, 96), 'I': (150, 150, 160),
  's': (214, 196, 150), 'S': (176, 156, 112), 'g': STONE[1], 'G': STONE[0], 'd': STONE[2], 'w': (240, 236, 226),
  'W': (196, 190, 180), 'r': (190, 64, 40), 'o': (232, 150, 60), 'y': (250, 220, 110), 'c': (120, 70, 38),
  'C': (82, 48, 26), 'h': (150, 96, 54), 'n': (60, 40, 24), 'e': (90, 140, 60), 'E': (60, 104, 44),
  'v': (196, 204, 214), 'V': (150, 162, 180), 'm': (180, 220, 255), 'q': (120, 200, 240), 'p': (214, 120, 160),
  't': (226, 176, 120), 'x': (40, 36, 34), 'a': (236, 120, 40), 'f': BANNER, 'F': BANNER2,
}
BARREL = ['kkkk', 'kbbk', 'kiik', 'kbbk', 'kBBk', 'kkkk']
CRATE = ['kkkkk', 'kllbk', 'klbbk', 'kbbBk', 'kkkkk']
SACK = [' kk ', 'kssk', 'ksSk', 'kSSk', ' kk ']
STONES = [' kkk  ', 'kGgdk ', 'kgddkk', 'kddgGk', 'kkkkkk']
LOGS = ['kkkkkkk', 'ktkctkk', 'kctktck', 'kkkkkkk']
ANVIL = ['kkkkkk', 'kiIIik', ' kiik ', 'kiiiik', 'kkkkkk']
COW = ['  kk     ', ' kWwkkkkk', 'kwwwwxwwk', 'kxwwwwxwk', ' kwwwwwk ', ' k k  k k']
HORSE = ['k        ', 'kck      ', 'kcckkkkk ', ' kcccccck', '  kcccck ', '  k k k k']
CHICK = [' kk', 'kwwk', 'kwwk', ' kk']
HIDE = ['kkkkk', 'khthk', 'ktttk', 'khthk', 'kkkkk']
ANTLER = ['k k k', 'kkkkk', ' kck ']
PUMPKIN = [' e ', 'kok', 'kak']
HERB = ['e E', 'EeE', ' e ']
FLOWER = ['p y', 'eEe']
BELL = [' kk ', 'kyyk', 'kyyk', 'kkkk']
RUNE = ['q', 'm', 'q']
STATUE = [' kk ', 'kGGk', 'kGdk', ' kk ', 'kGGk', 'kGdGk', 'kGGdk', ' kGk', ' kGk', 'kGGk']

def tree(p, x, y, z=0, silver=False, h=14):
  trunk = (210, 210, 214) if silver else TIMBER[1]
  X, Y = p.P(x, y, z)
  X = round(X); Y = round(Y)
  for k in range(h // 2): p.put(X, Y - k, trunk); p.put(X + 1, Y - k, shade(trunk, 0.8))
  cols = [(200, 220, 230), (160, 186, 206), (120, 146, 176)] if silver else [(98, 150, 70), (70, 120, 52), (48, 88, 40)]
  r = h // 2.5
  cy = Y - h // 2 - r + 2
  for j in range(-int(r) - 1, int(r) + 2):
    for i in range(-int(r) - 1, int(r) + 2):
      d = (i / r) ** 2 + (j / (r * 1.1)) ** 2
      if d <= 1 + hsh(i, j, x) * 0.25:
        tone = cols[0] if (i + j) < -r * 0.3 else (cols[1] if d < 0.7 or i < 0 else cols[2])
        if hsh(i * 3, j, y) > 0.85: tone = cols[2]
        p.put(X + i, cy + j, tone)

# ---- building site (stage 0) ----

def site(p, x0, y0, w, d, h):
  """A building going up: low frame walls, scaffold poles and piles of timber and stone."""
  hh = max(4, int(h * 0.45))
  box(p, x0, y0, w, d, 0, hh, 'plank', seed=3)
  for (x, y) in ((x0, y0 + d), (x0 + w, y0 + d), (x0 + w, y0), (x0 + w / 2, y0 + d), (x0 + w, y0 + d / 2)):
    post(p, x, y, 0, h + 4, TIMBER[0])
  p.line((x0, y0 + d, h), (x0 + w, y0 + d, h), TIMBER[1])
  p.line((x0 + w, y0 + d, h), (x0 + w, y0, h), TIMBER[1])
  p.line((x0, y0 + d, hh + 1), (x0 + w, y0 + d, hh + 1), PLANK[0])
  S = p.s * 16
  p.stamp(S - 4, S - 2, 0, LOGS, S_PAL)
  p.stamp(4, S - 3, 0, STONES, S_PAL)
  p.stamp(S - 3, S / 2 + 2, 0, CRATE, S_PAL)

# ---- the buildings ----

def cottage(p, lvl, x0, y0, w, d, h, wall='plaster', roofk='thatch', ridge='y', decy=(), decx=(), seed=0, pitch=1.0):
  box(p, x0, y0, w, d, 0, h, wall, decx=decx, decy=decy, seed=seed)
  roof(p, x0, y0, w, d, h, ridge=ridge, pitch=pitch, kind=roofk, gable=wall if wall != 'stone' else 'plank')

def dr(u, w=4, h=8): return door(u, w, h)

def b_mill(p, lvl):
  # Windmill: stone base, timber body, thatch cap, sails.
  box(p, 9, 9, 14, 14, 0, 10, 'stone', decy=[dr(5)], decx=[window(5, 5)])
  box(p, 10, 10, 12, 12, 10, 12 + 2 * lvl, 'plank', decy=[window(4, 4)], seed=2)
  zt = 22 + 2 * lvl
  pyramid(p, 10, 10, 12, 12, zt, 10, 'thatch')
  cx, cy = p.P(16 + 7, 22 + 1, zt - 2)
  cx = round(cx); cy = round(cy)
  L = 20 + 2 * lvl
  for ang in (0.6, 2.17, 3.74, 5.31):
    dx, dy = math.cos(ang), math.sin(ang)
    for k in range(L):
      X = cx + dx * k; Y = cy + dy * k
      p.put(X, Y, TIMBER[2])
      if k > 3:
        for q in range(1, 4):
          p.put(X - dy * q, Y + dx * q, (226, 214, 184) if (k + q) % 3 else TIMBER[1])
  p.rect(cx - 1, cy - 1, 3, 3, TIMBER[2])
  if lvl >= 2: p.stamp(5, 26, 0, SACK, S_PAL); p.stamp(8, 28, 0, SACK, S_PAL)
  if lvl >= 3: p.stamp(26, 27, 0, CRATE, S_PAL); flag(p, 16, 16, zt + 10, 6)

def b_bakery(p, lvl):
  cottage(p, lvl, 6, 8, 18, 16, 12, decy=[dr(7), window(2, 5), window(13, 5, glow=True)], decx=[window(6, 5, glow=True)], ridge='x')
  chimney(p, 18, 12, 12, 12)
  # bread oven: a stone dome on the right
  for j in range(6):
    X, Y = p.P(27, 18, 0)
    for i in range(-5 + j // 2, 6 - j // 2):
      p.put(X + i, Y - j - 1, STONE[1] if i < 2 else STONE[2])
  X, Y = p.P(27, 18, 0)
  p.rect(X - 1, Y - 3, 3, 2, (232, 120, 40))
  if lvl >= 2: p.stamp(4, 28, 0, SACK, S_PAL); p.stamp(26, 27, 0, LOGS, S_PAL)
  if lvl >= 3: p.stamp(8, 29, 0, BARREL, S_PAL); flag(p, 6, 24, 12, 8)

def b_sawmill(p, lvl):
  # open shed on posts with a big saw, log pile
  for (x, y) in ((6, 6), (6, 22), (22, 22), (22, 6)): post(p, x, y, 0, 12, TIMBER[1])
  box(p, 6, 6, 16, 16, 0, 3, 'plank', seed=4)
  roof(p, 6, 6, 16, 16, 12, ridge='x', pitch=0.8, kind='thatch' if lvl < 3 else 'shingle', gable='plank')
  X, Y = p.P(16, 22, 3)
  for k in range(-4, 5):
    for j in range(-4, 5):
      if k * k + j * j <= 16: p.put(X + k, Y - 7 + j, (180, 184, 190) if k * k + j * j > 4 else (120, 124, 130))
  p.stamp(26, 12, 0, LOGS, S_PAL); p.stamp(28, 16, 0, LOGS, S_PAL)
  if lvl >= 2: p.stamp(27, 24, 0, LOGS, S_PAL); p.stamp(6, 28, 0, CRATE, S_PAL)
  if lvl >= 3: p.stamp(10, 29, 0, LOGS, S_PAL); p.stamp(24, 6, 0, LOGS, S_PAL)

def b_smelter(p, lvl):
  box(p, 6, 8, 16, 16, 0, 12, 'stone', decy=[dr(6, 4, 6)], decx=[window(6, 5, glow=True)])
  roof(p, 6, 8, 16, 16, 12, ridge='x', pitch=0.7, kind='slate', gable='stone')
  box(p, 22, 10, 6, 6, 0, 14 + 2 * lvl, 'darkstone')
  flat_top(p, 22, 10, 6, 6, 14 + 2 * lvl, (210, 90, 30))
  X, Y = p.P(22 + 6, 13, 3)
  p.rect(X - 2, Y - 3, 3, 3, (250, 160, 60))
  p.stamp(4, 28, 0, STONES, S_PAL)
  if lvl >= 2: p.stamp(26, 26, 0, LOGS, S_PAL)
  if lvl >= 3: chimney(p, 10, 12, 16, 8); p.stamp(10, 30, 0, CRATE, S_PAL)

def b_smithy(p, lvl):
  # forge house with an open lean-to and anvil
  cottage(p, lvl, 4, 6, 16, 16, 12, wall='plaster' if lvl < 3 else 'stone', roofk='thatch' if lvl < 2 else 'shingle', decy=[dr(6), window(12, 5)], decx=[window(6, 5, glow=True)], ridge='x', seed=2)
  chimney(p, 8, 9, 14, 10)
  for (x, y) in ((20, 6), (28, 6), (28, 22)): post(p, x, y, 0, 9, TIMBER[1])
  p.face((20, 4, 11), (10, 0, 0), (0, 20, -2), roof_tex('thatch', 0.85))
  p.stamp(24, 16, 0, ANVIL, S_PAL)
  X, Y = p.P(25, 10, 0)
  p.rect(X - 2, Y - 4, 5, 3, STONE[2]); p.rect(X - 1, Y - 5, 3, 1, (250, 150, 50))
  if lvl >= 2: p.stamp(26, 26, 0, BARREL, S_PAL)
  if lvl >= 3: p.stamp(6, 28, 0, CRATE, S_PAL); p.stamp(28, 27, 0, LOGS, S_PAL)

def b_storehouse(p, lvl):
  cottage(p, lvl, 4, 6, 22, 18, 13, wall='plank', roofk='thatch' if lvl < 3 else 'shingle', ridge='x', decy=[door(8, 6, 10)], decx=[window(7, 7)], seed=1, pitch=0.8)
  p.stamp(28, 26, 0, CRATE, S_PAL); p.stamp(28, 21, 0, BARREL, S_PAL)
  if lvl >= 2: p.stamp(6, 28, 0, SACK, S_PAL); p.stamp(9, 29, 0, CRATE, S_PAL)
  if lvl >= 3: p.stamp(28, 14, 0, CRATE, S_PAL); p.stamp(14, 29, 0, BARREL, S_PAL)

def b_granary(p, lvl):
  for (x, y) in ((6, 8), (6, 24), (22, 24), (22, 8), (14, 24), (22, 16)): post(p, x, y, 0, 5, TIMBER[2])
  box(p, 6, 8, 16, 16, 4, 12, 'plank', decy=[door(6, 4, 7)], decx=[window(6, 5)], seed=6)
  roof(p, 6, 8, 16, 16, 16, ridge='y', pitch=1.0, kind='thatch' if lvl < 3 else 'shingle', gable='plank')
  p.stamp(4, 28, 0, SACK, S_PAL); p.stamp(27, 26, 0, SACK, S_PAL)
  if lvl >= 2: p.stamp(28, 20, 0, SACK, S_PAL); p.stamp(8, 29, 0, SACK, S_PAL)
  if lvl >= 3: p.stamp(28, 13, 0, BARREL, S_PAL)

def stall(p, x, y, lvl, k):
  for (dx, dy) in ((0, 0), (0, 8), (8, 8), (8, 0)): post(p, x + dx, y + dy, 0, 7, TIMBER[1])
  box(p, x, y, 8, 8, 0, 3, 'plank', seed=k)
  def awn(a, b, Lu, Lv, su, sv, X, Y):
    return (BANNER if int(a * su / 2) % 2 == 0 else (240, 230, 200)) if b > 0.15 else BANNER2
  p.face((x - 1, y + 9, 7), (10, 0, 0), (0, -10, 3), awn)
  p.stamp(x + 3, y + 7, 3, PUMPKIN if k % 2 else SACK[:3], S_PAL)

def b_market(p, lvl):
  stall(p, 4, 4, lvl, 1)
  stall(p, 18, 6, lvl, 2)
  if lvl >= 2: stall(p, 6, 18, lvl, 3)
  if lvl >= 3: stall(p, 19, 19, lvl, 4)
  p.stamp(16, 16, 0, CRATE, S_PAL); p.stamp(28, 4, 0, BARREL, S_PAL)
  if lvl < 2: p.stamp(10, 28, 0, SACK, S_PAL); p.stamp(14, 29, 0, BARREL, S_PAL)

def b_healer(p, lvl):
  cottage(p, lvl, 5, 5, 18, 16, 12, decy=[dr(7), window(2, 5), window(13, 5)], decx=[window(6, 5)], ridge='y', seed=3)
  if lvl >= 2: chimney(p, 8, 8, 16, 8)
  for (x, y) in ((26, 8), (28, 12), (26, 16), (28, 20), (6, 26), (10, 28)): p.stamp(x, y, 0, HERB, S_PAL)
  if lvl >= 2: p.stamp(14, 28, 0, FLOWER, S_PAL); p.stamp(26, 26, 0, BARREL, S_PAL)
  if lvl >= 3: fence(p, (24, 4), (30, 4)); fence(p, (30, 4), (30, 24)); p.stamp(18, 29, 0, FLOWER, S_PAL)

def b_well(p, lvl):
  # size 1: a stone ring with a little roof on two posts
  box(p, 4, 4, 8, 8, 0, 4, 'stone')
  flat_top(p, 4, 4, 8, 8, 4, STONE[2])
  flat_top(p, 5.5, 5.5, 5, 5, 4, (46, 70, 96))
  post(p, 4.5, 8, 4, 9, TIMBER[1]); post(p, 11.5, 8, 4, 9, TIMBER[1])
  roof(p, 4, 5, 8, 6, 13, ridge='x', pitch=0.8, oh=1, kind='thatch' if lvl < 3 else 'shingle', gable='plank')
  p.line((4.5, 8, 11), (11.5, 8, 11), TIMBER[2])
  if lvl >= 2: p.stamp(13, 13, 0, BARREL[:4], S_PAL)

def b_school(p, lvl):
  cottage(p, lvl, 4, 6, 22, 16, 14, roofk='shingle' if lvl >= 2 else 'thatch', decy=[dr(9), window(3, 6), window(15, 6)], decx=[window(3, 6), window(10, 6)], ridge='x', seed=4)
  # bell turret on the ridge
  box(p, 13, 12, 4, 4, 22, 6, 'plank')
  pyramid(p, 13, 12, 4, 4, 28, 5, 'shingle' if lvl >= 2 else 'thatch', oh=1)
  p.stamp(17, 16, 22, BELL, S_PAL)
  p.stamp(28, 25, 0, CRATE, S_PAL)
  if lvl >= 3: flag(p, 4, 22, 14, 8); p.stamp(6, 28, 0, BARREL, S_PAL)

def b_guildhall(p, lvl):
  cottage(p, lvl, 3, 4, 24, 20, 20, roofk='shingle', decy=[door(9, 6, 9), window(3, 6), window(18, 6), window(3, 13), window(10, 13), window(18, 13)], decx=[window(4, 6), window(13, 6), window(4, 13), window(13, 13)], ridge='x', seed=5)
  chimney(p, 20, 8, 22, 10)
  flag(p, 3, 24, 18, 10)
  p.stamp(29, 27, 0, CRATE, S_PAL)
  if lvl >= 2: p.stamp(29, 22, 0, BARREL, S_PAL)

def b_runeforge(p, lvl):
  box(p, 4, 6, 20, 18, 0, 14, 'darkstone', decy=[door(8, 5, 8), window(2, 6, glow=True), window(15, 6, glow=True)], decx=[window(7, 6, glow=True)])
  roof(p, 4, 6, 20, 18, 14, ridge='x', pitch=0.6, kind='slate', gable='darkstone')
  chimney(p, 8, 10, 18, 10)
  for (x, y, z) in ((10, 24, 9), (17, 24, 9), (24, 12, 9)): p.stamp(x, y, z, RUNE, S_PAL)
  p.stamp(27, 26, 0, ANVIL, S_PAL)
  if lvl >= 2: p.stamp(28, 20, 0, STONES, S_PAL)

def b_moongrove(p, lvl):
  ring = [(16 + 10 * math.cos(a), 16 + 10 * math.sin(a)) for a in [k * math.pi / 3 + 0.3 for k in range(6)]]
  ring.sort(key=lambda q: q[0] + q[1])
  X, Y = p.P(16, 16, 0)
  for j in range(-5, 6):
    for i in range(-10, 11):
      if (i / 10) ** 2 + (j / 5) ** 2 <= 1: p.put(X + i, Y + j, (110, 150, 110) if (i + j) % 5 else (150, 200, 220))
  p.stamp(16, 16, 0, ['  kk  ', ' kmqk ', 'kmmqqk', ' kqqk ', '  kk  '], S_PAL)
  for (x, y) in ring: tree(p, x, y, 0, silver=True, h=11 + 2 * lvl)

def b_warpit(p, lvl):
  # a sunken square ring with spiked fences
  p.face((6, 6, 0), (20, 0, 0), (0, 20, 0), plain((110, 84, 58)))
  p.face((9, 9, 0), (14, 0, 0), (0, 14, 0), plain((72, 52, 36)))
  p.face((9, 9, 0), (14, 0, 0), (0, 0, -3), plain((96, 70, 46)))
  p.face((9, 9, 0), (0, 14, 0), (0, 0, -3), plain((84, 60, 40)))
  for A, B in (((6, 6), (26, 6)), ((6, 6), (6, 26)), ((26, 6), (26, 26)), ((6, 26), (26, 26))):
    fence(p, A, B, h=5, posts=3)
  for (x, y) in ((6, 6), (26, 26), (6, 26), (26, 6)): post(p, x, y, 0, 8, TIMBER[2])
  flag(p, 26, 26, 0, 12)
  if lvl >= 2: p.stamp(29, 16, 0, BARREL, S_PAL); p.stamp(4, 29, 0, ['k k', 'kik', 'kik', 'kik'], S_PAL)

def b_pantry(p, lvl):
  # halfling cellar: a grassy hill with a round door and windows
  X, Y = p.P(16, 16, 0)
  R = 22
  for j in range(-20, 2):
    for i in range(-R - 4, R + 5):
      dd = (i / (R + 3)) ** 2 + (j / 19) ** 2
      if dd <= 1 and j <= 0 + (abs(i) < R + 2):
        tone = (110, 160, 70) if (i < 0 and dd < 0.75) else ((84, 136, 56) if dd < 0.9 else (64, 108, 44))
        if hsh(i, j, 3) > 0.9: tone = (130, 180, 80)
        p.put(X + i, Y + 4 + j, tone)
  # round door
  dx, dy = X - 4, Y + 2
  for j in range(-8, 1):
    for i in range(-5, 6):
      dd = (i / 5) ** 2 + ((j + 3) / 5) ** 2
      if dd <= 1 or (j > -3 and abs(i) <= 5):
        p.put(dx + i, dy + j, (60, 110, 60) if dd > 0.65 and j <= -3 else ((60, 110, 60) if abs(i) == 5 else (70, 130, 70)))
  p.put(dx + 2, dy - 3, (230, 200, 80))
  p.rect(X + 6, Y - 4, 3, 3, (236, 196, 110)); p.rect(X + 6, Y - 5, 3, 1, TIMBER[2])
  if lvl >= 2: chimney(p, 20, 12, 10, 5); p.stamp(28, 26, 0, BARREL, S_PAL)
  p.stamp(4, 28, 0, PUMPKIN, S_PAL)
  if lvl >= 3: p.stamp(8, 30, 0, FLOWER, S_PAL); p.stamp(26, 30, 0, SACK, S_PAL)

def b_tavern(p, lvl):
  h = 18 if lvl >= 2 else 13
  cottage(p, lvl, 4, 5, 22, 18, h, roofk='thatch' if lvl < 3 else 'shingle', decy=[door(9, 5, 8), window(3, 5, glow=True), window(16, 5, glow=True)] + ([window(3, 12, glow=True), window(16, 12, glow=True)] if lvl >= 2 else []), decx=[window(4, 5, glow=True), window(11, 5, glow=True)], ridge='x', seed=6)
  chimney(p, 20, 8, h + 2, 9)
  # hanging sign
  X, Y = p.P(4, 23, 9)
  p.line((2, 25, 10), (6, 25, 10), TIMBER[2])
  p.stamp(3, 26, 4, ['kkkk', 'kyok', 'kook', 'kkkk'], S_PAL)
  p.stamp(28, 26, 0, BARREL, S_PAL); p.stamp(28, 21, 0, BARREL, S_PAL)
  if lvl >= 3: p.stamp(12, 29, 0, BARREL, S_PAL); flag(p, 26, 5, h, 8)

def b_monument(p, lvl):
  box(p, 8, 8, 16, 16, 0, 4, 'stone')
  flat_top(p, 8, 8, 16, 16, 4, STONE[1])
  box(p, 11, 11, 10, 10, 4, 4, 'stone', seed=2)
  flat_top(p, 11, 11, 10, 10, 8, STONE[0])
  X, Y = p.P(16, 16, 8)
  big = [' kkk ', 'kGGGk', 'kGGdk', ' kGk ', 'kkGkk', 'kGGGdk', 'kGGGdk', 'kGGGdk', 'kGGGdk', ' kGdk', ' kGdk', ' kGdk', ' kGGk', 'kGGdGk', 'kkkkkk']
  h = len(big)
  for j, r in enumerate(big):
    for i, ch in enumerate(r):
      if ch in S_PAL: p.put(X - 3 + i, Y - h + j, S_PAL[ch])
  for i in range(-1, 6): p.put(X - 6 + i, Y - 11 + (i // 2), STONE[1])  # raised arm
  if lvl >= 2: p.stamp(6, 26, 0, FLOWER, S_PAL); p.stamp(26, 6, 0, FLOWER, S_PAL)

def b_shrine(p, lvl):
  box(p, 8, 8, 14, 14, 0, 10, 'stone', decy=[door(5, 4, 7)])
  pyramid(p, 8, 8, 14, 14, 10, 10, 'slate' if lvl >= 2 else 'thatch')
  for (x, y) in ((4, 26), (26, 4), (26, 26)):
    box(p, x - 1, y - 1, 3, 3, 0, 7, 'stone')
    p.stamp(x + 1, y + 2, 7, ['kmk', 'kqk'], S_PAL)
  if lvl >= 3: p.stamp(15, 27, 0, FLOWER, S_PAL)

def b_watchtower(p, lvl):
  h = 26 + 3 * lvl
  for (x, y) in ((10, 10), (10, 22), (22, 22), (22, 10)): post(p, x, y, 0, h, TIMBER[1])
  for z in (8, 17):
    p.line((10, 22, z), (22, 22, z), TIMBER[2]); p.line((22, 22, z), (22, 10, z), TIMBER[2])
    p.line((10, 22, z - 6), (22, 22, z + 2), TIMBER[0]); p.line((22, 22, z - 6), (22, 10, z + 2), TIMBER[0])
  box(p, 9, 9, 14, 14, h - 2, 5, 'plank' if lvl < 3 else 'stone', seed=7, plinth=0)
  flat_top(p, 9, 9, 14, 14, h - 2, PLANK[3])
  pyramid(p, 9, 9, 14, 14, h + 6, 9, 'thatch' if lvl < 2 else 'shingle')
  for (x, y) in ((9, 23), (23, 23), (23, 9)): post(p, x, y, h + 3, 4, TIMBER[2])
  flag(p, 16, 16, h + 15, 6)
  if lvl >= 2: p.stamp(26, 27, 0, BARREL, S_PAL)

def b_barracks(p, lvl):
  cottage(p, lvl, 3, 7, 24, 16, 12, wall='log' if lvl < 3 else 'stone', roofk='thatch' if lvl < 2 else 'shingle', decy=[door(10, 5, 8), window(3, 5), window(18, 5)], decx=[window(6, 5)], ridge='x', seed=8)
  flag(p, 3, 23, 12, 9)
  # weapon rack
  p.line((28, 18, 6), (28, 26, 6), TIMBER[2])
  for y in (19, 21, 23, 25): post(p, 28, y, 0, 9, (160, 164, 172))
  if lvl >= 2: p.stamp(6, 29, 0, BARREL, S_PAL); p.stamp(28, 13, 0, CRATE, S_PAL)
  if lvl >= 3: fence(p, (2, 4), (28, 4), h=4, posts=4)

def paddock(p, x0, y0, x1, y1):
  p.face((x0, y0, 0), (x1 - x0, 0, 0), (0, y1 - y0, 0), lambda a, b, *r: (120, 150, 70) if hsh(r[4], r[5]) > 0.2 else (100, 132, 58))
  fence(p, (x0, y0), (x1, y0)); fence(p, (x0, y0), (x0, y1)); fence(p, (x1, y0), (x1, y1)); fence(p, (x0, y1), (x1, y1))

def b_cowfarm(p, lvl):
  paddock(p, 14, 2, 31, 18)
  cottage(p, lvl, 3, 14, 16, 14, 11, wall='plank', ridge='x', decy=[door(5, 6, 8)], decx=[window(5, 5)], seed=9, pitch=0.9)
  p.stamp(22, 8, 0, COW, S_PAL)
  if lvl >= 2: p.stamp(27, 14, 0, COW, S_PAL); p.stamp(24, 28, 0, SACK, S_PAL); p.stamp(28, 26, 0, SACK, S_PAL)
  if lvl >= 3: p.stamp(19, 15, 0, COW, S_PAL)

def b_horsefarm(p, lvl):
  cottage(p, lvl, 3, 2, 24, 12, 11, wall='plank', roofk='thatch' if lvl < 2 else 'shingle', ridge='x', decy=[door(4, 5, 8), door(14, 5, 8)], decx=[window(4, 5)], seed=10, pitch=0.9)
  paddock(p, 6, 17, 30, 30)
  p.stamp(14, 24, 0, HORSE, S_PAL)
  if lvl >= 2: p.stamp(23, 22, 0, HORSE, S_PAL); p.stamp(3, 28, 0, SACK, S_PAL)

def b_hunterlodge(p, lvl):
  cottage(p, lvl, 5, 6, 18, 16, 11, wall='log', ridge='y', decy=[dr(7), window(2, 5)], decx=[window(6, 5)], seed=11)
  p.stamp(14, 22, 9, ANTLER, S_PAL)
  # hide rack
  post(p, 26, 12, 0, 9); post(p, 26, 22, 0, 9)
  p.line((26, 12, 9), (26, 22, 9), TIMBER[2])
  p.stamp(26, 17, 3, HIDE, S_PAL)
  p.stamp(6, 28, 0, LOGS, S_PAL)
  if lvl >= 2: p.stamp(28, 27, 0, HIDE, S_PAL); chimney(p, 8, 10, 15, 6)

def b_hut(p, hall):
  """The village hall (size 3), by hall level."""
  if hall <= 2:
    box(p, 6, 10, 34, 26, 0, 16, 'plaster', decy=[door(15, 5, 9), window(4, 7), window(26, 7)] + ([window(4, 12), window(26, 12)] if hall == 2 else []), decx=[window(5, 7), window(17, 7)], seed=1)
    roof(p, 6, 10, 34, 26, 16, ridge='x', pitch=0.75, kind='thatch' if hall == 1 else 'shingle', gable='plaster')
    chimney(p, 30, 16, 20, 12)
    flag(p, 6, 36, 16, 12)
    p.stamp(43, 40, 0, BARREL, S_PAL); p.stamp(43, 34, 0, CRATE, S_PAL)
    if hall == 2:
      box(p, 40, 12, 6, 10, 0, 12, 'plank', decx=[window(3, 5)])
      roof(p, 40, 12, 6, 10, 12, ridge='x', pitch=0.8, oh=1, kind='shingle', gable='plank')
      p.stamp(10, 44, 0, SACK, S_PAL)
    return
  if hall == 3:
    box(p, 6, 12, 32, 26, 0, 16, 'stone', decy=[door(14, 5, 9), window(4, 7, glow=True), window(24, 7, glow=True)], decx=[window(5, 7, glow=True), window(17, 7, glow=True)])
    roof(p, 6, 12, 32, 26, 16, ridge='x', pitch=0.7, kind='slate', gable='stone')
    box(p, 38, 18, 9, 9, 0, 34, 'stone', decy=[window(3, 26, glow=True)], decx=[window(3, 26, glow=True)])
    pyramid(p, 38, 18, 9, 9, 34, 10, 'slate', oh=1)
    p.stamp(44, 28, 28, BELL, S_PAL)
    flag(p, 42, 22, 44, 8)
    p.stamp(10, 44, 0, BARREL, S_PAL)
    return
  # keep: curtain wall with battlements and a square tower
  for (x0, y0, w, d) in ((2, 2, 44, 3), (2, 2, 3, 44)):
    box(p, x0, y0, w, d, 0, 10, 'stone')
  box(p, 12, 10, 22, 22, 0, 32, 'stone', decy=[door(8, 6, 10), window(4, 16, glow=True), window(15, 16, glow=True), window(9, 24, glow=True)], decx=[window(5, 16, glow=True), window(14, 16, glow=True)])
  flat_top(p, 12, 10, 22, 22, 32, STONE[2])
  for k in range(0, 22, 4):
    box(p, 12 + k, 30, 2, 2, 32, 3, 'stone', plinth=0); box(p, 32, 10 + k, 2, 2, 32, 3, 'stone', plinth=0)
  flag(p, 23, 21, 32, 14)
  box(p, 2, 44, 44, 3, 0, 10, 'stone')
  box(p, 44, 2, 3, 42, 0, 10, 'stone')
  for k in range(0, 44, 4):
    box(p, 2 + k, 44, 2, 3, 10, 2, 'stone', plinth=0); box(p, 44, 2 + k, 3, 2, 10, 2, 'stone', plinth=0)
  X, Y = p.P(24, 47, 0)
  p.rect(X - 3, Y - 8, 6, 8, (40, 28, 20))

TYPES = {
  # type: (size, highest level, draw, site box (x0, y0, w, d, h))
  'mill': (2, 3, b_mill, (9, 9, 14, 14, 16)),
  'bakery': (2, 3, b_bakery, (6, 8, 18, 16, 12)),
  'sawmill': (2, 3, b_sawmill, (6, 6, 16, 16, 12)),
  'smelter': (2, 3, b_smelter, (6, 8, 16, 16, 12)),
  'smithy': (2, 3, b_smithy, (4, 6, 16, 16, 12)),
  'storehouse': (2, 3, b_storehouse, (4, 6, 22, 18, 13)),
  'granary': (2, 3, b_granary, (6, 8, 16, 16, 14)),
  'market': (2, 3, b_market, (4, 4, 22, 22, 6)),
  'healer': (2, 3, b_healer, (5, 5, 18, 16, 12)),
  'well': (1, 3, b_well, (4, 4, 8, 8, 6)),
  'school': (2, 3, b_school, (4, 6, 22, 16, 14)),
  'guildhall': (2, 3, b_guildhall, (3, 4, 24, 20, 18)),
  'runeforge': (2, 3, b_runeforge, (4, 6, 20, 18, 14)),
  'moongrove': (2, 3, b_moongrove, (8, 8, 16, 16, 4)),
  'warpit': (2, 3, b_warpit, (6, 6, 20, 20, 4)),
  'pantry': (2, 3, b_pantry, (6, 6, 20, 20, 8)),
  'tavern': (2, 3, b_tavern, (4, 5, 22, 18, 13)),
  'monument': (2, 3, b_monument, (8, 8, 16, 16, 8)),
  'shrine': (2, 3, b_shrine, (8, 8, 14, 14, 10)),
  'watchtower': (2, 3, b_watchtower, (10, 10, 12, 12, 20)),
  'barracks': (2, 3, b_barracks, (3, 7, 24, 16, 12)),
  'cowfarm': (2, 2, b_cowfarm, (3, 14, 16, 14, 11)),
  'horsefarm': (2, 2, b_horsefarm, (14, 6, 14, 22, 12)),
  'hunterlodge': (2, 2, b_hunterlodge, (5, 6, 18, 16, 11)),
}

if __name__ == '__main__':
  out = sys.argv[1]
  os.makedirs(out, exist_ok=True)
  only = set(sys.argv[2:])
  for t, (size, top, fn, sb) in TYPES.items():
    if only and t not in only: continue
    p = Pic(size); site(p, *sb); p.save(f'{out}/{t}0.png')
    for lvl in range(1, top + 1):
      p = Pic(size); fn(p, lvl); p.save(f'{out}/{t}{lvl}.png')
  if not only or 'house' in only:
    # The owner drew the house's levels; only its building site is drawn here.
    p = Pic(2); site(p, 6, 6, 20, 18, 14); p.save(f'{out}/house0.png')
  if not only or 'hut' in only:
    for hall in (2, 3, 4):
      p = Pic(3); b_hut(p, hall); p.save(f'{out}/hut{hall}.png')
  print('done')
