"""Walk cycle for the owner's people sheets (8 frames x 8 facings, after the reference packs' walks).

Head, torso and hips stay the owner's own pixels (only bobbing). Arms and legs are redrawn every frame the
way an animator would: the owner's own limb pixels are texture-mapped onto a posed 3D skeleton (8-frame
stride: contact, down, pass, up, x2), projected for the game's 3/4 camera; feet are the owner's own foot
pixels, moved and tilted; far limbs one shade darker; a 1px outline round each limb.

The game does not ship these colours: it ships a MAP per sheet (src/art/people/walk/walkmap_<name>.png),
where each pixel says which pixel of which facing of the dressed sheet it shows (R = x, G = y,
B = facing | darkness << 3 | 32 arm | 64 leg | 128 outline), so every outfit and recolour walks too (peopleWalk.ts).

usage (from packages/client): python3 scripts/people-walk.py   -> rewrites walk/*.png and src/peopleWalkData.ts
         python3 scripts/people-walk.py preview <sheet.png> <outdir>   -> coloured sheets for looking at
"""
import sys, os, math
import numpy as np
from PIL import Image

CELL_W, CELL_H, OFF = 48, 64, 8
D = 0.5           # ground depth -> screen y factor (top-down 3/4 camera)
DEBUG = False
HIPCUT = 37       # rows <= HIPCUT kept from owner torso layer

# ---------------- rest joints per facing (owner 32x64 coords) ----------------
# limb: list of joints, radii per joint; 'src' optional -> sample texture from other joints
def leg(hip, knee, ank, toe, src=None):
    return dict(j=[hip, knee, ank, toe], r=[3.2, 2.7, 2.2, 1.6], src=src)
def arm(sh, el, wr, tip, src=None):
    return dict(j=[sh, el, wr, tip], r=[2.6, 2.3, 2.0, 2.0], src=src)

F = {}
F[0] = dict(R=leg((10.5,37),(9.5,46),(7.5,57),(4.5,60)),
            L=leg((21.5,37),(22.5,46),(24.5,57),(27.5,60)),
            RA=arm((6.5,17),(5.5,25),(5.5,33),(6,37)),
            LA=arm((25.5,17),(26.5,25),(26.5,33),(26,37)))
F[1] = dict(R=leg((13,37),(11.5,46),(10,55),(11,60)),
            L=leg((20,37),(20.5,46),(20.5,54),(26.5,56)),
            RA=arm((8,17),(7.5,25),(8,32),(9,37)),
            LA=arm((21.5,19),(23,26),(24.5,32),(25.5,35), src=[(8,17),(7.5,25),(8,32),(9,37)]))
F[1]['LA']['cut'] = True
_near_leg2 = [(15,37),(15.5,45),(14,55.5),(20,59)]
_near_arm2 = [(15,16),(15.5,25),(16.5,33),(17,37)]
F[2] = dict(R=leg(*_near_leg2),
            L=leg((16,35.5),(16.5,43.5),(15,54),(21,57), src=_near_leg2),
            RA=arm(*_near_arm2),
            LA=arm((15.5,15),(16,24),(17,32),(17.5,36), src=_near_arm2))
F[3] = dict(R=leg((20,38),(20.5,46),(20,55),(24,58.5)),
            L=leg((12,38),(11.5,46),(10,55),(9,57)),
            RA=arm((23,18),(23.5,26),(24.5,32),(25.5,35)),
            LA=arm((8,18),(7.5,26),(7.5,32),(8,35)))
F[4] = dict(R=leg((21.5,38),(21.5,46),(22.5,56),(24.5,59)),
            L=leg((10.5,38),(10.5,46),(9.5,56),(7.5,59)),
            RA=arm((25.5,18),(26,26),(26,33),(26,36)),
            LA=arm((6.5,18),(6,26),(6,33),(6,36)))

def mirror_limb(l):
    m = lambda p: (31 - p[0], p[1])
    return dict(j=[m(p) for p in l['j']], r=l['r'], src=[m(p) for p in l['src']] if l['src'] else None, cut=l.get('cut', False))
for k, s in ((5, 3), (6, 2), (7, 1)):
    f = F[s]
    F[k] = dict(R=mirror_limb(f['L']), L=mirror_limb(f['R']), RA=mirror_limb(f['LA']), LA=mirror_limb(f['RA']))

# ---------------- walk curves (8 frames, after Prototype 13 walk) ----------------
# leg A = character right leg. angles in degrees; thigh +forward, knee bend +, foot pitch + = toe up
THIGH = [26, 16, 2, -14, -24, -18, 6, 22]
KNEE  = [4, 14, 6, 4, 12, 30, 46, 16]
PITCH = [14, 0, 0, 0, -22, -40, -12, 6]
ARM   = [-1, -0.55, 0, 0.55, 1, 0.55, 0, -0.55]
ARM_AMP = {0: 16, 4: 16, 1: 14, 3: 12, 5: 12, 7: 14, 2: 24, 6: 24}     # right arm swing (opposite to right leg)
FOOT_LAT = {0: -1.6, 4: -1.6, 2: -1.6, 6: -1.6, 1: 2.0, 3: 2.0, 5: 2.0, 7: 2.0}
FOOT_PASTE = True
HAND_R = 3.0      # side view: hand pixels within this of the drawn wrist/fingertip swing
HAND_SWING = 1.5  # side view: hand moves this many pixels forward/back at the ends of the stride
STILL_ARMS = tuple(range(8))   # arms stay exactly as drawn in every view: the owner draws them into the body, so cutting them out breaks it
STRIDE = {0: 1.0, 4: 1.0, 2: 1.0, 6: 1.0, 1: 0.7, 7: 0.7, 3: 0.8, 5: 0.8}
D_LEG = 0.36
EXTRA_DOWN = [0, 1, 0, 0, 0, 1, 0, 0]         # extra settle on 'down' frames

