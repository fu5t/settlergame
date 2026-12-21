"""Stone golem on the owner's base body: grey stone skin shaded like their skin (purple shadows, warm
lights), mossy loincloth, amber eyes and a rune crack down the chest. Facings 0..7 = S, SE, E, NE, N, NW, W, SW."""
BODY = 'base_m.png'
RAMPS = {'skin': ['#2a2230', '#3d3541', '#57505a', '#77706f', '#9a9286', '#c2b8a3', '#e0d6bf'],
         'cloth': ['#1f2a24', '#2c3d2f', '#3f5639', '#5b7342']}
EYE, GLOW = '#ffd76a', '#e0801c'
RUNE = [(15, 17), (16, 18), (16, 19), (15, 20), (15, 21), (16, 22), (16, 23), (15, 24)]
DETAILS = {
    0: [((13, 7), EYE), ((14, 7), GLOW), ((16, 7), GLOW), ((17, 7), EYE)] + [(p, GLOW) for p in RUNE],
    1: [((16, 7), GLOW), ((19, 7), EYE), ((20, 7), GLOW)] + [((x + 2, y), GLOW) for x, y in RUNE],
    2: [((19, 7), EYE)],
    6: [((11, 7), EYE)],
    7: [((12, 7), GLOW), ((13, 7), EYE), ((16, 7), GLOW)] + [((x - 2, y), GLOW) for x, y in RUNE],
}


# Bulk by stamping boulders on the shoulders was tried (Dec 21) and looked glued-on: left out. A bigger,
# blockier golem needs a golem body drawn by the owner (same 8-facing sheet format), then this same pipeline.
PATCHES = {}


def STAMPS(edge):
    return []
