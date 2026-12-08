// Pixel-art icons for the HUD, drawn for this game as text grids (our own art, see LICENSES.md).
// Each icon is a 12x12 grid; every letter is one pixel of the palette below, '.' is see-through.
// pxIcon('wood') gives an <i> tag to drop into any HTML string; pxIconUrl gives a CSS url().
// Add a new icon by adding a grid here: keep it 12 rows of 12 characters.

const PALETTE: Record<string, string> = {
  k: '#1a1008', // ink outline
  w: '#f6ecd2', // white
  c: '#e6d2a4', // parchment
  C: '#b8995e', // tan
  y: '#f6c94c', // gold
  Y: '#b8801e', // dark gold
  b: '#a06a32', // wood
  B: '#62401c', // dark wood
  g: '#b4aea2', // stone
  G: '#6c6760', // dark stone
  r: '#dc4c38', // red
  R: '#8a2a1e', // dark red
  e: '#7cbc44', // green
  E: '#3e7224', // dark green
  u: '#5c9ae0', // blue
  U: '#2c528e', // dark blue
  s: '#eebc8c', // skin
  S: '#b87e52', // dark skin
  p: '#a678d8', // purple
};

const ICONS: Record<string, string[]> = {
  people: [
    '....kkkk....',
    '...kBBBBk...',
    '...kssssk...',
    '...kskskk...',
    '...kssssk...',
    '....kkkk....',
    '..kkuuuukk..',
    '.kuuuUUuuuk.',
    '.kuukuukuuk.',
    '.kssk..ksks.',
    '..kkkuukkk..',
    '...kBk.kBk..',
  ],
  food: [
    '............',
    '....kkkkk...',
    '..kkyyyyykk.',
    '.kyywyyyyyyk',
    '.kywyyYyyYyk',
    'kyyyyYyyYyyk',
    'kYyyYyyYyyYk',
    'kYYyyyyyyYYk',
    '.kYYYYYYYYk.',
    '..kkkkkkkk..',
    '............',
    '............',
  ],
  wood: [
    '............',
    '............',
    '..kkkkkkkkk.',
    '.kcCcbbbbbbk',
    'kcCkCcbBbbbk',
    'kcCCCcbbbBbk',
    'kcCkCcBbbbbk',
    '.kcCcbbbBbbk',
    '..kkkkkkkkk.',
    '............',
    '............',
    '............',
  ],
  stone: [
    '............',
    '............',
    '....kkkk....',
    '..kkgwggkk..',
    '.kgwggggGgk.',
    '.kwgggGggggk',
    'kggggggggGGk',
    'kgGggggGGGGk',
    'kGGGgGGGGGk.',
    '.kkkkkkkkk..',
    '............',
    '............',
  ],
  coin: [
    '............',
    '...kkkkkk...',
    '..kyyyyyyk..',
    '.kywyYYyyYk.',
    '.kyyYyyyyYk.',
    '.kyyYyyyyYk.',
    '.kyyYyyyyYk.',
    '.kyyyYYYyYk.',
    '..kYyyyyYk..',
    '...kkkkkk...',
    '............',
    '............',
  ],
  unrest: [
    '.....k......',
    '....kyk.....',
    '....kyrk..k.',
    '...kyrrk.kyk',
    '..kyrrrrkyrk',
    '..kyrrRrrrrk',
    '.kyrrRRRrrk.',
    '.kyrRRyRRrk.',
    '.kyrRyyyRrk.',
    '..kyRyyyRk..',
    '...kkkkkk...',
    '............',
  ],
  day: [
    '.....kk.....',
    '..k..yy..k..',
    '...kkkkkk...',
    '..kyyyyyyk..',
    '.kyywyyyyYk.',
    'kykyyyyyyYky',
    'yykyyyyyyYkk',
    '.kyyyyyyYYk.',
    '..kYYYYYYk..',
    '...kkkkkk...',
    '..k..yy..k..',
    '.....kk.....',
  ],
  build: [
    '............',
    '..kkkkkk....',
    '.kgwgggGk...',
    '.kggggGGkk..',
    '..kkkbkkk...',
    '....kbk.....',
    '....kbk.....',
    '....kBk.....',
    '....kbk.....',
    '....kBk.....',
    '....kkk.....',
    '............',
  ],
  town: [
    '.....kk.....',
    '....krrk....',
    '...krrrrk...',
    '..krrRRrrk..',
    '.krrRRRRrrk.',
    'kkkkkkkkkkkk',
    '.kccckkccck.',
    '.kcuckBkcck.',
    '.kcuckBkcck.',
    '.kccckBkcck.',
    '.kCCCkBkCCk.',
    '.kkkkkkkkkk.',
  ],
  research: [
    '............',
    '.kkkkk.kkkkk',
    'kcccccBkcccc',
    'kcGGGckkcGGc',
    'kcccccBkcccc',
    'kcGGGckkcGGc',
    'kcccccBkcccc',
    'kcGGcckkcGGc',
    'kcccccBkcccc',
    '.kkkkkkkkkkk',
    '............',
    '............',
  ],
  diplo: [
    '.kk.........',
    '.kykkkkkk...',
    '.kbruurrrk..',
    '.kbrurrrrrk.',
    '.kbruurrrk..',
    '.kbrrrrrrrk.',
    '.kbkkkkkkk..',
    '.kbk........',
    '.kbk........',
    '.kBk........',
    'kkBkk.......',
    'kBBBk.......',
  ],
  security: [
    '..........kk',
    '.........kwk',
    '........kwgk',
    '.......kwgk.',
    '......kwgk..',
    '.k...kwgk...',
    '.kYk.kgk....',
    '..kYkgk.....',
    '...kYk......',
    '..kbkYk.....',
    '.kbk.kYk....',
    'kkk...kk....',
  ],
  economy: [
    '.....kk.....',
    '....kyyk....',
    '..kkkYkkkk..',
    '..kyyyyyyk..',
    '.kyyyyyyyyk.',
    'kyyyyYYyyyyk',
    'kyyyYyyyyyyk',
    'kyyyyYYyyyYk',
    'kyyyyyyyyyYk',
    '.kYyyyyyyYk.',
    '..kkkkkkkk..',
    '............',
  ],
  events: [
    '.kkkkkkkkk..',
    'kCcccccccCk.',
    '.kcccccccck.',
    '.kccckcccck.',
    '.kccckcccck.',
    '.kccckcccck.',
    '.kccckcccck.',
    '.kccccccccck',
    '.kccckccccck',
    '.kcccccccCk.',
    'kCccccccCk..',
    '.kkkkkkkk...',
  ],
  log: [
    '............',
    '.kkkkkkkkkk.',
    '.kccccccccck',
    '.kcGGGGGGcck',
    '.kccccccccck',
    '.kcGGGGGccck',
    '.kccccccccck',
    '.kcGGGGGGcck',
    '.kccccccccck',
    '.kcGGGccccck',
    '.kkkkkkkkkkk',
    '............',
  ],
  crown: [
    '............',
    '............',
    '.k...k...k..',
    'kyk.kyk.kyk.',
    'kyykyyykyyk.',
    'kyyyyryyyyk.',
    'kyyyrRryyyk.',
    'kyyyyryyyyk.',
    'kYYYYYYYYYk.',
    '.kkkkkkkkk..',
    '............',
    '............',
  ],
  place: [
    '...kkkkk....',
    '..krrrrrk...',
    '.krrwrrrrk..',
    '.krwkkkrrk..',
    '.krrkckrrk..',
    '.krrkkkrRk..',
    '..krrrrRk...',
    '..kRrrRRk...',
    '...kRRRk....',
    '....kRk.....',
    '.....k......',
    '............',
  ],
  learn: [
    '.....kk.....',
    '.....kpk....',
    '....kpwpk...',
    'kkkkpwwwpkkk',
    'kpppwwwwwppk',
    '.kpppwwwppk.',
    '..kppwwwpk..',
    '..kpppkppk..',
    '.kppk.kkppk.',
    '.kpk....kpk.',
    '.kk......kk.',
    '............',
  ],
  world: [
    '...kkkkkk...',
    '..kuuueeuk..',
    '.kuueeeeuuk.',
    'kuuueeeuuuuk',
    'kuueeeuuueek',
    'kuuueuuueeek',
    'kuuuuuuueeuk',
    'kueeuuuuuuuk',
    'kueeeuuuuuUk',
    '.kueeuuuuUk.',
    '..kUUUUUUk..',
    '...kkkkkk...',
  ],
  army: [
    'kk........kk',
    'kwk......kwk',
    '.kwk....kwk.',
    '..kwk..kwk..',
    '...kwkkwk...',
    '....kwwk....',
    '....kwwk....',
    '...kYkkYk...',
    '..kYk..kYk..',
    '.kbk....kbk.',
    'kbk......kbk',
    'kk........kk',
  ],
  menu: [
    '............',
    '............',
    '.kkkkkkkkkk.',
    '.kccccccccck',
    '.kkkkkkkkkkk',
    '.kkkkkkkkkk.',
    '.kccccccccck',
    '.kkkkkkkkkkk',
    '.kkkkkkkkkk.',
    '.kccccccccck',
    '.kkkkkkkkkkk',
    '............',
  ],
  map: [
    '............',
    '.kkkk.kkkk..',
    'kccCkkcCCckk',
    'kcrCkCceCckk',
    'kcCCkCeeCckk',
    'kccCkCCeCckk',
    'kcCCkCCCcckk',
    'kccCkCuuCckk',
    'kcCCkCuCCckk',
    'kkkkkkkkkkk.',
    '............',
    '............',
  ],
};

const cache = new Map<string, string>();

/** All icon names, for previews and tests. */
export const PX_ICON_NAMES = Object.keys(ICONS);

/** An SVG data URL for the icon; crisp at any whole-number size. Unknown names give a blank square. */
export function pxIconUrl(name: string): string {
  const hit = cache.get(name);
  if (hit) return hit;
  const grid = ICONS[name] ?? [];
  let rects = '';
  grid.forEach((row, y) => {
    for (let x = 0; x < Math.min(row.length, 12); x++) {
      const col = PALETTE[row[x]!];
      if (col) rects += `<rect x="${x}" y="${y}" width="1" height="1" fill="${col}"/>`;
    }
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12" shape-rendering="crispEdges">${rects}</svg>`;
  const url = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  cache.set(name, url);
  return url;
}

/** An inline icon tag. size is in CSS pixels (24 = two screen pixels per art pixel). */
export function pxIcon(name: string, size = 24, title = ''): string {
  const t = title ? ` title="${title.replace(/"/g, '&quot;')}"` : '';
  return `<i class="px-ic" style="width:${size}px;height:${size}px;background-image:url('${pxIconUrl(name)}')"${t}></i>`;
}
