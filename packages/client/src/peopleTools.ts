// What goes with a person on the ground beside them, at the world's pixel size: the basket or log pile at a
// worker's feet, small work effects (chips, sparks, splashes) and the fishing line out to the float. Tools
// and things held are drawn into the person's own frame by the rig (peopleRig.ts, peopleToolArt.ts).
import { CYCLE_TILES, hand, sideOf, walkPose, WALK_STEPS } from './peopleAnim';
import type { Reach } from './peopleRig';
import type { Act, Fx, PropKind, ToolKind, ToolPose } from './peopleRoutines';

export { toolOf } from './peopleRoutines';

type Ctx = CanvasRenderingContext2D;

const OUT = '#261814';
const WOOD = '#6a4a2a';
const WOOD_D = '#4a321c';
const STEEL = '#b8bcc4';
const STEEL_L = '#e8ecf2';
const STEEL_D = '#7a7e86';

function dot(ctx: Ctx, x: number, y: number, c: string): void {
  ctx.fillStyle = c;
  ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
}

/** A one-pixel line (Bresenham). */
function line(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, c: string): void {
  let x = Math.round(x0), y = Math.round(y0);
  const ex = Math.round(x1), ey = Math.round(y1);
  const dx = Math.abs(ex - x), dy = -Math.abs(ey - y);
  const sx = x < ex ? 1 : -1, sy = y < ey ? 1 : -1;
  let err = dx + dy;
  for (let i = 0; i < 64; i++) {
    dot(ctx, x, y, c);
    if (x === ex && y === ey) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
}

/**
 * Small pixel pictures for things in hand or in the basket. Letters are colours (k outline, lower case
 * shades); '.' is empty. Drawn mirrored when the person faces left.
 */
const PAL: Record<string, string> = {
  k: OUT, s: '#c8d4dc', S: '#8aa0b0', w: '#f4f8f8', o: '#b0683a', O: '#7a4426', g: '#8a8a8a', G: '#b4b4ae',
  b: '#c09858', B: '#8a6838', l: '#9a6a3a', L: '#c89a60', r: '#e8c890', p: '#c8a066', P: '#9a7444',
  y: '#d8b850', Y: '#a88a30', h: '#5a9a4a', H: '#3a7a34', d: '#f0dcb0', c: '#a8a8b0', i: '#e07040', I: '#ffb070',
  n: '#d8c8a8', m: '#a89878', f: '#4a7a8a', x: '#ffffff', e: '#e06a5a',
};
const PROPS: Record<PropKind, string[]> = {
  fish: ['.kkk.k', 'kSsswkk', '.kkk.k'],
  ore: ['.kk.', 'kOok', 'kOOk', '.kk.'],
  stone: ['.kk.', 'kGgk', 'kggk', '.kk.'],
  log: ['kkkkkkk', 'llllllLk', 'kkkkkkk'],
  plank: ['kkkkkkkk', 'pPpPpPpk', 'kkkkkkkk'],
  sheaf: ['.y.y.', 'kyYyk', '.kyk.', '.kYk.'],
  herb: ['h.H.h', 'kHhHk', '.kHk.', '.kHk.'],
  seed: ['Y'],
  dough: ['.kkk.', 'kdddk', '.kkk.'],
  bowl: ['k.n.k', 'kmmmk', '.kkk.'],
  ingot: ['.kkk', 'kiIik', 'kkkk.'],
  sack: ['.kk.', 'knnk', 'knmk', 'kmmk', '.kk.'],
  basket: ['kkkkkk', 'kbBbBk', 'kBbBbk', '.kkkk.'],
};

function sprite(ctx: Ctx, rows: string[], x: number, y: number, flip: boolean): void {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]!;
    for (let c = 0; c < row.length; c++) {
      const ch = row[c]!;
      if (ch === '.') continue;
      const col = PAL[ch];
      if (!col) continue;
      dot(ctx, flip ? x + row.length - 1 - c : x + c, y + r, col);
    }
  }
}

/** Width of a prop picture. */
function propW(k: PropKind): number {
  return Math.max(...PROPS[k].map((r) => r.length));
}

