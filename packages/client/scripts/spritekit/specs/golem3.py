"""Stone golem v3: the v1 golem shape drawn in the owner's CHARACTER style (black outline, near-front camera,
clean hue-shifted shading, no noise). Stone golem: hunched boulder body, long heavy arms (knuckles near the knees), stumpy legs,
small head sunk between the shoulders, amber rune light in the eyes and chest crack, moss on top faces.
Request it came from: "I want a golem" (owner, Dec 21). Size: about 1.3x a villager's height."""
import math
import numpy as np
from kit import Model, Part, rock, box, noise3

CANVAS = (112, 128)
FOOT = (56, 121)
SCALE = 1.25
# The owner's characters: black outline, seen nearly from the front, smooth light, black lines between parts.
LOOK = {'pitch': 12, 'outline': '#000000', 'texture': 0.03, 'ambient': 0.32, 'diffuse': 0.85, 'ao': 0.8, 'inner': 'outline'}  # screen pixels per voxel: about 80 px tall next to a 64 px villager
ACCENTS = {'stone7': ['#2a2230', '#3d3541', '#57505a', '#77706f', '#9a9286', '#c2b8a3', '#e0d6bf'],
           'moss4': ['#1f2a24', '#2c3d2f', '#3f5639', '#5b7342'],
           'rune': ['#7a3412', '#c9661c', '#f2a33a', '#ffe08a']}  # amber rune light (not in owner art: an accent)
MATERIALS = {'stone': 'stone7', 'crack': ('stone7', {'bias': -4}), 'moss': 'moss4',
             'rune': ('rune', {'glow': True, 'glow_base': 2})}


def build() -> Model:
    S = 'stone'
    pelvis = Part('pelvis', (0, 0, 31)).add(rock((0, 0, 32), (24, 20, 11), S, seed=3))
    leg = {}
    for side, x in (('L', -8), ('R', 8)):
        p = Part('leg' + side, (x, 0, 30), 'pelvis')
        p.add(rock((x, 0, 18), (12, 12, 24), S, seed=11 if side == 'L' else 12, taper=0.15))
        p.add(rock((x, 2, 4), (14, 16, 8), S, seed=13 if side == 'L' else 14, round_=3))
        leg[side] = p
    torso = Part('torso', (0, 0, 36), 'pelvis')
    torso.add(rock((0, 2, 50), (38, 30, 28), S, seed=5, taper=-0.25, bumps=0.14))
    torso.add(rock((0, -4, 60), (30, 16, 10), S, seed=6))  # hump of the back
    head = Part('head', (0, 8, 61), 'torso').add(rock((0, 11, 69), (13, 12, 11), S, seed=7, round_=2.2))
    arms = []
    for side, sx in (('L', -1), ('R', 1)):
        up = Part('arm' + side, (sx * 20, 1, 59), 'torso')
        up.add(rock((sx * 22, 1, 60), (15, 15, 13), S, seed=21 if side == 'L' else 22))  # shoulder boulder
        up.add(rock((sx * 23, 1, 49), (10, 10, 16), S, seed=23 if side == 'L' else 24))
        lo = Part('fore' + side, (sx * 23, 2, 42), 'arm' + side)
        lo.add(rock((sx * 24, 3, 34), (12, 12, 16), S, seed=25 if side == 'L' else 26, taper=-0.1))
        lo.add(rock((sx * 24, 4, 22), (15, 14, 12), S, seed=27 if side == 'L' else 28, round_=2.4))  # fist
        arms += [up, lo]
    parts = [pelvis, leg['L'], leg['R'], torso, head] + arms
    # amber light: eyes and a crack down the chest
    head.paint(box((-5, 13, 69), (-2, 19, 70), 'rune')).paint(box((2, 13, 69), (5, 19, 70), 'rune'))
    for z, x in ((57, 3), (55, 2), (53, 1), (51, 2), (49, 3), (47, 2), (45, 1), (43, 0)):
        torso.paint(box((x - 1, 8, z - 1), (x, 22, z), 'rune'))
    # dark cracks between stones, then moss on faces that look up
    for p in parts:
        def moss(pts, nrm, mats, p=p):
            n = noise3(pts.astype(float), 4.0, 99)
            c = noise3(pts.astype(float), 9.0, 41)
            out = mats.copy()
            out[(nrm[:, 2] > 0.7) & (n > 0.66) & (mats == 'stone')] = 'moss'
            out[(np.abs(c - 0.5) < 0.012) & (mats == 'stone')] = 'crack'
            return out
        p.paint_where(moss)
    return Model('golem', parts, MATERIALS, ACCENTS)


REST = {'torso': {'rx': 12}, 'armL': {'rx': -10}, 'armR': {'rx': -10}, 'head': {'rx': -10}, 'foreL': {'rx': -12}, 'foreR': {'rx': -12}}


def _with(base, **parts):
    out = {k: dict(v) for k, v in base.items()}
    for k, v in parts.items():
        d = out.setdefault(k, {})
        for a, b in v.items():
            d[a] = d.get(a, 0) + b
    return out


def walk(n=8):
    """Heavy plodding walk: legs swing 20 degrees and lift on the way forward, arms swing against the legs,
    the body rolls onto the planted leg and turns a little with each step."""
    out = []
    for i in range(n):
        t = 2 * math.pi * i / n
        s, c = math.sin(t), math.cos(t)
        liftL = 3 * max(0.0, c); liftR = 3 * max(0.0, -c)
        out.append(_with(REST,
                         legL={'rx': 20 * s, 'dz': liftL}, legR={'rx': -20 * s, 'dz': liftR},
                         torso={'ry': 3 * s, 'rz': 4 * s, 'dz': -1 * abs(s)},
                         head={'rz': -3 * s},
                         armL={'rx': -16 * s}, armR={'rx': 16 * s},
                         foreL={'rx': -6 * max(0, s)}, foreR={'rx': -6 * max(0, -s)}))
    return out


def idle(n=6):
    """Slow breath: the upper body settles a pixel and rises, arms hang and sway a little; runes pulse."""
    out = []
    for i in range(n):
        t = 2 * math.pi * i / n
        s = math.sin(t)
        out.append(_with(REST, torso={'dz': -0.8 * (1 - math.cos(t)) / 2 * 1.4, 'rx': 1.5 * (1 - math.cos(t)) / 2},
                         armL={'rx': 2 * s}, armR={'rx': -2 * s}, head={'rz': 3 * s}))
    return out


# Feet may move this many px up/down on screen between frames: in front/back views a stepping foot comes
# toward or goes away from the camera, which moves it on screen while it stays on the ground.
GROUND_TOL = {'idle': 0, 'walk': 4}
ANIMS = {'idle': (idle(), 180, [0, 0, 1, 1, 1, 0]), 'walk': (walk(), 130, [0] * 8)}  # frames, ms, rune glow step
