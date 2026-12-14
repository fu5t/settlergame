# Draws the village buildings that have no picture by the owner yet, in the style of the owner's art
# (isometric, thatch roofs, timber frames, stone bases, warm browns), one picture per stage:
# <type>0.png = building site, <type>1..3.png = levels; the Hut is hut2..hut4 by hall level (hall 1 and the
# house levels are the owner's own pictures; house0.png is the house's building site).
# Everything is drawn 3x finer (SS) and then shrunk by averaging, the same way the game shrinks the owner's
# pictures, so the soft shading and colours match theirs. Palettes are sampled from the owner's art.
# Pictures are saved at screen size (one pixel = one screen pixel at zoom 1, the same pixel size as the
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

# Palettes taken from the owner's pictures (as they look in game, after shrinking): warm, saturated, darker mids.
THATCH = [(232, 182, 92), (206, 142, 50), (178, 112, 38), (136, 78, 30), (98, 54, 24)]
TIMBER = [(134, 84, 44), (98, 58, 32), (72, 40, 24), (52, 28, 18)]
PLASTER = [(242, 222, 178), (228, 200, 150), (196, 160, 110), (156, 120, 80)]
STONE = [(170, 162, 146), (144, 136, 122), (118, 110, 98), (92, 84, 76), (62, 56, 52)]
PLANK = [(184, 124, 68), (158, 102, 54), (134, 84, 44), (104, 62, 34), (70, 40, 24)]
SHINGLE = [(200, 128, 74), (174, 104, 58), (148, 86, 46), (118, 66, 36), (80, 44, 26)]
SLATE = [(146, 152, 164), (120, 126, 140), (98, 104, 118), (76, 80, 94), (50, 52, 64)]
MOSS = (112, 118, 58)
OUTLINE = (48, 28, 18)
K = 1.45
SS = 3  # pictures are drawn 3x finer, then shrunk the way the game shrinks the owner's art
BANNER = (255, 0, 255)
BANNER2 = (170, 0, 170)

def shade(c, f):
  return tuple(max(0, min(255, int(round(v * f)))) for v in c)

def mix(a, b, t):
  return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))

