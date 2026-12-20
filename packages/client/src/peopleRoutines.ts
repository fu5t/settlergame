// What people do with their bodies while they stand at work or wait around: each job is a loop of several
// stages (a fisher baits, casts, waits for a bite, strikes, reels the fish in, drops it in the basket and,
// when the basket is full, carries it off and comes back), and idle people breathe, look about, shift their
// weight, stretch and take a few steps. All on the real clock, cosmetic only (the sim decides where people
// are and what they do; this only decides how it looks). Pure functions: (job, id, time) -> what to draw.
import { P, type Pose, sideOf, STAND, walkPose, WALK_STEPS } from './peopleAnim';

export type ToolKind = 'axe' | 'pick' | 'hammer' | 'hoe' | 'sickle' | 'rod' | 'staff' | 'saw' | 'bow' | 'book' | 'none';
export type PropKind = 'basket' | 'fish' | 'ore' | 'stone' | 'log' | 'plank' | 'sheaf' | 'herb' | 'seed' | 'dough' | 'bowl' | 'ingot' | 'sack';
export type Fx = 'chips' | 'woodchips' | 'sparks' | 'dust' | 'splash' | 'glow' | 'steam' | 'page';

/** The tool and how it is held: angle in degrees from straight out toward the facing side (positive = down). */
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
  /** The whole person moves this far from where the sim puts them (screen pixels). */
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
    case 'smithing': return 'hammer';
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
 * Carry the basket (or an armful) off to one side and come back, walking: `dist` screen pixels away from the
 * work spot. `face` faces the way of the trip, `back` the way home.
 */
function haul(s: number, dist: number, ms: number, held: PropKind, tool: ToolPose | null): Beat[] {
  const goFace = s > 0 ? 6 : 2;
  const backFace = s > 0 ? 2 : 6;
  const walk = (u: number, face: number, from: number, to: number): Act => {
    const x = from + (to - from) * u;
    const step = Math.floor((Math.abs(x) / 14) * WALK_STEPS) % WALK_STEPS;
    return { pose: walkPose(face, step), face, ox: Math.round(x), oy: Math.round((x / dist) * 2), held, tool };
  };
  const out = -s * dist;
  return [
    { ms: ms * 0.42, act: (u) => walk(u, goFace, 0, out) },
    { ms: ms * 0.08, act: { pose: P(3, 2), face: goFace, ox: out, oy: 2, tool } },
    { ms: ms * 0.08, act: { pose: STAND, face: goFace, ox: out, oy: 2, tool } },
    { ms: ms * 0.42, act: (u) => walk(u, backFace, out, 0) },
  ];
}

/** Repeat a list of beats n times. */
function rep(n: number, beats: Beat[]): Beat[] {
  const out: Beat[] = [];
  for (let i = 0; i < n; i++) out.push(...beats);
  return out;
}

/** Overhead swing into the ground or rock (pick): wind up high, drive down, chips fly. */
function pickSwing(fill: number, of: PropKind): Beat[] {
  const b = { fill, of };
  return [
    { ms: 220, act: { pose: P(0, 0, -1, 0, 1, 0), tool: t('pick', -40), basket: b } },
    { ms: 170, act: { pose: P(-1, -1, -1, 0, 1, 0), tool: t('pick', -115), basket: b } },
    { ms: 130, act: { pose: P(-1, -1, -1, 0, 1, 0), tool: t('pick', -155), basket: b } },
    { ms: 80, act: { pose: P(1, 2, -1, 0, 1, 0), tool: t('pick', 35), basket: b } },
    { ms: 200, act: { pose: P(2, 2, -1, 0, 1, 0), tool: t('pick', 60), basket: b, fx: 'chips' } },
    { ms: 200, act: { pose: P(1, 1, -1, 0, 1, 0), tool: t('pick', 20), basket: b } },
  ];
}

/** Side chop into a trunk at waist height (axe): swing far back, sweep level, wood chips. */
function axeSwing(fill: number): Beat[] {
  const b = { fill, of: 'log' as PropKind, kind: 'pile' as const };
  return [
    { ms: 200, act: { pose: P(0, 0, -1, 0, 1, 0), tool: t('axe', -30), basket: b } },
    { ms: 200, act: { pose: P(-1, -2, -1, 0, 1, 0), tool: t('axe', -170), basket: b } },
    { ms: 90, act: { pose: P(0, 1, -1, 0, 1, 0), tool: t('axe', -80), basket: b } },
    { ms: 230, act: { pose: P(0, 2, -1, 0, 1, 0), tool: t('axe', 5), basket: b, fx: 'woodchips' } },
    { ms: 180, act: { pose: P(0, 1, -1, 0, 1, 0), tool: t('axe', -10), basket: b } },
  ];
}

