// What people do with their bodies while they stand at work or wait around: each job is a loop of several
// stages (a fisher baits, casts, waits for a bite with the float bobbing, strikes, reels the fish in, drops it
// in the basket and, when the basket is full, carries it off and comes back), and idle people breathe, look
// about, shift their weight and take a few steps. All on the real clock, cosmetic only (the sim decides where
// people are and what they do; this only decides how it looks).
//
// Work is made for exact mode (peopleRig.ts / peopleShift.ts): the owner's drawing is never bent, so a beat
// only has the body moves whole pixels allow (shoulders lean a pixel toward the work or back, the torso dips a
// pixel, the head drops a pixel) and everything else is carried by the tool, which rocks at the drawn hand
// (`angle` in degrees: 0 straight ahead, 90 up, -90 down; the rig keeps it within -90..40, rod and staff
// free), by what is held between the hands, by turning to the basket, and by effects (chips, sparks, dust,
// splashes). Every blow is the four-frame template of METHOD.md: wind-up leaning back and held longest, one
// fast frame leaning in and dipping, the impact held with the effect, a recovery. `arms` names the hand-drawn
// arm frame each beat wants, for when the owner draws them.
import { hand, type Pose, sideOf, STAND, walkPose, WALK_STEPS } from './peopleAnim';
import type { Reach } from './peopleRig';

export type ToolKind = 'axe' | 'pick' | 'hammer' | 'hoe' | 'sickle' | 'rod' | 'staff' | 'saw' | 'bow' | 'book' | 'none';
export type PropKind = 'basket' | 'fish' | 'ore' | 'stone' | 'log' | 'plank' | 'sheaf' | 'herb' | 'seed' | 'dough' | 'bowl' | 'ingot' | 'sack';
export type Fx = 'chips' | 'woodchips' | 'sparks' | 'dust' | 'splash' | 'glow' | 'steam' | 'page' | 'leaves' | 'sawdust' | 'flour';

/** The tool and how it is held: `angle` in degrees from straight ahead (90 up, -90 down). */
export interface ToolPose {
  kind: ToolKind;
  angle: number;
  /** Fishing line: how far out the float is (0 = reeled in), how much it dips, and a fish on the hook. */
  rod?: { out: number; dip: number; fish: boolean };
  /**
   * Which hand holds it: 'main' (default) the hand nearer the viewer; 'lead' the hand on the side the person
   * faces on screen. Work in the front three-quarter views (facings 1 and 7) uses 'lead', so the tool reaches
   * out clear of the body instead of crossing in front of the belly (the drawn arms cannot move).
   */
  grip?: 'main' | 'lead';
}

/** Which hand-drawn arm frame a beat would use once the owner draws them (today the arms stay as drawn). */
export type Arms = 'rest' | 'raised' | 'struck' | 'low' | 'carry' | 'cast' | 'reel';

/** One moment of a person's routine. */
export interface Act {
  pose: Pose;
  /** Facing: turned this many eighths from their usual facing, or set outright with `face`. */
  turn?: number;
  face?: number;
  tool?: ToolPose | null;
  /** Item held in the hands. */
  held?: PropKind;
  /**
   * The basket (or pile) on the ground and how full it is (0-4), with what. `side`: which side of the work
   * spot it stands on (screen, -1 left, 1 right), so it stays put when the worker turns to it.
   */
  basket?: { fill: number; of: PropKind; kind?: 'basket' | 'pile'; side?: number };
  /** A tool laid on the ground at the work spot (while the hands carry something else). */
  laid?: ToolKind;
  fx?: Fx;
  /** How long ago (ms) the effect started: chips, sparks and splashes fly out and fall over a few frames. */
  age?: number;
  /** Arm frame wanted (see Arms). */
  arms?: Arms;
  /** The whole person moves this far from where the sim puts them (world pixels). */
  ox?: number;
  oy?: number;
}

type Beat = { ms: number; act: Act | ((u: number) => Act) };
const B = (ms: number, act: Act): Beat => ({ ms, act });

/** A small, steady hash for per-person variety. */
export function hash(a: number, b = 0): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Which tool a job uses. */
export function toolOf(job: string | null | undefined): ToolKind {
  switch (job) {
    case 'wood': return 'axe';
    case 'stone':
    case 'mining': return 'pick';
    case 'build':
    case 'smith':
    case 'smithy':
    case 'smithing':
    case 'smelting': return 'hammer';
    case 'food': return 'hoe';
    case 'herbs': return 'sickle';
    case 'fishing': return 'rod';
    case 'herding':
    case 'mystic': return 'staff';
    case 'sawing': return 'saw';
    case 'hunting': return 'bow';
    case 'scholar': return 'book';
    default: return 'none';
  }
}