class Pic:
  def __init__(s, size):
    s.s = size
    s.W = 48 * size + 32
    s.H = {1: 96, 2: 160, 3: 224}[size]
    s.ax = s.W // 2
    s.ay = s.H - 12 * size - 16
    s.c = np.zeros((s.H * SS, s.W * SS, 4), np.uint8)

  def P(s, x, y, z):
    # Buildings are drawn a bit larger than their plot (K), like the owner's pictures. Result in picture pixels.
    c = 8 * s.s
    x = c + (x - c) * K; y = c + (y - c) * K; z = z * K
    return (s.ax + (x - y), s.ay + (x + y) / 2 - 8 * s.s - z)

  def sput(s, x, y, col):
    """One fine (1/3) pixel."""
    if col is None: return
    x = int(x); y = int(y)
    if 0 <= x < s.W * SS and 0 <= y < s.H * SS:
      s.c[y, x, :3] = col[:3]
      s.c[y, x, 3] = 255

  def put(s, X, Y, col):
    """One whole picture pixel (crisp)."""
    if col is None: return
    X = int(math.floor(X)); Y = int(math.floor(Y))
    if 0 <= X < s.W and 0 <= Y < s.H:
      s.c[Y * SS:(Y + 1) * SS, X * SS:(X + 1) * SS, :3] = col[:3]
      s.c[Y * SS:(Y + 1) * SS, X * SS:(X + 1) * SS, 3] = 255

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
    x0 = int(math.floor(min(xs) * SS)) - 1; x1 = int(math.ceil(max(xs) * SS)) + 1
    y0 = int(math.floor(min(ys) * SS)) - 1; y1 = int(math.ceil(max(ys) * SS)) + 1
    gx, gy = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1))
    fx = (gx + 0.5) / SS - p0[0]; fy = (gy + 0.5) / SS - p0[1]
    A = Mi[0, 0] * fx + Mi[0, 1] * fy; B = Mi[1, 0] * fx + Mi[1, 1] * fy
    e = 1e-6
    ok = (A >= -e) & (B >= -e) & (A <= 1 + e) & (B <= 1 + e)
    if tri: ok &= A + B <= 1 + e
    for X, Y, a, b in zip(gx[ok], gy[ok], A[ok], B[ok]):
      s.sput(X, Y, tex(float(a), float(b), Lu, Lv, su, sv, X / SS, Y / SS))

  def line(s, A, B, col, w=1.0):
    (x0, y0), (x1, y1) = s.P(*A), s.P(*B)
    n = int(max(abs(x1 - x0), abs(y1 - y0)) * SS) + 1
    r = w * SS / 2
    for k in range(n + 1):
      t = k / max(1, n)
      cx = (x0 + (x1 - x0) * t) * SS; cy = (y0 + (y1 - y0) * t) * SS
      for yy in range(int(math.floor(cy - r + 0.5)), int(math.floor(cy + r + 0.5))):
        for xx in range(int(math.floor(cx - r + 0.5)), int(math.floor(cx + r + 0.5))):
          s.sput(xx, yy, col)

  def stamp(s, x, y, z, rows, pal):
    """Paint a small sprite whose bottom-middle stands on world point (x, y, z)."""
    X, Y = s.P(x, y, z)
    h = len(rows); w = max(len(r) for r in rows)
    for j, r in enumerate(rows):
      for i, ch in enumerate(r):
        if ch in pal: s.put(round(X) - w // 2 + i, round(Y) - h + j, pal[ch])

  def shrink(s):
    """Average each 3x3 block, the same way the game shrinks the owner's pictures; banner cloth stays pure."""
    H, W = s.H, s.W
    a = s.c.reshape(H, SS, W, SS, 4).transpose(0, 2, 1, 3, 4).reshape(H, W, SS * SS, 4).astype(np.int32)
    op = a[..., 3] > 0
    n = op.sum(-1)
    rgb = (a[..., :3] * op[..., None]).sum(-2) / np.maximum(n, 1)[..., None]
    out = np.zeros((H, W, 4), np.uint8)
    keep = n * 2 >= SS * SS
    out[..., :3] = np.round(rgb).astype(np.uint8)
    out[..., 3] = np.where(keep, 255, 0)
    isb = op & (a[..., 0] == 255) & (a[..., 1] == 0) & (a[..., 2] == 255)
    isb2 = op & (a[..., 0] == 170) & (a[..., 1] == 0) & (a[..., 2] == 170)
    nb = isb.sum(-1); nb2 = isb2.sum(-1)
    flagp = keep & ((nb + nb2) * 2 >= n)
    out[flagp & (nb >= nb2), :3] = BANNER
    out[flagp & (nb < nb2), :3] = BANNER2
    # a mixed pixel next to cloth must not read as banner by accident
    stray = keep & ~flagp & (out[..., 1] == 0) & (out[..., 0] == out[..., 2])
    out[stray, 1] = 1
    return out

  def save(s, path):
    c = s.shrink()
    a = c[:, :, 3] > 0
    nb = np.zeros_like(a)
    nb[1:] |= a[:-1]; nb[:-1] |= a[1:]; nb[:, 1:] |= a[:, :-1]; nb[:, :-1] |= a[:, 1:]
    c[nb & ~a] = (*OUTLINE, 255)
    Image.fromarray(c, 'RGBA').save(path, optimize=True)

# ---- wall and roof textures ----
# u, v: world units along the wall and up from its foot (one unit is about 1.4 picture pixels).

def wood_px(u, v, pal, seed, vertical=True):
  """Timber with grain: a beam tone with streaks."""
  g = hsh(int(u * 3) if vertical else int(v * 3), int((v if vertical else u) // 3), seed, 31)
  c = pal[1]
  if g > 0.8: c = pal[2]
  elif g < 0.12: c = pal[0]
  return c

def wall_tex(kind, L, H, light, decals=(), seed=0, plinth=3):
  def tex(a, b, Lu, Lv, su, sv, X, Y):
    u = a * L; v = b * H
    c = None
    for d in decals:
      c = d(u, v)
      if c is not None: break
    if c is None: c = wall_px(kind, u, v, L, H, seed, plinth)
    # soft shadow under the eave and a darker foot, like the owner's pictures
    f = light
    if v > H - 2.6 and H > 4: f *= 0.58 + 0.42 * (H - v) / 2.6
    if v < 0.8: f *= 0.82
    return shade(c, f)
  return tex

def wall_px(kind, u, v, L, H, seed, plinth):
  if kind in ('plaster', 'timber') and v < plinth:
    return stone_px(u, v, seed)
  if kind in ('plaster', 'timber'):
    rail = plinth + (H - plinth) * 0.52
    if v > H - 1.5: return wood_px(u, v, TIMBER, seed, False)
    near = None
    for px in [0.0, L] + [k for k in np.arange(8.0, L - 3, 8.0)]:
      d = u - px
      if abs(d) < (1.6 if px in (0.0, L) else 1.25): near = d; break
    if near is not None:
      c = wood_px(u, v, TIMBER, seed)
      return TIMBER[0] if near < -0.6 else c
    if abs(v - rail) < 0.9: return TIMBER[2] if v < rail - 0.45 else wood_px(u, v, TIMBER, seed, False)
    cell = int(u // 8)
    if (cell + seed) % 2 == 0 and v > rail:
      fu = (u % 8) / 8; fv = (v - rail) / max(1, H - 1.5 - rail)
      if fv < 1 and abs(fu - fv) < 0.14: return TIMBER[1]
    if (cell + seed) % 3 == 1 and plinth < v < rail:
      fu = (u % 8) / 8; fv = (v - plinth) / max(1, rail - plinth)
      if abs(fu - (1 - fv)) < 0.15: return TIMBER[1]
    # plaster: cloudy, darker just under beams, stains low down
    if rail - 1.7 < v < rail - 0.75 or v > H - 2.6: return PLASTER[2]
    n = hsh(int(u / 1.7), int(v / 1.7), seed, 5)
    c = PLASTER[0] if n > 0.35 else PLASTER[1]
    if hsh(int(u * 2), int(v * 2), seed) > 0.93: c = PLASTER[2]
    if v < plinth + 1.2 and hsh(int(u * 1.5), 3, seed) > 0.5: c = PLASTER[2]
    return c
  if kind == 'plank':
    bw = 2.4
    board = int(u // bw); f = u % bw
    if f < 0.45: return PLANK[4]
    base = 1 + int(hsh(board, seed) * 2.2)
    if f < 0.9: base = max(0, base - 1)
    c = PLANK[min(3, base)]
    g = hsh(board, int(v * 2.5), seed, 4)
    if g > 0.88: c = PLANK[min(4, base + 1)]
    if abs(v - H * 0.25) < 0.5 or abs(v - H * 0.8) < 0.5: c = PLANK[3]
    return c
  if kind == 'log':
    rh = 2.3
    row = int(v // rh); f = (v % rh) / rh
    if u < 1.3 or u > L - 1.3:
      if f < 0.18: return TIMBER[3]
      cu = (u if u < 1.3 else L - u) / 1.3
      return (206, 152, 96) if abs(cu - 0.5) + abs(f - 0.55) < 0.45 else TIMBER[1]
    if f < 0.18: return TIMBER[3]
    if f > 0.78: return PLANK[0]
    c = PLANK[1] if f > 0.5 else PLANK[2]
    if hsh(int(u * 1.5), row, seed) > 0.85: c = PLANK[3]
    return c
  if kind == 'stone':
    return stone_px(u, v, seed)
  if kind == 'darkstone':
    return shade(stone_px(u, v, seed), 0.7)
  return (255, 0, 0)

def stone_px(u, v, seed=0):
  rh = 2.4
  row = int(v // rh); fv = (v % rh) / rh
  off = hsh(row, seed, 2) * 4
  bwid = 3.2 + hsh(row, seed, 8) * 2.2
  q = (u + off) / bwid; blk = int(q); fu = q - blk
  if fv < 0.2 or fu < 0.12: return STONE[4]
  tone = 1 + int(hsh(blk, row, seed) * 2.4)
  c = STONE[min(3, tone)]
  if fv > 0.78 or fu < 0.3: c = STONE[max(0, tone - 1)]
  elif fv < 0.36 or fu > 0.86: c = STONE[min(4, tone + 1)]
  if hsh(int(u * 3), int(v * 3), seed, 9) > 0.92: c = STONE[min(4, tone + 1)]
  return c

def roof_tex(kind, light):
  def tex(a, b, Lu, Lv, su, sv, X, Y):
    s = b * sv  # picture pixels from the eave up the slope
    t = a * su  # picture pixels along the eave
    c = roof_px(kind, s, t, sv)
    if c is None: return None
    f = light * (0.86 + 0.14 * min(1.0, s / 4)) if s < 4 else light
    return shade(c, f)
  return tex

def roof_px(kind, s, t, sv):
  if kind == 'thatch':
    # ragged straw fringe at the eave
    if s < 1.4:
      if s < 0.7 * hsh(int(t * 1.3), 77): return None
      return THATCH[4] if s < 0.8 else THATCH[3]
    if s > sv - 2.2:
      if s > sv - 0.6: return THATCH[4]
      return THATCH[2] if hsh(int(t * 1.5), 51) > 0.3 else THATCH[3]
    R = 5.6; Lw = 8.5
    s2 = s - 1.4
    band = int(s2 // R)
    for r in (band, band - 1):
      q = (t + hsh(r, 41) * Lw) / (Lw * (0.8 + 0.4 * hsh(r, 43))); li = math.floor(q); fr = q - li
      bulge = math.sin(math.pi * fr) ** 0.7
      edge = (1 - bulge) * 1.0 + hsh(li, r, 6) * 0.7 + (hsh(int(t * 1.2), r, 8) - 0.5) * 0.5
      h = s2 - r * R - edge
      if h >= 0 or r == band - 1: break
    if h < 0: h += R
    if h < 0.6: return THATCH[4]
    if h < 1.4: tone = 3
    elif h < 2.8: tone = 2
    elif h < 4.4: tone = 1
    else: tone = 0
    if bulge < 0.22 and tone < 3: tone += 1
    n = hsh(int(t * 1.6), r, int(h // 2), 3)
    if n > 0.82: tone = min(4, tone + 1)
    elif n < 0.1 and tone > 0: tone -= 1
    return THATCH[tone]
  pal = SHINGLE if kind == 'shingle' else SLATE
  if s > sv - 1.6: return pal[3] if s < sv - 0.6 else pal[4]
  rh = 2.7
  row = int(s // rh); f = (s % rh) / rh
  off = 1.7 if row % 2 else 0
  tw = 3.4 if kind == 'shingle' else 3.0
  q = (t + off) / tw; ti = int(q); fu = q - ti
  if f < 0.24: return pal[4]
  if fu < 0.14: return pal[3]
  tone = 1 + int(hsh(ti, row, 17) * 1.8)
  if f < 0.45: tone += 1
  elif f > 0.8: tone -= 1
  c = pal[max(0, min(4, tone))]
  if kind == 'shingle' and hsh(ti, row, 23) > 0.9: c = mix(c, MOSS, 0.6)
  return c

def plain(col):
  return lambda *a: col
# ---- building parts ----

def box(p, x0, y0, w, d, z0, h, kind='plaster', decx=(), decy=(), seed=0, plinth=3):
  """Walls of a box: the left (lit) face at y = y0 + d and the right (shaded) face at x = x0 + w."""
  x1 = x0 + w; y1 = y0 + d
  p.face((x0, y1, z0), (w, 0, 0), (0, 0, h), wall_tex(kind, w, h, 1.0, decy, seed, plinth))
  p.face((x1, y0, z0), (0, d, 0), (0, 0, h), wall_tex(kind, d, h, 0.74, decx, seed + 1, plinth))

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
    p.line((x1 + oh, y1 + oh, ez), (x1 + oh, y0 + d / 2, rz), TIMBER[2], 1.4)
    p.line((x1 + oh, y0 + d / 2, rz), (x1 + oh, y0 - oh, ez), TIMBER[2], 1.4)
    ridge_cap(p, (x0 - oh, y0 + d / 2, rz), (x1 + oh, y0 + d / 2, rz), kind)
  else:
    half = w / 2 + oh
    rz = zt + pitch * w / 2
    ez = zt - pitch * oh
    p.face((x0 - oh, y0 - oh, ez), (0, d + 2 * oh, 0), (half, 0, rz - ez), roof_tex(kind, 0.6))
    p.face((x0, y1, zt), (w, 0, 0), (w / 2, 0, pitch * w / 2), wall_tex(gable, w, pitch * w / 2, 1.0, (), 6, 0), tri=True)
    p.face((x1 + oh, y0 - oh, ez), (0, d + 2 * oh, 0), (-half, 0, rz - ez), roof_tex(kind, 0.85))
    p.line((x1 + oh, y1 + oh, ez), (x0 + w / 2, y1 + oh, rz), TIMBER[2], 1.4)
    p.line((x0 + w / 2, y1 + oh, rz), (x0 - oh, y1 + oh, ez), TIMBER[2], 1.4)
    ridge_cap(p, (x0 + w / 2, y0 - oh, rz), (x0 + w / 2, y1 + oh, rz), kind)

def ridge_cap(p, A, B, kind):
  """A thick ridge along the top of a roof: a dark straw roll (with a few sticks poking out) or ridge tiles."""
  pal = THATCH if kind == 'thatch' else (SHINGLE if kind == 'shingle' else SLATE)
  p.line(A, B, pal[4], 1.8)
  p.line((A[0], A[1], A[2] + 0.4), (B[0], B[1], B[2] + 0.4), pal[3], 0.9)
  if kind == 'thatch':
    n = int(math.hypot(B[0] - A[0], B[1] - A[1]) // 5)
    for k in range(1, n):
      t = k / n + (hsh(k, 61) - 0.5) * 0.08
      q = (A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2])
      p.line(q, (q[0] - 0.6, q[1] + 0.6, q[2] + 1.8 + hsh(k, 62)), TIMBER[2], 0.8)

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
      if u < u0 + 0.8 or u > u0 + w - 0.8 or v > h - 0.8: return TIMBER[3]
      if abs(v - h * 0.3) < 0.45 or abs(v - h * 0.75) < 0.45: return (64, 58, 54)
      if abs(u - (u0 + w - 1.4)) < 0.4 and abs(v - h * 0.5) < 0.5: return (196, 176, 120)
      return PLANK[2] if int((u - u0) * 1.2) % 2 else PLANK[3]
    return None
  return d

def window(u0, v0, w=3, h=3, glow=False):
  def d(u, v):
    if u0 - 0.8 <= u < u0 + w + 0.8 and v0 - 0.8 <= v < v0 + h + 0.8:
      if v < v0 and u0 - 0.8 <= u < u0 + w + 0.8: return TIMBER[0]  # sill
      if u < u0 or u >= u0 + w or v < v0 or v >= v0 + h: return TIMBER[3]
      if abs(u - (u0 + w / 2)) < 0.4 or abs(v - (v0 + h / 2)) < 0.4: return TIMBER[2]
      if glow: return (250, 214, 120) if v < v0 + h / 2 else (226, 160, 70)
      return (92, 104, 118) if (u > u0 + w / 2 and v > v0 + h / 2) else (40, 42, 52)
    if v0 - 1.6 <= v < v0 - 0.8 and u0 - 0.8 <= u < u0 + w + 0.8: return TIMBER[0]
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
  box(p, x, y, 3, 3, z0, h, 'stone', plinth=0)
  flat_top(p, x, y, 3, 3, z0 + h, STONE[4])
  p.line((x + 0.5, y + 3, z0 + h), (x + 3, y + 3, z0 + h), STONE[0], 0.8)

def post(p, x, y, z0, h, col=TIMBER[1]):
  X, Y = p.P(x, y, z0)
  hh = int(round(h * K))
  for k in range(hh):
    p.put(X, Y - k, shade(col, 1.12)); p.put(X + 1, Y - k, shade(col, 0.72))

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
  'k': OUTLINE, 'b': PLANK[1], 'B': PLANK[3], 'l': PLANK[0], 'L': (206, 150, 92), 'i': (84, 80, 82), 'I': (150, 146, 144),
  's': (222, 198, 146), 'S': (184, 152, 102), 'z': (140, 110, 72), 'g': STONE[1], 'G': STONE[0], 'd': STONE[2], 'D': STONE[3],
  'w': (240, 232, 214), 'W': (196, 184, 164), 'r': (176, 60, 36), 'o': (226, 140, 52), 'y': (250, 214, 104),
  'c': (122, 72, 40), 'C': (84, 48, 28), 'h': (156, 100, 56), 'n': (60, 38, 24), 'e': (96, 140, 58), 'E': (62, 102, 44),
  'v': (196, 204, 214), 'V': (150, 162, 180), 'm': (180, 220, 255), 'q': (120, 200, 240), 'p': (214, 120, 160),
  't': (228, 178, 118), 'T': (196, 140, 86), 'x': (40, 34, 30), 'a': (236, 120, 40), 'f': BANNER, 'F': BANNER2,
  'u': THATCH[0], 'U': THATCH[1], 'j': THATCH[2],
}
BARREL = [' kkk ', 'klbbk', 'kiiik', 'klbBk', 'klbBk', 'kiiik', 'klbBk', ' kkk ']
CRATE = ['kkkkkk', 'kLllbk', 'klBlbk', 'klbBbk', 'kbbbBk', 'kkkkkk']
SACK = ['  kk ', ' kzk ', 'ksssk', 'ksssSk', 'kssSSk', ' kkkk ']
STONES = ['  kkk   ', ' kGgdk  ', 'kGgddkkk', 'kgddkGgk', 'kdDDkgdk', 'kkkkkkkk']
LOGS = [' kkkkkkkk', 'ktTkbbbbk', 'kTTkbbBBk', 'ktTkkkkkkk', 'kTTktTkbBk', ' kk kTTkBk', '     kkkk ']
HAY = [' kkkkk ', 'kuuuUUk', 'kuUUjUk', 'kUUjjjk', 'kjjjjjk', ' kkkkk ']
BUCKET = ['kkkk', 'kiik', 'kbBk', 'kkkk']
LANTERN = [' k ', 'kyk', 'kok', ' k ']
ANVIL = ['kkkkkkk', 'kIIIIik', ' kkiik ', '  kik  ', ' kiiik ', 'kkkkkkk']
COW = ['  kk      ', ' kWwkkkkkk', 'kwwwwxwwwk', 'kxwwwwwxwk', ' kwwwwwwk ', ' kxk  kxk ', ' k k  k k ']
HORSE = ['kk        ', 'kcck      ', 'kccckkkkk ', ' kCcccccck', '  kcccccCk', '  kCk  kCk', '  k k  k k']
CHICK = [' kk ', 'kwwk', 'kwWk', ' kk ']
HIDE = ['kkkkkk', 'khtthk', 'kttttk', 'khtthk', 'kkkkkk']
ANTLER = ['k k k', 'kkkkk', ' kck ']
PUMPKIN = ['  e  ', ' kok ', 'koaok', ' kkk ']
HERB = ['e E', 'EeE', 'eEe']
FLOWER = ['p y', 'eEe']
BELL = [' kk ', 'kyyk', 'kyok', 'kkkk']
RUNE = ['q', 'm', 'q']
STATUE = [' kk ', 'kGGk', 'kGdk', ' kk ', 'kGGk', 'kGdGk', 'kGGdk', ' kGk', ' kGk', 'kGGk']

def blob(p, X, Y, rx, ry, pal, seed=0, grain=1.5, cut=None):
  """A rounded shape lit from the upper left, centred on picture point (X, Y); pal runs light to dark."""
  for sy in range(int((Y - ry - 1) * SS), int((Y + ry + 1) * SS)):
    for sx in range(int((X - rx - 1) * SS), int((X + rx + 1) * SS)):
      fx = (sx + 0.5) / SS; fy = (sy + 0.5) / SS
      nx = (fx - X) / rx; ny = (fy - Y) / ry
      d = nx * nx + ny * ny
      if d > 1 + (hsh(int(fx * grain), int(fy * grain), seed) - 0.5) * 0.3: continue
      if cut is not None and fy > cut: continue
      l = -0.5 * nx - 0.7 * ny + 0.4 * (1 - d) + (hsh(int(fx * grain), int(fy * grain), seed, 1) - 0.5) * 0.5
      k = 0 if l > 0.55 else 1 if l > 0.15 else 2 if l > -0.3 else 3
      p.sput(sx, sy, pal[min(k, len(pal) - 1)])

LEAVES = [(132, 168, 72), (98, 140, 56), (70, 108, 46), (46, 76, 36)]
SILVER = [(226, 236, 236), (186, 206, 214), (144, 168, 186), (104, 124, 148)]

def tree(p, x, y, z=0, silver=False, h=14):
  trunk = (214, 210, 204) if silver else TIMBER[1]
  X, Y = p.P(x, y, z)
  th = int(h * K * 0.45)
  for k in range(th): p.put(X, Y - k, shade(trunk, 1.1)); p.put(X + 1, Y - k, shade(trunk, 0.7))
  pal = SILVER if silver else LEAVES
  r = h * K / 4.2
  cy = Y - th - r * 0.7
  blob(p, X - r * 0.55, cy + r * 0.3, r * 0.8, r * 0.7, pal, int(x * 7 + y), 1.8)
  blob(p, X + r * 0.6, cy + r * 0.35, r * 0.75, r * 0.65, pal, int(x * 5 + y + 1), 1.8)
  blob(p, X, cy - r * 0.3, r * 0.85, r * 0.8, pal, int(x * 3 + y + 2), 1.8)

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
  # four lattice sails turning in front of the left face
  hx, hy, hz = 16, 25, zt - 3
  L = 15 + 2 * lvl
  def sail_tex(a, b, Lu, Lv, su, sv, X, Y):
    u = a * Lu; v = b * Lv
    if v < 0.7: return TIMBER[2]  # the spar
    if v > Lv - 0.6 or u > Lu - 0.7 or abs((u % 2.6) - 1.3) < 0.3: return TIMBER[1]
    if abs(v - Lv * 0.6) < 0.25: return TIMBER[1]
    return (236, 224, 196) if (u + v) % 5 > 1 else (214, 198, 166)
  for ang in (0.5, 0.5 + math.pi / 2, 0.5 + math.pi, 0.5 + 3 * math.pi / 2):
    dx, dz = math.cos(ang), math.sin(ang)
    px_, pz = -dz, dx
    O = (hx + dx * 2.5, hy, hz + dz * 2.5)
    p.face(O, (dx * L, 0, dz * L), (px_ * 6, 0, pz * 6), sail_tex)
    p.line((hx, hy, hz), (hx + dx * (L + 2.5), hy, hz + dz * (L + 2.5)), TIMBER[3], 1.2)
  X, Y = p.P(hx, hy, hz)
  p.rect(X - 1, Y - 1, 3, 3, TIMBER[3]); p.put(X, Y, (150, 146, 144))
  if lvl >= 2: p.stamp(5, 26, 0, SACK, S_PAL); p.stamp(8, 28, 0, SACK, S_PAL)
  if lvl >= 3: p.stamp(26, 27, 0, CRATE, S_PAL); flag(p, 16, 16, zt + 10, 6)

def b_bakery(p, lvl):
  cottage(p, lvl, 6, 8, 18, 16, 12, decy=[dr(7), window(2, 5), window(13, 5, glow=True)], decx=[window(6, 5, glow=True)], ridge='x')
  chimney(p, 18, 12, 12, 12)
  # bread oven: a stone dome on the right with a glowing mouth
  X, Y = p.P(27, 19, 0)
  blob(p, X, Y - 2, 7, 6, [STONE[0], STONE[1], STONE[2], STONE[3]], 4, 2.5, cut=Y)
  p.rect(X - 2, Y - 4, 4, 3, (60, 34, 22)); p.rect(X - 1, Y - 3, 2, 2, (246, 150, 52))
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
  GRASS = [(140, 180, 84), (108, 152, 62), (82, 124, 50), (58, 94, 40)]
  blob(p, X, Y + 4, 26, 19, GRASS, 3, 1.6, cut=Y + 4)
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
    p.line((10, 22, z), (22, 22, z), TIMBER[2], 1.3); p.line((22, 22, z), (22, 10, z), TIMBER[2], 1.3)
    p.line((10, 22, z - 6), (22, 22, z + 2), TIMBER[0], 1.2); p.line((22, 22, z - 6), (22, 10, z + 2), TIMBER[0], 1.2)
  # ladder up the front
  for lx in (14.5, 17.5): p.line((lx, 24, 0), (lx, 23, h - 2), TIMBER[2], 0.9)
  for k in range(2, h - 2, 3): p.line((14.5, 24 - k / h, k), (17.5, 24 - k / h, k), TIMBER[0], 0.7)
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
  for y in (19, 21, 23, 25):
    p.line((28, y, 0), (28, y, 11), TIMBER[1], 0.8)
    p.line((28, y, 11), (28, y, 13), (196, 200, 206), 0.9)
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
