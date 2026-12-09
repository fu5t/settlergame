/**
 * Building sprites (own pixel art). Each sprite is drawn once into a small
 * offscreen canvas, given a dark outline and cached, so drawing the map stays
 * cheap. A sprite may reach a little past its tile (taller roofs, towers).
 */

const W = 44;
const H = 44;
/** Where the tile's top-left corner sits inside the sprite canvas. */
const OX = 14;
const OY = 24;
const OUTLINE = '#1c140e';

type G = CanvasRenderingContext2D;

const cache = new Map<string, HTMLCanvasElement>();

function p(g: G, x: number, y: number, w: number, h: number, c: string) {
  g.fillStyle = c;
  g.fillRect(OX + x, OY + y, w, h);
}

/** A gable roof: lit left slope, shaded right slope, shingle lines and an eave. */
function gable(g: G, x: number, y: number, w: number, h: number, lit: string, shade: string, eave: string) {
  const mid = x + w / 2;
  for (let r = 0; r < h; r++) {
    const half = Math.max(1, Math.round(((r + 1) / h) * (w / 2)));
    const l = Math.round(mid - half);
    const rr = Math.round(mid + half);
    p(g, l, y + r, Math.round(mid) - l, 1, lit);
    p(g, Math.round(mid), y + r, rr - Math.round(mid), 1, shade);
    if (r % 2 === 1 && r < h - 1) {
      for (let i = l + 1 + (r % 4 === 1 ? 0 : 1); i < rr - 1; i += 2) p(g, i, y + r, 1, 1, 'rgba(0,0,0,0.16)');
    }
  }
  p(g, x, y + h - 1, w, 1, eave);
  p(g, Math.round(mid) - 1, y, 1, 1, 'rgba(255,255,255,0.35)');
}

/** A flat-fronted wall with a shaded right edge and a darker footing. */
function wall(g: G, x: number, y: number, w: number, h: number, base: string, shade: string) {
  p(g, x, y, w, h, base);
  p(g, x + w - 2, y, 2, h, shade);
  p(g, x, y, w, 1, shade);
  p(g, x, y + h - 1, w, 1, shade);
}

/** Timber framing on a plaster wall. */
function timbers(g: G, x: number, y: number, w: number, h: number, c = '#6a4426') {
  p(g, x, y + 1, w, 1, c);
  p(g, x, y, 1, h, c);
  p(g, x + w - 1, y, 1, h, c);
  for (let i = x + 4; i < x + w - 2; i += 5) p(g, i, y, 1, h, c);
}

function win(g: G, x: number, y: number, warm = false) {
  p(g, x, y, 3, 3, '#2a1e16');
  p(g, x, y, 2, 2, warm ? '#f0c060' : '#5a7890');
  p(g, x, y, 1, 1, warm ? '#fff0b0' : '#a8c8d8');
}

function door(g: G, x: number, y: number, w: number, h: number) {
  p(g, x, y, w, h, '#4a2c18');
  p(g, x + 1, y + 1, w - 2, h - 1, '#6a4024');
  p(g, x + w - 2, y + Math.floor(h / 2), 1, 1, '#d8b060');
}

function flag(g: G, x: number, y: number, color: string, tall = 6) {
  p(g, x, y, 1, tall, '#2a2a2a');
  p(g, x + 1, y, 4, 3, color);
  p(g, x + 1, y + 2, 4, 1, 'rgba(0,0,0,0.25)');
}

function smoke(g: G, x: number, y: number) {
  p(g, x, y, 2, 2, 'rgba(220,220,220,0.75)');
  p(g, x + 1, y - 3, 2, 2, 'rgba(220,220,220,0.5)');
  p(g, x + 3, y - 6, 2, 2, 'rgba(220,220,220,0.3)');
}

function logs(g: G, x: number, y: number, n: number) {
  for (let i = 0; i < n; i++) {
    p(g, x, y + i * 2, 6, 2, i % 2 ? '#9a6a3a' : '#7a4e28');
    p(g, x, y + i * 2, 1, 2, '#e0b884');
  }
}

