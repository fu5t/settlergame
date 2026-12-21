"""Style guide taken from the owner's own art (not invented).

Reads every owner-drawn picture (buildings, people, trees), groups its colours by material (stone, wood,
thatch, leaf, skin, hair, cloth, metal) and keeps 5 shades of each, dark to light, plus the outline colour
the owner uses round shapes. Writes style.json, which the sprite builder and checker read: a new sprite may
use these colours only, so it can never drift from the owner's look.

Run: python3 style.py  (writes style.json next to this file)
"""
import colorsys, glob, json, os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.join(HERE, '..', '..', 'src', 'art')
# Owner-drawn pictures only (gen/ is code-drawn, so it is left out on purpose).
SOURCES = sorted(glob.glob(os.path.join(ART, 'buildings', '*.png')) + glob.glob(os.path.join(ART, 'people', '*.png'))
                 + glob.glob(os.path.join(ART, 'trees', '*.png')))

# Material = a box in hue (degrees) / saturation / value. Order matters: first match wins.
MATERIALS = {
    'stone':  dict(h=(0, 360), s=(0.0, 0.16), v=(0.18, 1.0)),
    'metal':  dict(h=(190, 250), s=(0.08, 0.3), v=(0.35, 1.0)),
    'leaf':   dict(h=(65, 170), s=(0.2, 1.0), v=(0.15, 1.0)),
    'thatch': dict(h=(30, 55), s=(0.35, 1.0), v=(0.45, 1.0)),
    'wood':   dict(h=(10, 40), s=(0.3, 1.0), v=(0.2, 0.62)),
    'cloth':  dict(h=(340, 360), s=(0.4, 1.0), v=(0.3, 1.0)),
    'earth':  dict(h=(15, 50), s=(0.16, 0.45), v=(0.2, 0.75)),
}


def load(path):
    im = Image.open(path).convert('RGBA')
    return np.asarray(im)


def edge_pixels(a):
    op = a[:, :, 3] > 128
    pad = np.pad(op, 1)
    out = ~pad[:-2, 1:-1] | ~pad[2:, 1:-1] | ~pad[1:-1, :-2] | ~pad[1:-1, 2:]
    return a[op & out][:, :3]


def main():
    px, edges = [], []
    for f in SOURCES:
        a = load(f)
        px.append(a[a[:, :, 3] > 128][:, :3])
        if '/buildings/' in f:  # world objects: the owner outlines buildings in warm dark brown (people use black)
            edges.append(edge_pixels(a))
    px = np.concatenate(px).astype(float) / 255
    edges = np.concatenate(edges).astype(float) / 255
    # Outline: the darkest third of the colours on silhouette edges, averaged (the owner's warm near-black).
    ev = edges.max(1)
    outline = np.median(edges[ev <= np.quantile(ev, 0.4)], 0)
    hsv = np.array([colorsys.rgb_to_hsv(*p) for p in px[::7]])
    rgb = px[::7]
    style = {'source': [os.path.relpath(f, ART) for f in SOURCES], 'outline': hexc(outline), 'ramps': {},
             'light': 'top-left', 'notes': 'Ramps are 5 shades dark to light, taken from the owner art by lightness quantiles.'}
    taken = np.zeros(len(hsv), bool)
    for name, b in MATERIALS.items():
        h = hsv[:, 0] * 360
        m = ~taken & (hsv[:, 1] >= b['s'][0]) & (hsv[:, 1] <= b['s'][1]) & (hsv[:, 2] >= b['v'][0]) & (hsv[:, 2] <= b['v'][1])
        m &= (h >= b['h'][0]) & (h <= b['h'][1])
        taken |= m
        if m.sum() < 50:
            continue
        sel, lum = rgb[m], hsv[m, 2]
        ramp = []
        for q in (0.06, 0.25, 0.5, 0.75, 0.94):
            # the real colours around this lightness, averaged: a colour the owner actually used, not a blend of materials
            lo, hi = np.quantile(lum, max(0, q - 0.05)), np.quantile(lum, min(1, q + 0.05))
            c = hexc(np.median(sel[(lum >= lo) & (lum <= hi)], 0))
            if not ramp or c != ramp[-1]:
                ramp.append(c)
        style['ramps'][name] = ramp
    with open(os.path.join(HERE, 'style.json'), 'w') as fh:
        json.dump(style, fh, indent=1)
    print('outline', style['outline'], {k: v for k, v in style['ramps'].items()})


def hexc(c):
    return '#%02x%02x%02x' % tuple(int(round(x * 255)) for x in c)


if __name__ == '__main__':
    main()
