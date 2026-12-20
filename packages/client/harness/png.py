# PNG/GIF helper for the animation preview harness (animPreview.ts).
#   png.py decode in.png out.rgba
#   png.py encode in.rgba w h scale out.png
#   png.py gif in.rgba w h cellW cellH scale ms out.gif   (rows = people, columns = time; laid out 5 to a row)
import sys
from PIL import Image
cmd = sys.argv[1]
if cmd == 'decode':
    im = Image.open(sys.argv[2]).convert('RGBA')
    open(sys.argv[3], 'wb').write(im.tobytes())
elif cmd == 'encode':
    w, h, k = int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5])
    im = Image.frombytes('RGBA', (w, h), open(sys.argv[2], 'rb').read())
    im.resize((w * k, h * k), Image.NEAREST).save(sys.argv[6])
else:
    w, h, cw, ch, k, ms = (int(a) for a in sys.argv[3:9])
    im = Image.frombytes('RGBA', (w, h), open(sys.argv[2], 'rb').read()).convert('RGB')
    rows, cols = h // ch, w // cw
    per = min(5, rows)
    gr = (rows + per - 1) // per
    frames = []
    for t in range(cols):
        f = Image.new('RGB', (per * cw, gr * ch), (94, 122, 58))
        for r in range(rows):
            cell = im.crop((t * cw, r * ch, t * cw + cw, r * ch + ch))
            f.paste(cell, ((r % per) * cw, (r // per) * ch))
        frames.append(f.resize((f.width * k, f.height * k), Image.NEAREST))
    frames[0].save(sys.argv[9], save_all=True, append_images=frames[1:], duration=ms, loop=0)