const t = (kind: ToolKind, angle: number, rod?: ToolPose['rod']): ToolPose => (rod ? { kind, angle, rod } : { kind, angle });

/**
 * The body in exact mode (the owner's drawing moved by whole pixels, peopleShift.ts): `lean` the shoulders a
 * pixel toward the work (+1) or back (-1), `dip` the torso a pixel down onto the legs, `nod` the head a pixel
 * down, `breathe` 1 head / 2 head and chest down.
 */
function body(lean = 0, dip = 0, nod = 0, breathe = 0): Pose {
  const p: Pose = {};
  if (lean) p.lean = lean;
  if (dip) p.bob = dip;
  if (nod) p.nod = nod;
  if (breathe) p.breathe = breathe;
  return p;
}

/**
 * A tool lowered in the working hand between stages, head toward the ground a little ahead of the feet (not
 * straight down, where it would hide the drawn legs).
 */
const HANG = -50;

/** Tool angles through one swing: wind-up (held), the fast frame, impact (held, effect), recovery. */
type Arc = [number, number, number, number];
/** Frame times (ms) for the same four frames. */
type Beat4 = [number, number, number, number];

/**
 * One blow, the pixel-art four-frame template (METHOD.md): anticipation leaning back with the tool raised and
 * held longest, one fast frame leaning in and dipping, the impact held with the effect, then the recovery.
 */
function blow(kind: ToolKind, arc: Arc, ms: Beat4, fx: Fx | undefined, extra: Partial<Act> = {}, low = 0): Beat[] {
  return [
    B(ms[0], { pose: body(-1, low), tool: t(kind, arc[0]), arms: 'raised', ...extra }),
    B(ms[1], { pose: body(1, 1), tool: t(kind, arc[1]), arms: 'struck', ...extra }),
    B(ms[2], { pose: body(1, 1), tool: t(kind, arc[2]), arms: 'struck', fx, ...extra }),
    B(ms[3], { pose: body(0, low), tool: t(kind, arc[3]), arms: 'rest', ...extra }),
  ];
}

/** Repeat a list of beats n times. */
function rep(n: number, beats: Beat[]): Beat[] {
  const out: Beat[] = [];
  for (let i = 0; i < n; i++) out.push(...beats);
  return out;
}

/** The facing that looks at the basket (it stands on the side away from the work, a quarter turn round). */
export function basketFace(facing: number): number {
  return ([7, 7, 7, 5, 5, 3, 1, 1] as const)[((facing % 8) + 8) % 8]!;
}

/**
 * Carry a full basket (or sack) to the stores and come back with it empty: lift it, walk off down the screen
 * toward the basket's side (a front three-quarter facing, the load in front of the hands), tip it out, walk
 * back (a back three-quarter facing) and set it down. The tool lies on the ground meanwhile.
 */
function haul(facing: number, dist: number, held: PropKind, basket: NonNullable<Act['basket']>, laid: ToolKind | undefined, walkMs: number): Beat[] {
  const s = sideOf(facing) || 1;
  const out = s > 0 ? 7 : 1;
  const back = s > 0 ? 3 : 5;
  const ex = -s * dist, ey = Math.round(dist / 2);
  const step = (u: number, face: number, from: number, to: number): Act => {
    const k = from + (to - from) * u;
    // About one walk frame per 2.75 world pixels walked, so the feet don't skate.
    const i = Math.floor((k * Math.hypot(ex, ey)) / 2.75) % WALK_STEPS;
    return { pose: walkPose(face, i, true), face, ox: Math.round(ex * k), oy: Math.round(ey * k), held, laid, arms: 'carry' };
  };
  return [
    B(320, { pose: body(1, 1, 1), face: out, basket, laid, arms: 'low' }),
    B(260, { pose: body(0, 1), face: out, held, laid, arms: 'carry' }),
    { ms: walkMs, act: (u) => step(u, out, 0, 1) },
    B(300, { pose: body(1, 1, 1), face: out, ox: ex, oy: ey, held, laid, fx: 'dust', arms: 'low' }),
    B(240, { pose: body(0, 0), face: back, ox: ex, oy: ey, held, laid, arms: 'carry' }),
    { ms: walkMs, act: (u) => step(u, back, 1, 0) },
    B(320, { pose: body(1, 1, 1), face: basketFace(facing), basket: { ...basket, fill: 0 }, laid, arms: 'low' }),
  ];
}

/**
 * A few steps up the screen-diagonal on the person's side and back (a third of a tile): out in a back
 * three-quarter facing, home in a front one, the feet advancing with the distance walked.
 */