LT, LS, LF = 9.5, 11.0, 4.5     # thigh, shin, foot lengths (3D px)
LU, LFA = 8.5, 9.5              # upper arm, forearm+hand

def leg_pose(fr, sc=1.0):
    a1 = math.radians(THIGH[fr]*sc); a2 = math.radians(KNEE[fr]); p = math.radians(PITCH[fr])
    # body space (fwd, up) relative to hip; rest = straight down
    knee = (LT*math.sin(a1), -LT*math.cos(a1))
    sh = a1 - a2
    ank = (knee[0] + LS*math.sin(sh), knee[1] - LS*math.cos(sh))
    toe = (ank[0] + LF*math.cos(p), ank[1] + LF*math.sin(p))
    rest = [(0, 0), (0, -LT), (0, -LT-LS), (LF, -LT-LS)]
    pose = [(0, 0), knee, ank, toe]
    return [(q[0]-r[0], q[1]-r[1]) for q, r in zip(pose, rest)]   # deltas (fwd, up)

BEND_K = 0.45
def arm_pose(swing, bend_k=None):
    s = math.radians(swing)
    bend = math.radians(6 + max(0, swing) * (BEND_K if bend_k is None else bend_k))
    el = (LU*math.sin(s), -LU*math.cos(s))
    fa = s + bend
    wr = (el[0] + LFA*0.78*math.sin(fa), el[1] - LFA*0.78*math.cos(fa))
    tip = (el[0] + LFA*math.sin(fa), el[1] - LFA*math.cos(fa))
    rest = [(0, 0), (0, -LU), (0, -LU-LFA*0.78), (0, -LU-LFA)]
    pose = [(0, 0), el, wr, tip]
    return [(q[0]-r[0], q[1]-r[1]) for q, r in zip(pose, rest)]

def proj(fwd, up, lat, k, d=None):
    """body-space delta -> screen delta for facing k. lat + = character right."""
    th = math.radians(k * 45)
    fx, fz = math.sin(th), math.cos(th)       # forward on ground (x east, z toward camera)
    rx, rz = -math.cos(th), math.sin(th)      # character right on ground
    gx = fwd*fx + lat*rx; gz = fwd*fz + lat*rz
    return gx, -up + (D if d is None else d)*gz, gz                 # screen dx, dy, depth(toward camera)

# ---------------- palette helpers ----------------
def lum(c): return 0.3*c[0] + 0.59*c[1] + 0.11*c[2]

def build_darker(cols, outline):
    cols = [c for c in cols if c != outline]
    dk = {}
    for c in cols:
        best, bd = None, 1e9
        for d in cols:
            dl = lum(c) - lum(d)
            if dl < 12 or dl > 70: continue
            # hue similarity
            sc = np.array(c, float) / (sum(c)+1); sd = np.array(d, float) / (sum(d)+1)
            score = np.abs(sc - sd).sum()*1500 + abs(dl - 20)
            if score < bd: bd, best = score, d
        dk[c] = best if best else c
    return dk

# ---------------- main build ----------------
def seg_pixels(P0, P1, r0, r1, S0, S1, srcmask, img, W, H):
    """texture-map owner limb segment S0->S1 onto P0->P1; returns {(x,y): colour}"""
    out = {}
    vx, vy = P1[0]-P0[0], P1[1]-P0[1]; L = math.hypot(vx, vy) or 1e-6
    ux, uy = vx/L, vy/L; nx, ny = -uy, ux
    sx, sy = S1[0]-S0[0], S1[1]-S0[1]; Ls = math.hypot(sx, sy) or 1e-6
    sux, suy = sx/Ls, sy/Ls; snx, sny = -suy, sux
    rmax = max(r0, r1) + 1
    x0 = int(math.floor(min(P0[0], P1[0]) - rmax)); x1 = int(math.ceil(max(P0[0], P1[0]) + rmax))
    y0 = int(math.floor(min(P0[1], P1[1]) - rmax)); y1 = int(math.ceil(max(P0[1], P1[1]) + rmax))
    for y in range(max(0, y0), min(H, y1+1)):
        for x in range(max(0, x0), min(W, x1+1)):
            px, py = x+0.5-P0[0], y+0.5-P0[1]
            a = px*ux + py*uy; u = px*nx + py*ny
            t = min(1, max(0, a/L)); r = r0 + (r1-r0)*t
            ca = min(L, max(0, a))
            if math.hypot(a-ca, u) > r + 0.35: continue
            a_s = a*Ls/L if 0 <= a <= L else (a if a < 0 else Ls + (a-L))
            qx = S0[0] + sux*a_s + snx*u; qy = S0[1] + suy*a_s + sny*u
            ix, iy = int(math.floor(qx)), int(math.floor(qy))
            if 0 <= ix < 32 and 0 <= iy < 64 and srcmask[iy, ix]:
                out[(x, y)] = (tuple(int(v) for v in img[iy, ix, :3]), (ix, iy))
    return out

