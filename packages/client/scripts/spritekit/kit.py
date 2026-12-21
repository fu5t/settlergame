"""Sprite kit: a creature or prop is built as a small 3D model (voxels) and drawn to pixel art from it.

Why 3D: every failed attempt so far posed ONE flat drawing per facing in code (cutting limbs out,
rotating pixels, borrowing limbs from other facings). That is what bent, cut and detached limbs and made
facings disagree. Here every facing and every frame is drawn from the same model, so limbs stay joined,
sizes match between views, and a walk is a real walk. Rules kept from the pixel-art research:
- whole pixels only, colours only from the owner's ramps (style.json) plus a few named accents,
- one light for every view (top-left, as in the owner's art), shading quantised to ramp steps,
- a 1 px outline in the owner's warm dark brown round the silhouette; inner lines where a limb is in
  front of the body (the darkest step of the material behind), so parts read apart,
- stray single pixels removed.

Model space: x = the creature's left->right as seen facing it, y = its front, z = up, 1 unit = 1 voxel.
"""
from __future__ import annotations
import json, math, os, zlib
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
FACINGS = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW']  # the game's facing order (frame 2 looks right)
YAW = {f: -45 * i for i, f in enumerate(FACINGS)}
PITCH = math.radians(30)  # camera looks down 30 degrees, like the owner's 3/4 isometric art
LIGHT = np.array([-0.55, 0.45, 0.75])  # screen space: from the left, a little toward us, from above
LIGHT = LIGHT / np.linalg.norm(LIGHT)


def load_style():
    with open(os.path.join(HERE, 'style.json')) as fh:
        return json.load(fh)


def hex2rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


# ---------------------------------------------------------------- noise (stable, seeded, no Math.random)
def _hash(ix, iy, iz, seed):
    h = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + seed * 974634591) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0


def noise3(p: np.ndarray, scale: float, seed: int) -> np.ndarray:
    """Smooth value noise in 0..1 at points p (N,3)."""
    q = p / scale
    i0 = np.floor(q).astype(np.int64)
    f = q - i0
    f = f * f * (3 - 2 * f)
    out = np.zeros(len(p))
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                out += w * _hash(i0[:, 0] + dx, i0[:, 1] + dy, i0[:, 2] + dz, seed)
    return out


# ---------------------------------------------------------------- shapes
def _grid(lo, hi):
    xs = [np.arange(int(math.floor(a)), int(math.ceil(b)) + 1) for a, b in zip(lo, hi)]
    g = np.stack(np.meshgrid(*xs, indexing='ij'), -1).reshape(-1, 3)
    return g


def rock(center, size, mat, *, round_=3.2, bumps=0.16, seed=1, taper=0.0):
    """A boulder: a rounded box (superellipsoid) with lumpy noise. size = full x,y,z extents.
    taper > 0 makes the top narrower than the bottom (negative: wider top, e.g. shoulders)."""
    c = np.array(center, float); h = np.array(size, float) / 2
    g = _grid(c - h - 2, c + h + 2).astype(float)
    d = (g - c) / h
    t = np.clip(d[:, 2], -1, 1)
    k = 1 - taper * (t + 1) / 2
    v = np.abs(d[:, 0] / k) ** round_ + np.abs(d[:, 1] / k) ** round_ + np.abs(d[:, 2]) ** round_
    n = noise3(g, 5.0, seed) - 0.5
    keep = v <= 1 + bumps * 2 * n
    return Shape(g[keep].astype(int), mat)


def box(lo, hi, mat):
    return Shape(_grid(lo, hi).astype(int), mat)


class Shape:
    def __init__(self, pts, mat):
        self.pts = np.asarray(pts, int).reshape(-1, 3)
        self.mat = np.array([mat] * len(self.pts), dtype=object) if isinstance(mat, str) else np.asarray(mat, dtype=object)