function stroll(facing: number, dist: number, ms: number, tool: ToolPose): Beat[] {
  const s = sideOf(facing) || 1;
  const out = s > 0 ? 3 : 5, home = s > 0 ? 7 : 1;
  const ex = s * dist, ey = -Math.round(dist / 2);
  const step = (k: number, face: number): Act => ({
    pose: walkPose(face, Math.floor((k * Math.hypot(ex, ey)) / 2.75) % WALK_STEPS, true), face, tool,
    ox: Math.round(ex * k), oy: Math.round(ey * k),
  });
  return [
    { ms: ms / 2, act: (u) => step(u, out) },
    { ms: ms / 2, act: (u) => step(1 - u, home) },
  ];
}

/** Put what is in the hands into the basket: turn to it, dip, drop it in (the basket fills), turn back. */
function stow(facing: number, tool: ToolPose | null, held: PropKind, basket: NonNullable<Act['basket']>, ms = 1): Beat[] {
  const face = basketFace(facing);
  return [
    B(260 * ms, { pose: body(0, 0), tool, held, basket, arms: 'carry' }),
    B(220 * ms, { pose: body(1, 0), face, tool, held, basket, arms: 'carry' }),
    B(200 * ms, { pose: body(1, 1, 1), face, tool, held, basket, arms: 'low' }),
    B(260 * ms, { pose: body(1, 1, 1), face, tool, basket: { ...basket, fill: basket.fill + 1 }, fx: 'dust', arms: 'low' }),
    B(240 * ms, { pose: body(0, 0), face, tool, basket: { ...basket, fill: basket.fill + 1 }, arms: 'rest' }),
  ];
}

/** Catch the breath: tool down, a long breath, a glance round. */
function rest(tool: ToolPose | null, extra: Partial<Act>, v: number): Beat[] {
  return [
    B(500, { pose: body(0, 0, 0, 1), tool, arms: 'rest', ...extra }),
    B(700, { pose: body(0, 0, 0, 2), tool, arms: 'rest', ...extra }),
    B(500 + Math.round(v * 400), { pose: { ...body(0, 0, 0, 1), look: v < 0.5 ? 1 : -1 }, tool, arms: 'rest', ...extra }),
    B(400, { pose: body(0, 0), tool, arms: 'rest', ...extra }),
  ];
}