/** Low hoe stroke: lift to the knee, chop into the soil, drag it back toward the feet. */
function hoeStroke(back: number): Beat[] {
  return [
    { ms: 260, act: { pose: P(0, 0, -1, 0, 1, 0), tool: t('hoe', -35), ox: back } },
    { ms: 130, act: { pose: P(1, 2, -1, 0, 1, 0), tool: t('hoe', 45), ox: back, fx: 'dust' } },
    { ms: 300, act: { pose: P(1, 1, -1, 0, 1, 0), tool: t('hoe', 25), ox: back } },
  ];
}

/** A hammer blow: `low` kneeling at work on the ground (builders), otherwise standing at an anvil. */
function hammerBlow(low: boolean, fx: Fx): Beat[] {
  const base = low ? 3 : 0;
  const lean = low ? 2 : 1;
  return [
    { ms: 160, act: { pose: P(base, lean - 1, -1, 0, 1, 0), tool: t('hammer', low ? -60 : -100) } },
    { ms: 70, act: { pose: P(base, lean, -1, 0, 1, 0), tool: t('hammer', low ? 10 : -20) } },
    { ms: 150, act: { pose: P(base + 1, lean, -1, 0, 1, 0), tool: t('hammer', low ? 30 : 15), fx } },
  ];
}