def capsule_mask(joints, radii, extra=0.6):
    m = np.zeros((64, 32), bool)
    for i in range(len(joints)-1):
        (ax, ay), (bx, by) = joints[i], joints[i+1]
        r0, r1 = radii[i], radii[i+1]
        vx, vy = bx-ax, by-ay; L2 = vx*vx+vy*vy or 1e-6
        for y in range(64):
            for x in range(32):
                px, py = x+0.5-ax, y+0.5-ay
                t = max(0, min(1, (px*vx+py*vy)/L2))
                d = math.hypot(px-t*vx, py-t*vy)
                if d <= r0+(r1-r0)*t+extra: m[y, x] = True
    return m

def seg_dist(x, y, J):
    best = 1e9
    for i in range(len(J)-1):
        (ax, ay), (bx, by) = J[i], J[i+1]
        vx, vy = bx-ax, by-ay; L2 = vx*vx+vy*vy or 1e-6
        t = max(0, min(1, ((x-ax)*vx + (y-ay)*vy) / L2))
        best = min(best, math.hypot(x-ax-t*vx, y-ay-t*vy))
    return best

def arm_region(interior, J, reach=5.0):
    """The arm as drawn: inside pixels joined to the hand without crossing the owner's outline, near the arm's line,
    below the shoulder. Returns (inside pixels, the same plus their own outline)."""
    from collections import deque
    top = int(J[0][1]) + 4
    ok = lambda x, y: 0 <= x < 32 and top <= y < 64 and interior[y, x] and seg_dist(x+0.5, y+0.5, J) <= reach
    seen = np.zeros((64, 32), bool); q = deque()
    for p in J[1:]:
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                x, y = int(p[0]) + dx, int(p[1]) + dy
                if ok(x, y) and not seen[y, x]: seen[y, x] = True; q.append((x, y))
    while q:
        x, y = q.popleft()
        for nx, ny in ((x+1, y), (x-1, y), (x, y+1), (x, y-1)):
            if ok(nx, ny) and not seen[ny, nx]: seen[ny, nx] = True; q.append((nx, ny))
    full = seen.copy()
    for y, x in zip(*np.where(seen)):
        for ny, nx in ((y+1, x), (y-1, x), (y, x+1), (y, x-1)):
            if 0 <= nx < 32 and 0 <= ny < 64 and not interior[ny, nx] and ny >= top: full[ny, nx] = True
    return seen, full

def fit_arms(spec, img, skin_cols):
    """clothed sheets: move elbow/wrist/hand to where this sheet's bare forearm and hand really are"""
    import copy
    spec = copy.deepcopy(spec)
    orig = {kk: [tuple(p) for p in spec[kk]['j']] for kk in ('RA', 'LA')}
    isskin = lambda y, x: img[y, x, 3] and tuple(int(v) for v in img[y, x, :3]) in skin_cols
    chest = sum(isskin(y, x) for y in range(16, 24) for x in range(11, 21))
    if chest > 30: return spec           # bare torso: arm and chest share colours, keep measured joints
    for key in ('RA', 'LA'):
        l = spec[key]
        if l['src'] and not l.get('cut'): continue
        J = l['j']; pts = []
        for y in range(22, 39):
            for x in range(32):
                if isskin(y, x):
                    d = min(math.hypot(x+0.5-J[i][0]-(J[i+1][0]-J[i][0])*t, y+0.5-J[i][1]-(J[i+1][1]-J[i][1])*t)
                            for i in range(3) for t in (0, .25, .5, .75, 1))
                    if d < 4.5: pts.append((x+0.5, y+0.5))
        if len(pts) < 6: continue
        ys = sorted({p[1] for p in pts})
        def cen(y0, y1):
            q = [p for p in pts if y0 <= p[1] <= y1]
            return (sum(p[0] for p in q)/len(q), sum(p[1] for p in q)/len(q)) if q else None
        tip = cen(ys[-1]-2, ys[-1]); wr = cen(ys[-1]-6, ys[-1]-4) or cen(ys[-1]-4, ys[-1]-3)
        top = cen(ys[0], ys[0]+1)
        el = top if top and 22 <= top[1] <= 28 else J[1]
        if tip and wr:
            l['j'] = [J[0], el, wr, (tip[0], tip[1]+0.5)]
            if l.get('cut') or not l['src']: pass
    # far arms that copy the near arm must follow it
    for key, other in (('LA', 'RA'), ('RA', 'LA')):
        sk = spec[key]
        if sk['src'] and [tuple(p) for p in sk['src']] == [tuple(p) for p in orig[other]]:
            sk['src'] = spec[other]['j']
            if not sk.get('cut'):
                sk['j'] = [(a[0] + b[0] - c[0], a[1] + b[1] - c[1]) for a, b, c in zip(spec[other]['j'], orig[key], orig[other])]
    return spec