class Part:
    def __init__(self, name, pivot, parent=None):
        self.name, self.pivot, self.parent = name, np.array(pivot, float), parent
        self.vox: dict[tuple, str] = {}

    def add(self, s: Shape):
        for p, m in zip(map(tuple, s.pts), s.mat):
            self.vox[p] = m
        return self

    def carve(self, s: Shape):
        for p in map(tuple, s.pts):
            self.vox.pop(p, None)
        return self

    def paint(self, s: Shape, only_surface=True):
        """Recolour voxels of this part that fall inside the shape (moss, runes, cracks)."""
        for p in map(tuple, s.pts):
            if p in self.vox:
                self.vox[p] = s.mat[0]
        return self

    def paint_where(self, fn):
        """fn(points (N,3), normals (N,3), mats) -> new mats or None per voxel; used for moss on top faces."""
        pts, mats, nrm = self.arrays()
        new = fn(pts, nrm, mats)
        for p, m in zip(map(tuple, pts), new):
            self.vox[p] = m
        return self

    def arrays(self):
        pts = np.array(list(self.vox.keys()), int)
        mats = np.array(list(self.vox.values()), dtype=object)
        return pts, mats, normals(pts)


def normals(pts: np.ndarray, r=3):
    """Surface normals from the occupancy field (smoothed), so shading follows the form, not single voxels."""
    lo = pts.min(0) - r - 1
    dims = pts.max(0) - lo + r + 2
    occ = np.zeros(dims, np.float32)
    occ[tuple((pts - lo).T)] = 1
    # box blur
    for ax in range(3):
        acc = np.zeros_like(occ)
        for s in range(-r, r + 1):
            acc += np.roll(occ, s, ax)
        occ = acc / (2 * r + 1)
    gx, gy, gz = np.gradient(occ)
    idx = tuple((pts - lo).T)
    n = -np.stack([gx[idx], gy[idx], gz[idx]], 1)
    ln = np.linalg.norm(n, axis=1, keepdims=True)
    n = np.where(ln > 1e-6, n / np.maximum(ln, 1e-6), np.array([0, 0, 1.0]))
    return n


def surface(pts: np.ndarray):
    s = set(map(tuple, pts))
    keep = []
    for p in pts:
        x, y, z = p
        keep.append(any((x + a, y + b, z + c) not in s for a, b, c in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1))))
    return np.array(keep)


# ---------------------------------------------------------------- posing
def rot(rx=0.0, ry=0.0, rz=0.0):
    a, b, c = (math.radians(v) for v in (rx, ry, rz))
    Rx = np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]])
    Ry = np.array([[math.cos(b), 0, math.sin(b)], [0, 1, 0], [-math.sin(b), 0, math.cos(b)]])
    Rz = np.array([[math.cos(c), -math.sin(c), 0], [math.sin(c), math.cos(c), 0], [0, 0, 1]])
    return Rz @ Ry @ Rx


class Model:
    """Parts + materials. materials: name -> (ramp name or accent list, options)."""

    def __init__(self, name, parts: list[Part], materials: dict, accents: dict | None = None):
        self.name, self.parts = name, parts
        self.by = {p.name: p for p in parts}
        self.materials = materials
        self.accents = accents or {}
        self._cache = {}
        # ambient occlusion from the whole model at rest: crevices between parts get darker
        allp = np.concatenate([np.array(list(p.vox.keys()), int) for p in parts])
        lo = allp.min(0) - 3
        occ = np.zeros(allp.max(0) - lo + 4, np.float32)
        occ[tuple((allp - lo).T)] = 1
        acc = np.zeros_like(occ)
        for ax in range(3):
            for s in (-2, -1, 1, 2):
                acc += np.roll(occ, s, ax)
        self._ao = (acc, lo)
        for p in parts:
            pts, mats, nrm = p.arrays()
            surf = surface(pts)
            ao = acc[tuple((pts - lo).T)] / 12.0
            jit = noise3(pts.astype(float), 2.0, zlib.crc32(p.name.encode()) & 0xFFFF) - 0.5
            jit2 = noise3(pts.astype(float), 3.0, 7) - 0.5
            self._cache[p.name] = (pts[surf], mats[surf], nrm[surf], ao[surf], (0.6 * jit + 0.4 * jit2)[surf])

    def world(self, pose: dict):
        """Each part's 4x4 placement for a pose {part: {rx, ry, rz, dx, dy, dz}}."""
        M = {}
        for p in self.parts:  # parents come first in the list
            q = pose.get(p.name, {})
            R = rot(q.get('rx', 0), q.get('ry', 0), q.get('rz', 0))
            L = np.eye(4)
            L[:3, :3] = R
            L[:3, 3] = p.pivot - R @ p.pivot + np.array([q.get('dx', 0), q.get('dy', 0), q.get('dz', 0)])
            M[p.name] = (M[p.parent] @ L) if p.parent else L
        return M


