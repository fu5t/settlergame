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


def main(spec_path, out_path):
    sp = importlib.util.spec_from_file_location('s', spec_path); S = importlib.util.module_from_spec(sp); sp.loader.exec_module(S)
    a = np.asarray(Image.open(os.path.join(PEOPLE, S.BODY)).convert('RGBA'))
    out = recolour(a, S.RAMPS)
    for facing, dots in S.DETAILS.items():
        for (x, y), c in dots:
            if out[y, facing * 32 + x, 3]:
                out[y, facing * 32 + x, :3] = hx(c)
    Image.fromarray(out).save(out_path)


if __name__ == '__main__':
    main(*sys.argv[1:])