/** The tool carried while walking, and where the working hand holds it (null: the arm swings with it). */
export function carryTool(kind: ToolKind): { tool: ToolPose; hand: Reach | null } | null {
  switch (kind) {
    case 'none': return null;
    case 'axe':
    case 'pick':
    case 'hoe':
      // Over the shoulder, the head behind.
      return { tool: { kind, angle: 150 }, hand: hand(3, 1) };
    case 'rod': return { tool: { kind, angle: 115 }, hand: hand(3, 0) };
    case 'staff': return { tool: { kind, angle: -84 }, hand: hand(7, -8) };
    case 'book': return { tool: { kind, angle: 0 }, hand: hand(4, -9) };
    default: return { tool: { kind, angle: -70 }, hand: null };
  }
}

/**
 * A walker: the walk pose for the distance walked (tiles), with the tool they carry (over the shoulder, held
 * still by the working hand, or swinging in the hand when `carry.hand` is null).
 */
export function walkActOf(facing: number, dist: number, carry: { tool: ToolPose; hand: Reach | null } | null): Act {
  const pose = walkPose(facing, Math.floor((dist / CYCLE_TILES) * WALK_STEPS) % WALK_STEPS);
  if (!carry) return { pose };
  return { pose: carry.hand ? { ...pose, hMain: carry.hand } : pose, tool: carry.tool };
}

/** The fishing line from the rod's tip (tx, ty) out to the float on the water, or a fish dangling. */
function drawLine(ctx: Ctx, rod: NonNullable<ToolPose['rod']>, tx: number, ty: number, fy: number, s: number): void {
  if (rod.out > 0) {
    const flx = tx + s * rod.out * 1.6, fly = fy + 2 + rod.dip;
    const kx = tx + s * Math.round(rod.out * 1.1), ky = ty + Math.round((fly - ty) * 0.35);
    line(ctx, tx, ty, kx, ky, 'rgba(230,232,228,0.55)');
    line(ctx, kx, ky, flx, fly - 1, 'rgba(230,232,228,0.55)');
    if (rod.fish) sprite(ctx, PROPS.fish, flx - (s > 0 ? 0 : 5), fly - 1 + (rod.dip ? 1 : 0), s < 0);
    else {
      if (rod.dip < 2) dot(ctx, flx, fly - 1, '#e06a5a');
      dot(ctx, flx, fly, rod.dip >= 2 ? '#bfe3f2' : '#f4f4f4');
    }
  } else if (rod.fish) {
    line(ctx, tx, ty, tx, ty + 3, 'rgba(230,232,228,0.55)');
    sprite(ctx, ['.k.', 'kwk', 'kSk', 'kSk', 'ksk', '.k.', 'k.k'], tx - 1, ty + 3, false);
  }
}

/** The basket (or a woodpile) at a worker's feet, on the side behind them, filled to `fill` (0-4). */
export function drawBasket(ctx: Ctx, b: NonNullable<Act['basket']>, facing: number, fx: number, fy: number): void {
  const s = sideOf(facing) || 1;
  const x = fx - s * 9 - 3;
  const y = fy - 3;
  if (b.kind === 'pile') {
    // Logs stacked: two along the bottom, then one on top.
    const spots = [[0, 0], [0, -2], [2, -4], [-1, -4]];
    for (let i = 0; i < Math.min(4, b.fill); i++) sprite(ctx, PROPS.log, x - 2 + spots[i]![0]!, y + spots[i]![1]!, false);
    return;
  }
  const item = PAL[{ fish: 's', ore: 'O', stone: 'g', herb: 'h', sheaf: 'y' }[b.of as string] ?? 'n']!;
  const light = PAL[{ fish: 'w', ore: 'o', stone: 'G', herb: 'H', sheaf: 'Y' }[b.of as string] ?? 'm']!;
  for (let i = 0; i < Math.min(4, b.fill); i++) {
    const col = i % 2 ? light : item;
    if (i < 2) { dot(ctx, x + 1 + i * 2, y - 1, col); dot(ctx, x + 2 + i * 2, y - 1, col); }
    else { dot(ctx, x + 2 + (i - 2) * 2, y - 2, col); dot(ctx, x + 1 + (i - 2) * 2, y - 2, OUT); }
  }
  sprite(ctx, PROPS.basket, x, y, false);
}

