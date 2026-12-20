// What people do with their bodies while they stand at work or wait around: each job is a loop of several
// stages (a fisher baits, winds back, casts, waits for a bite, strikes, reels the fish in, unhooks it, drops
// it in the basket and, when the basket is full, carries it off and comes back), and idle people breathe,
// look about, shift their weight, scratch, stretch and take a few steps. All on the real clock, cosmetic only
// (the sim decides where people are and what they do; this only decides how it looks).
// Poses are in the rig's body space (art pixels): hand(f, u) puts a hand f pixels forward and u pixels up from
// the shoulder; tools point at `angle` degrees (0 = straight ahead, 90 = straight up, -90 = straight down).
// Every swing follows the same template (see peopleAnim.ts): wind-up held at its peak, one fast frame, the
// hit held with chips or dust, then a recovery.
import { hand, type Pose, sideOf, STAND, walkPose, WALK_STEPS } from './peopleAnim';
import type { Reach } from './peopleRig';

export type ToolKind = 'axe' | 'pick' | 'hammer' | 'hoe' | 'sickle' | 'rod' | 'staff' | 'saw' | 'bow' | 'book' | 'none';
export type PropKind = 'basket' | 'fish' | 'ore' | 'stone' | 'log' | 'plank' | 'sheaf' | 'herb' | 'seed' | 'dough' | 'bowl' | 'ingot' | 'sack';
export type Fx = 'chips' | 'woodchips' | 'sparks' | 'dust' | 'splash' | 'glow' | 'steam' | 'page';

/** The tool and how it is held: `angle` in degrees from straight ahead (90 up, -90 down). */
export interface ToolPose {
  kind: ToolKind;
  angle: number;
  /** Fishing line: how far out the float is (0 = reeled in), how much it dips, and a fish on the hook. */
  rod?: { out: number; dip: number; fish: boolean };
}

/** One moment of a person's routine. */
export interface Act {
  pose: Pose;
  /** Facing: turned this many eighths from their usual facing, or set outright with `face`. */
  turn?: number;
  face?: number;
  tool?: ToolPose | null;
  /** Item held in the hands. */
  held?: PropKind;
  /** The basket (or pile) at their feet and how full it is (0-4), with what. */
  basket?: { fill: number; of: PropKind; kind?: 'basket' | 'pile' };
  fx?: Fx;
  /** The whole person moves this far from where the sim puts them (world pixels). */
  ox?: number;
  oy?: number;
}

type Beat = { ms: number; act: Act | ((u: number) => Act) };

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

/** Both hands on one handle: the working hand at (f, u), the other `spread` pixels further along it. */
function grip(f: number, u: number, angle: number, spread = 5): { hMain: Reach; hOff: Reach } {
  const a = (angle * Math.PI) / 180;
  return { hMain: hand(f, u, IN), hOff: hand(f + Math.cos(a) * spread, u + Math.sin(a) * spread, IN) };
}

/**
 * Hands drawn in toward the body's middle (pixels): both hands on one handle or one thing. Seen from the
 * front the shoulders are 18 pixels apart, so hands that meet are 9 in from each side.
 */
const IN = -8;
/** Both hands together at (f, u), holding something between them. */
function both(f: number, u: number, apart = 3): { hMain: Reach; hOff: Reach } {
  return { hMain: hand(f, u, IN + apart), hOff: hand(f, u, IN + apart) };
}

/** A working stance: the other foot a step forward, the working foot a little back. */
const STANCE = { fOff: [3, 0, 0] as Reach, fMain: [-3, 0, 0] as Reach };
/** Crouched low over work on the ground: hips down, one knee forward. */
const LOW = { bob: 8, lean: 3, fOff: [4, 0, 0] as Reach, fMain: [-4, 0, 0] as Reach, tMain: 25 };
/** Squatting a little (picking something up). */
const STOOP = { bob: 5, lean: 3, fOff: [2, 0, 0] as Reach, fMain: [-2, 0, 0] as Reach };