def render(model: Model, pose: dict, facing: str, style: dict, canvas=(64, 96), foot=None, ground_lock=True, glow=0, scale=1.0, look=None):
    """Draw one frame. Returns rgba (H,W,4) uint8, part index map (H,W) int (-1 empty), depth (H,W)."""
    W, H = canvas
    foot = foot or (W // 2, H - 6)
    M = model.world(pose)
    th = math.radians(YAW[facing])
    Rz = np.array([[math.cos(th), -math.sin(th), 0], [math.sin(th), math.cos(th), 0], [0, 0, 1]])
    allP, allN, allK, allA, allJ, allI = [], [], [], [], [], []
    for i, p in enumerate(model.parts):
        pts, mats, nrm, ao, jit = model._cache[p.name]
        T = M[p.name]
        wp = (T[:3, :3] @ pts.T).T + T[:3, 3]
        wn = (T[:3, :3] @ nrm.T).T
        allP.append(wp); allN.append(wn); allK.append(mats); allA.append(ao); allJ.append(jit); allI.append(np.full(len(pts), i))
    P = np.concatenate(allP); Nn = np.concatenate(allN); K = np.concatenate(allK); A = np.concatenate(allA)
    J = np.concatenate(allJ); I = np.concatenate(allI)
    if ground_lock:
        P[:, 2] -= P[:, 2].min()
    P = (Rz @ P.T).T; Nn = (Rz @ Nn.T).T
    look = look or {}
    pitch = math.radians(look.get('pitch', 30))
    cp, sp = math.cos(pitch), math.sin(pitch)
    sx = P[:, 0] * scale
    sy = (-P[:, 2] * cp + P[:, 1] * sp) * scale
    depth = P[:, 1] * cp + P[:, 2] * sp  # bigger = nearer the camera
    # normals into camera space (tilt) for lighting
    ny = Nn[:, 1] * cp + Nn[:, 2] * sp
    nz = -Nn[:, 1] * sp + Nn[:, 2] * cp
    ncam = np.stack([Nn[:, 0], ny, nz], 1)
    lam = np.clip(ncam @ LIGHT, 0, 1)
    # splat each voxel over the pixels it covers (1.5 px square), nearest wins
    rgba = np.zeros((H, W, 4), np.uint8)
    pid = np.full((H, W), -1, int)
    zb = np.full((H, W), -1e9)
    mat_at = np.full((H, W), '', dtype=object)
    shade_at = np.zeros((H, W))
    offs = [(ox, oy) for ox in (-0.5, 0.0, 0.5) for oy in (-0.5, 0.0, 0.5)]
    k = np.tile(np.arange(len(P)), len(offs))
    xs = np.floor(foot[0] + sx[k] + np.repeat([o[0] for o in offs], len(P)) + 0.5).astype(int)
    ys = np.floor(foot[1] + sy[k] + np.repeat([o[1] for o in offs], len(P)) + 0.5).astype(int)
    ok = (xs >= 1) & (xs < W - 1) & (ys >= 1) & (ys < H - 1)
    k, xs, ys = k[ok], xs[ok], ys[ok]
    lin = ys * W + xs
    near = np.lexsort((-depth[k], lin))  # per pixel, nearest first
    lin_s = lin[near]
    first = np.ones(len(lin_s), bool); first[1:] = lin_s[1:] != lin_s[:-1]
    sel = near[first]
    kk, yy, xx = k[sel], ys[sel], xs[sel]
    zb[yy, xx] = depth[kk]; pid[yy, xx] = I[kk]; mat_at[yy, xx] = K[kk]
    shade_at[yy, xx] = look.get('ambient', 0.18) + look.get('diffuse', 1.0) * lam[kk] - look.get('ao', 0.6) * np.maximum(0.0, A[kk] - 0.55) + look.get('texture', 0.14) * J[kk]
    # colour: quantise to the material's ramp
    pal = palette(model, style)
    for y in range(H):
        for x in range(W):
            m = mat_at[y, x]
            if not m:
                continue
            ramp, opt = pal[m]
            if opt.get('glow'):
                idx = min(len(ramp) - 1, opt.get('glow_base', len(ramp) - 2) + (glow % 2))
            else:
                idx = int(np.clip(shade_at[y, x], 0, 0.999) * len(ramp))
                idx = min(len(ramp) - 1, max(0, idx + opt.get('bias', 0)))
            rgba[y, x, :3] = ramp[idx]; rgba[y, x, 3] = 255
            shade_at[y, x] = idx
    oc = hex2rgb(look.get('outline', style['outline']))
    _inner_lines(rgba, pid, zb, mat_at, pal, model, oc if look.get('inner') == 'outline' else None)
    _outline(rgba, oc)
    _fill_slits(rgba, oc)
    for _ in range(4):
        if not _strays(rgba, mat_at, oc):
            break
    return rgba, pid, zb


def palette(model, style):
    out = {}
    for m, spec in model.materials.items():
        name, opt = (spec, {}) if isinstance(spec, str) else spec
        hexes = model.accents[name] if name in model.accents else style['ramps'][name]
        out[m] = ([hex2rgb(h) for h in hexes], opt)
    return out


def _inner_lines(rgba, pid, zb, mat_at, pal, model, line=None):
    """Where a nearer part overlaps a farther one, the farther pixel next to the edge takes its darkest step."""
    H, W = pid.shape
    mark = []
    for y in range(1, H - 1):
        for x in range(1, W - 1):
            if pid[y, x] < 0:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                q = pid[y + dy, x + dx]
                if q >= 0 and q != pid[y, x] and zb[y + dy, x + dx] - zb[y, x] > 2.5:
                    mark.append((y, x)); break
    for y, x in mark:
        ramp, opt = pal[mat_at[y, x]]
        if not opt.get('glow'):
            rgba[y, x, :3] = line if line is not None else ramp[0]


def _fill_slits(rgba, col):
    """A see-through slit of a few pixels inside the body (between two boulders) becomes a dark crevice."""
    from check import _label
    op = rgba[:, :, 3] > 0
    bl, nb = _label(~op, False)
    border = set(bl[0]) | set(bl[-1]) | set(bl[:, 0]) | set(bl[:, -1])
    for k in range(1, nb + 1):
        if k not in border and (bl == k).sum() < 10:
            rgba[bl == k, :3] = col; rgba[bl == k, 3] = 255


def _strays(rgba, mat_at, oc):
    """A pixel unlike all 8 neighbours (inside the shape) takes the most common neighbour colour."""
    H, W = mat_at.shape
    a = rgba.copy()
    n = 0
    for y in range(1, H - 1):
        for x in range(1, W - 1):
            if a[y, x, 3] == 0:
                continue
            nb = [tuple(a[y + j, x + i, :3]) for j in (-1, 0, 1) for i in (-1, 0, 1) if (i or j) and a[y + j, x + i, 3]]
            me = tuple(a[y, x, :3])
            if len(nb) == 8 and me not in nb:
                rgba[y, x, :3] = max(set(nb), key=nb.count)
                n += 1
    return n


def _outline(rgba, col):
    op = rgba[:, :, 3] > 0
    pad = np.pad(op, 1)
    near = pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:]
    ring = near & ~op
    rgba[ring, :3] = col
    rgba[ring, 3] = 255