/** The work loop for a job, for a facing (`v` a steady per-person 0..1). */
function routineOf(job: string, facing: number, v: number): Beat[] {
  const s = sideOf(facing) || 1;
  const side = -s;
  switch (job) {
    case 'fishing': {
      const beats: Beat[] = [];
      const rod = (angle: number, out: number, dip: number, fish: boolean): ToolPose => t('rod', angle, { out, dip, fish });
      const waits = 3 + Math.floor(v * 4);
      for (let fill = 0; fill < 3; fill++) {
        const basket = { fill, of: 'fish' as PropKind, side };
        const b = { basket };
        beats.push(
          // Bait the hook: rod down, bent over the line.
          B(600, { pose: body(1, 1, 1), tool: t('rod', -30), ...b, arms: 'low' }),
          B(300, { pose: body(0, 0), tool: t('rod', 10), ...b }),
          // Cast: rod swung back over the shoulder (held), whipped forward, the line flies out and lands.
          B(320, { pose: body(-1, 0), tool: t('rod', 112), ...b, arms: 'cast' }),
          B(80, { pose: body(1, 0), tool: t('rod', 75), ...b, arms: 'cast' }),
          B(120, { pose: body(1, 1), tool: rod(30, 4, 0, false), ...b, arms: 'struck' }),
          B(300, { pose: body(1, 1), tool: rod(25, 9, 0, false), ...b, fx: 'splash', arms: 'struck' }),
        );
        // Wait for a bite: the idle breath, the float bobbing on the ripples, a glance now and then.
        for (let i = 0; i < waits; i++) {
          const glance = hash(Math.floor(v * 1000), fill * 10 + i);
          const look = glance < 0.25 ? -1 : glance > 0.75 ? 1 : 0;
          beats.push(
            B(700, { pose: body(0, 0), tool: rod(30, 9, 0, false), ...b }),
            B(160, { pose: body(0, 0, 0, 1), tool: rod(30, 9, 1, false), ...b }),
            B(700, { pose: { ...body(0, 0, 0, 2), look }, tool: rod(30, 9, 1, false), ...b }),
            B(160, { pose: body(0, 0, 0, 1), tool: rod(30, 9, 0, false), ...b }),
          );
        }
        beats.push(
          // A bite: the float jerks under twice, the rod tip twitches.
          B(140, { pose: body(0, 0), tool: rod(26, 9, 2, false), ...b, fx: 'splash' }),
          B(160, { pose: body(0, 0), tool: rod(31, 9, 0, false), ...b }),
          B(140, { pose: body(1, 0), tool: rod(22, 9, 3, false), ...b, fx: 'splash' }),
          // Strike: the rod snaps up, leaning back.
          B(100, { pose: body(-1, 0), tool: rod(70, 8, 2, true), ...b, fx: 'splash', arms: 'reel' }),
          // Reel in: the rod pumps up and down as the fish fights, the line shortening.
          ...[0, 1, 2, 3, 4, 5, 6, 7].map((k): Beat => B(150, {
            pose: body(k % 2 ? -1 : 0, 0), tool: rod(k % 2 ? 62 : 50, 8 - k, k % 2, true), ...b, fx: k % 3 === 0 ? 'splash' : undefined, arms: 'reel',
          })),
          // Land it: lift the fish clear, dangling from the tip, then take it off the hook.
          B(380, { pose: body(-1, 0), tool: rod(85, 0, 0, true), ...b, arms: 'reel' }),
          B(420, { pose: body(0, 0, 1), tool: t('rod', 60), held: 'fish', ...b, arms: 'carry' }),
          // Into the basket.
          ...stow(facing, t('rod', 60), 'fish', basket),
        );
      }
      // Basket full: lay the rod down, carry the catch to the stores, come back.
      beats.push(...haul(facing, 18, 'basket', { fill: 3, of: 'fish', side }, 'rod', 1000));
      return beats;
    }
    case 'mining':
    case 'stone': {
      const of: PropKind = job === 'mining' ? 'ore' : 'stone';
      const pick = (a: Arc, fx: Fx, extra: Partial<Act>): Beat[] => blow('pick', a, [220, 90, 140, 250], fx, extra);
      const beats: Beat[] = [];
      for (let fill = 0; fill < 3; fill++) {
        const basket = { fill, of, side };
        const b = { basket };
        beats.push(
          // Three blows into the rock, the last one striking sparks.
          ...pick([40, -25, -50, -15], 'chips', b),
          ...pick([40, -25, -50, -10], 'chips', b),
          ...pick([40, -30, -50, -20], 'sparks', b),
          // Prise the chunk loose: the pick rocks in the crack.
          B(180, { pose: body(1, 1), tool: t('pick', -60), ...b, arms: 'low' }),
          B(180, { pose: body(1, 1), tool: t('pick', -45), ...b, fx: 'dust', arms: 'low' }),
          B(180, { pose: body(1, 1), tool: t('pick', -60), ...b, arms: 'low' }),
          // Pick the chunk up (a stoop), then into the basket.
          B(260, { pose: body(1, 1, 1), tool: t('pick', HANG), ...b, arms: 'low' }),
          ...stow(facing, t('pick', HANG), of, basket),
          // Straighten up, a breath.
          B(500, { pose: body(0, 0, 0, 2), tool: t('pick', HANG), basket: { ...basket, fill: fill + 1 } }),
        );
      }
      beats.push(...haul(facing, 16, 'basket', { fill: 3, of, side }, 'pick', 900));
      return beats;
    }
    case 'wood': {
      const beats: Beat[] = [];
      const n = 3 + Math.floor(v * 2);
      for (let fill = 0; fill < 4; fill++) {
        const basket = { fill, of: 'log' as PropKind, kind: 'pile' as const, side };
        const b = { basket };
        // Chops at waist height into the trunk, chips flying; every other chop a shade harder.
        for (let i = 0; i < n; i++) beats.push(...blow('axe', i % 2 ? [40, 5, -5, 15] : [40, 0, -10, 10], [220, 90, 140, 250], 'woodchips', b));
        beats.push(
          // Wrench the axe free.
          B(160, { pose: body(-1, 0), tool: t('axe', -5), ...b }),
          B(160, { pose: body(0, 0), tool: t('axe', 5), ...b }),
          // Lean on the axe, head down on the ground, and get the breath back.
          ...rest(t('axe', HANG), b, v),
          // Pick up the cut log and stack it on the pile.
          B(280, { pose: body(1, 1, 1), tool: t('axe', HANG), ...b, arms: 'low' }),
          ...stow(facing, t('axe', HANG), 'log', basket, 1.1),
        );
      }
      return beats;
    }
    case 'food': {
      const beats: Beat[] = [];
      // Hoe a row: slow strokes, the blade biting into the soil, stepping back a little every other stroke.
      for (let i = 0; i < 6; i++) {
        const ox = -s * Math.floor(i / 2);
        beats.push(
          B(260, { pose: body(0, 0), tool: t('hoe', 35), ox, arms: 'raised' }),
          B(100, { pose: body(1, 1), tool: t('hoe', -50), ox, arms: 'struck' }),
          B(160, { pose: body(1, 1), tool: t('hoe', -65), ox, fx: 'dust', arms: 'struck' }),
          B(260, { pose: body(0, 0), tool: t('hoe', -40), ox, arms: 'low' }),
        );
      }
      // Sow the row: hoe at the side, a pinch of seed dropped at each step.
      for (let i = 0; i < 3; i++) {
        const ox = -s * (3 - i);
        beats.push(
          B(300, { pose: body(0, 0), tool: t('hoe', HANG), held: 'seed', ox }),
          B(240, { pose: body(1, 1, 1), tool: t('hoe', HANG), held: 'seed', ox, arms: 'low' }),
          B(220, { pose: body(1, 1, 1), tool: t('hoe', HANG), ox, fx: 'dust', arms: 'low' }),
        );
      }
      // Lean on the hoe, rub the back, look over the field, walk back to the start of the row.
      beats.push(...rest(t('hoe', -75), {}, v));
      beats.push({ ms: 600, act: (u) => ({ pose: walkPose(facing, Math.floor(u * WALK_STEPS * 1.5)), tool: t('hoe', HANG), ox: Math.round(-s * 3 * (1 - u)) }) });
      return beats;
    }
    case 'herbs': {
      const beats: Beat[] = [];
      for (let fill = 0; fill < 3; fill++) {
        const basket = { fill, of: 'herb' as PropKind, side };
        const b = { basket };
        beats.push(
          // Bent low over the patch the whole time: quick little cuts, leaves flying.
          B(300, { pose: body(1, 1, 1), tool: t('sickle', 0), ...b, arms: 'low' }),
          ...rep(3, blow('sickle', [10, -40, -60, -15], [160, 60, 120, 140], 'leaves', b, 1)),
          // Gather the cut stems into a bunch, into the basket.
          B(300, { pose: body(1, 1, 1), tool: t('sickle', -30), held: 'herb', ...b, arms: 'low' }),
          ...stow(facing, t('sickle', -30), 'herb', basket),
          // Up, look round for the next patch.
          B(500, { pose: { ...body(0, 0), look: 1 }, tool: t('sickle', -40), basket: { ...basket, fill: fill + 1 } }),
          B(500, { pose: { ...body(0, 0, 0, 1), look: -1 }, tool: t('sickle', -40), basket: { ...basket, fill: fill + 1 } }),
        );
      }
      beats.push(...haul(facing, 14, 'basket', { fill: 3, of: 'herb', side }, 'sickle', 800));
      return beats;
    }
    case 'build': {
      // Nail a board: short half-arc taps, then fetch the next plank from the stack, lay it, nail it.
      const tap = (fx: Fx): Beat[] => blow('hammer', [25, -20, -35, 0], [180, 80, 120, 180], fx, {}, 0);
      const plank = basketFace(facing);
      return [
        ...rep(5, tap('dust')),
        B(400, { pose: body(0, 0, 0, 1), tool: t('hammer', HANG) }),
        B(260, { pose: body(0, 0), face: plank, tool: t('hammer', HANG) }),
        B(300, { pose: body(1, 1, 1), face: plank, tool: t('hammer', HANG), arms: 'low' }),
        B(420, { pose: body(0, 0), face: plank, tool: t('hammer', HANG), held: 'plank', arms: 'carry' }),
        B(400, { pose: body(0, 0), tool: t('hammer', HANG), held: 'plank', arms: 'carry' }),
        B(360, { pose: body(1, 1, 1), tool: t('hammer', HANG), held: 'plank', fx: 'dust', arms: 'low' }),
        ...rep(3, tap('dust')),
        B(700, { pose: body(0, 0, 0, 2), tool: t('hammer', HANG) }),
      ];
    }
    case 'smithing':
    case 'smith':
    case 'smithy': {
      // Beat the iron on the anvil: quick half-arc blows, sparks; turn the piece; then hold it up to look at
      // it and quench it in the trough (steam).
      // (In profile the hammer is kept off the hip, where the drawn hand is: a steeper blow.)
      const profile = facing === 2 || facing === 6;
      const hit = blow('hammer', profile ? [35, 5, -40, 10] : [35, -5, -20, 10], [170, 70, 120, 160], 'sparks');
      const trough = basketFace(facing);
      // In profile both drawn hands are at the hip, where the hot piece would hide the whole hip: tongs only.
      const piece: PropKind | undefined = profile ? undefined : 'ingot';
      return [
        ...rep(3, hit),
        B(260, { pose: body(1, 1), tool: t('hammer', profile ? -45 : 0), arms: 'low' }),
        ...rep(3, hit),
        B(500, { pose: body(0, 0, 0, 1), tool: t('hammer', HANG), held: piece, arms: 'carry' }),
        B(300, { pose: body(0, 0), face: trough, tool: t('hammer', HANG), held: 'ingot', arms: 'carry' }),
        B(700, { pose: body(1, 1, 1), face: trough, tool: t('hammer', HANG), held: 'ingot', fx: 'steam', arms: 'low' }),
        B(300, { pose: body(0, 0), tool: t('hammer', HANG), held: piece, arms: 'carry' }),
      ];
    }
    case 'sawing': {
      // Long strokes, leaning into the push, sawdust falling; then the cut board is stacked.
      const stack = basketFace(facing);
      return [
        ...rep(6, [
          B(260, { pose: body(0, 0), tool: t('saw', -10), arms: 'carry' }),
          B(260, { pose: body(1, 1), tool: t('saw', -22), fx: 'sawdust', arms: 'carry' }),
        ]),
        B(300, { pose: body(1, 1, 1), tool: t('saw', HANG), arms: 'low' }),
        B(420, { pose: body(0, 0), tool: t('saw', HANG), held: 'plank', arms: 'carry' }),
        B(300, { pose: body(0, 0), face: stack, tool: t('saw', HANG), held: 'plank', arms: 'carry' }),
        B(320, { pose: body(1, 1, 1), face: stack, tool: t('saw', HANG), fx: 'dust', arms: 'low' }),
      ];
    }
    case 'milling':
    case 'baking':
      return [
        // Knead: push the dough forward with the heels of the hands, pull it back, fold it.
        ...rep(6, [
          B(300, { pose: body(0, 0), held: 'dough', arms: 'carry' }),
          B(220, { pose: body(1, 1), held: 'dough', fx: 'flour', arms: 'low' }),
        ]),
        B(600, { pose: body(0, 0, 0, 2), arms: 'rest' }),
        ...haul(facing, 12, 'sack', { fill: 0, of: 'sack', side }, undefined, 700),
      ];
    case 'herding':
      return [
        // Lean on the staff and watch the herd, then raise it and call them on, then walk along them.
        B(1400, { pose: body(1, 0), tool: t('staff', -70) }),
        B(1000, { pose: { ...body(1, 0, 0, 1), look: 1 }, tool: t('staff', -70) }),
        B(1000, { pose: { ...body(1, 0, 0, 2), look: -1 }, tool: t('staff', -70) }),
        B(240, { pose: body(-1, 0), tool: t('staff', 45), arms: 'raised' }),
        B(240, { pose: body(0, 0), tool: t('staff', 62), arms: 'raised' }),
        B(240, { pose: body(-1, 0), tool: t('staff', 45), arms: 'raised' }),
        B(240, { pose: body(0, 0), tool: t('staff', 62), arms: 'raised' }),
        ...stroll(facing, 9, 1600, t('staff', -70)),
      ];
    case 'hunting':
      return [
        // Crouch and watch, rise and draw (held), loose, follow the shot. The bow stays upright at the hand.
        B(1200, { pose: body(1, 1, 1), tool: t('bow', 0), arms: 'low' }),
        B(900, { pose: { ...body(1, 1), look: 1 }, tool: t('bow', 0), arms: 'low' }),
        B(300, { pose: body(0, 0), tool: t('bow', 10), arms: 'raised' }),
        B(700, { pose: body(-1, 0, 0, 1), tool: t('bow', 10), arms: 'raised' }),
        B(120, { pose: body(1, 0), tool: t('bow', 15), arms: 'struck' }),
        B(900, { pose: body(0, 0), tool: t('bow', 20) }),
      ];
    case 'scholar':
      return [
        B(1500, { pose: body(0, 0, 1), tool: t('book', 0), arms: 'carry' }),
        B(250, { pose: body(0, 0, 1), tool: t('book', 0), fx: 'page', arms: 'carry' }),
        B(1500, { pose: body(0, 0, 1, 2), tool: t('book', 0), arms: 'carry' }),
        B(1000, { pose: { ...body(0, 0), look: 1 }, tool: t('book', 0), arms: 'carry' }),
        ...stroll(facing, 7, 1800, t('book', 0)),
      ];
    case 'mystic':
      return [
        B(1000, { pose: body(0, 0, 1), tool: t('staff', -70) }),
        B(400, { pose: body(-1, 0, 0, 1), tool: t('staff', 50), fx: 'glow', arms: 'raised' }),
        B(500, { pose: body(-1, 0), tool: t('staff', 62), fx: 'glow', arms: 'raised' }),
        B(500, { pose: body(0, 0, 0, 1), tool: t('staff', 56), fx: 'glow', arms: 'raised' }),
        B(800, { pose: body(1, 1, 1), tool: t('staff', -70) }),
      ];
    case 'healing':
    case 'smelting':
    default: {
      // Grind in a bowl (healers) or work a hot piece (smelters): bent over it, then stand and breathe.
      const held: PropKind = job === 'smelting' ? 'ingot' : 'bowl';
      return [
        ...rep(5, [
          B(260, { pose: body(1, 1), held, arms: 'low' }),
          B(260, { pose: body(1, 1, 1), held, fx: job === 'smelting' ? 'sparks' : undefined, arms: 'low' }),
        ]),
        B(800, { pose: body(0, 0, 0, 2), arms: 'rest' }),
      ];
    }
  }
}

