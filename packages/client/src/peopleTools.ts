// What goes with a person on the ground beside them, at the world's pixel size: the basket or log pile at a
// worker's feet, small work effects (chips, sparks, splashes) and the fishing line out to the float. Tools
// and things held are drawn into the person's own frame by the rig (peopleRig.ts, peopleToolArt.ts).
import { CYCLE_TILES, hand, sideOf, walkPose, WALK_STEPS } from './peopleAnim';
import type { Reach } from './peopleRig';
import type { Act, Fx, PropKind, ToolKind, ToolPose } from './peopleRoutines';

export { toolOf } from './peopleRoutines';

type Ctx = CanvasRenderingContext2D;

const OUT = '#261814';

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

/** The tool carried while walking, and where the working hand holds it (null: the arm swings with it). */
export function carryTool(kind: ToolKind): { tool: ToolPose; hand: Reach | null } | null {
  switch (kind) {
    case 'none': return null;
    case 'axe':
    case 'pick':
      // Low in the swinging hand, the head forward: reads clearly at village size.
      return { tool: { kind, angle: -55 }, hand: null };
    case 'hoe':
      // Over the shoulder, the blade behind.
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

/** Where the float sits on the water for a rod (world pixels), from the rod's tip and the feet's row. */
function floatAt(rod: NonNullable<ToolPose['rod']>, tx: number, fy: number, s: number): { x: number; y: number } {
  return { x: Math.round(tx + s * rod.out * 1.6), y: fy + 2 + rod.dip };
}

/** The fishing line from the rod's tip (tx, ty) out to the float on the water, or a fish dangling. */
function drawLine(ctx: Ctx, rod: NonNullable<ToolPose['rod']>, tx: number, ty: number, fy: number, s: number): void {
  if (rod.out > 0) {
    const { x: flx, y: fly } = floatAt(rod, tx, fy, s);
    const kx = tx + s * Math.round(rod.out * 1.1), ky = ty + Math.round((fly - ty) * 0.35);
    line(ctx, tx, ty, kx, ky, 'rgba(230,232,228,0.55)');
    line(ctx, kx, ky, flx, fly - 1, 'rgba(230,232,228,0.55)');
    if (rod.fish) sprite(ctx, PROPS.fish, flx - (s > 0 ? 0 : 5), fly - 1 + (rod.dip ? 1 : 0), s < 0);
    else {
      // The float: red cap over a white body; pulled under on a bite, rings spreading on the water.
      if (rod.dip < 2) dot(ctx, flx, fly - 1, '#e06a5a');
      dot(ctx, flx, fly, rod.dip >= 2 ? '#bfe3f2' : '#f4f4f4');
      if (rod.dip >= 1) {
        const r = rod.dip >= 2 ? 3 : 2;
        dot(ctx, flx - r, fly + 1, 'rgba(220,240,250,0.7)');
        dot(ctx, flx + r, fly + 1, 'rgba(220,240,250,0.7)');
      }
    }
  } else if (rod.fish) {
    line(ctx, tx, ty, tx, ty + 3, 'rgba(230,232,228,0.55)');
    sprite(ctx, ['.k.', 'kwS', 'ksS', 'ksS', '.S.', 'S.S'], tx - 1, ty + 3, false);
  }
}

/** Where the basket stands (world pixels, its middle at the bottom) for a worker at (fx, fy). */
function basketSpot(b: NonNullable<Act['basket']>, facing: number, fx: number, fy: number): { x: number; y: number } {
  const side = b.side ?? -(sideOf(facing) || 1);
  return { x: fx + side * 9, y: fy };
}

/** The basket (or a woodpile) beside a worker's work spot, filled to `fill` (0-4). */
export function drawBasket(ctx: Ctx, b: NonNullable<Act['basket']>, facing: number, fx: number, fy: number): void {
  const at = basketSpot(b, facing, fx, fy);
  const x = at.x - 3;
  const y = at.y - 3;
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

/** A tool laid on the ground at the work spot while the hands carry something else. */
function drawLaid(ctx: Ctx, kind: ToolKind, x: number, y: number, s: number): void {
  if (kind === 'none' || kind === 'book') return;
  const long = kind === 'rod' || kind === 'staff' || kind === 'hoe' ? 9 : 6;
  line(ctx, x, y, x + s * long, y, kind === 'rod' ? '#c49a62' : '#8a5d33');
  const hx = x + s * long;
  const head = kind === 'axe' || kind === 'pick' || kind === 'hoe' || kind === 'hammer' || kind === 'sickle' || kind === 'saw';
  if (head) { dot(ctx, hx, y - 1, '#b8bfc9'); dot(ctx, hx, y + 1, '#7c838f'); dot(ctx, hx + s, y, '#4c525c'); }
}

/** One flying bit of an effect: velocity (world px/s, x toward the facing), colour. */
type Bit = [number, number, string];
const BITS: Partial<Record<Fx, { bits: Bit[]; g: number; life: number }>> = {
  chips: { bits: [[28, -42, '#c8ccd4'], [46, -18, '#9aa0a8'], [10, -58, '#e0e4ea'], [-16, -30, '#9aa0a8']], g: 240, life: 420 },
  woodchips: { bits: [[30, -45, '#e8c890'], [48, -20, '#c89a60'], [12, -60, '#f0dcb0'], [-14, -34, '#c89a60']], g: 240, life: 420 },
  sparks: { bits: [[40, -60, '#fff4c0'], [60, -30, '#ffe080'], [18, -80, '#ffb050'], [-26, -50, '#ff9040'], [52, -70, '#fff4c0']], g: 160, life: 300 },
  splash: { bits: [[-16, -46, '#ffffff'], [14, -52, '#bfe3f2'], [0, -64, '#ffffff'], [24, -30, '#bfe3f2']], g: 300, life: 380 },
  leaves: { bits: [[22, -34, '#7ab85a'], [6, -44, '#5a9a4a'], [34, -18, '#9ad070']], g: 110, life: 460 },
  sawdust: { bits: [[4, 6, '#f0dcb0'], [-3, 10, '#e8c890'], [8, 3, '#f0dcb0']], g: 70, life: 420 },
  dust: { bits: [[14, -8, 'rgba(170,140,100,0.8)'], [-12, -6, 'rgba(170,140,100,0.6)'], [24, -4, 'rgba(170,140,100,0.55)']], g: 8, life: 480 },
  flour: { bits: [[10, -14, 'rgba(245,240,228,0.85)'], [-8, -12, 'rgba(245,240,228,0.7)'], [16, -6, 'rgba(245,240,228,0.6)']], g: 0, life: 420 },
};

/**
 * A small effect at the tool's end (or at the feet): chips, sparks, dust, a splash, a glow. `age` (ms since
 * the blow landed) makes the bits fly out and fall; without it they flicker on the clock.
 */
export function drawFx(ctx: Ctx, fx: Fx, at: { x: number; y: number }, s: number, now: number, age?: number): void {
  const ms = age ?? now % 300;
  const spec = BITS[fx];
  if (spec) {
    const ts = ms / 1000;
    spec.bits.forEach(([vx, vy, c], i) => {
      // Later bits leave a moment later and live a little shorter, so they don't move as one block.
      const tt = ts - i * 0.02;
      if (tt < 0 || ms > spec.life - i * 25) return;
      dot(ctx, at.x + s * vx * tt, at.y + vy * tt + 0.5 * spec.g * tt * tt, c);
    });
    return;
  }
  const k = Math.floor(now / 90) % 2;
  const rise = Math.floor(ms / 120);
  switch (fx) {
    case 'glow':
      dot(ctx, at.x, at.y - 1, '#d8f0ff'); dot(ctx, at.x - 1, at.y - 2 - k, '#a8c8ff'); dot(ctx, at.x + 1, at.y - 3 + k, '#c8a8ff'); dot(ctx, at.x, at.y - 4, '#ffffff');
      break;
    case 'steam':
      dot(ctx, at.x, at.y - 3 - rise, 'rgba(230,230,230,0.8)'); dot(ctx, at.x + 1, at.y - 5 - rise + k, 'rgba(230,230,230,0.6)'); dot(ctx, at.x - 1, at.y - 6 - rise, 'rgba(230,230,230,0.4)');
      break;
    case 'page':
      dot(ctx, at.x, at.y - 2, '#ffffff'); dot(ctx, at.x + s, at.y - 3, '#f0e6cc');
      break;
    default:
      break;
  }
}

/**
 * Draw everything that goes with a person for one moment of their routine, except the figure itself (and
 * what is in their hands, which the rig draws). `layer` 'back' draws what is behind the figure (the basket,
 * a tool laid down), 'front' the rest. `tip` is where the tool's far end is (world pixels), from the drawn
 * frame. (fx, fy) are the feet, `act.ox/oy` already included.
 */
export function drawActExtras(ctx: Ctx, act: Act, facing: number, fx: number, fy: number, layer: 'back' | 'front', now: number, tip?: { x: number; y: number } | null): void {
  // The work spot: where the sim stands the person (baskets and laid tools stay there while they move).
  const wx = fx - (act.ox ?? 0), wy = fy - (act.oy ?? 0);
  if (layer === 'back') {
    if (act.basket && act.held !== 'basket') drawBasket(ctx, act.basket, facing, wx, wy);
    if (act.laid) {
      const side = act.basket?.side ?? -(sideOf(facing) || 1);
      drawLaid(ctx, act.laid, wx + side * 2, wy + 2, -side);
    }
    return;
  }
  const s = sideOf(facing) || 1;
  const rod = act.tool?.kind === 'rod' ? act.tool.rod : undefined;
  if (rod && tip) drawLine(ctx, rod, Math.round(tip.x), Math.round(tip.y), fy, s);
  if (act.fx) {
    let at: { x: number; y: number };
    if (act.fx === 'splash' && rod && rod.out > 0 && tip) at = floatAt(rod, Math.round(tip.x), fy, s);
    else if ((act.fx === 'dust' || act.fx === 'flour') && act.basket && act.face !== undefined) {
      // Something dropped into the basket: the puff rises from the basket.
      const b = basketSpot(act.basket, facing, wx, wy);
      at = { x: b.x, y: b.y - 3 };
    } else if (act.fx === 'flour') at = { x: fx + s * 3, y: fy - 12 };
    else if (act.fx === 'steam') at = { x: fx + s * 6, y: fy };
    else if (act.fx === 'dust') at = tip && tip.y >= fy - 5 ? { x: Math.round(tip.x), y: Math.round(tip.y) } : { x: fx + s * 6, y: fy };
    else at = tip ? { x: Math.round(tip.x), y: Math.round(tip.y) } : { x: fx + s * 6, y: fy - 10 };
    drawFx(ctx, act.fx, at, s, now, act.age);
  }
}
