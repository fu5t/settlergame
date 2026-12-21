"""Frame checker: rejects frames with the faults the owner has complained about, before anyone sees them.

Each check names the complaint it guards against. A sprite only ships when every frame passes.
"""
import numpy as np
from kit import hex2rgb


def _label(m, diag):
    from collections import deque
    H, W = m.shape
    lab = np.zeros(m.shape, int); n = 0
    nb = [(1, 0), (-1, 0), (0, 1), (0, -1)] + ([(1, 1), (1, -1), (-1, 1), (-1, -1)] if diag else [])
    for y in range(H):
        for x in range(W):
            if m[y, x] and not lab[y, x]:
                n += 1; lab[y, x] = n; q = deque([(y, x)])
                while q:
                    a, b = q.popleft()
                    for dy, dx in nb:
                        c, d = a + dy, b + dx
                        if 0 <= c < H and 0 <= d < W and m[c, d] and not lab[c, d]:
                            lab[c, d] = n; q.append((c, d))
    return lab, n


def frame_checks(rgba, pid, parents, allowed, outline, part_names):
    """Checks one frame on its own. Returns a list of (code, message) problems."""
    bad = []
    op = rgba[:, :, 3] > 0
    if not op.any():
        return [('EMPTY', 'nothing drawn')]
    # 1 colours: only the owner's ramps, the outline and named accents (mixed styles, wrong palette)
    cols = set(map(tuple, rgba[op][:, :3].tolist()))
    extra = cols - allowed
    if extra:
        bad.append(('PALETTE', f'{len(extra)} colours not in the style guide'))
    # 2 see-through: semi-transparent pixels (blurred or blended edges)
    if ((rgba[:, :, 3] > 0) & (rgba[:, :, 3] < 255)).any():
        bad.append(('ALPHA', 'half-transparent pixels'))
    # 3 one piece: limbs cut off or floating (detached feet, cut arms)
    _, pieces = _label(op, True)
    if pieces != 1:
        bad.append(('PIECES', f'silhouette is {pieces} pieces, not 1'))
    # 4 holes: see-through gaps inside the body (gap at shoulder or crotch)
    bl, nb = _label(~op, False)
    border = set(bl[0]) | set(bl[-1]) | set(bl[:, 0]) | set(bl[:, -1])
    # a gap between the legs is fine; a slit of a few pixels is a crack in the body
    holes = sum(1 for k in range(1, nb + 1) if k not in border and (bl == k).sum() < 10)
    if holes:
        bad.append(('HOLES', f'{holes} small see-through slits inside the shape'))
    # 5 outline closed: every edge pixel is the owner's outline colour (broken outlines)
    pad = np.pad(op, 1)
    edge = op & (~pad[:-2, 1:-1] | ~pad[2:, 1:-1] | ~pad[1:-1, :-2] | ~pad[1:-1, 2:])
    off = (rgba[edge][:, :3] != np.array(outline)).any(1).sum()
    if off:
        bad.append(('OUTLINE', f'{off} edge pixels not outline colour'))
    # 7 joined limbs: each visible part touches its parent (cut or detached limbs)
    pad_id = np.pad(pid, 1, constant_values=-1)
    for i, name in enumerate(part_names):
        par = parents.get(name)
        if par is None:
            continue
        mine = pid == i
        if mine.sum() < 4:
            continue
        j = part_names.index(par)
        touch = np.zeros_like(mine)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                touch |= pad_id[1 + dy:1 + dy + pid.shape[0], 1 + dx:1 + dx + pid.shape[1]] == j
        # a part that touches no relative at all is floating; touching a sibling or child also counts as joined
        fam = [k for k, n in enumerate(part_names) if n == par or parents.get(n) == name or parents.get(n) == par]
        near = np.zeros_like(mine)
        for k in fam:
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    near |= pad_id[1 + dy:1 + dy + pid.shape[0], 1 + dx:1 + dx + pid.shape[1]] == k
        if not (mine & (touch | near)).any() and (pid == j).sum() > 0:
            bad.append(('DETACHED', f'{name} does not touch {par}'))
    # 8 stray pixels: one pixel unlike all 8 neighbours (noise, "dirty hands")
    a = rgba[:, :, :3].astype(int)
    strays = 0
    H, W = op.shape
    for y in range(1, H - 1):
        for x in range(1, W - 1):
            if not op[y, x] or not op[y - 1:y + 2, x - 1:x + 2].all():
                continue
            me = a[y, x]
            same = sum((a[y + j, x + i] == me).all() for j in (-1, 0, 1) for i in (-1, 0, 1) if i or j)
            if same == 0:
                strays += 1
    if strays > 6:
        bad.append(('STRAYS', f'{strays} stray single pixels'))
    return bad


def set_checks(frames, ramps, ground_tol=1):
    """Checks across a facing's frames and across facings. frames: {facing: [rgba,...]} for one animation."""
    bad = []
    hs, lows_all = {}, {}
    for f, fr in frames.items():
        tops = [np.nonzero((x[:, :, 3] > 0).any(1))[0].min() for x in fr]
        lows = [np.nonzero((x[:, :, 3] > 0).any(1))[0].max() for x in fr]
        # 6 feet on the ground: the lowest row stays put across frames (floating, sinking, sliding up)
        if max(lows) - min(lows) > ground_tol:
            bad.append(('GROUND', f'{f}: feet move {max(lows) - min(lows)} px up/down between frames'))
        hs[f] = tops
        lows_all[f] = lows[0]
        # 9 no popping: the top of the shape moves at most 3 px between frames (jitter, jumping)
        jumps = [abs(tops[i] - tops[i - 1]) for i in range(len(tops))]
        if max(jumps) > 3:
            bad.append(('POP', f'{f}: top jumps {max(jumps)} px between frames'))
        # 10 loop closes: last frame to first is no bigger a change than the other steps
        diffs = [int(((fr[i][:, :, 3] > 0) != (fr[i - 1][:, :, 3] > 0)).sum()) for i in range(len(fr))]
        if len(fr) > 2 and diffs[0] > 1.8 * max(diffs[1:]) + 8:
            bad.append(('SEAM', f'{f}: loop jumps from last frame back to first'))
    # 11 same size in every view (off-model between facings)
    rest = {f: lows_all[f] - hs[f][0] for f in hs}  # standing height per facing (rest frame)
    lo, hi = min(rest.values()), max(rest.values())
    if hi - lo > max(6, 0.12 * hi):
        bad.append(('VIEWS', f'height differs {hi - lo} px between facings'))
    # 12 shaded, not flat: every big material shows at least 3 shades (flat shading)
    for f, fr in frames.items():
        x = fr[0]
        op = x[:, :, 3] > 0
        cols = x[op][:, :3]
        for name, ramp in ramps.items():
            rr = [hex2rgb(h) for h in ramp]
            used = [(cols == np.array(c)).all(1).sum() for c in rr]
            if sum(used) > 0.25 * op.sum() and sum(u > 8 for u in used) < 3:
                bad.append(('FLAT', f'{f}: {name} uses fewer than 3 shades'))
    return bad