interface Loop { beats: Beat[]; ends: number[]; total: number }
const loops = new Map<string, Loop>();
function loopOf(job: string, facing: number, v: number): Loop {
  const key = `${job}|${facing}|${Math.floor(v * 4)}`;
  let l = loops.get(key);
  if (!l) {
    const beats = routineOf(job, facing, Math.floor(v * 4) / 4);
    const ends: number[] = [];
    let acc = 0;
    for (const b of beats) { acc += b.ms; ends.push(acc); }
    l = { beats, ends, total: acc };
    loops.set(key, l);
  }
  return l;
}

/** How long an effect keeps flying after its beat ends (ms): chips are still falling during the recovery. */
const FX_TRAIL = 320;

function play(l: Loop, time: number): Act {
  const at = ((time % l.total) + l.total) % l.total;
  let lo = 0;
  while (lo < l.ends.length - 1 && l.ends[lo]! <= at) lo++;
  const b = l.beats[lo]!;
  const start = l.ends[lo]! - b.ms;
  const act = typeof b.act === 'function' ? b.act((at - start) / b.ms) : b.act;
  if (act.fx) return { ...act, age: at - start };
  // The previous beat's effect still in the air.
  const prev = lo > 0 ? l.beats[lo - 1]! : null;
  if (prev && typeof prev.act !== 'function' && prev.act.fx && prev.act.fx !== 'glow' && at - start < FX_TRAIL) {
    return { ...act, fx: prev.act.fx, age: at - start + prev.ms };
  }
  return act;
}

