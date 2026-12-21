"""Creatures built on the owner's own 8-facing body (art/people/base_*.png): their pixels, recoloured to a
new material, plus a few hand-placed details per facing (eyes, runes, cracks). Keeps their outline,
anatomy, view and shading, so the result cannot drift from their characters.

  python3 onbody.py specs/stone_golem_body.py OUT.png
"""
import importlib.util, colorsys, os, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
PEOPLE = os.path.join(HERE, '..', '..', 'src', 'art', 'people')


def hx(c):
    return [int(c[i:i + 2], 16) for i in (1, 3, 5)]


def recolour(a, ramps):
    """skin -> ramps['skin'], shorts/cloth -> ramps['cloth'] by lightness rank; outline (near-black) kept."""
    out = a.copy()
    op = a[..., 3] > 0
    rgb = a[..., :3].astype(float) / 255
    lum = rgb @ np.array([0.3, 0.59, 0.11])
    hsv = np.apply_along_axis(lambda p: colorsys.rgb_to_hsv(*p), 2, rgb)
    h, s = hsv[..., 0] * 360, hsv[..., 1]
    dark = lum < 0.09
    warm = op & ~dark & ((h < 45) | (h > 330)) & (s > 0.25)
    cool = op & ~dark & ~warm
    for mask, ramp in ((warm, ramps['skin']), (cool, ramps['cloth'])):
        L = lum[mask]
        qs = np.quantile(L, np.linspace(0, 1, len(ramp) + 1)[1:-1])
        out[mask, :3] = np.array([hx(c) for c in ramp])[np.searchsorted(qs, L)]
    return out


def stamp(out, facing, x0, y0, rows, keys):
    """Hand-drawn pixel patch (text rows; '.' = leave as is) placed on one facing."""
    for j, row in enumerate(rows):
        for i, ch in enumerate(row):
            if ch == '.':
                continue
            x, y = facing * 32 + x0 + i, y0 + j
            if 0 <= y < out.shape[0] and facing * 32 <= x < facing * 32 + 32:
                out[y, x, :3] = hx(keys[ch]); out[y, x, 3] = 255


def edge_x(a, facing, row):
    xs = np.nonzero(a[row, facing * 32:(facing + 1) * 32, 3])[0]
    return (int(xs.min()), int(xs.max())) if len(xs) else (8, 24)


def sheet(S):
    """The creature's 8 facings at rest: owner body, recoloured, with its stamps and dots."""
    a = np.asarray(Image.open(os.path.join(PEOPLE, S.BODY)).convert('RGBA'))
    out = recolour(a, S.RAMPS)
    for f, x, y, name in S.STAMPS(lambda f, row: edge_x(a, f, row)):
        rows, keys = S.PATCHES[name]
        stamp(out, f, x, y, rows, keys)
    for facing, dots in S.DETAILS.items():
        for (x, y), c in dots:
            if out[y, facing * 32 + x, 3]:
                out[y, facing * 32 + x, :3] = hx(c)
    return out


def animate(rest, prefix):
    """Walk + idle with the villagers' pixel-shift method (onbody_anim.ts -> src/peopleShift.ts)."""
    import subprocess
    open(prefix + '.rgba', 'wb').write(np.ascontiguousarray(rest).tobytes())
    subprocess.run(['npx', 'tsx', os.path.join(HERE, 'onbody_anim.ts'), prefix + '.rgba', prefix], check=True, cwd=HERE,
                   stdout=subprocess.DEVNULL)
    res = {}
    for anim, n in (('walk', 6), ('idle', 4)):
        raw = np.frombuffer(open(f'{prefix}.{anim}.rgba', 'rb').read(), np.uint8).reshape(8 * 70, n * 32, 4)
        res[anim] = [[raw[f * 70:(f + 1) * 70, i * 32:(i + 1) * 32] for i in range(n)] for f in range(8)]
    return res


