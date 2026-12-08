// Pixel art for the armoury screen: 16x16 gear icons and a big soldier figure, drawn in code
// (original art, no image files). Every shape gets a dark one-pixel outline, like inventory icons.

type Px = (x: number, y: number, c: string) => void;

const C = {
  wood: '#8a5a30',
  woodL: '#b07a44',
  woodD: '#5e3a1c',
  steel: '#b8bec8',
  steelL: '#eef0f4',
  steelD: '#6a6e76',
  gold: '#d0a840',
  leather: '#8a6a48',
  leatherL: '#a8865e',
  leatherD: '#5e4630',
  string: '#e8e0c0',
  out: '#16120e',
};

function canvasOf(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  return [cv, cv.getContext('2d')!];
}

/** A dark outline around every drawn pixel (on the transparent pixels next to it). */
function outline(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const img = ctx.getImageData(0, 0, w, h);
  const a = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : img.data[(y * w + x) * 4 + 3]!);
  ctx.fillStyle = C.out;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) if (!a(x, y) && (a(x - 1, y) || a(x + 1, y) || a(x, y - 1) || a(x, y + 1))) ctx.fillRect(x, y, 1, 1);
}

function line(p: Px, x0: number, y0: number, x1: number, y1: number, c: string): void {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= n; i++) p(Math.round(x0 + ((x1 - x0) * i) / (n || 1)), Math.round(y0 + ((y1 - y0) * i) / (n || 1)), c);
}

/** Body garments: a tunic shape filled by a pattern. */
function tunic(p: Px, fill: (x: number, y: number) => string, ox = 0, oy = 0): void {
  for (let y = 2; y <= 13; y++)
    for (let x = 1; x <= 14; x++) {
      const body = x >= 4 && x <= 11;
      const sleeve = y >= 3 && y <= 7 && ((x >= 1 && x <= 3) || (x >= 12 && x <= 14));
      const neck = y <= 3 && x >= 6 && x <= 9;
      if ((body || sleeve) && !neck) p(x + ox, y + oy, fill(x, y));
    }
}

/** The art for one gear item, into a 16x16 drawer. `team` is the realm's colour. */
function drawGear(p: Px, id: string, slot: string, team: string): void {
  switch (id) {
    case 'club':
      line(p, 3, 13, 9, 7, C.wood);
      line(p, 4, 13, 10, 7, C.woodD);
      for (const [x, y] of [[9, 4], [10, 4], [11, 4], [9, 5], [10, 5], [11, 5], [12, 5], [10, 6], [11, 6], [12, 6], [10, 3], [11, 3]] as const) p(x, y, C.wood);
      p(10, 4, C.woodL);
      p(11, 3, C.woodL);
      return;
    case 'spear':
      line(p, 2, 14, 11, 5, C.woodL);
      line(p, 3, 14, 12, 5, C.wood);
      for (const [x, y, c] of [[12, 4, C.steel], [13, 3, C.steel], [12, 3, C.steelL], [13, 4, C.steelD], [14, 2, C.steelL], [13, 2, C.steel], [14, 3, C.steel], [11, 4, C.gold], [12, 5, C.gold]] as const) p(x, y, c);
      return;
    case 'axe':
      line(p, 3, 14, 10, 7, C.wood);
      line(p, 4, 14, 11, 7, C.woodD);
      for (let y = 2; y <= 8; y++) for (let x = 9; x <= 13; x++) if (x - 9 + Math.abs(y - 5) <= 4 && !(x <= 10 && y >= 7)) p(x, y, x >= 12 ? C.steelL : C.steel);
      p(10, 6, C.steelD);
      return;
    case 'sword':
      line(p, 6, 9, 13, 2, C.steel);
      line(p, 7, 9, 14, 2, C.steelL);
      line(p, 6, 10, 13, 3, C.steelD);
      line(p, 3, 8, 7, 12, C.gold);
      line(p, 2, 12, 4, 10, C.leather);
      line(p, 3, 12, 5, 10, C.leatherD);
      p(1, 13, C.gold);
      p(2, 13, C.gold);
      return;
    case 'bow':
      for (let i = 0; i <= 26; i++) {
        const t = i / 26;
        p(Math.round(4 + 7 * Math.sin(Math.PI * t)), Math.round(1 + 13 * t), t > 0.35 && t < 0.65 ? C.leather : C.wood);
      }
      line(p, 4, 2, 4, 13, C.string);
      return;
    case 'crossbow':
      for (let x = 1; x <= 12; x++) {
        p(x, 9, C.wood);
        p(x, 10, C.woodD);
      }
      p(1, 11, C.wood);
      p(2, 11, C.wood);
      for (let y = 3; y <= 15; y++) p(11 + (Math.abs(y - 9) > 4 ? -1 : 0), y, C.steel);
      line(p, 10, 3, 5, 9, C.string);
      line(p, 10, 15, 5, 10, C.string);
      p(12, 9, C.steelL);
      return;
    case 'padded':
      return tunic(p, (x, y) => (y % 3 === 0 ? C.leatherL : x === 7 || x === 8 ? C.leatherD : C.leather));
    case 'mail':
      return tunic(p, (x, y) => ((x + y) % 2 ? C.steelD : C.steel));
    case 'plate':
      return tunic(p, (x, y) => (y === 13 || ((x === 4 || x === 11) && y > 7) ? C.gold : x <= 5 || y <= 4 ? C.steelL : y === 8 ? C.steelD : C.steel));
    case 'buckler':
      for (let y = 2; y <= 13; y++)
        for (let x = 2; x <= 13; x++) {
          const d = Math.hypot(x - 7.5, y - 7.5);
          if (d <= 6) p(x, y, d > 5 ? C.woodD : x % 3 === 0 ? C.woodD : C.woodL);
        }
      for (const [x, y] of [[7, 7], [8, 7], [7, 8], [8, 8]] as const) p(x, y, C.steel);
      p(7, 7, C.steelL);
      return;
    case 'kite':
      for (let y = 1; y <= 14; y++) {
        const half = y <= 5 ? 6 : Math.max(0, Math.round(6 - (y - 5) * 0.7));
        for (let x = 8 - half; x <= 7 + half; x++) p(x, y, x === 8 - half || x === 7 + half || y === 1 ? C.steel : x === 7 || x === 8 || y === 5 ? '#f0e8c0' : team);
      }
      return;
  }
  // Gear added later in config without art of its own: a plain sign for its slot.
  if (slot === 'weapon') {
    line(p, 3, 13, 12, 4, C.steel);
    line(p, 4, 13, 13, 4, C.steelD);
  } else if (slot === 'armour') tunic(p, () => C.leather);
  else for (let y = 2; y <= 13; y++) for (let x = 3; x <= 12; x++) p(x, y, x === 3 || x === 12 ? C.steel : team);
}