/** Tools worked out in front of the body (the ones that would cross the belly from the near hand). */
const SWUNG = new Set<ToolKind>(['axe', 'pick', 'hoe', 'hammer', 'sickle', 'saw', 'rod', 'staff']);

/** What a working person looks like at time `now` (ms), facing `facing`. */
export function workActAt(job: string | null | undefined, id: number, facing: number, now: number): Act {
  const f = ((facing % 8) + 8) % 8;
  const v = hash(id, 7);
  const l = loopOf(job ?? 'default', f, v);
  const act = play(l, now + hash(id, 3) * l.total);
  const face = act.face ?? f;
  // Seen from behind, a book held in front is hidden by the reader's body.
  if (act.tool?.kind === 'book' && face >= 3 && face <= 5) return { ...act, tool: null };
  if (act.tool && SWUNG.has(act.tool.kind) && (face === 1 || face === 7)) return { ...act, tool: { ...act.tool, grip: 'lead' } };
  return act;
}

// Helpers kept for the jointed rig's poses (fights and rest below; rigMode.exact = false).
/** Hands drawn in toward the body's middle (pixels): seen from the front the shoulders are 18 pixels apart. */
const IN = -8;
/** Both hands together at (f, u), holding something between them. */
function both(f: number, u: number, apart = 3): { hMain: Reach; hOff: Reach } {
  return { hMain: hand(f, u, IN + apart), hOff: hand(f, u, IN + apart) };
}
/** A working stance: the other foot a step forward, the working foot a little back. */
const STANCE = { fOff: [3, 0, 0] as Reach, fMain: [-3, 0, 0] as Reach };