/** Carry something in both hands to one side and come back, walking: `dist` world pixels away. */
function haul(s: number, dist: number, ms: number, held: PropKind, tool: ToolPose | null): Beat[] {
  const goFace = s > 0 ? 6 : 2;
  const backFace = s > 0 ? 2 : 6;
  const carry = { ...both(6, -13) };
  const walk = (u: number, face: number, from: number, to: number, holding: boolean): Act => {
    const x = from + (to - from) * u;
    const step = Math.floor((Math.abs(x) / 12) * WALK_STEPS) % WALK_STEPS;
    const p = walkPose(face, step, holding);
    return { pose: holding ? { ...p, ...carry, lean: 0 } : p, face, ox: Math.round(x), oy: Math.round((x / dist) * 2), held: holding ? held : undefined, tool: holding ? null : tool };
  };
  const out = -s * dist;
  return [
    { ms: 380, act: { pose: { ...STOOP, ...carry }, face: goFace, held, tool: null } },
    { ms: 260, act: { pose: { ...carry, bob: -1, lean: -1 }, face: goFace, held, tool: null } },
    { ms: ms * 0.38, act: (u) => walk(u, goFace, 0, out, true) },
    { ms: 380, act: { pose: { ...STOOP, ...carry }, face: goFace, ox: out, oy: 2, held, tool: null } },
    { ms: 300, act: { pose: { bob: 1 }, face: goFace, ox: out, oy: 2, tool: null } },
    { ms: ms * 0.38, act: (u) => walk(u, backFace, out, 0, false) },
  ];
}

/** Repeat a list of beats n times. */
function rep(n: number, beats: Beat[]): Beat[] {
  const out: Beat[] = [];
  for (let i = 0; i < n; i++) out.push(...beats);
  return out;
}

/** Overhead swing into rock (pick): wind up over the shoulder (held), drive down, chips fly, pry it loose. */
function pickSwing(fill: number, of: PropKind): Beat[] {
  const b = { fill, of };
  return [
    { ms: 220, act: { pose: { ...STANCE, ...grip(6, -12, 20) }, tool: t('pick', 20), basket: b } },
    { ms: 160, act: { pose: { ...STANCE, ...grip(3, -2, 80), lean: -1 }, tool: t('pick', 80), basket: b } },
    { ms: 260, act: { pose: { ...STANCE, ...grip(-1, 5, 120), lean: -1, bob: -1, breathe: 1 }, tool: t('pick', 120), basket: b } },
    { ms: 60, act: { pose: { ...STANCE, ...grip(8, -2, 40), lean: 1 }, tool: t('pick', 40), basket: b } },
    { ms: 200, act: { pose: { ...STANCE, ...grip(10, -14, -40), lean: 3, bob: 2 }, tool: t('pick', -40), basket: b, fx: 'chips' } },
    { ms: 160, act: { pose: { ...STANCE, ...grip(9, -13, -25), lean: 2, bob: 1 }, tool: t('pick', -25), basket: b } },
    { ms: 160, act: { pose: { ...STANCE, ...grip(7, -12, 0), lean: 1 }, tool: t('pick', 0), basket: b } },
  ];
}

/** A chop into a trunk at waist height (axe): wind up over the shoulder (held), sweep in, chips, recoil. */
function axeSwing(fill: number): Beat[] {
  const b = { fill, of: 'log' as PropKind, kind: 'pile' as const };
  return [
    { ms: 200, act: { pose: { ...STANCE, ...grip(7, -12, 35) }, tool: t('axe', 35), basket: b } },
    { ms: 150, act: { pose: { ...STANCE, ...grip(3, -2, 100), lean: -1 }, tool: t('axe', 100), basket: b } },
    { ms: 240, act: { pose: { ...STANCE, ...grip(-3, 6, 140), lean: -1, bob: -1, breathe: 1 }, tool: t('axe', 140), basket: b } },
    { ms: 60, act: { pose: { ...STANCE, ...grip(8, 0, 50), lean: 1 }, tool: t('axe', 50), basket: b } },
    { ms: 200, act: { pose: { ...STANCE, ...grip(11, -9, 5), lean: 2, bob: 1 }, tool: t('axe', 5), basket: b, fx: 'woodchips' } },
    { ms: 140, act: { pose: { ...STANCE, ...grip(9, -8, 15), lean: 1 }, tool: t('axe', 15), basket: b } },
  ];
}

