// Animation keys for the owner's people, in the rig's body space (peopleRig.ts): where the hands and feet go
// and how the body moves, in art pixels. One set of keys serves all 8 facings (the rig projects them).
//
// Templates followed (from pixel-art animation practice, e.g. Slynyrd's Pixelblog walk and top-down guides):
//  - Walk: 6 frames per two steps (the owner's top-down reference packs): contact, lift, pass, contact, lift,
//    pass. In exact mode (the default) only the owner's own pixels move (peopleShift.ts): each leg lifts
//    4, 2, 0, 0, 0, 2 px under the hips, the other leg three frames later, the figure bobs a pixel, and in the
//    diagonal views the lifted foot swings back half its lift. The walk advances with the distance walked so
//    feet never slide. (The jointed rig, rigMode.exact = false, still reads the 8-key foot and hand arrays.)
//  - Idle: mostly still; a breath every second or two (exact mode: head down a pixel with its neck, then the
//    chest follows, held longer than the in-between: peopleShift.breathAt); every few seconds one fidget (look round, shift weight, scratch, stretch, hands on
//    hips, arms folded, wipe the brow, tap a foot). Never a constant wobble.
//  - Work: anticipation (wind-up, slower, held at its peak), action (one or two fast frames), impact (held,
//    with chips or dust, body sinks a pixel), recovery; a few repeats, then a different beat (gather, carry,
//    rest) so the loop is never one move forever.
//  - Pixel rules: whole pixels only, the owner's pixels never re-sampled, limbs keep their length and
//    thickness, every outline exactly one pixel, no stray single pixels.
import type { Pose, Reach } from './peopleRig';
import { walkShift } from './peopleShift';

export type { Pose } from './peopleRig';

export const STAND: Pose = {};

/**
 * Poses in one walk cycle (two steps): 6, as in the owner's top-down reference packs (contact, lift, pass,
 * contact, lift, pass). In exact mode (the default) each frame only moves the owner's own pixels
 * (peopleShift.ts walkShift): the legs lift alternately 4, 2, 0, 0, 0, 2 px, the body bobs a pixel.
 */
export const WALK_STEPS = 8;
/** Time per walk frame (ms), as in the reference walks. */
export const WALK_MS = 110;
/**
 * The walk frame to show: by distance walked, but never faster than one frame per WALK_MS (villagers cover
 * several tiles a second, and legs flicking through 40 frames a second read as noise).
 */
export function walkStep(dist: number, now?: number): number {
  const byDist = Math.floor((dist / CYCLE_TILES) * WALK_STEPS);
  if (now === undefined) return byDist % WALK_STEPS;
  return Math.floor(now / WALK_MS) % WALK_STEPS;
}
/**
 * Tiles walked per full walk cycle (two steps): the standing foot slides back about 17 art pixels a step,
 * so two steps are about one tile's width on screen.
 */
export const CYCLE_TILES = 0.95;
/** Length of an arm: a hand hanging at rest is this far below the shoulder (art pixels). */
export const ARM = 20;

/** A hand at (forward, up) from the shoulder (up is negative below it), `out` away from the body. */
export function hand(f: number, u: number, out = 0): Reach {
  return [f, u + ARM, out];
}

// Right foot through one cycle (after hand-drawn 8-frame walks: wide stride, legs nearly straight at contact,
// the swinging foot lifted only a little, feet kept flat; the heel rises only at push-off):
// contact, down, pass under, up, push-off, lift, pass, reach.
const FOOT_F = [9, 5, 1, -3, -8, -4, 2, 7];
const FOOT_U = [0, 0, 0, 0, 1, 3, 3, 1];
const FOOT_T = [-5, 0, 0, 5, 20, 10, 0, -5];
// Body height (+ = lower): a single pixel of bob, lowest just after each contact.
const BOB = [0, 1, 0, 0, 0, 1, 0, 0];
const HAND_F = [-7, -6, -3, 1, 7, 6, 3, -1];

/** Which way a facing looks sideways on screen: 1 right, -1 left, 0 toward or away from the viewer. */
export function sideOf(facing: number): number {
  return facing === 1 || facing === 2 || facing === 3 ? 1 : facing === 5 || facing === 6 || facing === 7 ? -1 : 0;
}

/** Profile facings (straight left or right). */
export function isProfile(facing: number): boolean {
  return facing === 2 || facing === 6;
}

/**
 * Pose `step` (0..WALK_STEPS-1) of the walk cycle. `carry`: hands busy (holding something in front), so the
 * arms do not swing. Arms swing wider in profile, where it shows; seen from the front a wide swing looks like
 * flailing, so it is smaller there.
 */
export function walkPose(facing: number, step: number, carry = false): Pose {
  const i = ((step % WALK_STEPS) + WALK_STEPS) % WALK_STEPS;
  // The jointed rig's keys are 8 per cycle: pick the nearest of them for each of the 6 frames.
  const r = i % 8;
  const j = (r + 4) % 8;
  const swing = isProfile(facing) ? 1 : 0.6;
  const hu = (f: number): number => Math.abs(f) * 0.3 + (f > 0 ? 1 : 0);
  const p: Pose = {
    bob: BOB[r],
    lean: 1,
    fR: [FOOT_F[r]!, FOOT_U[r]!, -2], fL: [FOOT_F[j]!, FOOT_U[j]!, -2],
    tR: FOOT_T[r], tL: FOOT_T[j],
    ...walkShift(facing, Math.round((i * 6) / WALK_STEPS) % 6),
    stride: i,
    strideCarry: carry,
  };
  if (!carry) {
    const a = HAND_F[r]! * swing, b = HAND_F[j]! * swing;
    // Seen at an angle, a swinging arm would slide behind the chest or the hips and vanish: it swings a little
    // outward too, so both arms stay in sight (as an animator would draw it).
    const out = (f: number): number => (isProfile(facing) ? 0 : 1 + Math.abs(f) * 0.6);
    p.hR = [a, hu(a), out(a)];
    p.hL = [b, hu(b), out(b)];
  }
  return p;
}

/** A stable id for a pose, for caching. */
export function poseKey(p: Pose): string {
  const r = (v: Reach | undefined): string => (v ? `${v[0]},${v[1]},${v[2]}` : '');
  return `${p.bob ?? 0}|${p.sway ?? 0}|${p.lean ?? 0}|${p.nod ?? 0}|${p.look ?? 0}|${p.breathe ?? 0}|${r(p.hR)}|${r(p.hL)}|${r(p.fR)}|${r(p.fL)}|${p.tR ?? 0}|${p.tL ?? 0}|${p.swish ?? 0}|${p.elbowOut ?? 0}|${r(p.hMain)}|${r(p.hOff)}|${r(p.fMain)}|${r(p.fOff)}|${p.tMain ?? ''}|${p.tOff ?? ''}|${p.hop ?? 0}|${p.lift ?? ''}|${p.kick ?? ''}|${p.stride ?? ''}|${p.strideCarry ? 1 : 0}`;
}