/** How long an idle moment lasts (ms). */
const IDLE_SLOT = 3200;
/** One breath (ms): out, in, held in, out again (held moments longer than the moves). */
const BREATH = 2400;

/**
 * An idle person: most of the time they just stand and breathe, but every few seconds they do one thing:
 * glance one way or the other (showing the head of the next facing round), shift their weight onto one leg,
 * scratch their head, fold their arms, put their hands on their hips, wipe their brow, stretch, tap a foot,
 * or wander a few steps and come back.
 */
export function idleActAt(id: number, facing: number, now: number): Act {
  const off = hash(id, 11) * IDLE_SLOT * 7;
  const time = now + off;
  const slot = Math.floor(time / IDLE_SLOT);
  const u = (time - slot * IDLE_SLOT) / IDLE_SLOT;
  const r = hash(id, slot);
  const bu = ((time + hash(id, 5) * BREATH) % BREATH) / BREATH;
  const breathe = bu > 0.35 && bu < 0.8 ? 1 : 0;
  const s = sideOf(facing) || 1;
  // Ease in and out of a fidget: the first and last tenth of the slot are the plain stance.
  const on = u > 0.12 && u < 0.88;
  const mid = u > 0.2 && u < 0.8;
  if (r < 0.3 || !on) return { pose: { breathe } };
  if (r < 0.4) return { pose: { breathe, look: 1 } };
  if (r < 0.5) return { pose: { breathe, look: -1 } };
  if (r < 0.58) {
    // Weight onto one leg, the other knee relaxed, hips dropped to the side.
    return { pose: { breathe, sway: mid ? 1 : 0, fMain: mid ? [1, 1, 0] : undefined, tMain: mid ? 15 : 0, bob: mid ? 1 : 0 } };
  }
  if (r < 0.64) {
    // Scratch the head.
    const k = Math.floor(u * 14) % 2;
    return { pose: { breathe, hMain: mid ? hand(2, 15 + k, 2) : hand(3, 4, 2), elbowOut: 1, nod: mid ? 1 : 0, look: mid ? 0 : s > 0 ? 0 : 0 } };
  }
  if (r < 0.7) {
    // Hands on the hips, elbows out.
    return { pose: { breathe, hMain: hand(1, -12, 5), hOff: hand(1, -12, 5), elbowOut: 1.5 } };
  }
  if (r < 0.76) {
    // Arms folded across the chest.
    return { pose: { breathe, hMain: hand(5, -7, -7), hOff: hand(4, -6, -7), elbowOut: 0.4 } };
  }
  if (r < 0.81) {
    // Wipe the brow.
    const sweep = mid ? Math.round((u - 0.2) * 10) - 3 : 0;
    return { pose: { breathe, hMain: hand(6, 13, sweep), nod: -1 } };
  }
  if (r < 0.86) {
    // Stretch: arms up, up on the toes, a deep breath.
    return mid
      ? { pose: { hMain: hand(1, 19, 2), hOff: hand(1, 19, 2), breathe: 1, bob: -1, tR: 25, tL: 25, nod: -1 } }
      : { pose: { hMain: hand(4, 2, 4), hOff: hand(4, 2, 4), breathe: 1 } };
  }
  if (r < 0.9) {
    // Tap a foot.
    const tap = mid && Math.floor(u * 12) % 2 === 0;
    return { pose: { breathe, tMain: tap ? -25 : 0, fMain: [1, tap ? 1 : 0, 0], nod: 1 } };
  }
  // A few steps out and back (a third to half a tile).
  const dir = hash(id, slot * 3 + 1) < 0.5 ? -1 : 1;
  const far = 6 + Math.floor(hash(id, slot * 5 + 2) * 6);
  const go = u < 0.42;
  const back = u > 0.58;
  const k = go ? u / 0.42 : back ? 1 - (u - 0.58) / 0.42 : 1;
  const x = Math.round(dir * far * Math.sin((k * Math.PI) / 2));
  const face = (dir > 0) === go ? 2 : 6;
  if (!go && !back) return { pose: { breathe, look: 1 }, face: dir > 0 ? 2 : 6, ox: x, oy: Math.round(x / 4) };
  const step = Math.floor((u * IDLE_SLOT) / 100) % WALK_STEPS;
  return { pose: walkPose(face, step), face, ox: x, oy: Math.round(x / 4) };
}