/** A hoe stroke: lift, chop into the soil at the feet, drag it back. */
function hoeStroke(back: number): Beat[] {
  return [
    { ms: 240, act: { pose: { ...STANCE, ...grip(5, -6, 55, 7), lean: 0 }, tool: t('hoe', 55), ox: back } },
    { ms: 160, act: { pose: { ...STANCE, ...grip(4, 0, 80, 7), lean: -1, bob: -1 }, tool: t('hoe', 80), ox: back } },
    { ms: 70, act: { pose: { ...STANCE, ...grip(9, -14, -40, 7), lean: 2, bob: 1 }, tool: t('hoe', -40), ox: back } },
    { ms: 200, act: { pose: { ...STANCE, ...grip(9, -18, -70, 7), lean: 3, bob: 3 }, tool: t('hoe', -70), ox: back, fx: 'dust' } },
    { ms: 280, act: { pose: { ...STANCE, ...grip(5, -18, -78, 7), lean: 2, bob: 2 }, tool: t('hoe', -78), ox: back } },
  ];
}

/** A hammer blow: `low` crouched at work on the ground (builders), otherwise standing at an anvil. */
function hammerBlow(low: boolean, fx: Fx): Beat[] {
  const body: Pose = low ? LOW : STANCE;
  const off = low ? hand(10, -18) : hand(10, -11);
  return [
    { ms: 170, act: { pose: { ...body, hMain: hand(3, low ? -4 : 2), hOff: off }, tool: t('hammer', low ? 80 : 100) } },
    { ms: 110, act: { pose: { ...body, hMain: hand(1, low ? 0 : 5), hOff: off, lean: (body.lean ?? 0) - 1 }, tool: t('hammer', 120) } },
    { ms: 60, act: { pose: { ...body, hMain: hand(8, low ? -12 : -6), hOff: off, lean: (body.lean ?? 0) + 1 }, tool: t('hammer', 10) } },
    { ms: 150, act: { pose: { ...body, hMain: hand(9, low ? -16 : -9), hOff: off, lean: (body.lean ?? 0) + 1, bob: (body.bob ?? 0) + 1 }, tool: t('hammer', -15), fx } },
  ];
}