const iconCache = new Map<string, string>();
/** A gear icon as a data URL (16x16, scale it up with CSS `image-rendering: pixelated`). */
export function gearIcon(id: string, slot: string, team: string): string {
  const key = `${id}|${slot}|${team}`;
  const hit = iconCache.get(key);
  if (hit) return hit;
  const [cv, ctx] = canvasOf(16, 16);
  const p: Px = (x, y, c) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, 1, 1);
  };
  if (id) drawGear(p, id, slot, team);
  outline(ctx, 16, 16);
  const url = cv.toDataURL();
  iconCache.set(key, url);
  return url;
}

/** The big soldier on the armoury screen, wearing a kit. 40x48 pixels. */
export function soldierFigure(kit: { weapon: string; armour: string; shield: string }, look: { skin: string; hair: string }, team: string): string {
  const W = 40;
  const H = 48;
  const [cv, ctx] = canvasOf(W, H);
  const p: Px = (x, y, c) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, 1, 1);
  };
  const rect = (x: number, y: number, w: number, h: number, c: string) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  };
  const cx = 14; // left edge of the body
  // Legs and boots.
  rect(cx + 1, 32, 4, 10, '#4a3e34');
  rect(cx + 7, 32, 4, 10, '#4a3e34');
  rect(cx + 1, 41, 5, 3, '#2a1e16');
  rect(cx + 7, 41, 5, 3, '#2a1e16');
  // Body: the armour shows, with the realm's tabard down the middle.
  const a = kit.armour;
  const body = (x: number, y: number): string => {
    if (a === 'plate') return y === 31 ? C.gold : x <= cx + 2 || y <= 18 ? C.steelL : y === 24 ? C.steelD : C.steel;
    if (a === 'mail') return (x + y) % 2 ? C.steelD : C.steel;
    if (a === 'padded') return y % 3 === 0 ? C.leatherL : C.leather;
    return y % 4 === 0 ? '#8a7a66' : '#7a6a58';
  };
  for (let y = 16; y <= 31; y++) for (let x = cx; x < cx + 12; x++) p(x, y, body(x, y));
  rect(cx + 4, 17, 4, 15, team); // tabard
  rect(cx + 4, 17, 4, 1, a === 'plate' ? C.gold : '#d8d0b8');
  rect(cx, 26, 12, 2, '#3a2a1a'); // belt
  p(cx + 5, 26, C.gold);
  p(cx + 6, 26, C.gold);
  // Arms (sleeves match the armour), hands in skin.
  for (let y = 17; y <= 27; y++)
    for (let x = 0; x < 3; x++) {
      p(cx - 3 + x, y, body(cx + x, y));
      p(cx + 12 + x, y, body(cx + x, y));
    }
  rect(cx - 3, 28, 3, 3, look.skin);
  rect(cx + 12, 28, 3, 3, look.skin);
  // Head, face and helmet.
  rect(cx + 2, 6, 8, 9, look.skin);
  rect(cx + 2, 12, 8, 1, look.skin);
  p(cx + 4, 10, '#1a1410');
  p(cx + 7, 10, '#1a1410');
  rect(cx + 4, 13, 4, 1, '#a0645a');
  rect(cx + 2, 14, 1, 1, look.hair);
  rect(cx + 9, 14, 1, 1, look.hair);
  rect(cx + 1, 3, 10, 5, a === 'plate' ? C.steelL : C.steel);
  rect(cx + 2, 2, 8, 1, C.steelL);
  rect(cx + 1, 7, 10, 1, C.steelD);
  rect(cx + 5, 8, 2, 4, C.steel); // nose guard
  rect(cx + 5, 0, 2, 2, team); // plume
  rect(cx + 4, 15, 4, 1, look.skin); // neck
  // Weapon in the right hand (our left), shield on the left arm (our right): drawn from the icons.
  const stamp = (id: string, slot: string, x: number, y: number, scale: number) => {
    const [ic, ictx] = canvasOf(16, 16);
    drawGear((px, py, c) => {
      ictx.fillStyle = c;
      ictx.fillRect(px, py, 1, 1);
    }, id, slot, team);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(ic, x, y, 16 * scale, 16 * scale);
  };
  if (kit.weapon) {
    if (kit.weapon === 'bow') stamp(kit.weapon, 'weapon', cx - 13, 18, 1.25);
    else stamp(kit.weapon, 'weapon', cx - 12, 14, 1.25);
  }
  if (kit.shield) stamp(kit.shield, 'shield', cx + 10, 18, kit.shield === 'kite' ? 1.1 : 0.9);
  outline(ctx, W, H);
  return cv.toDataURL();
}