/** The work loop for a job (`s` is the side the person faces on screen, `v` a steady per-person 0..1). */
function routineOf(job: string, s: number, v: number): Beat[] {
  switch (job) {
    case 'fishing': {
      const waits = 3 + Math.floor(v * 4);
      const beats: Beat[] = [];
      for (let fill = 0; fill < 3; fill++) {
        const b = { fill, of: 'fish' as PropKind };
        beats.push(
          // Bait the hook.
          { ms: 700, act: { pose: P(2, 2, 0, 0, 0, 0, 0, 1), tool: t('rod', 20), basket: b } },
          // Wind back over the shoulder and cast.
          { ms: 280, act: { pose: P(-1, -1, -1, 0, 1, 0), tool: t('rod', -125), basket: b } },
          { ms: 110, act: { pose: P(0, 1, -1, 0, 1, 0), tool: t('rod', -70), basket: b } },
          { ms: 160, act: { pose: P(0, 2, -1, 0, 1, 0), tool: t('rod', -35, { out: 4, dip: 0, fish: false }), basket: b } },
          { ms: 220, act: { pose: P(0, 1, -1, 0, 1, 0), tool: t('rod', -35, { out: 9, dip: 0, fish: false }), basket: b, fx: 'splash' } },
        );
        // Wait for a bite: the float bobs, the fisher shifts, breathes, glances about.
        for (let i = 0; i < waits; i++) {
          const look = hash(Math.floor(v * 1000), fill * 10 + i);
          beats.push(
            { ms: 520, act: { pose: P(0, 0, 0, 0, 0, 0, 0, 0), tool: t('rod', -38, { out: 9, dip: 0, fish: false }), basket: b, turn: look < 0.2 ? -1 : 0 } },
            { ms: 520, act: { pose: P(0, 0, 0, 0, 0, 0, look > 0.6 ? 1 : 0, 1), tool: t('rod', -38, { out: 9, dip: 1, fish: false }), basket: b } },
          );
        }
        beats.push(
          // A bite: the float jerks under.
          { ms: 140, act: { pose: STAND, tool: t('rod', -38, { out: 9, dip: 2, fish: false }), basket: b, fx: 'splash' } },
          { ms: 140, act: { pose: STAND, tool: t('rod', -36, { out: 9, dip: 0, fish: false }), basket: b } },
          { ms: 140, act: { pose: STAND, tool: t('rod', -38, { out: 9, dip: 3, fish: false }), basket: b, fx: 'splash' } },
          // Strike and reel in, leaning back, the fish fighting on the line.
          { ms: 220, act: { pose: P(-1, -2, -1, 0, 1, 0), tool: t('rod', -95, { out: 8, dip: 1, fish: true }), basket: b, fx: 'splash' } },
          { ms: 260, act: { pose: P(0, -1, -1, 0, 1, 0), tool: t('rod', -80, { out: 6, dip: 0, fish: true }), basket: b } },
          { ms: 260, act: { pose: P(-1, -2, -1, 0, 1, 0), tool: t('rod', -90, { out: 4, dip: 1, fish: true }), basket: b } },
          { ms: 260, act: { pose: P(0, -1, -1, 0, 1, 0), tool: t('rod', -100, { out: 2, dip: 0, fish: true }), basket: b } },
          // Land it, take it off the hook, into the basket.
          { ms: 380, act: { pose: P(-1, -1, 0, 0, 0, 0), tool: t('rod', -115, { out: 0, dip: 0, fish: true }), basket: b } },
          { ms: 360, act: { pose: STAND, tool: t('rod', -60), held: 'fish', basket: b } },
          { ms: 420, act: { pose: P(3, 2, -1, 0, 1, 0), tool: t('rod', -60), held: 'fish', turn: -s, basket: b } },
          { ms: 300, act: { pose: P(1, 0), tool: t('rod', -60), turn: -s, basket: { fill: fill + 1, of: 'fish' } } },
        );
      }
      // Basket full: pick it up, carry it to the shore stores and come back for the next lot.
      beats.push({ ms: 400, act: { pose: P(3, 2), turn: -s, tool: null, basket: { fill: 3, of: 'fish' } } });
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
          // Crouch for the loose chunk, toss it in the basket, straighten the back and wipe the brow.
          { ms: 450, act: { pose: P(3, 2, -1, 0, 1, 0), tool: t('pick', 70), basket: { fill, of } } },
          { ms: 300, act: { pose: P(1, 0), tool: t('pick', 70), held: of, basket: { fill, of } } },
          { ms: 260, act: { pose: P(2, 1), tool: t('pick', 70), held: of, turn: -s, basket: { fill, of } } },
          { ms: 220, act: { pose: P(1, 0), tool: t('pick', 70), turn: -s, basket: { fill: fill + 1, of }, fx: 'dust' } },
          { ms: 700, act: { pose: P(-1, -1, 0, 0, 0, 0, 0, -1), tool: t('pick', 85), basket: { fill: fill + 1, of } } },
        );
      }
      beats.push({ ms: 450, act: { pose: P(3, 1), tool: t('pick', 80), turn: -s, basket: { fill: 3, of } } });
      beats.push(...haul(s, 14, 3400, 'basket', t('pick', -70)));
      return beats;
    }
    case 'wood': {
      const beats: Beat[] = [];
      for (let fill = 0; fill < 4; fill++) {
        beats.push(...rep(4, axeSwing(fill)));
        beats.push(
          // Catch the breath, leaning on the axe.
          { ms: 500, act: { pose: P(1, 1), tool: t('axe', 80), basket: { fill, of: 'log', kind: 'pile' } } },
          { ms: 500, act: { pose: P(0, 1, 0, 0, 0, 0, 0, 1), tool: t('axe', 80), basket: { fill, of: 'log', kind: 'pile' } } },
          // Lift the cut log and stack it on the pile.
          { ms: 420, act: { pose: P(3, 2, -1, 0, 1, 0), tool: null, held: 'log', basket: { fill, of: 'log', kind: 'pile' } } },
          { ms: 300, act: { pose: P(0, -1), tool: null, held: 'log', turn: -s * 2, basket: { fill, of: 'log', kind: 'pile' } } },
          { ms: 380, act: { pose: P(2, 2), tool: null, turn: -s * 2, basket: { fill: fill + 1, of: 'log', kind: 'pile' }, fx: 'dust' } },
        );
      }
      return beats;
    }
    case 'food': {
      const beats: Beat[] = [];
      // Hoe a row, stepping back a pixel at a time, then kneel and sow, then rub the back.
      for (let i = 0; i < 4; i++) beats.push(...hoeStroke(-s * i));
      for (let i = 0; i < 3; i++) {
        beats.push(
          { ms: 330, act: { pose: P(4, 2, -1, 0, 1, 0), tool: null, held: 'seed', ox: -s * 3 } },
          { ms: 260, act: { pose: P(4, 3, -1, 0, 1, 0), tool: null, ox: -s * 3, fx: 'dust' } },
        );
      }
      beats.push(
        { ms: 400, act: { pose: P(1, 0), tool: t('hoe', 70), ox: -s * 3 } },
        { ms: 900, act: { pose: P(-1, -2, 0, 0, 0, 0, 0, -1), tool: t('hoe', 80), ox: -s * 3 } },
        { ms: 450, act: (u) => ({ pose: walkPose(s > 0 ? 2 : 6, Math.floor(u * 4) * 2), tool: t('hoe', -70), ox: Math.round(-s * 3 * (1 - u)) }) },
      );
      return beats;
    }
    case 'herbs': {
      const beats: Beat[] = [];
      for (let fill = 0; fill < 3; fill++) {
        const b = { fill, of: 'herb' as PropKind };
        beats.push(
          // Kneel, cut a few stems with small strokes, gather them, lay them in the basket.
          { ms: 400, act: { pose: P(4, 2, -1, 0, 1, 0), tool: t('sickle', 20), basket: b } },
          ...rep(3, [
            { ms: 200, act: { pose: P(4, 2, -1, 0, 1, 0), tool: t('sickle', -10), basket: b } },
            { ms: 160, act: { pose: P(4, 3, -1, 0, 1, 0), tool: t('sickle', 40), basket: b, fx: 'dust' } },
          ]),
          { ms: 400, act: { pose: P(4, 2, -1, 0, 1, 0), tool: null, held: 'herb', basket: b } },
          { ms: 360, act: { pose: P(4, 1, -1, 0, 1, 0), tool: null, held: 'herb', turn: -s, basket: b } },
          { ms: 260, act: { pose: P(4, 1, -1, 0, 1, 0), tool: null, turn: -s, basket: { fill: fill + 1, of: 'herb' } } },
          // Up, look around for the next patch.
          { ms: 500, act: { pose: STAND, tool: t('sickle', 60), turn: 1, basket: { fill: fill + 1, of: 'herb' } } },
          { ms: 500, act: { pose: STAND, tool: t('sickle', 60), turn: -1, basket: { fill: fill + 1, of: 'herb' } } },
        );
      }
      beats.push(...haul(s, 12, 3000, 'basket', null));
      return beats;
    }
    case 'build':
      return [
        ...rep(5, hammerBlow(true, 'dust')),
        { ms: 400, act: { pose: P(0, 0), tool: t('hammer', 70) } },
        // Fetch a plank, carry it in, lay it down.
        { ms: 380, act: { pose: P(3, 2), tool: null, turn: -s * 2 } },
        { ms: 500, act: { pose: P(0, -1), tool: null, held: 'plank', turn: -s * 2 } },
        { ms: 500, act: { pose: P(0, 0), tool: null, held: 'plank' } },
        { ms: 420, act: { pose: P(3, 2), tool: null, held: 'plank', fx: 'dust' } },
        ...rep(3, hammerBlow(true, 'dust')),
        { ms: 700, act: { pose: P(-1, -1, 0, 0, 0, 0, 0, -1), tool: t('hammer', 70) } },
      ];
    case 'smithing':
    case 'smith':
    case 'smithy':
      return [
        ...rep(4, hammerBlow(false, 'sparks')),
        // Hold the hot piece up to look at it, quench it, back to the anvil.
        { ms: 600, act: { pose: P(-1, -1, 0, 0, 0, 0, 0, -1), tool: t('hammer', 60), held: 'ingot' } },
        { ms: 700, act: { pose: P(2, 2), tool: t('hammer', 60), held: 'ingot', turn: -s * 2, fx: 'steam' } },
        { ms: 400, act: { pose: P(0, 0), tool: t('hammer', 60), held: 'ingot' } },
      ];
    case 'sawing':
      return rep(4, [
        { ms: 260, act: { pose: P(1, 2, -1, 0, 1, 0), tool: t('saw', 30) } },
        { ms: 260, act: { pose: P(1, 0, -1, 0, 1, 0), tool: t('saw', 30), fx: 'woodchips' } },
      ]).concat([
        { ms: 400, act: { pose: P(3, 2), tool: null, held: 'plank' } },
        { ms: 500, act: { pose: P(0, 0), tool: null, held: 'plank', turn: -s * 2 } },
        { ms: 300, act: { pose: P(2, 1), tool: null, turn: -s * 2 } },
      ]);
    case 'milling':
    case 'baking':
      return [
        // Knead or work the grain: rock over the table, then carry a sack (or tray) across.
        ...rep(5, [
          { ms: 300, act: { pose: P(2, 2), tool: null, held: 'dough' } },
          { ms: 300, act: { pose: P(1, 1), tool: null, held: 'dough' } },
        ]),
        { ms: 500, act: { pose: P(0, -1, 0, 0, 0, 0, 0, -1), tool: null } },
        ...haul(s, 10, 2600, 'sack', null),
      ];
    case 'herding':
      return [
        // Lean on the staff, look over the herd, raise the staff and call them on.
        { ms: 1400, act: { pose: P(1, 1), tool: t('staff', 0) } },
        { ms: 1100, act: { pose: P(1, 1), tool: t('staff', 0), turn: 1 } },
        { ms: 1100, act: { pose: P(1, 1), tool: t('staff', 0), turn: -1 } },
        { ms: 300, act: { pose: P(-1, 0, 0, 0, 0, 0, 0, -1), tool: t('staff', -30) } },
        { ms: 300, act: { pose: P(-1, 0, 0, 0, 0, 0, 0, -1), tool: t('staff', -50) } },
        { ms: 300, act: { pose: P(-1, 0, 0, 0, 0, 0, 0, -1), tool: t('staff', -30) } },
        { ms: 1600, act: (u) => ({ pose: walkPose(s > 0 ? 2 : 6, Math.floor(u * 16) % WALK_STEPS), tool: t('staff', 0), ox: Math.round(s * 8 * Math.sin(u * Math.PI)) }) },
      ];
    case 'hunting':
      return [
        // Crouch and watch, rise and draw, loose, wait for the shot to land.
        { ms: 1200, act: { pose: P(3, 2, -1, 0, 1, 0), tool: t('bow', 60) } },
        { ms: 900, act: { pose: P(3, 2, -1, 0, 1, 0), tool: t('bow', 60), turn: 1 } },
        { ms: 500, act: { pose: P(0, 0, -1, 0, 1, 0), tool: t('bow', 0) } },
        { ms: 700, act: { pose: P(0, -1, -1, 0, 1, 0), tool: t('bow', 1) } },
        { ms: 200, act: { pose: P(0, 1, -1, 0, 1, 0), tool: t('bow', 0) } },
        { ms: 900, act: { pose: STAND, tool: t('bow', 60) } },
      ];
    case 'scholar':
      return [
        { ms: 1500, act: { pose: P(0, 2, 0, 0, 0, 0, 0, 1), tool: t('book', 0) } },
        { ms: 250, act: { pose: P(0, 2, 0, 0, 0, 0, 0, 1), tool: t('book', 0), fx: 'page' } },
        { ms: 1500, act: { pose: P(0, 2, 0, 0, 0, 0, 0, 1), tool: t('book', 0) } },
        { ms: 1000, act: { pose: P(-1, -1, 0, 0, 0, 0, 0, -1), tool: t('book', 0), turn: 1 } },
        { ms: 1800, act: (u) => ({ pose: walkPose(s > 0 ? 2 : 6, Math.floor(u * 16) % WALK_STEPS), tool: t('book', 0), ox: Math.round(s * 7 * Math.sin(u * Math.PI)) }) },
      ];
    case 'mystic':
      return [
        { ms: 1000, act: { pose: P(0, 1, 0, 0, 0, 0, 0, 1), tool: t('staff', 0) } },
        { ms: 500, act: { pose: P(-1, -1, 0, 0, 0, 0, 0, -1), tool: t('staff', -40), fx: 'glow' } },
        { ms: 500, act: { pose: P(-1, -1, 0, 0, 0, 0, 0, -1), tool: t('staff', -60), fx: 'glow' } },
        { ms: 500, act: { pose: P(-1, -1, 0, 0, 0, 0, 0, -1), tool: t('staff', -40), fx: 'glow' } },
        { ms: 800, act: { pose: P(1, 1), tool: t('staff', 0) } },
      ];
    case 'healing':
    case 'smelting':
    default:
      // Grind in a bowl (healers) or tend a fire (smelters): kneel and work, stand and stretch.
      return [
        ...rep(4, [
          { ms: 280, act: { pose: P(3, 2, -1, 0, 1, 0), tool: null, held: job === 'smelting' ? 'ingot' : 'bowl' } },
          { ms: 280, act: { pose: P(3, 1, -1, 0, 1, 0), tool: null, held: job === 'smelting' ? 'ingot' : 'bowl', fx: job === 'smelting' ? 'sparks' : undefined } },
        ]),
        { ms: 700, act: { pose: P(-1, -1, 0, 0, 0, 0, 0, -1), tool: null } },
      ];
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
const IDLE_SLOT = 2600;