def cleanup(c, outline):
    a = c[:, :, 3] > 0
    ol = a & (c[:, :, 0] == outline[0]) & (c[:, :, 1] == outline[1]) & (c[:, :, 2] == outline[2])
    inn = a & ~ol
    H, W = a.shape
    for _ in range(2):
        rm = []
        for y in range(H):
            for x in range(W):
                if not a[y, x]: continue
                n8 = [(yy, xx) for yy in (y-1, y, y+1) for xx in (x-1, x, x+1) if (yy, xx) != (y, x) and 0 <= yy < H and 0 <= xx < W]
                if ol[y, x] and not any(inn[q] for q in n8): rm.append((y, x))
                elif inn[y, x] and sum(a[q] for q in n8) <= 1: rm.append((y, x))
        for q in rm: c[q] = 0; a[q] = False; ol[q] = False; inn[q] = False

def make_sheet(path, maps=None, row0=0, meta=None, swing=1.0):
    im = np.array(Image.open(path).convert('RGBA'))
    cols = sorted({tuple(int(v) for v in p[:3]) for p in im.reshape(-1, 4) if p[3] > 0})
    outline = min(cols, key=lum)
    isout = lambda c: lum(c) < 25
    darker = build_darker([c for c in cols if not isout(c)], outline)
    # lower-body cloth colours: in the hip band of the front view, not on the arms
    hip = {tuple(int(v) for v in im[y, x, :3]) for y in range(31, 36) for x in range(12, 20) if im[y, x, 3]}
    _am = capsule_mask(F[0]['RA']['j'][:3], F[0]['RA']['r'][:3], 0.0) | capsule_mask(F[0]['LA']['j'][:3], F[0]['LA']['r'][:3], 0.0)
    _am[:17] = False; _am[31:] = False
    armc = {tuple(int(v) for v in im[y, x, :3]) for y in range(64) for x in range(32) if _am[y, x] and im[y, x, 3]}
    cloth_cols = hip - armc
    skin_cols = {tuple(int(v) for v in im[y, x, :3]) for y in range(5, 11) for x in range(12, 20) if im[y, x, 3]}
    sheet = Image.new('RGBA', (CELL_W*8, CELL_H*8), (0, 0, 0, 0))
    rests = []
    for k in range(8):
        f = im[:, k*32:(k+1)*32]
        donor = {5: 3, 6: 2, 7: 1}.get(k)
        srcf = donor if donor is not None else k; mirror = donor is not None
        fsrc = im[:, donor*32:(donor+1)*32][:, ::-1].copy() if donor is not None else f
        f = fsrc   # facings 5-7 are 3-1 flipped, whole (as sprite sheets do), so body and limbs always match
        so = fsrc[:, :, 3] > 0
        sol = np.array([[isout(tuple(int(v) for v in fsrc[y, x, :3])) for x in range(32)] for y in range(64)]) & so
        src_interior = so & ~sol
        opaque = f[:, :, 3] > 0
        olm = np.array([[isout(tuple(int(v) for v in f[y, x, :3])) for x in range(32)] for y in range(64)]) & opaque
        interior = opaque & ~olm
        spec = fit_arms(F[k], fsrc, skin_cols)
        clothmask = np.array([[tuple(int(v) for v in fsrc[y, x, :3]) in cloth_cols for x in range(32)] for y in range(64)])
        # --- torso layer: remove legs + arms
        torso = f.copy()
        torso[HIPCUT+1:, :, 3] = 0
        armcut = np.zeros((64, 32), bool)
        armblock = {}      # side view: the drawn arm, cut out whole, swung as one piece around the shoulder
        # diagonals: the far arm stays as drawn (mostly behind the body); only the near arm swings
        still = set(('RA', 'LA')) if k in STILL_ARMS else \
            ({min(('RA', 'LA'), key=lambda a: proj(0, 0, (1 if a == 'RA' else -1) * 3, k)[2])} if k % 2 else set())
        for key in ('RA', 'LA'):
            l = spec[key]
            if l['src'] and not l.get('cut'): continue          # hidden far arm: nothing to cut
            if key in still:
                # arms stay as drawn (like the packs' front and back walks); keep the hands that hang below the hips
                hm = capsule_mask(l['j'], l['r'], 0.8); hm[:HIPCUT+1] = False
                torso[hm & opaque] = f[hm & opaque]
                continue
            if k in (2, 6):
                # side view: the arm is drawn into the body's back edge, so only the hand (skin at the wrist and
                # fingertips) is lifted off and swung; the drawn arm stays
                cm = np.zeros((64, 32), bool)
                for y in range(HIPCUT - 8, HIPCUT + 3):
                    for x in range(32):
                        if f[y, x, 3] and tuple(int(v) for v in f[y, x, :3]) in skin_cols and \
                           min(math.hypot(x+0.5-p[0], y+0.5-p[1]) for p in l['j'][2:]) < HAND_R:
                            cm[y, x] = True
                armcut |= cm
                if not l['src']: armblock[key] = cm
                continue
            cm = capsule_mask(l['j'], l['r'], 0.6)
            cm[:int(l['j'][0][1]) + 4] = False
            # the hand: skin-coloured pixels near the wrist/tip go too (sleeved sheets, hands drawn lower)
            for y in range(64):
                for x in range(32):
                    if f[y, x, 3] and tuple(int(v) for v in f[y, x, :3]) in skin_cols and y > HIPCUT - 12:
                        if min(math.hypot(x+0.5-p[0], y+0.5-p[1]) for p in l['j'][2:]) < 4.2:
                            cm[y, x] = True
            armcut |= cm
            if k not in STILL_ARMS and not l['src']: armblock[key] = cm & interior & ~clothmask
        # fill cut pixels that lie between kept torso pixels in same row
        keep_int = interior & ~armcut
        keep_int[HIPCUT+1:] = False
        for y in range(64):
            xs = np.where(armcut[y] & opaque[y])[0]
            row_keep = np.where(keep_int[y])[0]
            for x in xs:
                lft = row_keep[row_keep < x]; rgt = row_keep[row_keep > x]
                if k in (2, 6) and y <= HIPCUT and (len(lft) or len(rgt)):
                    # profile: the arm lies over the body; fill the hole with the body plane next to it
                    edge = (x+1 >= 32 or not opaque[y, x+1]) or (x-1 < 0 or not opaque[y, x-1])
                    if edge:
                        torso[y, x, :3] = outline; torso[y, x, 3] = 255
                        continue
                    cands = list(lft[-1:]) + list(rgt[:1])
                    if not cands:
                        torso[y, x, 3] = 0; continue
                    src = min(cands, key=lambda c: abs(c - x))
                    # cylinder shading: pick from this material's ramp by position across the body
                    base = tuple(int(v) for v in f[y, src, :3]); fam = base in cloth_cols
                    ramp = sorted({tuple(int(v) for v in f[yy, xx, :3]) for yy in range(max(0, y-4), min(HIPCUT+1, y+5)) for xx in range(32)
                                   if keep_int[yy, xx] and (tuple(int(v) for v in f[yy, xx, :3]) in cloth_cols) == fam}, key=lum)
                    xs_ = np.where(opaque[y])[0]; t = (x - xs_[0]) / max(1, xs_[-1] - xs_[0])
                    if k == 6: t = 1 - t                     # chest side is lit
                    if len(ramp) >= 3:
                        lo, hi = len(ramp)//5, len(ramp) - 1 - len(ramp)//5
                        q = 0.2 + 0.6 * t
                        c = ramp[int(round(lo + (hi - lo) * q))]
                        torso[y, x, :3] = c
                    else:
                        torso[y, x, :3] = base
                    torso[y, x, 3] = 255
                    continue
                if len(lft) and len(rgt) and not (y > HIPCUT):
                    # copy nearest kept interior pixel, prefer the side nearer the body centre
                    src = lft[-1] if (x - lft[-1]) <= (rgt[0] - x) else rgt[0]
                    torso[y, x] = f[y, src]
                else:
                    torso[y, x, 3] = 0
        # leftover arm outline pixels stuck inside the body: fill with the body next to them
        from scipy.ndimage import binary_dilation
        near_cut = binary_dilation(armcut, iterations=2)
        for y in range(HIPCUT+1):
            for x in range(32):
                if not (near_cut[y, x] and torso[y, x, 3] and isout(tuple(int(v) for v in torso[y, x, :3]))): continue
                L_ = [xx for xx in range(max(0, x-4), x) if torso[y, xx, 3] and not isout(tuple(int(v) for v in torso[y, xx, :3]))]
                R_ = [xx for xx in range(x+1, min(32, x+5)) if torso[y, xx, 3] and not isout(tuple(int(v) for v in torso[y, xx, :3]))]
                if L_ and R_:
                    src = L_[-1] if x - L_[-1] <= R_[0] - x else R_[0]
                    torso[y, x] = torso[y, src]
        # re-outline torso cut edges: opaque non-outline pixels touching transparency become outline
        ta = torso[:, :, 3] > 0
        t2 = torso.copy()
        for y in range(64):
            for x in range(32):
                if not ta[y, x] or isout(tuple(int(v) for v in torso[y, x, :3])): continue
                if not (armcut[y, x] or y == HIPCUT or any(armcut[yy, xx] for yy, xx in ((y-1, x), (y+1, x), (y, x-1), (y, x+1)) if 0 <= yy < 64 and 0 <= xx < 32)):
                    continue
                for yy, xx in ((y-1, x), (y, x-1), (y, x+1)):
                    if 0 <= yy < 64 and 0 <= xx < 32 and not ta[yy, xx] and yy <= HIPCUT:
                        t2[y, x, :3] = outline; break
        torso = t2
        # tidy the torso layer: drop specks, close the silhouette with outline, dissolve buried outline bars
        from scipy.ndimage import label
        ta = torso[:, :, 3] > 0
        lab, n = label(ta, structure=np.ones((3, 3)))
        for i in range(1, n+1):
            if (lab == i).sum() < 6: torso[lab == i, 3] = 0
        ta = torso[:, :, 3] > 0
        isol = lambda y, x: isout(tuple(int(v) for v in torso[y, x, :3]))
        for y in range(HIPCUT+1):
            for x in range(32):
                if ta[y, x] and isol(y, x):
                    n4 = [(y-1, x), (y+1, x), (y, x-1), (y, x+1)]
                    if all(0 <= a < 64 and 0 <= b < 32 and ta[a, b] for a, b in n4) and \
                       ta[y-1, x] and ta[y+1, x] and not isol(y-1, x) and not isol(y+1, x):
                        torso[y, x] = torso[y-1, x]
        ta = torso[:, :, 3] > 0
        t2 = torso.copy()
        for y in range(HIPCUT+1):
            for x in range(32):
                if ta[y, x] and not isol(y, x):
                    if any(not (0 <= a < 64 and 0 <= b < 32) or not ta[a, b] for a, b in ((y-1, x), (y, x-1), (y, x+1))):
                        t2[y, x, :3] = outline
        torso = t2
        # where each torso pixel comes from (this facing): itself, the owner's outline, or the nearest pixel of that colour
        tcoord = np.zeros((64, 32, 4), np.int16)
        bycol = {}
        for yy in range(HIPCUT+1):
            for xx in range(32):
                if f[yy, xx, 3]: bycol.setdefault(tuple(int(v) for v in f[yy, xx, :3]), []).append((xx, yy))
        for y in range(64):
            for x in range(32):
                if not torso[y, x, 3]: continue
                c = tuple(int(v) for v in torso[y, x, :3])
                if f[y, x, 3] and c == tuple(int(v) for v in f[y, x, :3]): tcoord[y, x] = (srcf, 31 - x if mirror else x, y, 1)
                elif isout(c): tcoord[y, x] = (0, 0, 0, 2)
                else:
                    cand = bycol.get(c)
                    if cand:
                        bx_, by_ = min(cand, key=lambda p: (abs(p[1]-y)*2 + abs(p[0]-x)))
                        tcoord[y, x] = (srcf, 31 - bx_ if mirror else bx_, by_, 1)
                    else: tcoord[y, x] = (0, 0, 0, 2)
        # source masks per limb
        srcm = {}
        for key in ('R', 'L', 'RA', 'LA'):
            l = spec[key]; sj = l['src'] or l['j']
            if key in ('R', 'L'):
                srcm[key] = capsule_mask(sj, [rr*(0.75 if k in (2, 6) else 1.0) for rr in l['r']], 0.3) & src_interior
                srcm[key][:HIPCUT-3] = False
            else:
                srcm[key] = capsule_mask(sj, [rr*(0.85 if k in (2, 6) else 1.0) for rr in l['r']], 0.2) & src_interior & ~clothmask
        rests.append((f, torso))
        if DEBUG: Image.fromarray(np.concatenate([f, torso],1)).resize((64*8,64*8),Image.NEAREST).save(f'/tmp/w/D/torso{k}.png')
        for fr in range(8):
            canvas = np.zeros((CELL_H, CELL_W, 4), np.uint8)
            cmap = np.zeros((CELL_H, CELL_W, 4), np.int16)   # src facing, x, y, kind(1 src,2 outline) ; [:,:,? ] dark in extra
            cdark = np.zeros((CELL_H, CELL_W), np.int16)
            cpart = np.zeros((CELL_H, CELL_W), np.int16)   # 0 body, 1 arm, 2 leg
            # limb deltas
            layers = []
            dl = {'R': leg_pose(fr, STRIDE[k]), 'L': leg_pose((fr+4) % 8, STRIDE[k])}
            bk = BEND_K if k in (2, 6) else 0.15
            if k in STILL_ARMS: swing_k = 0.0
            else: swing_k = swing
            da = {'RA': arm_pose(ARM[fr]*ARM_AMP[k]*swing_k, bk), 'LA': arm_pose(-ARM[fr]*ARM_AMP[k]*swing_k, bk)}
            # lateral narrowing of the stance while walking (legs under the hips)
            posed = {}
            depth = {}
            for key in ('R', 'L', 'RA', 'LA'):
                l = spec[key]; side = 1 if key in ('R', 'RA') else -1
                deltas = dl[key] if key in dl else da[key]
                pts = []; zs = []
                for i, (p, (df, du)) in enumerate(zip(l['j'], deltas)):
                    lat = 0
                    if key in ('R', 'L') and i >= 2: lat = side * FOOT_LAT[k]   # feet: toward the midline (-), apart (+)
                    sx, sy, z = proj(df, du, lat, k, D_LEG if key in ('R', 'L') else None)
                    pts.append((p[0] + OFF + sx, p[1] + sy)); zs.append(z)
                posed[key] = pts
                # depth: lateral side toward camera + limb forward reach
                _, _, zl = proj(0, 0, side * 3, k)
                depth[key] = zl + 0.35 * sum(zs) / len(zs)
            # ground: each foot has its own ground line (its rest sole moved by its depth change);
            # the body drops until the lowest planted foot stands on its ground
            gaps = []
            for key in ('R', 'L'):
                l = spec[key]; deltas = dl[key]
                rs = max(l['j'][2][1] + l['r'][2], l['j'][3][1] + l['r'][3])
                _, _, gz = proj(deltas[2][0], 0, (1 if key == 'R' else -1) * FOOT_LAT[k], k)
                _, _, gz0 = proj(0, 0, (1 if key == 'R' else -1) * FOOT_LAT[k], k)
                ground = rs + D_LEG * (gz - gz0)
                hoff = rs - l['j'][2][1]          # flat foot: heel sole sits level with the toe sole
                sole = max(posed[key][2][1] + hoff, posed[key][3][1] + l['r'][3])
                gaps.append(ground - sole)
            drop = int(round(min(gaps))) + EXTRA_DOWN[fr]
            drop = max(-1, min(3, drop))
            if DEBUG: print(k, fr, [round(g,1) for g in gaps], drop)
            # render limbs
            def limb_pix(key):
                l = spec[key]; sj = l['src'] or l['j']; P = posed[key]
                pix = {}
                nseg = len(P)-1
                if key in ('R', 'L') and FOOT_PASTE:
                    nseg = 2
                    # the owner's own foot pixels (outline included), moved to the posed ankle, toes tilted by column shear
                    ank_s = sj[2]; toe_s = sj[3]; ank_p = (P[2][0], P[2][1] + drop)
                    sgn = 1 if toe_s[0] >= ank_s[0] else -1
                    p = math.radians(PITCH[fr if key == 'R' else (fr + 4) % 8])
                    if k in (0, 4): p = 0
                    elif k not in (2, 6): p *= 0.4
                    elif p < 0: p *= 0.55          # toe-off: a short tilt, not a foot hanging like a stick
                    fm = capsule_mask([ank_s, toe_s], [l['r'][2] + 0.9, l['r'][3] + 0.9], 0.3) & so
                    fm[:int(ank_s[1]) - 1] = False
                    if k in (2, 6): fm[:58] = False     # side view: rows 54-57 are the far foot, 58-61 the near one
                    dx0 = int(round(ank_p[0] - ank_s[0])); dy0 = int(round(ank_p[1] - ank_s[1]))
                    for (yy, xx) in zip(*np.where(fm)):
                        along = (xx + 0.5 - ank_s[0]) * sgn
                        sh = -int(round(max(0, along) * math.tan(p))) if p > 0 else int(round(max(0, along) * math.tan(-p)))
                        q = (xx + dx0, yy + dy0 + sh)
                        c = tuple(int(v) for v in fsrc[yy, xx, :3])
                        pix.setdefault(q, (c, (xx, yy)))
                for i in range(nseg):
                    a = (P[i][0], P[i][1] + drop); b = (P[i+1][0], P[i+1][1] + drop)
                    sp = seg_pixels(a, b, l['r'][i], l['r'][i+1], sj[i], sj[i+1], srcm[key], fsrc, CELL_W, CELL_H)
                    for q, c in sp.items():
                        if q not in pix: pix[q] = c
                # the stance foot never sinks below the sole line
                return pix
            def paint(pix, far, skip_ring_near=None, part=0):
                ring = set()
                for (x, y) in pix:
                    for q in ((x+1, y), (x-1, y), (x, y+1), (x, y-1)):
                        if q not in pix: ring.add(q)
                for (x, y) in ring:
                    if 0 <= x < CELL_W and 0 <= y < CELL_H:
                        if skip_ring_near and canvas[y, x, 3]:
                            if math.hypot(x+0.5-skip_ring_near[0], y+0.5-skip_ring_near[1]) < 5.5:
                                continue
                            # inner line over the body: darkest neighbour shade, not black
                            under = tuple(int(v) for v in canvas[y, x, :3])
                            if under != tuple(outline):
                                d1 = darker.get(under, under); canvas[y, x] = (*darker.get(d1, d1), 255)
                                cdark[y, x] = min(3, cdark[y, x] + 2); cpart[y, x] = part
                                continue
                        canvas[y, x] = (*outline, 255); cmap[y, x] = (0, 0, 0, 2); cdark[y, x] = 0; cpart[y, x] = part
                for (x, y), (c, (sx_, sy_)) in pix.items():
                    if 0 <= x < CELL_W and 0 <= y < CELL_H:
                        cmap[y, x] = (srcf, 31 - sx_ if mirror else sx_, sy_, 1); cdark[y, x] = int(far); cpart[y, x] = part
                        cc = c
                        for _ in range(int(far)): cc = darker.get(cc, cc)
                        canvas[y, x] = (*cc, 255)
            def paint_torso():
                for y in range(64):
                    for x in range(32):
                        if torso[y, x, 3] and 0 <= y + drop < CELL_H:
                            canvas[y + drop, x + OFF] = torso[y, x]
                            cmap[y + drop, x + OFF] = tcoord[y, x]; cdark[y + drop, x + OFF] = 0; cpart[y + drop, x + OFF] = 0
            legs = sorted(('R', 'L'), key=lambda kk: depth[kk])
            arms = sorted(('RA', 'LA'), key=lambda kk: depth[kk])
            # back arm(s) behind torso, legs, torso, front arm(s)
            behind = [a for a in arms if depth[a] < -1.0]
            front = [a for a in arms if depth[a] >= -1.0]
            far_leg = legs[0]
            behind = [a for a in behind if a not in still]; front = [a for a in front if a not in still]
            if armblock:
                # side view: the near arm exactly as drawn, turned about the shoulder; the far arm is the same
                # drawing, a shade darker, swung the other way behind the body
                (nk, blk), = armblock.items()
                shs = spec[nk]['j'][0]; fwd = 1 if proj(1, 0, 0, k)[0] > 0 else -1
                ys_, xs_ = np.where(blk)
                def rigid(key, far):
                    mv = (1 if key == 'RA' else -1) * ARM[fr] * HAND_SWING * swing
                    tx = int(round(fwd * mv)); ty = -int(round(abs(mv) * 0.4))
                    px_, py_ = shs[0] + OFF, shs[1] + drop
                    pix = {}
                    for Y in range(max(0, int(py_) - 4), CELL_H):
                        for X in range(CELL_W):
                            ix, iy = X - OFF - tx, Y - drop - ty
                            if 0 <= ix < 32 and 0 <= iy < 64 and blk[iy, ix]:
                                pix[(X, Y)] = (tuple(int(v) for v in fsrc[iy, ix, :3]), (ix, iy))
                    J = []
                    for jx, jy in spec[nk]['j']:
                        J.append((jx + OFF + tx, jy + drop + ty))
                    posed[key] = [(q[0], q[1] - drop) for q in J]
                    paint(pix, far=far, skip_ring_near=None if far else (J[0][0], J[0][1]), part=1)
                fk = 'LA' if nk == 'RA' else 'RA'
                if fk not in still: rigid(fk, 1)
                behind = []
                front_rigid = [nk] if nk not in still else []
                front = []
            else: front_rigid = []
            for a in behind: paint(limb_pix(a), far=bool(spec[a]['src']), part=1)
            for lg in legs:
                paint(limb_pix(lg), far=(2 if k in (2, 6) else 1) if spec[lg]['src'] else 0, part=2)
            paint_torso()
            for a in front:
                sh = posed[a][0]
                paint(limb_pix(a), far=False, skip_ring_near=(sh[0], sh[1] + drop), part=1)
            for a in front_rigid: rigid(a, 0)
            cleanup(canvas, outline)
            sheet.paste(Image.fromarray(canvas), (fr*CELL_W, k*CELL_H))
            m = np.zeros((CELL_H, CELL_W, 4), np.uint8)
            on = (canvas[:, :, 3] > 0) & (cmap[:, :, 3] > 0)
            m[on, 0] = cmap[on, 1]; m[on, 1] = cmap[on, 2]
            m[on, 2] = (cmap[on, 0] | (np.minimum(cdark[on], 3) << 3) | np.where(cpart[on] == 1, 32, 0) | np.where(cpart[on] == 2, 64, 0)
                        | np.where(cmap[on, 3] == 2, 128, 0)).astype(np.uint8)
            m[on, 3] = 255
            maps.paste(Image.fromarray(m), (fr*CELL_W, row0*CELL_H + k*CELL_H))
            hands = {}
            for a in ('RA', 'LA'):
                P = posed[a]; hands[a] = [round(P[2][0], 1), round(P[2][1] + drop, 1), 1 if a in front or a in front_rigid else 0]
            meta.append(dict(k=k, fr=fr, drop=drop, hands=hands))
    return sheet