def check_all(rest, anims):
    """Frame checks: only the rest sheet's colours, one piece, no slits, near-black outline, feet steady."""
    from check import frame_checks
    allowed = set(map(tuple, rest[rest[:, :, 3] > 0][:, :3].tolist()))
    bad = []
    import re
    base = {}
    for f in range(8):  # the owner's own art sets the bar: a frame may not add strays or slits it doesn't have
        r = np.zeros((70, 32, 4), np.uint8); r[6:] = rest[:, f * 32:(f + 1) * 32]
        op = r[:, :, 3] > 0
        base[f] = {c: int(m.split()[0]) for c, m in frame_checks(r, np.where(op, 0, -1), {}, allowed, (0, 0, 0), ['body']) if c in ('STRAYS', 'HOLES')}
        pad = np.pad(op, 1)
        e = op & (~pad[:-2, 1:-1] | ~pad[2:, 1:-1] | ~pad[1:-1, :-2] | ~pad[1:-1, 2:])
        base[f]['LIGHT'] = int((r[e][:, :3].astype(int).sum(1) > 150).sum())
    for anim, fr in anims.items():
        for f, frames in enumerate(fr):
            lows = []
            for i, a in enumerate(frames):
                op = a[:, :, 3] > 0
                edge_cols = a[op & ~np.pad(op, 1)[2:, 1:-1] | op & ~np.pad(op, 1)[:-2, 1:-1]][:, :3]
                outline = (0, 0, 0)
                for code, msg in frame_checks(a, np.where(op, 0, -1), {}, allowed, outline, ['body']):
                    if code == 'OUTLINE':
                        # the owner's outline is several near-black colours: check darkness, not one colour
                        pad = np.pad(op, 1)
                        e = op & (~pad[:-2, 1:-1] | ~pad[2:, 1:-1] | ~pad[1:-1, :-2] | ~pad[1:-1, 2:])
                        light = (a[e][:, :3].astype(int).sum(1) > 150).sum()
                        if light > base[f]['LIGHT'] + 1:
                            bad.append(f'{anim} facing {f} frame {i}: OUTLINE {light} light edge pixels')
                        continue
                    if code in ('STRAYS', 'HOLES') and int(msg.split()[0]) <= base[f].get(code, 0) + (2 if code == 'STRAYS' else 0):
                        continue
                    bad.append(f'{anim} facing {f} frame {i}: {code} {msg}')
                lows.append(np.nonzero(op.any(1))[0].max())
            if anim == 'idle' and max(lows) != min(lows):
                bad.append(f'{anim} facing {f}: GROUND feet move')
    return bad


def previews(anims, out_dir, ms):
    os.makedirs(out_dir, exist_ok=True)
    G = (94, 124, 58)
    def grass(a):
        o = np.zeros((*a.shape[:2], 3), np.uint8); o[:] = G; m = a[:, :, 3] > 0; o[m] = a[m][:, :3]; return o
    for anim, fr in anims.items():
        n = len(fr[0])
        imgs = []
        for i in range(n):
            row = np.concatenate([grass(fr[f][i]) for f in range(8)], 1)
            imgs.append(Image.fromarray(row).resize((row.shape[1] * 4, row.shape[0] * 4), Image.NEAREST))
        imgs[0].save(os.path.join(out_dir, f'{anim}.gif'), save_all=True, append_images=imgs[1:], duration=ms[anim], loop=0)
        sh = np.concatenate([np.concatenate([grass(fr[f][i]) for i in range(n)], 1) for f in range(8)], 0)
        Image.fromarray(sh).resize((sh.shape[1] * 3, sh.shape[0] * 3), Image.NEAREST).save(os.path.join(out_dir, f'{anim}-sheet.png'))


def main(spec_path, game_dir, prev_dir):
    sp = importlib.util.spec_from_file_location('s', spec_path); S = importlib.util.module_from_spec(sp); sp.loader.exec_module(S)
    rest = sheet(S)
    os.makedirs(game_dir, exist_ok=True)
    anims = animate(rest, os.path.join('/tmp', 'onbody'))
    bad = check_all(rest, anims)
    for anim, fr in anims.items():
        sh = np.concatenate([np.concatenate(fr[f], 1) for f in range(8)], 0)
        Image.fromarray(sh).save(os.path.join(game_dir, f'{anim}.png'))
    previews(anims, prev_dir, {'walk': 110, 'idle': 400})
    rep = ['PASSED every check'] if not bad else [f'REJECTED, {len(bad)} problems'] + bad
    open(os.path.join(prev_dir, 'report.txt'), 'w').write('\n'.join(rep) + '\n')
    print('\n'.join(rep[:20]))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(*sys.argv[1:]))