type Pal3 = [string, string, string];
type Pal2 = [string, string];

const THATCH0: Pal3 = ['#d0a650', '#a47a34', '#7a5422'];
const TILES0: Pal3 = ['#c8583c', '#923a26', '#6a2818'];
const SLATE: Pal3 = ['#76808e', '#535a68', '#3a3e4a'];
const PLASTER: Pal2 = ['#e6d6b0', '#c4b088'];
const PLANK0: Pal2 = ['#a8804e', '#7e5c34'];
const BRICK: Pal2 = ['#b0644e', '#84463a'];
// The age of the world changes the look of the village: thatch gives way to clay tiles, then slate and brick.
let THATCH = THATCH0;
let TILES = TILES0;
let PLANK = PLANK0;
let ERA = 0;
/** 0: Swords and Banners; 1: Powder and Clockwork; 2: Steam and Industry. */
export function setBuildingEra(age: number | undefined): void {
  ERA = (age ?? 0) >= 4 ? 2 : (age ?? 0) >= 2 ? 1 : 0;
}
function applyEra(era: number) {
  THATCH = era >= 1 ? TILES0 : THATCH0;
  TILES = era >= 2 ? SLATE : TILES0;
  PLANK = era >= 2 ? BRICK : PLANK0;
}
const STONE: Pal2 = ['#b4ae9e', '#8a8476'];

function hutLike(g: G, roof: Pal3, walls: Pal2, opts: { framed?: boolean; chimney?: boolean; warm?: boolean } = {}) {
  wall(g, 2, 7, 12, 9, walls[0], walls[1]);
  if (opts.framed) timbers(g, 2, 7, 11, 9);
  door(g, 7, 11, 3, 5);
  win(g, 3, 10, opts.warm);
  win(g, 11, 10, opts.warm);
  if (opts.chimney) {
    p(g, 10, -1, 3, 5, '#7a6e62');
    p(g, 10, -1, 3, 1, '#4a423a');
  }
  gable(g, 0, -1, 16, 9, roof[0], roof[1], roof[2]);
}

