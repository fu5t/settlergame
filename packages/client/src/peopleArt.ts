// The owner's people art: each sheet is 8 facings of 32 x 64 art pixels (made from the owner's sheets
// by scripts/people-art.py). Farmers wear the Farmer art, the village's leader the VillageLeader art;
// everyone else (workers, soldiers, bandits, merchants) is the Base body dressed by peopleKit.ts.
// Every sheet gets its people's skin and hair. Drawn at half size (see PEOPLE_SHRINK).
import base_f from './art/people/base_f.png';
import base_m from './art/people/base_m.png';
import farmer1_f from './art/people/farmer1_f.png';
import farmer1_m from './art/people/farmer1_m.png';
import farmer2_f from './art/people/farmer2_f.png';
import farmer2_m from './art/people/farmer2_m.png';
import farmer3_f from './art/people/farmer3_f.png';
import farmer3_m from './art/people/farmer3_m.png';
import leader1_f from './art/people/leader1_f.png';
import leader1_m from './art/people/leader1_m.png';
import leader2_f from './art/people/leader2_f.png';
import leader3_f from './art/people/leader3_f.png';
import leader3_m from './art/people/leader3_m.png';
import { poseKey, poseSmall, type Pose } from './peopleAnim';
import { dressFrame, FH, FW, type Outfit, outfitKey, outlineSmall, shrinkCore } from './peopleKit';

export type PersonKind = 'base' | 'farmer' | 'leader';

const SHEETS: Record<PersonKind, { f: string[]; m: string[] }> = {
  base: { f: [base_f], m: [base_m] },
  farmer: { f: [farmer1_f, farmer2_f, farmer3_f], m: [farmer1_m, farmer2_m, farmer3_m] },
  leader: { f: [leader1_f, leader2_f, leader3_f], m: [leader1_m, leader3_m] },
};

/** Jobs that wear the Farmer art. */
const FARM_JOBS = new Set(['food', 'herding']);

/** Which art a villager wears: the leader's, a farmer's (fields and herds), or the plain base. */
export function personKindOf(job: string | null, leader: boolean): PersonKind {
  if (leader) return 'leader';
  return job !== null && FARM_JOBS.has(job) ? 'farmer' : 'base';
}

/** The sheet for a kind, woman or man, picked steadily by the villager's id. */
export function sheetOf(kind: PersonKind, female: boolean, id: number): string {
  const list = SHEETS[kind][female ? 'f' : 'm'];
  return list[Math.abs(id) % list.length]!;
}

/**
 * Which of the 8 facings to show when walking by (dx, dy) tiles. Sheet order (as seen on screen):
 * 0 front (down the screen), 1 down-right, 2 right, 3 up-right, 4 back (up the screen), 5 up-left,
 * 6 left, 7 down-left. Tile +x goes down-right on screen, tile +y goes down-left.
 */
export function facingOf(dx: number, dy: number): number {
  const sx = (dx - dy) * 2;
  const sy = dx + dy;
  if (sx === 0 && sy === 0) return 0;
  const k = ((Math.round(Math.atan2(sy, sx) / (Math.PI / 4)) % 8) + 8) % 8; // 0 right, 2 down, 4 left, 6 up
  return (10 - k) % 8;
}

/**
 * People are shrunk by 2, not by the buildings' 3: at a third of the owner's 32 x 64 art the face, hair and
 * clothes melted into a 12 px smudge. Half size keeps them readable (a little big next to the houses, on
 * purpose). A dressed frame is FW x FH art pixels (see peopleKit), shrunk and outlined: 20 x 36 px.
 */
export const PEOPLE_SHRINK = 2;
export const PERSON_W = Math.floor(FW / PEOPLE_SHRINK) + 2;
export const PERSON_H = Math.floor(FH / PEOPLE_SHRINK);

/** Every sheet's pixels once loaded (null while loading). */
const sheets = new Map<string, Uint8ClampedArray | null>();
function sheetPixels(url: string): Uint8ClampedArray | null {
  if (sheets.has(url)) return sheets.get(url)!;
  sheets.set(url, null);
  const im = new Image();
  im.onload = () => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const g = c.getContext('2d')!;
    g.drawImage(im, 0, 0);
    sheets.set(url, g.getImageData(0, 0, 256, 64).data);
  };
  im.src = url;
  return null;
}

/** Dressed and shrunk frames, by sheet and outfit. */
const dressedCache = new Map<string, HTMLCanvasElement[]>();
/** The small frames before their outline (what poses are made from), and the posed frames. */
type Core = { data: Uint8ClampedArray; w: number; h: number };
const coreCache = new Map<string, Core[]>();
const posedCache = new Map<string, HTMLCanvasElement>();

