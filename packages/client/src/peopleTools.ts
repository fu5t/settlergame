// Hand tools for working people, drawn pixel by pixel over the figure and swung in step with its pose
// (peopleAnim.ts). Angles are in degrees from straight out toward the way the person faces; positive swings
// downward, negative lifts up and back.
import { sideOf, type WorkStyle } from './peopleAnim';

type Ctx = CanvasRenderingContext2D;

function dot(ctx: Ctx, x: number, y: number, c: string): void {
  ctx.fillStyle = c;
  ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
}

/** A one-pixel line (Bresenham). Returns the last point. */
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

/** Angles of a swing by work step (ready, wind up, top, strike, impact, recover). */
const SWING: Record<string, number[]> = {
  axe: [-45, -105, -145, 30, 55, -15],
  pick: [-45, -105, -150, 35, 55, -15],
  hammer: [-20, -75, -110, 15, 35, -10],
  hoe: [15, -15, -45, 25, 50, 35],
  sickle: [10, -20, -50, 20, 45, 30],
};

type ToolKind = 'axe' | 'pick' | 'hammer' | 'hoe' | 'sickle' | 'rod' | 'staff' | 'none';

export function toolOf(job: string | null | undefined): ToolKind {
  switch (job) {
    case 'wood': return 'axe';
    case 'stone':
    case 'mining': return 'pick';
    case 'build':
    case 'smith':
    case 'smithy': return 'hammer';
    case 'food': return 'hoe';
    case 'herbs': return 'sickle';
    case 'fishing': return 'rod';
    case 'herding': return 'staff';
    default: return 'none';
  }
}

const WOOD = '#6a4a2a';
const STEEL = '#b8bcc4';
const DARK = '#2a2420';

/** Hand position for a figure whose feet are at (fx, fy): on the side it faces, hip height, moved with the body. */
function hand(facing: number, fx: number, fy: number, up: number, lean: number): { x: number; y: number; s: number } {
  const side = sideOf(facing);
  const s = side !== 0 ? side : facing === 0 ? 1 : -1;
  const x = fx + s * (side !== 0 ? 5 : 6) + Math.round((lean * side) / 2);
  const y = fy - 16 + Math.round(up / 2);
  return { x, y, s };
}

/**
 * Draw the tool for `job`. `mode`: 'work' swings it with `step`, 'carry' rests it on the shoulder. `phase`
 * (any number, e.g. seconds) drives the small idle motions of the rod and staff. Returns where the tool's
 * business end is (for dust and chips), or null.
 */
export function drawTool(
  ctx: Ctx, job: string | null | undefined, facing: number, fx: number, fy: number,
  mode: 'work' | 'carry', step: number, up: number, lean: number, phase: number,
): { x: number; y: number } | null {
  const kind = toolOf(job);
  if (kind === 'none') return null;
  const h = hand(facing, fx, fy, up, lean);
  const s = h.s;
  const away = facing >= 3 && facing <= 5;
  if (kind === 'staff') {
    // Planted beside the herder, the top just above the head.
    const x = h.x + s;
    line(ctx, x, fy - 30, x, fy + 1, WOOD);
    dot(ctx, x, fy - 31, '#8a6a3a');
    return null;
  }
  if (kind === 'rod') {
    // Held out over the water; the line sinks and the float bobs, and now and then it is hauled in.
    const lift = mode === 'work' ? [-40, -42, -48, -40, -35, -40][step % 6]! : -70;
    const a = (lift * Math.PI) / 180;
    const tx = h.x + s * Math.cos(a) * 12;
    const ty = h.y + Math.sin(a) * 12;
    line(ctx, h.x, h.y, tx, ty, WOOD);
    if (mode === 'work') {
      const drop = 9 + (step % 3 === 2 ? 1 : 0);
      line(ctx, tx, ty, tx, ty + drop, 'rgba(235,235,235,0.65)');
      dot(ctx, tx, ty + drop, '#e06a5a');
      if (step % 6 === 4) dot(ctx, tx + s, ty + drop + 1, '#bfe3f2'); // a ripple
    }
    void phase;
    return null;
  }
  // Swung tools.
  const table = SWING[kind]!;
  const deg = mode === 'work' ? table[step % 6]! : -70;
  const a = (deg * Math.PI) / 180;
  const len = kind === 'axe' || kind === 'pick' ? 9 : kind === 'hoe' ? 11 : kind === 'sickle' ? 4 : 6;
  const ex = h.x + s * Math.cos(a) * len;
  const ey = h.y + Math.sin(a) * len;
  // Tools held on the far side of a back view go behind: drawn lighter so they still read.
  const handle = away ? '#5a3e22' : WOOD;
  line(ctx, h.x, h.y, ex, ey, handle);
  // The head sits across the end of the handle.
  const nx = -Math.sin(a) * s; // perpendicular (screen)
  const ny = Math.cos(a);
  const put = (t: number, c: string, back = 0): void => {
    dot(ctx, ex + nx * t - s * Math.cos(a) * back, ey + ny * t - Math.sin(a) * back, c);
  };
  if (kind === 'axe') {
    put(0, STEEL); put(1, STEEL); put(2, STEEL); put(-1, DARK);
    put(1, STEEL, 1); put(2, '#e8ecf2', 1);
  } else if (kind === 'pick') {
    for (let t = -3; t <= 3; t++) put(t, t === 0 ? DARK : '#9aa0a8');
  } else if (kind === 'hammer') {
    put(-1, '#7a7e86'); put(0, '#9aa0a8'); put(1, '#9aa0a8'); put(0, '#9aa0a8', 1); put(1, '#7a7e86', 1);
  } else if (kind === 'hoe') {
    put(0, STEEL); put(1, STEEL); put(2, '#8a8e96');
  } else {
    put(0, STEEL); put(1, '#e8ecf2');
  }
  // Dust or chips where the tool lands.
  if (mode === 'work' && step === 4) {
    const chip = kind === 'axe' ? '#c89a60' : kind === 'pick' ? '#c8ccd4' : kind === 'hoe' || kind === 'sickle' ? '#7a5a32' : '#ffd878';
    dot(ctx, ex + s * 2, ey - 1, chip);
    dot(ctx, ex - s, ey - 2, chip);
    dot(ctx, ex + s * 3, ey + 1, chip);
    return { x: ex, y: ey };
  }
  return null;
}

/** True for jobs whose people carry on working while standing still (they swing, not bend over). */
export function swings(style: WorkStyle): boolean {
  return style === 'chop' || style === 'strike';
}