/**
 * An idle person: most of the time they just breathe (the head sinks a pixel on the out-breath), but every
 * couple of seconds they do something: look one way or the other, shift their weight onto one foot, tap a
 * foot, stretch, or wander a few steps and come back.
 */
export function idleActAt(id: number, facing: number, now: number): Act {
  const off = hash(id, 11) * IDLE_SLOT * 7;
  const time = now + off;
  const slot = Math.floor(time / IDLE_SLOT);
  const u = (time - slot * IDLE_SLOT) / IDLE_SLOT;
  const r = hash(id, slot);
  const breath = Math.floor(time / 1300) % 2;
  const s = sideOf(facing) || 1;
  if (r < 0.36) return { pose: P(0, 0, 0, 0, 0, 0, 0, breath) };
  if (r < 0.5) return { pose: P(0, 0, 0, 0, 0, 0, 0, breath), turn: u < 0.85 ? 1 : 0 };
  if (r < 0.64) return { pose: P(0, 0, 0, 0, 0, 0, 0, breath), turn: u < 0.85 ? -1 : 0 };
  if (r < 0.74) {
    // Weight onto one foot, the other leg relaxed.
    const w = u > 0.1 && u < 0.9 ? 1 : 0;
    return { pose: P(0, 0, 0, 0, w, -w, -w, breath) };
  }
  if (r < 0.8) {
    // Tap a foot.
    const tap = u > 0.2 && u < 0.8 && Math.floor(u * 12) % 2 === 0 ? -1 : 0;
    return { pose: P(0, 0, 0, 0, 0, tap, 0, 0) };
  }
  if (r < 0.86) {
    // Stretch: up on the toes, head back.
    const k = u > 0.15 && u < 0.75 ? 1 : 0;
    return { pose: P(-k, -k, 0, 0, 0, 0, 0, -k) };
  }
  if (r < 0.9) {
    // Look at the ground, scuff it.
    const k = u > 0.1 && u < 0.9 ? 1 : 0;
    return { pose: P(0, k, k * s, 0, 0, 0, 0, k), fx: k && Math.floor(u * 6) === 3 ? 'dust' : undefined };
  }
  // A few steps out and back (a third to half a tile).
  const dir = hash(id, slot * 3 + 1) < 0.5 ? -1 : 1;
  const far = 6 + Math.floor(hash(id, slot * 5 + 2) * 6);
  const go = u < 0.42;
  const back = u > 0.58;
  const k = go ? u / 0.42 : back ? 1 - (u - 0.58) / 0.42 : 1;
  const x = Math.round(dir * far * Math.sin((k * Math.PI) / 2));
  const face = (dir > 0) === go ? 2 : 6;
  if (!go && !back) return { pose: P(0, 0, 0, 0, 0, 0, 0, breath), face: dir > 0 ? 2 : 6, ox: x, oy: Math.round(x / 4) };
  const step = Math.floor((u * IDLE_SLOT) / 110) % WALK_STEPS;
  return { pose: walkPose(face, step), face, ox: x, oy: Math.round(x / 4) };
}

