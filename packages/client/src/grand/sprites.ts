// Small pixel-art sprites for the world map, drawn from text grids (our own art,
// no outside assets). Each letter is a colour; 't' and 'T' take the realm's or
// school's colour (light and dark). Every sprite gets a dark outline, so it
// reads on any map colour. Sprites are painted once per colour and size, then cached.

const GRIDS: Record<string, string[]> = {
  castle: [
    '.....ktt...',
    '.....kttT..',
    '.....k.....',
    '....kgk....',
    'k.k.kgk.k.k',
    'kgkkgggkkgk',
    'kgggggggggk',
    'kggGgkgGggk',
    'kgggkkkgggk',
    'kkkkkkkkkkk',
  ],
  skull: [
    '..kkkkk..',
    '.kwwwwwk.',
    'kwwwwwwwk',
    'kwkkwkkwk',
    'kwkkwkkwk',
    'kwwwkwwwk',
    '.kwwwwwk.',
    '..kwkwk..',
    '..kkkkk..',
  ],
  wolf: [
    'k.......k',
    'kgk...kgk',
    'kggkkkggk',
    'kgggggggk',
    'kgrgggrgk',
    '.kgggggk.',
    '..kgwgk..',
    '...kkk...',
  ],
  troll: [
    '...kkk...',
    '..kvvvk..',
    '..krvrk..',
    '.kvvvvvk.',
    'kvkvvvkvk',
    'kvkvvvkvk',
    '..kvvvk..',
    '..kv.vk..',
    '..kk.kk..',
  ],
  spider: [
    'k.k...k.k',
    '.k.kkk.k.',
    'k.kpppk.k',
    '.kpprppk.',
    'k.kpppk.k',
    '.k.kkk.k.',
    'k.......k',
  ],
  drake: [
    '..k...k..',
    '.kok.kok.',
    '.koooook.',
    'kooyoyook',
    'koooooook',
    '.kooooook',
    '..kowowk.',
    '...kkkk..',
  ],
  crystal: [
    '...k...',
    '..ktk..',
    '.ktwtk.',
    '.kttTk.',
    'ktwtTTk',
    '.kttTk.',
    '.ktTTk.',
    '..kTk..',
    '...k...',
  ],
  soldier: [
    '......w',
    '..kk..k',
    '.kssk.k',
    '.kffk.k',
    'kttttkk',
    'kttttkk',
    '.kttk.k',
    '.kTTk.k',
    '.k.k..k',
    '.k.k...',
    'kk.kk..',
  ],
  // Later ages: a musketeer in a broad hat, then a rifleman in a shako.
  musketeer: [
    '..kkk..',
    'kkbbbkk',
    '.kffk.k',
    '.kffk.k',
    'kttttkk',
    'kttttkb',
    '.kttk.b',
    '.kTTk.b',
    '.k.k...',
    '.k.k...',
    'kk.kk..',
  ],
  rifleman: [
    '..ky..w',
    '.kkkk.k',
    '.kttk.k',
    '.kffk.k',
    'kttttkk',
    'kwwttkk',
    '.kttk.k',
    '.kTTk.k',
    '.k.k..k',
    '.k.k...',
    'kk.kk..',
  ],
  swords: [
    'w.......w',
    '.w.....w.',
    '..w...w..',
    '...w.w...',
    '....w....',
    '...w.w...',
    'yyy...yyy',
    '.b.....b.',
    'b.......b',
  ],
  rebels: [
    's.s.s...y.',
    's.s.s..yry',
    'sssss...y.',
    '..b.....b.',
    '..b.....b.',
    '..b.....b.',
    '..b.....b.',
  ],
  wagon: [
    '...wwwww...',
    '..wwgwgww..',
    '.wwwgwgwww.',
    '.wwwgwgwww.',
    'bbbbbbbbbbb',
    '.bkb...bkb.',
    '..k.....k..',
  ],
  house: [
    '...k...',
    '..krk..',
    '.krrrk.',
    'krrrrrk',
    '.kwkyk.',
    '.kwkyk.',
    '.kkkkk.',
  ],
};

const COLOURS: Record<string, string> = {
  k: '#1a140a',
  w: '#f2eee2',
  g: '#a49e90',
  G: '#6b665c',
  r: '#c8402c',
  v: '#6f9a4a',
  p: '#55406a',
  o: '#c8582c',
  y: '#f0d060',
  s: '#c4c6cc',
  f: '#e2b48c',
  b: '#7a5030',
};

/** Which sprite a lair kind uses. */
export const LAIR_SPRITE: Record<string, string> = { wolves: 'wolf', trolls: 'troll', undead: 'skull', drakes: 'drake', spiders: 'spider' };

function darker(hex: string): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return hex;
  const c = [m[1], m[2], m[3]].map((x) => Math.round(parseInt(x!, 16) * 0.65));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/** Turn any CSS colour into #rrggbb (realm colours may be hsl()). */
function toHex(css: string): string {
  if (/^#[0-9a-f]{6}$/i.test(css)) return css;
  const m = /hsl\(\s*([\d.]+)\s*,?\s*([\d.]+)%\s*,?\s*([\d.]+)%/i.exec(css);
  if (!m) return '#c0c0c0';
  const h = Number(m[1]) / 360;
  const s = Number(m[2]) / 100;
  const l = Number(m[3]) / 100;
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return `#${[f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

/** Every sprite name, for the dev reference page. */
export const SPRITE_NAMES = Object.keys(GRIDS);

const cache = new Map<string, HTMLCanvasElement>();

/** The sprite as a canvas, `scale` screen pixels per sprite pixel, with a 1-pixel outline. */
export function sprite(name: string, tint = '#c0c0c0', scale = 2): HTMLCanvasElement {
  const key = `${name}|${tint}|${scale}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const grid = GRIDS[name] ?? GRIDS.skull!;
  const h = grid.length;
  const w = Math.max(...grid.map((r) => r.length));
  const t = toHex(tint);
  const pal: Record<string, string> = { ...COLOURS, t, T: darker(t) };
  const c = document.createElement('canvas');
  c.width = (w + 2) * scale;
  c.height = (h + 2) * scale;
  const g = c.getContext('2d')!;
  const solid = (x: number, y: number) => y >= 0 && y < h && x >= 0 && x < w && (grid[y]![x] ?? '.') !== '.';
  // Outline first: every empty pixel touching a coloured one.
  g.fillStyle = 'rgba(16,12,8,0.85)';
  for (let y = -1; y <= h; y++) for (let x = -1; x <= w; x++) {
    if (solid(x, y)) continue;
    if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) g.fillRect((x + 1) * scale, (y + 1) * scale, scale, scale);
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const ch = grid[y]![x] ?? '.';
    if (ch === '.') continue;
    g.fillStyle = pal[ch] ?? '#ff00ff';
    g.fillRect((x + 1) * scale, (y + 1) * scale, scale, scale);
  }
  cache.set(key, c);
  return c;
}

/** Draw a sprite centred on (x, y) with its feet at y + lift. */
export function drawSprite(g: CanvasRenderingContext2D, name: string, x: number, y: number, scale: number, tint?: string): void {
  const c = sprite(name, tint, scale);
  // Land on the art-pixel grid (whole multiples of the scale), centred on (x, y).
  g.drawImage(c, Math.round((x - c.width / 2) / scale) * scale, Math.round((y - c.height / 2) / scale) * scale);
}

/** The foot soldier drawn for an army, by the age of the world. */
export function soldierSprite(age: number | undefined): string {
  const a = age ?? 0;
  return a >= 4 ? 'rifleman' : a >= 2 ? 'musketeer' : 'soldier';
}
