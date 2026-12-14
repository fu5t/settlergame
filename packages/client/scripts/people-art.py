# Turn the owner's people sheets into game sprites: 8 facings in a row (front, front-left, left,
# back-left, back, back-right, right, front-right), each 32 x 64 art pixels, so a sheet is 256 x 64.
# The big sheets (4096 x 1024) are drawn on a soft 16 px grid: each art pixel takes the middle colour
# of its 16 x 16 block, solid when the block is at least half solid. A 256 x 64 sheet is copied as is.
# Usage: python3 scripts/people-art.py src/art/people OUT_NAME=/path/to/sheet.png ...
# Needs Python 3 with numpy and Pillow. The game shrinks them further when drawing (peopleArt.ts).
import sys, numpy as np
from PIL import Image
P=16
for arg in sys.argv[2:]:
  name,f=arg.split('=',1)
  im=np.asarray(Image.open(f).convert('RGBA'),dtype=float)
  if im.shape[1]==256:
    out=im
  else:
    H=im.shape[0]//P; W=im.shape[1]//P
    out=np.zeros((H,W,4))
    for j in range(H):
      for i in range(W):
        b=im[j*P+4:j*P+12, i*P+4:i*P+12].reshape(-1,4)
        solid=b[b[:,3]>=128]
        if len(solid)*2>=len(b): out[j,i,:3]=np.median(solid[:,:3],0); out[j,i,3]=255
  out[...,3]=np.where(out[...,3]>=128,255,0)
  rgba=Image.fromarray(out.clip(0,255).astype(np.uint8),'RGBA')
  q=rgba.convert('RGB').quantize(48,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE).convert('RGBA')
  q.putalpha(rgba.getchannel('A'))
  q.save(f'{sys.argv[1]}/{name}.png',optimize=True)
  print(name, q.size, q.getbbox())