/** A soldier's blow in a fight: wind up (held), lunge, strike, recover. Their gear is drawn by render.ts. */
export function fightActAt(id: number, now: number, phase?: 'ready' | 'wind' | 'strike' | 'down'): Act {
  const poses: Pose[] = [
    { ...STANCE },
    { ...STANCE, lean: -1, bob: -1 },
    { ...STANCE, lean: -1, bob: -1, breathe: 1 },
    { ...STANCE, lean: 3, bob: 1, fOff: [5, 0, 0] },
    { ...STANCE, lean: 3, bob: 2, fOff: [5, 0, 0] },
    { ...STANCE, lean: 1 },
  ];
  // Blow by blow (the sim says where the swing is): raised and leaning back, coming down, on guard
  // (a light bounce on the feet), or knocked down.
  if (phase === 'wind') return { pose: poses[1]! };
  if (phase === 'strike') return { pose: poses[3]! };
  if (phase === 'down') return { pose: { ...STANCE, lean: 4, bob: 6, nod: 1 } };
  if (phase === 'ready') return { pose: Math.floor(now / 260 + id) % 2 ? poses[0]! : poses[5]! };
  const step = Math.floor(now / 130 + id * 2) % 6;
  return { pose: poses[step]! };
}

/** Someone resting: crouched, forearms on the knees, breathing slowly. */
export function restActAt(id: number, now: number): Act {
  const breathe = Math.floor(now / 1600 + id) % 2;
  return { pose: { bob: 10, lean: 3, fMain: [5, 0, 1], fOff: [4, 0, 1], ...both(8, -20), breathe, nod: 1 } };
}

export { STAND };