/** Dress a facing, shrink it, no outline yet. */
export function coreFrame(src: Uint8ClampedArray, facing: number, outfit: Outfit, dressed: boolean, scale = PEOPLE_SHRINK): Core {
  const raw = dressFrame(src, 256, facing, outfit, dressed);
  return scale > 1 ? shrinkCore(raw, FW, FH, scale) : { data: raw, w: FW, h: FH };
}

/** A small frame in a pose, outlined: the pixels every drawn person is made of (also used by the harness). */
export function posedPixels(core: Core, facing: number, pose?: Pose): Uint8ClampedArray {
  const d = pose ? poseSmall(core.data, core.w, core.h, facing, pose) : core.data;
  return outlineSmall(d, core.w, core.h);
}

/** The 8 small frames for a sheet in an outfit (null while the sheet loads). `dressed`: Farmer/Leader art. */
export function personFrames(url: string, outfit: Outfit, dressed: boolean, scale = PEOPLE_SHRINK): HTMLCanvasElement[] | null {
  const key = `${url}|${scale}|${outfitKey(outfit)}`;
  const hit = dressedCache.get(key);
  if (hit) return hit;
  const src = sheetPixels(url);
  if (!src) return null;
  const frames: HTMLCanvasElement[] = [];
  const cores: Core[] = [];
  for (let f = 0; f < 8; f++) {
    const core = coreFrame(src, f, outfit, dressed, scale);
    cores.push(core);
    frames.push(toCanvas(posedPixels(core, f), core.w, core.h));
  }
  if (dressedCache.size > 600) {
    dressedCache.clear();
    coreCache.clear();
    posedCache.clear();
  }
  if (posedCache.size > 6000) posedCache.clear();
  dressedCache.set(key, frames);
  coreCache.set(key, cores);
  return frames;
}

function toCanvas(d: Uint8ClampedArray, w: number, h: number): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  out.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(d), w, h), 0, 0);
  return out;
}

/** A facing in a pose (walk step, work swing...), made from the small standing frame and cached. */
function posedFrame(url: string, outfit: Outfit, facing: number, pose: Pose): HTMLCanvasElement | null {
  if (!personFrames(url, outfit, !isBase(url))) return null;
  const key = `${url}|${PEOPLE_SHRINK}|${outfitKey(outfit)}`;
  const pk = `${key}|${facing}|${poseKey(pose)}`;
  let c = posedCache.get(pk);
  if (!c) {
    const core = coreCache.get(key)?.[facing];
    if (!core) return null;
    c = toCanvas(posedPixels(core, facing, pose), core.w, core.h);
    posedCache.set(pk, c);
  }
  return c;
}

/** Start loading every sheet now, so people show in their art from the first frames. */
export function preloadPeople(): void {
  for (const k of Object.values(SHEETS)) for (const url of [...k.f, ...k.m]) sheetPixels(url);
}

/**
 * Draw a person with their feet's middle at (fx, fy). Returns false while the art is still loading,
 * so the caller draws the stand-in instead.
 */
export function drawPerson(ctx: CanvasRenderingContext2D, url: string, outfit: Outfit, facing: number, fx: number, fy: number, pose?: Pose): boolean {
  const img = pose ? posedFrame(url, outfit, facing, pose) : personFrames(url, outfit, !isBase(url))?.[facing];
  if (!img) return false;
  ctx.drawImage(img, Math.round(fx - PERSON_W / 2), Math.round(fy - PERSON_H + 1));
  return true;
}

/** The plain base body (dressed in code) for a woman or a man. */
export function baseSheet(female: boolean): string {
  return female ? base_f : base_m;
}
function isBase(url: string): boolean {
  return url === base_f || url === base_m;
}

/**
 * Each village's leader for the art: its eldest person who is not a soldier (earliest birth day, then
 * lowest id). Returns their ids.
 */
export function villageLeaders(people: readonly { id: number; realmId: number; role: string | null; born?: number }[]): Set<number> {
  const best = new Map<number, { id: number; born: number }>();
  for (const p of people) {
    if (p.role === 'guard') continue;
    const born = p.born ?? Infinity;
    const b = best.get(p.realmId);
    if (!b || born < b.born || (born === b.born && p.id < b.id)) best.set(p.realmId, { id: p.id, born });
  }
  return new Set([...best.values()].map((b) => b.id));
}
