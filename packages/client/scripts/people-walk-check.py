"""Checks every walk frame made by people-walk.py against the owner's standing drawing, and fails loudly.

Each rule is a fault the owner has pointed out:
  feet     more than two separate feet on the ground ("4 legs")
  arm      a swinging arm that is missing or much smaller than drawn ("no arm")
  fatarm   a swinging arm much bigger or wider than drawn ("chicken leg as an arm")
  hole     see-through holes inside the body that the drawing does not have ("did he get bit?", arm cut from chest)
  stray    loose specks away from the body ("is it holding something")
  cape     body pixels beside the torso where the drawing has none ("a cape?")
  shorts   the drawn hip clothes mostly gone ("no underwear?")

Usage (from packages/client): python3 scripts/people-walk-check.py [sheet.png ...]   (default: all sheets)
Exit code 1 if any frame fails.
"""
import glob, importlib.util, os, sys
import numpy as np

here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('pw', os.path.join(here, 'people-walk.py'))
pw = importlib.util.module_from_spec(spec); spec.loader.exec_module(pw)
from PIL import Image

CW, CH, OFF = pw.CELL_W, pw.CELL_H, pw.OFF
DONOR = {5: 3, 6: 2, 7: 1}


def comps(mask):
    """8-connected components: list of (size, ys, xs)."""
    lab = np.zeros(mask.shape, int); out = []
    H, W = mask.shape
    for y0 in range(H):
        for x0 in range(W):
            if not mask[y0, x0] or lab[y0, x0]: continue
            n = len(out) + 1; st = [(y0, x0)]; lab[y0, x0] = n; ys = []; xs = []
            while st:
                y, x = st.pop(); ys.append(y); xs.append(x)
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        yy, xx = y + dy, x + dx
                        if 0 <= yy < H and 0 <= xx < W and mask[yy, xx] and not lab[yy, xx]:
                            lab[yy, xx] = n; st.append((yy, xx))
            out.append((len(ys), np.array(ys), np.array(xs)))
    return out


def holes(op):
    """Transparent pixels not reachable from the cell edge (4-connected)."""
    H, W = op.shape
    seen = np.zeros_like(op); st = [(y, x) for y in range(H) for x in (0, W - 1)] + [(y, x) for x in range(W) for y in (0, H - 1)]
    st = [p for p in st if not op[p]]
    for p in st: seen[p] = True
    while st:
        y, x = st.pop()
        for yy, xx in ((y+1, x), (y-1, x), (y, x+1), (y, x-1)):
            if 0 <= yy < H and 0 <= xx < W and not op[yy, xx] and not seen[yy, xx]:
                seen[yy, xx] = True; st.append((yy, xx))
    return ~op & ~seen


def runs(row):
    best = cur = 0
    for v in row:
        cur = cur + 1 if v else 0; best = max(best, cur)
    return best


def check(path):
    name = os.path.splitext(os.path.basename(path))[0]
    im = np.array(Image.open(path).convert('RGBA'))
    sw, _, maps, meta = pw.build(path)
    sheet = np.array(sw); mp = np.array(maps)
    lumf = lambda c: 0.3*c[0] + 0.59*c[1] + 0.11*c[2]
    fails = []
    for k in range(8):
        d = DONOR.get(k)
        rest = im[:, d*32:(d+1)*32][:, ::-1] if d is not None else im[:, k*32:(k+1)*32]
        rc = np.zeros((CH, CW, 4), np.uint8); rc[:, OFF:OFF+32] = rest
        rop = rc[:, :, 3] > 0
        rh = holes(rop); rh[38:] = False; rest_holes = rh.sum()
        rest_bits = len([c for c in comps(rop) if c[0] <= 6])
        rest_dil = rop.copy()
        for dy in (-1, 0, 1):
            for dx in (-2, -1, 0, 1, 2): rest_dil |= np.roll(np.roll(rop, dy, 0), dx, 1)
        isout = np.array([[lumf(rc[y, x, :3]) < 25 for x in range(CW)] for y in range(CH)]) & rop
        # drawn hip clothes: colours in the hip band that are not skin/outline and sit between the arms
        hipcols = {}
        for y in range(31, 37):
            for x in range(OFF + 11, OFF + 21):
                if rop[y, x] and not isout[y, x]:
                    c = tuple(int(v) for v in rc[y, x, :3]); hipcols[c] = hipcols.get(c, 0) + 1
        armcounts = []
        for fr in range(8):
            cell = sheet[k*CH:(k+1)*CH, fr*CW:(fr+1)*CW]; m = mp[k*CH:(k+1)*CH, fr*CW:(fr+1)*CW]
            op = cell[:, :, 3] > 0
            drop = meta[k*8 + fr]['drop']
            tag = f'{name} facing {k} frame {fr}'
            # feet: separate ground blobs in the lowest rows
            low = op.copy(); low[:56] = False
            nf = len([c for c in comps(low) if c[0] >= 3])
            if nf > 2: fails.append(f'{tag}: feet ({nf} feet on the ground)')
            # holes inside the body
            hm = holes(op); hm[38:] = False          # below the crotch, gaps between crossing legs are fine
            h = hm.sum()
            if h > rest_holes + 2: fails.append(f'{tag}: hole ({h} see-through px inside the body, drawing has {rest_holes})')
            # stray specks
            bits = [c for c in comps(op) if c[0] <= 6]
            if len(bits) > rest_bits: fails.append(f'{tag}: stray ({len(bits)} loose specks)')
            # cape: non-arm body pixels outside the drawing beside the torso
            arm = (m[:, :, 3] > 0) & ((m[:, :, 2] & 32) > 0)
            sh = np.roll(rest_dil, drop, 0)
            cape = op & ~arm & ~sh; cape[:12] = False; cape[37:] = False
            if cape.sum() > 2: fails.append(f'{tag}: cape ({cape.sum()} px beside the torso the drawing does not have)')
            # shorts
            if hipcols:
                want = sum(hipcols.values()); got = 0
                for y in range(29 + drop, 40 + drop):
                    for x in range(CW):
                        if op[y, x] and tuple(int(v) for v in cell[y, x, :3]) in hipcols: got += 1
                if got < 0.5 * want: fails.append(f'{tag}: shorts (hip clothes {got}/{want} px)')
            armcounts.append((fr, int(arm.sum()), max(runs(arm[y]) for y in range(CH))))
        # arms: only facings where arms swing are redrawn
        if k not in pw.STILL_ARMS and armcounts:
            # against the frames where the arms hang as drawn
            restf = [c for c in armcounts if pw.ARM[c[0]] == 0]
            med = float(np.mean([a for _, a, _ in restf])); rw = max(w for _, _, w in restf)
            for fr, a, wmax in armcounts:
                tag = f'{name} facing {k} frame {fr}'
                if a < 18 or a < 0.7 * med: fails.append(f'{tag}: arm (only {a} arm px, drawn {med:.0f})')
                if a > 1.4 * med or wmax > rw + 1: fails.append(f'{tag}: fatarm ({a} arm px vs drawn {med:.0f}, widest row {wmax} vs {rw})')
    return fails


if __name__ == '__main__':
    paths = sys.argv[1:] or sorted(glob.glob(os.path.join(here, '..', 'src', 'art', 'people', '*.png')))
    total = 0
    for p in paths:
        f = check(p); total += len(f)
        print(f'{os.path.basename(p)}: {len(f)} fails')
        for line in f[:12]: print('  ', line)
        if len(f) > 12: print(f'   ... {len(f) - 12} more')
    print('TOTAL', total)
    sys.exit(1 if total else 0)