/** A small effect at the tool's end (or at the feet): chips, sparks, dust, a splash, a glow. */
export function drawFx(ctx: Ctx, fx: Fx, at: { x: number; y: number }, s: number, now: number): void {
  const k = Math.floor(now / 90) % 2;
  switch (fx) {
    case 'chips':
      dot(ctx, at.x + s * 2, at.y - 1 - k, '#c8ccd4'); dot(ctx, at.x - s, at.y - 2, '#9aa0a8'); dot(ctx, at.x + s * 3, at.y + k, '#c8ccd4');
      break;
    case 'woodchips':
      dot(ctx, at.x + s * 2, at.y - 2 - k, '#e8c890'); dot(ctx, at.x + s, at.y - 3, '#c89a60'); dot(ctx, at.x + s * 3, at.y + k, '#e8c890');
      break;
    case 'sparks':
      dot(ctx, at.x + s * 2, at.y - 2 - k, '#ffe080'); dot(ctx, at.x - s, at.y - 3 + k, '#ffb050'); dot(ctx, at.x + s * 3, at.y - k, '#fff4c0'); dot(ctx, at.x, at.y - 4 - k, '#ff9040');
      break;
    case 'dust':
      dot(ctx, at.x + s, at.y - k, 'rgba(160,130,90,0.8)'); dot(ctx, at.x - s * 2, at.y - 1, 'rgba(160,130,90,0.6)'); dot(ctx, at.x + s * 3, at.y - 1 - k, 'rgba(160,130,90,0.5)');
      break;
    case 'splash':
      dot(ctx, at.x - 1, at.y - k, '#bfe3f2'); dot(ctx, at.x + 1, at.y - 1 + k, '#ffffff'); dot(ctx, at.x, at.y - 2, '#bfe3f2');
      break;
    case 'glow':
      dot(ctx, at.x, at.y - 1, '#d8f0ff'); dot(ctx, at.x - 1, at.y - 2 - k, '#a8c8ff'); dot(ctx, at.x + 1, at.y - 3 + k, '#c8a8ff'); dot(ctx, at.x, at.y - 4, '#ffffff');
      break;
    case 'steam':
      dot(ctx, at.x, at.y - 3 - k, 'rgba(230,230,230,0.8)'); dot(ctx, at.x + 1, at.y - 5 + k, 'rgba(230,230,230,0.6)'); dot(ctx, at.x - 1, at.y - 6, 'rgba(230,230,230,0.4)');
      break;
    case 'page':
      dot(ctx, at.x, at.y - 2, '#ffffff'); dot(ctx, at.x + s, at.y - 3, '#f0e6cc');
      break;
  }
}

/**
 * Draw everything that goes with a person for one moment of their routine, except the figure itself (and
 * what is in their hands, which the rig draws). `layer` 'back' draws what is behind the figure (the basket),
 * 'front' the rest. `tip` is where the tool's far end is (world pixels), from the drawn frame.
 */
export function drawActExtras(ctx: Ctx, act: Act, facing: number, fx: number, fy: number, layer: 'back' | 'front', now: number, tip?: { x: number; y: number } | null): void {
  if (layer === 'back') {
    if (act.basket && act.held !== 'basket') drawBasket(ctx, act.basket, facing, fx - (act.ox ?? 0), fy - (act.oy ?? 0));
    return;
  }
  const s = sideOf(facing) || 1;
  if (act.tool?.kind === 'rod' && act.tool.rod && tip) drawLine(ctx, act.tool.rod, Math.round(tip.x), Math.round(tip.y), fy, s);
  if (act.fx) {
    const at = tip && act.fx !== 'dust' && act.fx !== 'steam' ? { x: Math.round(tip.x), y: Math.round(tip.y) } : { x: fx + s * 6, y: fy };
    drawFx(ctx, act.fx, at, s, now);
  }
}