/** A soldier's blow in a fight: wind up, strike, recover. */
export function fightActAt(id: number, now: number, phase?: 'ready' | 'wind' | 'strike' | 'down'): Act {
  const poses = [P(0, 0, -1, 0, 1, 0), P(-1, -1, -1, 0, 1, 0), P(-1, -1, -1, 0, 1, 0), P(1, 2, -1, 0, 1, 0), P(1, 2, -1, 0, 1, 0), P(0, 1, -1, 0, 1, 0)];
  // Blow by blow (the sim says where his swing is): raised and leaning back, coming down, or on guard
  // (a light bounce on his feet), or knocked flat.
  if (phase === 'wind') return { pose: poses[1]! };
  if (phase === 'strike') return { pose: poses[3]! };
  if (phase === 'down') return { pose: P(3, 1, -1, 0, 1, 0) };
  if (phase === 'ready') return { pose: Math.floor(now / 260 + id) % 2 ? poses[0]! : poses[5]! };
  const step = Math.floor(now / 140 + id * 2) % 6;
  return { pose: poses[step]! };
}

/** Someone resting: sunk low, breathing slowly. */
export function restActAt(id: number, now: number): Act {
  const breath = Math.floor(now / 1500 + id) % 2;
  return { pose: P(3, 1, -1, 0, 1, 0, 0, breath) };
}