/** The work loop for a job (`s` is the side the person faces on screen, `v` a steady per-person 0..1). */
function routineOf(job: string, s: number, v: number): Beat[] {
  switch (job) {
    case 'fishing': {
      const waits = 3 + Math.floor(v * 4);
      const beats: Beat[] = [];
      const rodAt = (f: number, u: number, angle: number, rod?: ToolPose['rod'], extra: Pose = {}): { pose: Pose; tool: ToolPose } =>
        ({ pose: { ...STANCE, hMain: hand(f, u, IN + 3), hOff: hand(f - 2, u - 3, IN + 3), ...extra }, tool: t('rod', angle, rod) });
      for (let fill = 0; fill < 3; fill++) {
        const b = { fill, of: 'fish' as PropKind };
        beats.push(
          // Bait the hook: bent over the line, both hands at it.
          { ms: 700, act: { pose: { ...STOOP, hMain: hand(7, -16, IN + 3), hOff: hand(9, -15, IN + 3), nod: 1 }, tool: t('rod', -20), basket: b } },
          // Wind back over the shoulder (held), flick forward, follow through as the line flies out.
          { ms: 180, act: { ...rodAt(4, -6, 70), basket: b } },
          { ms: 300, act: { ...rodAt(-2, 3, 125, undefined, { lean: -1, bob: -1, breathe: 1 }), basket: b } },
          { ms: 70, act: { ...rodAt(6, 0, 70, undefined, { lean: 1 }), basket: b } },
          { ms: 160, act: { ...rodAt(9, -6, 25, { out: 4, dip: 0, fish: false }, { lean: 2 }), basket: b } },
          { ms: 240, act: { ...rodAt(8, -8, 28, { out: 9, dip: 0, fish: false }, { lean: 1 }), basket: b, fx: 'splash' } },
        );
        // Wait for a bite: the float bobs, the fisher breathes, glances about, shifts the rod.
        for (let i = 0; i < waits; i++) {
          const look = hash(Math.floor(v * 1000), fill * 10 + i);
          const glance = look < 0.25 ? -1 : look > 0.75 ? 1 : 0;
          beats.push(
            { ms: 620, act: { ...rodAt(7, -9, 30, { out: 9, dip: 0, fish: false }), basket: b } },
            { ms: 700, act: { ...rodAt(7, -9, 30, { out: 9, dip: 1, fish: false }, { breathe: 1, look: glance }), basket: b } },
          );
        }
        beats.push(
          // A bite: the float jerks under, the rod tip twitches.
          { ms: 130, act: { ...rodAt(7, -9, 26, { out: 9, dip: 2, fish: false }), basket: b, fx: 'splash' } },
          { ms: 130, act: { ...rodAt(7, -9, 31, { out: 9, dip: 0, fish: false }), basket: b } },
          { ms: 130, act: { ...rodAt(7, -10, 24, { out: 9, dip: 3, fish: false }), basket: b, fx: 'splash' } },
          // Strike: yank the rod up, leaning back.
          { ms: 90, act: { ...rodAt(4, -2, 60, { out: 8, dip: 2, fish: true }, { lean: -2 }), basket: b, fx: 'splash' } },
          // Reel in: the other hand winds round, the rod bends with the fish fighting.
          ...[0, 1, 2, 3, 4, 5, 6, 7].map((k): Beat => {
            const wind: [number, number][] = [[1, 1], [2, -1], [1, -3], [-1, -1]];
            const [wx, wy] = wind[k % 4]!;
            return { ms: 150, act: { pose: { ...STANCE, hMain: hand(5, -3), hOff: hand(4 + wx, -8 + wy), lean: -1 - (k % 2) }, tool: t('rod', 55 + (k % 2) * 5, { out: 8 - k, dip: k % 2, fish: true }), basket: b } };
          }),
          // Land it: lift the fish out of the water, take it off the hook.
          { ms: 360, act: { ...rodAt(2, 2, 88, { out: 0, dip: 0, fish: true }, { lean: -1 }), basket: b } },
          { ms: 420, act: { pose: { hMain: hand(4, -6, IN + 3), hOff: hand(6, -8, IN + 3), nod: 1 }, tool: t('rod', 95), held: 'fish', basket: b } },
          // Turn to the basket, stoop and drop it in.
          { ms: 380, act: { pose: { ...STOOP, hMain: hand(3, -10, IN + 3), hOff: hand(8, -18, IN + 3) }, tool: t('rod', 95), held: 'fish', turn: -s * 2, basket: b } },
          { ms: 260, act: { pose: { ...STOOP, hMain: hand(3, -10, IN + 3), hOff: hand(8, -20, IN + 3) }, tool: t('rod', 95), turn: -s * 2, basket: { fill: fill + 1, of: 'fish' } } },
          { ms: 300, act: { pose: { bob: 1, hMain: hand(4, -8) }, tool: t('rod', 90), basket: { fill: fill + 1, of: 'fish' } } },
        );
      }
      // Basket full: lay the rod down, pick the basket up, carry it to the stores and come back.
      beats.push({ ms: 400, act: { pose: { ...STOOP, ...both(8, -20) }, turn: -s * 2, tool: null, basket: { fill: 3, of: 'fish' } } });
      beats.push(...haul(s, 16, 3600, 'basket', null));
      return beats;
    }
    case 'mining':
    case 'stone': {
      const of: PropKind = job === 'mining' ? 'ore' : 'stone';
      const beats: Beat[] = [];
      for (let fill = 0; fill < 3; fill++) {
        beats.push(...rep(3, pickSwing(fill, of)));
        beats.push(
          // Rest the pick, crouch for the loose chunk, turn and toss it in the basket.
          { ms: 300, act: { pose: { hMain: hand(6, -10) }, tool: t('pick', -60), basket: { fill, of } } },
          { ms: 420, act: { pose: { ...STOOP, hMain: hand(4, -12, IN + 3), hOff: hand(9, -22, IN + 3) }, tool: t('pick', -60), basket: { fill, of } } },
          { ms: 300, act: { pose: { hMain: hand(4, -10, IN + 3), hOff: hand(7, -10, IN + 3) }, tool: t('pick', -60), held: of, basket: { fill, of } } },
          { ms: 260, act: { pose: { ...STOOP, hMain: hand(4, -10, IN + 3), hOff: hand(8, -16, IN + 3) }, tool: t('pick', -60), held: of, turn: -s * 2, basket: { fill, of } } },
          { ms: 220, act: { pose: { bob: 1, hMain: hand(4, -10, IN + 3), hOff: hand(9, -12, IN + 3) }, tool: t('pick', -60), turn: -s * 2, basket: { fill: fill + 1, of }, fx: 'dust' } },
          // Straighten up, wipe the brow.
          { ms: 260, act: { pose: { hMain: hand(4, -10), hOff: hand(5, 12, -2), nod: -1 }, tool: t('pick', -60), basket: { fill: fill + 1, of } } },
          { ms: 320, act: { pose: { hMain: hand(4, -10), hOff: hand(5, 12, 3), nod: -1, breathe: 1 }, tool: t('pick', -60), basket: { fill: fill + 1, of } } },
        );
      }
      beats.push({ ms: 450, act: { pose: { ...STOOP, ...both(8, -20) }, tool: null, turn: -s * 2, basket: { fill: 3, of } } });
      beats.push(...haul(s, 14, 3400, 'basket', t('pick', 60)));
      return beats;
    }
    case 'wood': {
      const beats: Beat[] = [];
      for (let fill = 0; fill < 4; fill++) {
        const b = { fill, of: 'log' as PropKind, kind: 'pile' as const };
        beats.push(...rep(4, axeSwing(fill)));
        beats.push(
          // Catch the breath, leaning on the axe handle.
          { ms: 600, act: { pose: { ...grip(7, -8, -80, 3), lean: 1 }, tool: t('axe', -80), basket: b } },
          { ms: 700, act: { pose: { ...grip(7, -8, -80, 3), lean: 1, breathe: 1, look: -s }, tool: t('axe', -80), basket: b } },
          // Lift the cut log, turn, stack it on the pile.
          { ms: 420, act: { pose: { ...STOOP, ...both(6, -20) }, tool: null, basket: b } },
          { ms: 300, act: { pose: { ...both(5, -10), lean: -1 }, tool: null, held: 'log', basket: b } },
          { ms: 320, act: { pose: { ...both(5, -10), lean: -1 }, tool: null, held: 'log', turn: -s * 2, basket: b } },
          { ms: 380, act: { pose: { ...STOOP, ...both(7, -17) }, tool: null, turn: -s * 2, basket: { fill: fill + 1, of: 'log', kind: 'pile' }, fx: 'dust' } },
        );
      }
      return beats;
    }
    case 'food': {
      const beats: Beat[] = [];
      // Hoe a row, stepping back a little each stroke, then crouch and sow, then rub the back.
      for (let i = 0; i < 4; i++) beats.push(...hoeStroke(-s * i));
      for (let i = 0; i < 3; i++) {
        beats.push(
          { ms: 330, act: { pose: { ...LOW, hMain: hand(4, -12, IN + 3), hOff: hand(8, -20, IN + 3) }, tool: null, held: 'seed', ox: -s * 3 } },
          { ms: 260, act: { pose: { ...LOW, hMain: hand(4, -12, IN + 3), hOff: hand(10, -24, IN + 3) }, tool: null, ox: -s * 3, fx: 'dust' } },
        );
      }
      beats.push(
        { ms: 400, act: { pose: { ...grip(7, -8, -80, 4) }, tool: t('hoe', -80), ox: -s * 3 } },
        { ms: 900, act: { pose: { hMain: hand(7, -8), hOff: hand(-4, -14, 2), lean: -2, nod: -1, breathe: 1 }, tool: t('hoe', -80), ox: -s * 3 } },
        { ms: 450, act: (u) => ({ pose: walkPose(s > 0 ? 2 : 6, Math.floor(u * 4) * 2), tool: t('hoe', 60), ox: Math.round(-s * 3 * (1 - u)) }) },
      );
      return beats;
    }
    case 'herbs': {
      const beats: Beat[] = [];
      for (let fill = 0; fill < 3; fill++) {
        const b = { fill, of: 'herb' as PropKind };
        beats.push(
          // Crouch, gather a handful of stems, cut them with quick strokes, lay them in the basket.
          { ms: 400, act: { pose: { ...LOW, hMain: hand(6, -14, IN + 3), hOff: hand(9, -22, IN + 3) }, tool: t('sickle', 20), basket: b } },
          ...rep(3, [
            { ms: 200, act: { pose: { ...LOW, hMain: hand(5, -14, IN + 3), hOff: hand(9, -22, IN + 3) }, tool: t('sickle', 30), basket: b } },
            { ms: 70, act: { pose: { ...LOW, hMain: hand(9, -20, IN + 3), hOff: hand(9, -22, IN + 3) }, tool: t('sickle', -30), basket: b } },
            { ms: 160, act: { pose: { ...LOW, hMain: hand(10, -22, IN + 3), hOff: hand(9, -21, IN + 3), lean: 4 }, tool: t('sickle', -50), basket: b, fx: 'dust' } },
          ] as Beat[]),
          { ms: 380, act: { pose: { ...LOW, hMain: hand(6, -14, IN + 3), hOff: hand(7, -16, IN + 3) }, tool: t('sickle', 20), held: 'herb', basket: b } },
          { ms: 360, act: { pose: { ...LOW, hMain: hand(6, -14, IN + 3), hOff: hand(8, -20, IN + 3) }, tool: t('sickle', 20), held: 'herb', turn: -s * 2, basket: b } },
          { ms: 260, act: { pose: { ...LOW, hMain: hand(6, -14, IN + 3), hOff: hand(9, -22, IN + 3) }, tool: t('sickle', 20), turn: -s * 2, basket: { fill: fill + 1, of: 'herb' } } },
          // Up, look round for the next patch.
          { ms: 500, act: { pose: { hMain: hand(5, -12), look: 1 }, tool: t('sickle', -40), basket: { fill: fill + 1, of: 'herb' } } },
          { ms: 500, act: { pose: { hMain: hand(5, -12), look: -1, breathe: 1 }, tool: t('sickle', -40), basket: { fill: fill + 1, of: 'herb' } } },
        );
      }
      beats.push(...haul(s, 12, 3000, 'basket', null));
      return beats;
    }
    case 'build':
      return [
        ...rep(5, hammerBlow(true, 'dust')),
        { ms: 400, act: { pose: { hMain: hand(5, -12) }, tool: t('hammer', -60) } },
        // Fetch a plank, carry it in, lay it down.
        { ms: 380, act: { pose: { ...STOOP, ...both(7, -18) }, tool: null, turn: -s * 2 } },
        { ms: 500, act: { pose: { ...both(5, -10), lean: -1 }, tool: null, held: 'plank', turn: -s * 2 } },
        { ms: 500, act: { pose: { ...both(5, -10), lean: -1 }, tool: null, held: 'plank' } },
        { ms: 420, act: { pose: { ...LOW, ...both(8, -18) }, tool: null, held: 'plank', fx: 'dust' } },
        ...rep(3, hammerBlow(true, 'dust')),
        { ms: 700, act: { pose: { hMain: hand(5, -12), hOff: hand(5, 12, -2), nod: -1, breathe: 1 }, tool: t('hammer', -60) } },
      ];
    case 'smithing':
    case 'smith':
    case 'smithy':
      return [
        ...rep(4, hammerBlow(false, 'sparks')),
        // Hold the hot piece up to look at it, quench it, back to the anvil.
        { ms: 600, act: { pose: { hMain: hand(4, -10, IN + 3), hOff: hand(7, 2, IN + 3), nod: -1 }, tool: t('hammer', -60), held: 'ingot' } },
        { ms: 700, act: { pose: { ...STOOP, hMain: hand(4, -12, IN + 3), hOff: hand(8, -16, IN + 3) }, tool: t('hammer', -60), held: 'ingot', turn: -s * 2, fx: 'steam' } },
        { ms: 400, act: { pose: { hMain: hand(4, -10, IN + 3), hOff: hand(8, -10, IN + 3) }, tool: t('hammer', -60), held: 'ingot' } },
      ];
    case 'sawing':
      return rep(5, [
        { ms: 240, act: { pose: { ...STANCE, hMain: hand(4, -11, IN + 3), hOff: hand(12, -14, IN + 3), lean: 0 }, tool: t('saw', -15) } },
        { ms: 240, act: { pose: { ...STANCE, hMain: hand(10, -13, IN + 3), hOff: hand(12, -14, IN + 3), lean: 2 }, tool: t('saw', -15), fx: 'woodchips' } },
      ] as Beat[]).concat([
        { ms: 400, act: { pose: { ...STOOP, ...both(7, -18) }, tool: null } },
        { ms: 500, act: { pose: { ...both(5, -10), lean: -1 }, tool: null, held: 'plank', turn: -s * 2 } },
        { ms: 300, act: { pose: { ...STOOP, ...both(7, -17) }, tool: null, turn: -s * 2 } },
      ]);
    case 'milling':
    case 'baking':
      return [
        // Knead: push the dough forward with the heels of the hands, pull it back, fold it.
        ...rep(5, [
          { ms: 300, act: { pose: { ...both(7, -13), lean: 1 }, tool: null, held: 'dough' } },
          { ms: 220, act: { pose: { ...both(10, -15), lean: 3, bob: 1 }, tool: null, held: 'dough' } },
        ] as Beat[]),
        { ms: 500, act: { pose: { hMain: hand(3, -10), hOff: hand(5, 12, -2), nod: -1, breathe: 1 }, tool: null } },
        ...haul(s, 10, 2600, 'sack', null),
      ];
    case 'herding':
      return [
        // Lean on the staff, look over the herd, raise the staff and call them on.
        { ms: 1400, act: { pose: { hMain: hand(8, -8, IN + 3), hOff: hand(8, -6, IN + 3), lean: 1 }, tool: t('staff', -90) } },
        { ms: 1100, act: { pose: { hMain: hand(8, -8, IN + 3), hOff: hand(8, -6, IN + 3), lean: 1, look: 1, breathe: 1 }, tool: t('staff', -90) } },
        { ms: 1100, act: { pose: { hMain: hand(8, -8, IN + 3), hOff: hand(8, -6, IN + 3), lean: 1, look: -1 }, tool: t('staff', -90) } },
        { ms: 260, act: { pose: { hMain: hand(5, 6), nod: -1 }, tool: t('staff', 80) } },
        { ms: 260, act: { pose: { hMain: hand(6, 8), nod: -1 }, tool: t('staff', 60) } },
        { ms: 260, act: { pose: { hMain: hand(4, 8), nod: -1 }, tool: t('staff', 100) } },
        { ms: 260, act: { pose: { hMain: hand(6, 8), nod: -1 }, tool: t('staff', 60) } },
        { ms: 1600, act: (u) => ({ pose: { ...walkPose(s > 0 ? 2 : 6, Math.floor(u * 16) % WALK_STEPS, true), hMain: hand(8, -6) }, face: u < 0.5 ? (s > 0 ? 2 : 6) : s > 0 ? 6 : 2, tool: t('staff', -85), ox: Math.round(s * 8 * Math.sin(u * Math.PI)) }) },
      ];
    case 'hunting':
      return [
        // Crouch and watch, rise and draw (held), loose, follow the shot.
        { ms: 1200, act: { pose: { ...LOW, hMain: hand(6, -14, IN + 3), hOff: hand(8, -16, IN + 3) }, tool: t('bow', -60) } },
        { ms: 900, act: { pose: { ...LOW, hMain: hand(6, -14, IN + 3), hOff: hand(8, -16, IN + 3), look: 1 }, tool: t('bow', -60) } },
        { ms: 300, act: { pose: { ...STANCE, hMain: hand(12, -4, IN + 3), hOff: hand(10, -4, IN + 3) }, tool: t('bow', 0) } },
        { ms: 260, act: { pose: { ...STANCE, hMain: hand(15, -3, IN + 3), hOff: hand(5, -3, IN + 3), lean: -1 }, tool: t('bow', 0) } },
        { ms: 700, act: { pose: { ...STANCE, hMain: hand(16, -3), hOff: hand(0, -3), lean: -1, breathe: 1 }, tool: t('bow', 0) } },
        { ms: 120, act: { pose: { ...STANCE, hMain: hand(16, -3), hOff: hand(-3, -1), lean: -1 }, tool: t('bow', 0) } },
        { ms: 900, act: { pose: { hMain: hand(8, -8, IN + 3), hOff: hand(2, -16, IN + 3) }, tool: t('bow', -60) } },
      ];
    case 'scholar':
      return [
        { ms: 1500, act: { pose: { ...both(7, -10), nod: 1 }, tool: t('book', 0) } },
        { ms: 250, act: { pose: { hMain: hand(7, -10, IN + 3), hOff: hand(10, -8, IN + 3), nod: 1 }, tool: t('book', 0), fx: 'page' } },
        { ms: 1500, act: { pose: { ...both(7, -10), nod: 1, breathe: 1 }, tool: t('book', 0) } },
        { ms: 1000, act: { pose: { hMain: hand(6, -12), hOff: hand(3, 12, -2), look: 1 }, tool: t('book', 0) } },
        { ms: 1800, act: (u) => ({ pose: { ...walkPose(s > 0 ? 2 : 6, Math.floor(u * 16) % WALK_STEPS, true), ...both(7, -10), nod: 1 }, face: u < 0.5 ? (s > 0 ? 2 : 6) : s > 0 ? 6 : 2, tool: t('book', 0), ox: Math.round(s * 7 * Math.sin(u * Math.PI)) }) },
      ];
    case 'mystic':
      return [
        { ms: 1000, act: { pose: { hMain: hand(7, -8, IN + 3), hOff: hand(3, -18, IN + 3), nod: 1 }, tool: t('staff', -90) } },
        { ms: 400, act: { pose: { hMain: hand(5, 4, IN + 3), hOff: hand(10, -4, IN + 3), nod: -1, breathe: 1 }, tool: t('staff', 90), fx: 'glow' } },
        { ms: 500, act: { pose: { hMain: hand(5, 8, IN + 3), hOff: hand(13, 0, IN + 3), nod: -1, breathe: 1, bob: -1 }, tool: t('staff', 90), fx: 'glow' } },
        { ms: 500, act: { pose: { hMain: hand(5, 8, IN + 3), hOff: hand(12, 4, IN + 3), nod: -1, breathe: 1, bob: -1 }, tool: t('staff', 90), fx: 'glow' } },
        { ms: 800, act: { pose: { hMain: hand(7, -8, IN + 3), hOff: hand(3, -18, IN + 3), lean: 1 }, tool: t('staff', -90) } },
      ];
    case 'healing':
    case 'smelting':
    default: {
      // Grind in a bowl (healers) or work a hot piece (smelters): crouch at it, then stand and stretch.
      const held: PropKind = job === 'smelting' ? 'ingot' : 'bowl';
      return [
        ...rep(4, [
          { ms: 260, act: { pose: { ...LOW, hMain: hand(7, -18, IN + 3), hOff: hand(9, -20, IN + 3) }, tool: null, held } },
          { ms: 260, act: { pose: { ...LOW, hMain: hand(10, -19, IN + 3), hOff: hand(9, -20, IN + 3) }, tool: null, held, fx: job === 'smelting' ? 'sparks' : undefined } },
        ] as Beat[]),
        { ms: 800, act: { pose: { ...both(1, 18), bob: -1, breathe: 1, nod: -1, tMain: 20, tOff: 20 }, tool: null } },
      ];
    }
  }
}