def build(src):
    maps = Image.new('RGBA', (CELL_W*8, CELL_H*16), (0, 0, 0, 0))
    meta = []
    swing = make_sheet(src, maps, 0, meta, 1.0)
    carry = make_sheet(src, maps, 8, meta, 0.0)
    return swing, carry, maps, meta

if __name__ == '__main__':
    import json, glob
    here = os.path.dirname(os.path.abspath(__file__))
    if len(sys.argv) > 1 and sys.argv[1] == 'preview':
        os.makedirs(sys.argv[3], exist_ok=True)
        name = os.path.splitext(os.path.basename(sys.argv[2]))[0]
        sw, ca, mp, _ = build(sys.argv[2])
        sw.save(os.path.join(sys.argv[3], f'walk_{name}.png')); ca.save(os.path.join(sys.argv[3], f'walkcarry_{name}.png'))
        sys.exit(0)
    people = os.path.join(here, '..', 'src', 'art', 'people')
    outdir = os.path.join(people, 'walk'); os.makedirs(outdir, exist_ok=True)
    data = {}
    for path in sorted(glob.glob(os.path.join(people, '*.png'))):
        name = os.path.splitext(os.path.basename(path))[0]
        _, _, mp, meta = build(path)
        mp.save(os.path.join(outdir, f'walkmap_{name}.png'))
        # per variant (0 swinging arms, 1 carrying), facing, frame: [drop, right hand x, y, left hand x, y]
        rows = [[[None]*8 for _ in range(8)] for _ in range(2)]
        for n, m in enumerate(meta):
            v = n // 64
            h = m['hands']
            rows[v][m['k']][m['fr']] = [m['drop'], h['RA'][0], h['RA'][1], h['LA'][0], h['LA'][1]]
        data[name] = rows
        print('walk', name)
    with open(os.path.join(here, '..', 'src', 'peopleWalkData.ts'), 'w') as fh:
        fh.write('// Generated by scripts/people-walk.py: do not edit. Per sheet, variant (0 arms swing, 1 hands busy),\n')
        fh.write('// facing and walk frame: [body drop, right hand x, y, left hand x, y] in walk-cell pixels (48 x 64, figure at x + 8).\n')
        fh.write('export const WALK_DATA: Record<string, number[][][][]> = ' + json.dumps(data, separators=(',', ':')) + ';\n')
