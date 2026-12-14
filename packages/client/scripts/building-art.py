# Turn the owner's building pictures (2048 px JPEGs drawn on an 8 px grid, white background)
# into game sprites: one colour per art pixel (256 x 256), white background cut out, 64 colours.
# Usage: python3 scripts/building-art.py src/art/buildings /path/to/mine0.jpeg [/path/to/hut_lvl1.png=house1] ...
# (`file=name` saves under another name). Transparent PNGs keep their own see-through background. Pictures
# whose art grid is not exactly 8 px (e.g. 8.9 px) are read on their own grid and placed so the picture's
# middle ground point (1024, 1264) still lands on art pixel (128, 158), like the 8 px pictures.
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
def period(L,axis):
  g=np.abs(np.diff(L,axis=axis)).sum(1-axis); g=g-g.mean()
  F=np.abs(np.fft.rfft(g,n=1<<16)); fr=np.fft.rfftfreq(1<<16)
  m=(fr>1/14)&(fr<1/6)
  return 1/fr[np.argmax(F*m)], g
def fphase(g,Pf):
  best=(-1,0)
  for k in range(int(Pf*8)):
    ph=k/8; idx=np.round(np.arange(ph,len(g)-1,Pf)).astype(int)
    v=g[idx].sum()
    if v>best[0]: best=(v,ph)
  return best[1]
def native_any(f):
  src=Image.open(f)
  alpha=src.mode in ('RGBA','LA','P') and 'A' in src.convert('RGBA').getbands()
  im=np.asarray(src.convert('RGBA'),dtype=float)
  a=im[:,:,3] if src.mode=='RGBA' else np.full(im.shape[:2],255.0)
  flat=im[:,:,:3]*(a[:,:,None]/255)+255*(1-a[:,:,None]/255)
  L=flat.mean(2)
  Px,gx=period(L,1); Py,gy=period(L,0)
  if abs(Px-8)<0.05 and abs(Py-8)<0.05 and src.mode!='RGBA': return native(f),None
  phx=fphase(gx,Px); phy=fphase(gy,Py)
  out=np.zeros((256,256,4))
  ox=128-(1024-phx)/Px; oy=158-(1264-phy)/Py
  for j in range(256):
    for i in range(256):
      sx=phx+(i-ox+0.5)*Px; sy=phy+(j-oy+0.5)*Py
      x0=int(sx-Px*0.25); y0=int(sy-Py*0.25); x1=int(sx+Px*0.25)+1; y1=int(sy+Py*0.25)+1
      if x0<0 or y0<0 or x1>im.shape[1] or y1>im.shape[0]: continue
      b=im[y0:y1,x0:x1].reshape(-1,4)
      out[j,i]=np.median(b,0)
  print(' grid',round(Px,3),round(Py,3))
  return out[:,:,:3],out[:,:,3]>127
for arg in sys.argv[2:]:
  f,_,name=arg.partition('=')
  rgb,a=native_any(f)
  if a is None: a=cutout(rgb)
  rgba=np.dstack([rgb.clip(0,255),a*255]).astype(np.uint8)
  im=Image.fromarray(rgba,'RGBA')
  q=im.convert('RGB').quantize(64,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE).convert('RGBA')
  q.putalpha(im.getchannel('A'))
  im=q.quantize(65,method=Image.Quantize.FASTOCTREE,dither=Image.Dither.NONE)
  name=name or f.split('/')[-1].replace('.jpeg','')
  im.save(f'{sys.argv[1]}/{name}.png',optimize=True)
  print(name, im.size, 'bbox', im.getbbox())
