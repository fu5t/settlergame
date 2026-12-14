// The owner's people art: each sheet is 8 facings of 32 x 64 art pixels (made from the owner's sheets
// by scripts/people-art.py). Farmers wear the Farmer art, the village's leader the VillageLeader art,
// everyone else the Base art. Drawn shrunk by the same whole number as the buildings; no smoothing.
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
import { ART_SHRINK, shrinkPixels } from './buildingArt';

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
 * Which of the 8 facings to show when walking by (dx, dy) tiles. Sheet order: 0 front (toward the
 * viewer), 1 front-left, 2 left, 3 back-left, 4 back, 5 back-right, 6 right, 7 front-right.
 * Tile +x goes down-right on screen, tile +y goes down-left.
 */
export function facingOf(dx: number, dy: number): number {
  const sx = (dx - dy) * 2;
  const sy = dx + dy;
  if (sx === 0 && sy === 0) return 0;
  const k = ((Math.round(Math.atan2(sy, sx) / (Math.PI / 4)) % 8) + 8) % 8; // 0 right, 2 down, 4 left, 6 up
  return (k + 6) % 8;
}

/** A frame is padded to 33 x 66 so it shrinks by 3 without losing a column: 11 x 22 px, feet on the last row. */
const FW = 33;
const FH = 66;
export const PERSON_W = Math.floor(FW / ART_SHRINK);
export const PERSON_H = Math.floor(FH / ART_SHRINK);

type Loaded = { frames: HTMLCanvasElement[] | null };
const cache = new Map<string, Loaded>();

function load(url: string): Loaded {
  const entry: Loaded = { frames: null };
  cache.set(url, entry);
  const im = new Image();
  im.onload = () => {
    const frames: HTMLCanvasElement[] = [];
    for (let f = 0; f < 8; f++) {
      const c = document.createElement('canvas');
      c.width = FW;
      c.height = FH;
      const g = c.getContext('2d')!;
      g.drawImage(im, f * 32, 0, 32, 64, 0, FH - 64, 32, 64);
      const s = shrinkPixels(g.getImageData(0, 0, FW, FH).data, FW, FH, ART_SHRINK);
      const out = document.createElement('canvas');
      out.width = s.w;
      out.height = s.h;
      out.getContext('2d')!.putImageData(new ImageData(s.data, s.w, s.h), 0, 0);
      frames.push(out);
    }
    entry.frames = frames;
  };
  im.src = url;
  return entry;
}

/** Start loading every sheet now, so people show in their art from the first frames. */
export function preloadPeople(): void {
  for (const k of Object.values(SHEETS)) for (const url of [...k.f, ...k.m]) if (!cache.has(url)) load(url);
}

/**
 * Draw a person with their feet's middle at (fx, fy). Returns false while the art is still loading,
 * so the caller draws the stand-in instead.
 */
export function drawPerson(ctx: CanvasRenderingContext2D, url: string, facing: number, fx: number, fy: number): boolean {
  const e = cache.get(url) ?? load(url);
  const img = e.frames?.[facing];
  if (!img) return false;
  ctx.drawImage(img, Math.round(fx - PERSON_W / 2), Math.round(fy - PERSON_H + 1));
  return true;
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