function draw(g: G, type: string, color: string, hall: number) {
  if (type === 'hut' && hall >= 2) return drawHall(g, hall, color);
  switch (type) {
    case 'hut':
      hutLike(g, THATCH, PLANK, { chimney: true });
      smoke(g, 11, -4);
      flag(g, 1, -6, color);
      break;
    case 'house':
      hutLike(g, TILES, PLASTER, { framed: true, chimney: true });
      break;
    case 'farm': {
      p(g, 0, 1, 16, 15, '#6e4e2c');
      for (let r = 0; r < 5; r++) {
        p(g, 1, 2 + r * 3, 14, 2, r % 2 ? '#d8c04a' : '#8eb444');
        for (let i = 2 + (r % 2); i < 15; i += 3) p(g, i, 2 + r * 3, 1, 1, r % 2 ? '#f0dc7a' : '#b4d870');
      }
      // Fence posts and a haystack.
      for (let i = 0; i < 16; i += 5) p(g, i, 0, 1, 3, '#5a3a20');
      p(g, 0, 0, 16, 1, '#8a6238');
      p(g, 11, 10, 5, 5, '#d8b450');
      p(g, 12, 9, 3, 1, '#d8b450');
      p(g, 14, 11, 2, 4, '#a8842e');
      break;
    }
    case 'chickenfarm':
    case 'cowfarm':
    case 'horsefarm': {
      // A fenced pen with a small barn and a few animals (white hens, brown-white cows, dark horses).
      p(g, 0, 4, 16, 12, '#7aa04a');
      for (let i = 0; i < 16; i += 3) p(g, i, 4, 1, 12, '#5a3a20');
      p(g, 0, 5, 16, 1, '#8a6238');
      p(g, 0, 14, 16, 1, '#8a6238');
      wall(g, 9, 2, 7, 6, '#9a4a3a', '#7a3a2e');
      gable(g, 8, -2, 9, 5, '#7a3a2e', '#5a2a22', '#3a1a16');
      const coat = type === 'chickenfarm' ? ['#f4f0e8', '#e8a030'] : type === 'cowfarm' ? ['#f0ece0', '#5a3a2a'] : ['#6a4428', '#3a2418'];
      const big = type === 'chickenfarm' ? 1 : 2;
      for (const [ax, ay] of [[2, 9], [5, 11], [3, 13]] as const) {
        p(g, ax, ay, 2 * big, big + 1, coat[0]!);
        p(g, ax + 2 * big - 1, ay - 1, big, big, coat[1]!);
      }
      break;
    }
    case 'hunterlodge':
      wall(g, 2, 6, 11, 9, PLANK[0], PLANK[1]);
      door(g, 6, 10, 3, 5);
      gable(g, 1, 0, 13, 7, THATCH[0], THATCH[1], THATCH[2]);
      // Antlers over the door and a hide stretched on a frame.
      p(g, 6, 7, 3, 1, '#e8e0c8');
      p(g, 5, 6, 1, 1, '#e8e0c8');
      p(g, 9, 6, 1, 1, '#e8e0c8');
      p(g, 13, 8, 3, 7, '#5a3a20');
      p(g, 13, 9, 3, 5, '#a8784a');
      break;
    case 'woodcutter':
      wall(g, 1, 6, 9, 8, PLANK[0], PLANK[1]);
      door(g, 4, 10, 3, 4);
      gable(g, 0, 0, 11, 7, THATCH[0], THATCH[1], THATCH[2]);
      logs(g, 10, 8, 4);
      p(g, 11, 14, 4, 2, '#7a4e28');
      p(g, 12, 12, 1, 3, '#5a3a20');
      p(g, 11, 12, 2, 1, '#c8ccd2');
      break;
    case 'fishinghut':
      p(g, 0, 11, 16, 5, '#4a88b0');
      p(g, 0, 11, 16, 1, '#a8d0e8');
      p(g, 3, 9, 1, 6, '#5a3a20');
      p(g, 10, 9, 1, 6, '#5a3a20');
      wall(g, 2, 4, 10, 6, PLANK[0], PLANK[1]);
      door(g, 5, 6, 3, 4);
      gable(g, 1, -1, 12, 6, THATCH[0], THATCH[1], THATCH[2]);
      // Pier, a net on poles and a rod.
      p(g, 12, 9, 4, 1, '#a8804e');
      p(g, 15, 9, 1, 5, '#5a3a20');
      for (let i = 0; i < 3; i++) p(g, 13 + i, 4 + (i % 2), 1, 1, '#d8d0b0');
      p(g, 13, 3, 1, 6, '#5a3a20');
      break;
    case 'mine':
      p(g, 0, 4, 16, 12, '#7a7468');
      p(g, 1, 2, 14, 3, '#8a8478');
      p(g, 3, 0, 9, 2, '#9a9488');
      p(g, 2, 5, 2, 1, '#a8a296');
      p(g, 12, 7, 2, 1, '#a8a296');
      p(g, 4, 7, 8, 9, '#14100c');
      p(g, 3, 6, 10, 2, '#8a6238');
      p(g, 3, 6, 2, 10, '#8a6238');
      p(g, 11, 6, 2, 10, '#6a4626');
      // Rails and a cart of ore.
      p(g, 5, 15, 6, 1, '#9a9aa0');
      p(g, 12, 12, 4, 3, '#5a4a3a');
      p(g, 12, 11, 4, 1, '#c86a3a');
      p(g, 13, 15, 1, 1, '#2a2a2a');
      break;
    case 'quarry':
      p(g, 0, 3, 16, 13, '#6e6a60');
      p(g, 2, 5, 12, 9, '#4a4640');
      p(g, 2, 5, 12, 1, '#36332e');
      p(g, 3, 8, 4, 3, '#b4ae9e');
      p(g, 3, 8, 4, 1, '#d4cebe');
      p(g, 8, 10, 4, 3, '#a8a292');
      p(g, 8, 10, 4, 1, '#c8c2b2');
      // A wooden crane.
      p(g, 13, -2, 1, 10, '#6a4626');
      p(g, 8, -2, 6, 1, '#6a4626');
      p(g, 9, -1, 1, 6, '#c8b888');
      break;
    case 'mill': {
      // Windmill: a tapering tower, a cap and four sails.
      p(g, 4, 4, 8, 12, '#ddd0b0');
      p(g, 3, 9, 10, 7, '#ddd0b0');
      p(g, 10, 4, 2, 12, '#b8a888');
      p(g, 11, 9, 2, 7, '#b8a888');
      door(g, 6, 11, 3, 5);
      win(g, 7, 6);
      gable(g, 3, -1, 10, 5, TILES[0], TILES[1], TILES[2]);
      const cx = 8;
      const cy = 1;
      for (let i = 1; i <= 8; i++) {
        p(g, cx - i, cy - i, 1, 1, '#5a3a20');
        p(g, cx + i, cy - i, 1, 1, '#5a3a20');
        p(g, cx - i, cy + i, 1, 1, '#5a3a20');
        p(g, cx + i, cy + i, 1, 1, '#5a3a20');
        if (i > 2) {
          p(g, cx - i + 1, cy - i, 1, 1, '#f0e8d0');
          p(g, cx + i, cy - i + 1, 1, 1, '#f0e8d0');
          p(g, cx - i, cy + i - 1, 1, 1, '#f0e8d0');
          p(g, cx + i - 1, cy + i, 1, 1, '#f0e8d0');
        }
      }
      p(g, cx - 1, cy - 1, 2, 2, '#3a2414');
      break;
    }
    case 'bakery':
      hutLike(g, TILES, PLASTER, { framed: true, warm: true });
      // Brick oven at the side with a glowing mouth and a chimney.
      p(g, 11, 9, 5, 7, '#a8583a');
      p(g, 12, 8, 3, 1, '#a8583a');
      p(g, 12, 12, 3, 3, '#2a1408');
      p(g, 13, 13, 1, 2, '#f08a30');
      p(g, 12, -2, 3, 6, '#8a4a32');
      smoke(g, 13, -5);
      break;
    case 'sawmill':
      // An open shed over a saw bench.
      p(g, 1, 5, 1, 10, '#5a3a20');
      p(g, 11, 5, 1, 10, '#5a3a20');
      p(g, 2, 6, 9, 9, '#3a2a1c');
      gable(g, 0, 0, 13, 6, PLANK0[0], PLANK0[1], '#5a3a20');
      p(g, 2, 11, 9, 2, '#a07448');
      p(g, 5, 8, 4, 4, '#c8ccd2');
      p(g, 6, 9, 2, 2, '#8a8e96');
      for (let i = 0; i < 3; i++) p(g, 12, 9 + i * 2, 4, 2, i % 2 ? '#e0b070' : '#c8955a');
      break;
    case 'smelter':
      wall(g, 2, 5, 12, 11, STONE[0], STONE[1]);
      for (let r = 7; r < 15; r += 3) p(g, 2, r, 10, 1, 'rgba(0,0,0,0.15)');
      p(g, 5, 9, 6, 5, '#2a1408');
      p(g, 6, 10, 4, 4, '#e0602a');
      p(g, 7, 11, 2, 2, '#f8d050');
      p(g, 4, -4, 5, 9, '#6e665c');
      p(g, 4, -4, 5, 1, '#3a342e');
      p(g, 5, -6, 2, 2, 'rgba(90,80,70,0.6)');
      p(g, 6, -9, 2, 2, 'rgba(90,80,70,0.4)');
      break;
    case 'smithy':
      wall(g, 1, 6, 14, 10, STONE[0], STONE[1]);
      p(g, 3, 9, 8, 7, '#2a1c12');
      p(g, 4, 12, 3, 3, '#e0602a');
      p(g, 5, 13, 1, 1, '#f8d050');
      // Anvil out front.
      p(g, 8, 13, 4, 1, '#9aa4b0');
      p(g, 9, 14, 2, 2, '#5a606a');
      gable(g, 0, 0, 16, 7, SLATE[0], SLATE[1], SLATE[2]);
      p(g, 12, -3, 3, 5, '#6e665c');
      smoke(g, 13, -6);
      break;
    case 'storehouse':
      wall(g, 0, 6, 16, 10, PLANK[0], PLANK[1]);
      for (let i = 2; i < 16; i += 3) p(g, i, 6, 1, 10, 'rgba(0,0,0,0.14)');
      p(g, 5, 9, 6, 7, '#4a2c18');
      p(g, 5, 9, 6, 1, '#6a4024');
      p(g, 7, 9, 1, 7, '#2a1a10');
      p(g, 5, 9, 6, 1, '#2a1a10');
      for (let i = 0; i < 6; i++) p(g, 5 + i, 10 + i, 1, 1, '#8a6238');
      gable(g, -1, -1, 18, 8, TILES[0], TILES[1], TILES[2]);
      p(g, 12, 12, 3, 3, '#b08850');
      p(g, 12, 12, 3, 1, '#d0a868');
      break;
    case 'granary':
      // A round silo on short stilts with a cone roof.
      p(g, 4, 14, 1, 2, '#5a3a20');
      p(g, 11, 14, 1, 2, '#5a3a20');
      p(g, 3, 4, 10, 10, '#e0c890');
      p(g, 10, 4, 3, 10, '#c0a468');
      p(g, 3, 7, 10, 1, '#a8884e');
      p(g, 3, 11, 10, 1, '#a8884e');
      door(g, 7, 9, 2, 4);
      gable(g, 2, -3, 12, 8, THATCH[0], THATCH[1], THATCH[2]);
      break;
    case 'market':
      // Two stalls with striped awnings and goods.
      for (const sx of [0, 8]) {
        p(g, sx + 1, 7, 1, 9, '#5a3a20');
        p(g, sx + 6, 7, 1, 9, '#5a3a20');
        p(g, sx, 4, 8, 3, '#c84040');
        for (let i = 0; i < 4; i++) p(g, sx + i * 2, 4, 1, 3, '#f0e8d0');
        p(g, sx, 6, 8, 1, '#8a2a2a');
        p(g, sx + 1, 11, 6, 2, '#8a6238');
        p(g, sx + 1, 11, 6, 1, '#a88050');
      }
      p(g, 2, 10, 2, 1, '#e8c547');
      p(g, 4, 10, 2, 1, '#8ec04a');
      p(g, 9, 10, 2, 1, '#c0406a');
      p(g, 12, 10, 2, 1, '#e0e0e0');
      break;
    case 'healer':
      hutLike(g, ['#6a9a5a', '#4a7a3e', '#2e5428'], ['#ece6d4', '#c8c0aa']);
      p(g, 12, 11, 3, 1, '#c03838');
      p(g, 13, 10, 1, 3, '#c03838');
      // Herb pots.
      p(g, 0, 14, 2, 2, '#a8583a');
      p(g, 0, 12, 2, 2, '#5aa04a');
      break;
    case 'well':
      p(g, 3, 9, 10, 6, STONE[0]);
      p(g, 10, 9, 3, 6, STONE[1]);
      p(g, 3, 11, 10, 1, 'rgba(0,0,0,0.18)');
      p(g, 4, 8, 8, 2, '#2a4a6a');
      p(g, 4, 8, 8, 1, '#5a8ab0');
      p(g, 3, 2, 1, 7, '#5a3a20');
      p(g, 12, 2, 1, 7, '#5a3a20');
      gable(g, 1, -1, 14, 4, THATCH[0], THATCH[1], THATCH[2]);
      p(g, 7, 3, 1, 3, '#c8b888');
      p(g, 6, 6, 3, 2, '#7a5230');
      break;
    case 'watchtower':
      // A tall timber tower that rises well above its tile.
      p(g, 4, -4, 1, 20, '#5a3a20');
      p(g, 11, -4, 1, 20, '#5a3a20');
      for (let y = 0; y < 16; y += 5) {
        for (let i = 0; i < 6; i++) p(g, 5 + i, y + i % 5, 1, 1, '#7a5230');
      }
      p(g, 2, -6, 12, 4, PLANK0[0]);
      p(g, 2, -6, 12, 1, '#c8a070');
      p(g, 11, -6, 3, 4, PLANK0[1]);
      gable(g, 2, -12, 12, 6, THATCH[0], THATCH[1], THATCH[2]);
      p(g, 7, 14, 2, 2, '#3a2414');
      flag(g, 7, -18, color, 6);
      break;
    case 'school':
      wall(g, 1, 6, 14, 10, PLASTER[0], PLASTER[1]);
      timbers(g, 1, 6, 13, 10);
      win(g, 3, 9);
      win(g, 11, 9);
      door(g, 7, 11, 3, 5);
      gable(g, -1, -1, 18, 8, SLATE[0], SLATE[1], SLATE[2]);
      // A little bell cote and an open book sign.
      p(g, 7, -5, 3, 4, '#c4b088');
      p(g, 8, -4, 1, 2, '#d8b040');
      p(g, 6, -6, 5, 1, SLATE[2]);
      p(g, 2, 2, 3, 2, '#f0ecdc');
      p(g, 3, 2, 1, 2, '#8a6238');
      break;
    case 'shrine':
      // Stone shrine with two pillars and a glowing stone.
      p(g, 1, 13, 14, 3, STONE[1]);
      p(g, 2, 12, 12, 1, STONE[0]);
      p(g, 3, 5, 2, 7, STONE[0]);
      p(g, 11, 5, 2, 7, STONE[0]);
      p(g, 4, 5, 1, 7, STONE[1]);
      p(g, 12, 5, 1, 7, STONE[1]);
      gable(g, 1, 0, 14, 6, '#9a94a8', '#706a80', '#4a4458');
      p(g, 7, 8, 2, 4, '#b070e0');
      p(g, 7, 8, 1, 1, '#f0d0ff');
      p(g, 6, 7, 4, 6, 'rgba(190,130,255,0.25)');
      break;
    case 'tavern':
      // Two storeys of timber framing, warm windows and a hanging sign.
      wall(g, 0, 3, 16, 13, PLASTER[0], PLASTER[1]);
      timbers(g, 0, 3, 15, 6);
      timbers(g, 0, 9, 15, 7);
      win(g, 2, 5, true);
      win(g, 7, 5, true);
      win(g, 12, 5, true);
      win(g, 2, 11, true);
      door(g, 7, 11, 3, 5);
      gable(g, -1, -6, 18, 10, THATCH[0], THATCH[1], THATCH[2]);
      p(g, 12, 10, 4, 1, '#3a2414');
      p(g, 13, 11, 3, 3, '#8a6238');
      p(g, 14, 12, 1, 1, '#e8c547');
      p(g, 3, -8, 2, 4, '#7a6e62');
      smoke(g, 3, -10);
      break;
    case 'monument':
      // A tall stone pillar on a stepped base, with a gilded top.
      p(g, 1, 13, 14, 3, STONE[1]);
      p(g, 3, 11, 10, 2, STONE[0]);
      p(g, 6, -10, 4, 21, '#c8c2b0');
      p(g, 9, -10, 1, 21, '#9a9484');
      p(g, 5, 9, 6, 2, '#c8c2b0');
      p(g, 6, -12, 4, 2, '#e8c547');
      p(g, 7, -14, 2, 2, '#f8e070');
      p(g, 7, -2, 2, 4, color);
      flag(g, 13, 4, color, 6);
      break;
    case 'barracks':
      wall(g, 0, 5, 16, 11, STONE[0], STONE[1]);
      for (let r = 7; r < 15; r += 3) p(g, 0, r, 14, 1, 'rgba(0,0,0,0.12)');
      door(g, 6, 10, 4, 6);
      win(g, 2, 8);
      win(g, 12, 8);
      gable(g, -1, -1, 18, 7, SLATE[0], SLATE[1], SLATE[2]);
      // A shield over the door and a weapon rack.
      p(g, 7, 6, 2, 3, color);
      p(g, 7, 8, 2, 1, 'rgba(0,0,0,0.3)');
      p(g, 15, 9, 1, 7, '#c8ccd2');
      p(g, 14, 12, 3, 1, '#5a3a20');
      flag(g, 1, -6, color, 6);
      break;
    case 'guildhall':
      wall(g, 0, 3, 16, 13, PLASTER[0], PLASTER[1]);
      timbers(g, 0, 3, 15, 6);
      timbers(g, 0, 9, 15, 7);
      win(g, 2, 5, true);
      win(g, 11, 5, true);
      win(g, 2, 11);
      win(g, 11, 11);
      door(g, 6, 10, 4, 6);
      gable(g, -1, -6, 18, 10, SLATE[0], SLATE[1], SLATE[2]);
      // Guild banners either side of the door.
      p(g, 5, 4, 1, 5, '#c8a040');
      p(g, 10, 4, 1, 5, '#c8a040');
      flag(g, 7, -10, color, 5);
      break;
    case 'runeforge':
      wall(g, 0, 5, 16, 11, '#8a8478', '#5e5a50');
      for (let r = 7; r < 15; r += 3) p(g, 0, r, 14, 1, 'rgba(0,0,0,0.18)');
      p(g, 3, 8, 8, 8, '#1a1210');
      p(g, 4, 11, 4, 4, '#e0602a');
      p(g, 5, 12, 2, 2, '#f8d050');
      // Blue runes glowing on the stones.
      for (const [rx, ry] of [[12, 7], [13, 10], [12, 13], [1, 7]]) p(g, rx!, ry!, 2, 2, '#6ad0ff');
      gable(g, -1, -1, 18, 7, SLATE[0], SLATE[1], SLATE[2]);
      p(g, 12, -5, 3, 6, '#5e5a50');
      smoke(g, 13, -8);
      break;
    case 'moongrove':
      // A ring of silver-leaved trees round a pale stone.
      p(g, 1, 13, 14, 3, '#5a7a5a');
      for (const [tx, ty] of [[1, 4], [11, 4], [6, 1], [0, 9], [12, 9]]) {
        p(g, tx! + 1, ty! + 4, 1, 4, '#d8d8e8');
        p(g, tx!, ty!, 4, 4, '#b8d0d8');
        p(g, tx!, ty!, 2, 2, '#e8f4ff');
      }
      p(g, 6, 9, 4, 5, '#d8d4e8');
      p(g, 6, 9, 4, 1, '#ffffff');
      p(g, 5, 8, 6, 7, 'rgba(180,200,255,0.25)');
      break;
    case 'warpit':
      // A round pit behind a stake fence, a skull on a pole.
      p(g, 1, 6, 14, 9, '#6a4a2a');
      p(g, 3, 8, 10, 5, '#4a3018');
      p(g, 3, 8, 10, 1, '#2a1a0c');
      for (let i = 1; i < 16; i += 3) {
        p(g, i, 4, 1, 4, '#8a6238');
        p(g, i, 13, 1, 3, '#8a6238');
      }
      p(g, 13, -2, 1, 8, '#5a3a20');
      p(g, 12, -4, 3, 3, '#e8e0c8');
      p(g, 12, -3, 1, 1, '#1c140e');
      p(g, 14, -3, 1, 1, '#1c140e');
      flag(g, 1, -3, color, 5);
      break;
    case 'pantry':
      // A grassy mound with a round green door and a little window.
      p(g, 0, 8, 16, 8, '#6a9a44');
      p(g, 2, 5, 12, 3, '#6a9a44');
      p(g, 4, 3, 8, 2, '#7aaa50');
      p(g, 0, 8, 16, 1, '#8ac060');
      p(g, 6, 9, 5, 7, '#3a6a2a');
      p(g, 7, 8, 3, 1, '#3a6a2a');
      p(g, 8, 12, 1, 1, '#e8c547');
      p(g, 2, 11, 2, 2, '#f0c060');
      p(g, 12, 11, 2, 2, '#f0c060');
      p(g, 13, 1, 2, 4, '#7a6e62');
      smoke(g, 13, -2);
      break;
    default:
      wall(g, 2, 5, 12, 11, '#9a8a78', '#7a6a58');
      gable(g, 1, 0, 14, 6, THATCH[0], THATCH[1], THATCH[2]);
      flag(g, 1, -5, color, 5);
  }
}