interface Loop { beats: Beat[]; ends: number[]; total: number }
const loops = new Map<string, Loop>();
function loopOf(job: string, s: number, v: number): Loop {
  const key = `${job}|${s}|${Math.floor(v * 4)}`;
  let l = loops.get(key);
  if (!l) {
    const beats = routineOf(job, s, Math.floor(v * 4) / 4);
    const ends: number[] = [];
    let acc = 0;
    for (const b of beats) { acc += b.ms; ends.push(acc); }
    l = { beats, ends, total: acc };
    loops.set(key, l);
  }
  return l;
}

function play(l: Loop, time: number): Act {
  const at = ((time % l.total) + l.total) % l.total;
  let lo = 0;
  while (lo < l.ends.length - 1 && l.ends[lo]! <= at) lo++;
  const b = l.beats[lo]!;
  const start = l.ends[lo]! - b.ms;
  return typeof b.act === 'function' ? b.act((at - start) / b.ms) : b.act;
}

/** What a working person looks like at time `now` (ms), facing `facing`. */
export function workActAt(job: string | null | undefined, id: number, facing: number, now: number): Act {
  const s = sideOf(facing) || 1;
  const v = hash(id, 7);
  const l = loopOf(job ?? 'default', s, v);
  return play(l, now + hash(id, 3) * l.total);
}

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
