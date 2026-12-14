# Turn the owner's building pictures (2048 px JPEGs drawn on an 8 px grid, white background)
# into game sprites: one colour per art pixel (256 x 256), white background cut out, 64 colours.
# Usage: python3 scripts/building-art.py src/art/buildings /path/to/mine0.jpeg ...
# Needs Python 3 with numpy and Pillow. The game shrinks them further when drawing (buildingArt.ts).
import sys, numpy as np
from PIL import Image
from collections import deque
P=8
def phase(a,axis):
  g=np.abs(np.diff(a,axis=axis)).sum(1-axis)
  h=np.zeros(P)
  for i,v in enumerate(g): h[(i+1)%P]+=v
  return int(h.argmax())
def native(f):
  im=np.asarray(Image.open(f).convert('RGB'),dtype=float)
  L=im.mean(2); px=phase(L,1); py=phase(L,0)
  W=(im.shape[1]-px)//P; H=(im.shape[0]-py)//P
  out=np.zeros((H,W,3))
  for j in range(H):
    for i in range(W):
      b=im[py+j*P+2:py+j*P+6, px+i*P+2:px+i*P+6].reshape(-1,3)
      out[j,i]=np.median(b,0)
  return out
def cutout(rgb):
  H,W,_=rgb.shape
  bg=(rgb.min(2)>228)&(rgb.max(2)-rgb.min(2)<22)
  seen=np.zeros((H,W),bool); q=deque()
  for j in range(H):
    for i in (0,W-1):
      if bg[j,i] and not seen[j,i]: seen[j,i]=1; q.append((j,i))
  for i in range(W):
    for j in (0,H-1):
      if bg[j,i] and not seen[j,i]: seen[j,i]=1; q.append((j,i))
  while q:
    j,i=q.popleft()
    for dj,di in ((1,0),(-1,0),(0,1),(0,-1)):
      y,x=j+dj,i+di
      if 0<=y<H and 0<=x<W and bg[y,x] and not seen[y,x]: seen[y,x]=1; q.append((y,x))
  # enclosed white pockets (light through the frames): any white patch of 5+ pixels
  vis=seen.copy()
  for j in range(H):
    for i in range(W):
      if bg[j,i] and not vis[j,i]:
        comp=[(j,i)]; vis[j,i]=1; k=0
        while k<len(comp):
          y0,x0=comp[k]; k+=1
          for dj,di in ((1,0),(-1,0),(0,1),(0,-1)):
            y,x=y0+dj,x0+di
            if 0<=y<H and 0<=x<W and bg[y,x] and not vis[y,x]: vis[y,x]=1; comp.append((y,x))
        if len(comp)>=5:
          for y,x in comp: seen[y,x]=1
  # also near-white pixels touching removed bg (anti-alias halo)
  halo=(rgb.min(2)>200)
  for _ in range(1):
    n=seen.copy(); n[1:]|=seen[:-1]; n[:-1]|=seen[1:]; n[:,1:]|=seen[:,:-1]; n[:,:-1]|=seen[:,1:]
    seen|= n&halo
  return ~seen
for f in sys.argv[2:]:
  rgb=native(f); a=cutout(rgb)
  rgba=np.dstack([rgb.clip(0,255),a*255]).astype(np.uint8)
  im=Image.fromarray(rgba,'RGBA')
  q=im.convert('RGB').quantize(64,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE).convert('RGBA')
  q.putalpha(im.getchannel('A'))
  im=q.quantize(65,method=Image.Quantize.FASTOCTREE,dither=Image.Dither.NONE)
  name=f.split('/')[-1].replace('.jpeg','')
  im.save(f'{sys.argv[1]}/{name}.png',optimize=True)
  print(name, im.size, 'bbox', im.getbbox())
