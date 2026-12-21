"""Build a sprite from a spec: render every facing and frame, check every frame, write sheets and previews.

  python3 build.py specs/golem.py OUT_DIR [PREVIEW_DIR]

OUT_DIR gets the game files: <anim>.png (rows = 8 facings in the game's order, columns = frames) and
meta.json (canvas, foot point, frame times). PREVIEW_DIR (default OUT_DIR/preview) gets what a person
looks at: an animated GIF per animation with all 8 facings, a contact sheet, and a line-up next to the
owner's own villager and a building at the same zoom. Exit code 1 if any check fails (nothing is
"done" until it passes), and report.txt says which frame failed which check.
"""
import importlib.util, json, os, sys
import numpy as np
from PIL import Image, ImageDraw
from kit import render, load_style, FACINGS, hex2rgb
from check import frame_checks, set_checks

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.join(HERE, '..', '..', 'src', 'art')
GRASS = (94, 124, 58)


def load_spec(path):
    spec = importlib.util.spec_from_file_location('spec', path)
    mod = importlib.util.module_from_spec(spec)
    sys.path.insert(0, HERE)
    spec.loader.exec_module(mod)
    return mod


def on_grass(a):
    out = np.zeros((*a.shape[:2], 3), np.uint8); out[:] = GRASS
    m = a[:, :, 3] > 0
    out[m] = a[m][:, :3]
    return out


def main(spec_path, out_dir, prev_dir=None):
    prev_dir = prev_dir or os.path.join(out_dir, 'preview')
    os.makedirs(out_dir, exist_ok=True); os.makedirs(prev_dir, exist_ok=True)
    S = load_spec(spec_path)
    style = load_style()
    model = S.build()
    W, H = S.CANVAS
    scale = getattr(S, 'SCALE', 1.0)
    outline = getattr(S, 'LOOK', {}).get('outline', style['outline'])
    allowed = {hex2rgb(outline)}
    for m, spec in S.MATERIALS.items():
        name = spec if isinstance(spec, str) else spec[0]
        allowed |= {hex2rgb(h) for h in (S.ACCENTS.get(name) or style['ramps'][name])}
    parents = {p.name: p.parent for p in model.parts}
    names = [p.name for p in model.parts]
    report, fails = [], 0
    used_ramps = {(spec if isinstance(spec, str) else spec[0]): style['ramps'][(spec if isinstance(spec, str) else spec[0])]
                  for spec in S.MATERIALS.values() if (spec if isinstance(spec, str) else spec[0]) in style['ramps']}
    meta = {'name': model.name, 'canvas': [W, H], 'foot': list(S.FOOT), 'facings': FACINGS, 'anims': {}}
    for anim, (poses, ms, glow) in S.ANIMS.items():
        frames = {}
        for f in FACINGS:
            frames[f] = []
            for i, pose in enumerate(poses):
                a, pid, _ = render(model, pose, f, style, (W, H), S.FOOT, glow=glow[i], scale=scale, look=getattr(S, 'LOOK', None))
                for code, msg in frame_checks(a, pid, parents, allowed, hex2rgb(outline), names):
                    report.append(f'FAIL {anim} {f} frame {i}: {code} {msg}'); fails += 1
                frames[f].append(a)
        for code, msg in set_checks(frames, used_ramps, getattr(S, 'GROUND_TOL', {}).get(anim, 1)):
            report.append(f'FAIL {anim}: {code} {msg}'); fails += 1
        sheet = np.concatenate([np.concatenate(frames[f], 1) for f in FACINGS], 0)
        Image.fromarray(sheet).save(os.path.join(out_dir, f'{anim}.png'))
        meta['anims'][anim] = {'frames': len(poses), 'ms': ms}
        # preview GIF: the 8 facings side by side, 3x, on grass
        z = 3
        gif = []
        for i in range(len(poses)):
            row = np.concatenate([on_grass(frames[f][i]) for f in FACINGS], 1)
            gif.append(Image.fromarray(row).resize((row.shape[1] * z, row.shape[0] * z), Image.NEAREST))
        gif[0].save(os.path.join(prev_dir, f'{anim}.gif'), save_all=True, append_images=gif[1:], duration=ms, loop=0)
        con = on_grass(sheet)
        Image.fromarray(con).resize((con.shape[1] * 2, con.shape[0] * 2), Image.NEAREST).save(os.path.join(prev_dir, f'{anim}-sheet.png'))
        if anim == list(S.ANIMS)[0]:
            lineup(frames, H, prev_dir)
    with open(os.path.join(out_dir, 'meta.json'), 'w') as fh:
        json.dump(meta, fh, indent=1)
    report.insert(0, f'{model.name}: {"PASSED every check" if not fails else f"REJECTED, {fails} problems"}')
    with open(os.path.join(prev_dir, 'report.txt'), 'w') as fh:
        fh.write('\n'.join(report) + '\n')
    print('\n'.join(report[:30]))
    return 1 if fails else 0


def lineup(frames, H, prev_dir):
    """The new sprite between the owner's own villager and an owner building, same zoom, feet on one line."""
    base = np.asarray(Image.open(os.path.join(ART, 'people', 'base_m.png')).convert('RGBA'))[:, :32]
    bld = np.asarray(Image.open(os.path.join(ART, 'buildings', 'quarry1.png')).convert('RGBA'))
    pieces = [base, frames['S'][0], frames['SE'][0], bld]
    hh = max(p.shape[0] for p in pieces)
    row = []
    for p in pieces:
        pad = np.zeros((hh, p.shape[1] + 8, 4), np.uint8)
        pad[hh - p.shape[0]:, 4:4 + p.shape[1]] = p
        row.append(on_grass(pad))
    im = np.concatenate(row, 1)
    Image.fromarray(im).resize((im.shape[1] * 3, im.shape[0] * 3), Image.NEAREST).save(os.path.join(prev_dir, 'lineup.png'))


if __name__ == '__main__':
    sys.exit(main(*sys.argv[1:]))