/** The town hall as it grows: a timber hall, a stone hall with a bell tower, a keep. */
function drawHall(g: G, level: number, color: string) {
  if (level >= 4) {
    // Keep: curtain wall with battlements, a square tower and a banner.
    p(g, -8, 6, 32, 10, STONE[1]);
    p(g, -8, 6, 32, 1, '#a8a292');
    for (let i = 0; i < 8; i++) p(g, -8 + i * 4, 4, 2, 2, STONE[1]);
    p(g, -6, 9, 2, 3, '#1a1a22');
    p(g, 18, 9, 2, 3, '#1a1a22');
    p(g, 0, -10, 16, 26, STONE[0]);
    p(g, 13, -10, 3, 26, STONE[1]);
    for (let r = -7; r < 15; r += 4) p(g, 0, r, 13, 1, 'rgba(0,0,0,0.12)');
    for (let i = 0; i < 4; i++) p(g, i * 4, -12, 2, 2, STONE[0]);
    p(g, 5, 9, 6, 7, '#2a1a10');
    p(g, 5, 8, 6, 1, '#5a504a');
    win(g, 3, -4, true);
    win(g, 10, -4, true);
    win(g, 6, 2, true);
    p(g, 7, -22, 1, 10, '#2a2a2a');
    p(g, 8, -22, 7, 5, color);
    p(g, 8, -18, 7, 1, 'rgba(0,0,0,0.25)');
    return;
  }
  const stone = level >= 3;
  const walls: Pal2 = stone ? STONE : PLASTER;
  const roof: Pal3 = stone ? TILES : THATCH;
  wall(g, -5, 4, 26, 12, walls[0], walls[1]);
  if (!stone) {
    timbers(g, -5, 4, 25, 12);
  } else {
    for (let r = 6; r < 15; r += 3) p(g, -5, r, 24, 1, 'rgba(0,0,0,0.12)');
  }
  for (const wx of [-3, 2, 12, 17]) win(g, wx, 8, true);
  door(g, 6, 9, 4, 7);
  p(g, 5, 8, 6, 1, '#4a2c18');
  gable(g, -7, -4, 30, 9, roof[0], roof[1], roof[2]);
  if (stone) {
    // Bell tower over the door.
    p(g, 4, -14, 8, 12, STONE[0]);
    p(g, 10, -14, 2, 12, STONE[1]);
    p(g, 6, -11, 3, 4, '#2a2018');
    p(g, 7, -9, 1, 2, '#e8c547');
    gable(g, 3, -21, 10, 7, SLATE[0], SLATE[1], SLATE[2]);
    flag(g, 8, -24, color, 4);
  } else {
    p(g, 15, -4, 3, 4, '#7a6e62');
    smoke(g, 16, -7);
  }
  flag(g, 22, -6, color, 9);
}

function outlined(src: HTMLCanvasElement): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const g = out.getContext('2d')!;
  const a = src.getContext('2d')!.getImageData(0, 0, W, H).data;
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && (a[(y * W + x) * 4 + 3] ?? 0) > 140;
  g.fillStyle = OUTLINE;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (solid(x, y)) continue;
      if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) g.fillRect(x, y, 1, 1);
    }
  }
  g.drawImage(src, 0, 0);
  return out;
}

/** Draws a building whose tile's top-left corner is at (ox, oy). */
export function drawBuildingArt(ctx: CanvasRenderingContext2D, type: string, ox: number, oy: number, color: string, hall = 1): void {
  const key = `${type}|${color}|${type === 'hut' ? hall : 1}|${ERA}`;
  let img = cache.get(key);
  if (!img) {
    const raw = document.createElement('canvas');
    raw.width = W;
    raw.height = H;
    applyEra(ERA);
    draw(raw.getContext('2d')!, type, color, hall);
    img = outlined(raw);
    cache.set(key, img);
  }
  ctx.drawImage(img, ox - OX, oy - OY);
}
