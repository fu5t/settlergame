// What each kind of person wears on the owner's base body: workers by job, soldiers by kit and age,
// bandits and merchants. Body shape and colouring come from the person's people (race and subrace).
import type { Outfit } from './peopleKit';

/** A people's looks, as the game config gives them (plus each subrace's dress and colour overrides). */
export interface LookDef {
  skin: string[];
  hair: string[];
  height: number;
  build: number;
  ears: string;
  tusks: boolean;
  beard: number;
  subs?: Record<string, { dress?: string; skin?: string[]; hair?: string[] }>;
}

/** Body and colouring of one person, steady for their `looks` number. */
export interface Body {
  skin: string;
  hair: string;
  beard: number;
  ears?: 'pointed';
  tusks?: boolean;
  height?: number;
  widen?: number;
  dress: string;
}

export function bodyOf(def: LookDef | undefined, sub: string | undefined, looks: number, female: boolean): Body {
  if (!def) return { skin: '#f0c8a0', hair: '#5a3a1e', beard: 0, dress: '#7a6a58' };
  const s = sub ? def.subs?.[sub] : undefined;
  const skins = s?.skin ?? def.skin;
  const hairs = s?.hair ?? def.hair;
  const bearded = !female && (looks % 100) / 100 < def.beard;
  const b: Body = {
    skin: skins[looks % skins.length] ?? '#f0c8a0',
    hair: hairs[Math.floor(looks / 7) % hairs.length] ?? '#5a3a1e',
    beard: bearded ? (def.beard >= 0.8 ? 2 : 1) : 0,
    dress: s?.dress ?? '#7a6a58',
  };
  if (def.ears === 'pointed') b.ears = 'pointed';
  if (def.tusks) b.tusks = true;
  const h = Math.round((def.height - 1) * 30);
  if (h !== 0) b.height = Math.max(-12, Math.min(6, h));
  if (def.build >= 1.2) b.widen = 3;
  return b;
}

const LEGS = '#6a5844';
const BOOTS = '#54402c';
const BELT = '#2e2218';

/** Work clothes by job: tunic colour, hat, long robes for the learned. Missing = the people's own dress. */
const JOB_CLOTHES: Record<string, Partial<Outfit>> = {
  fishing: { top: '#3a6a8a', hat: { kind: 'cap', color: '#c8b070' } },
  wood: { top: '#6a8040' },
  stone: { top: '#8a8478', hat: { kind: 'cap', color: '#6a6258' } },
  mining: { top: '#6a5a48', hat: { kind: 'cap', color: '#9a7a3a' } },
  hunting: { top: '#5e7240', hat: { kind: 'hood', color: '#3e4a2a' } },
  herbs: { top: '#7a8a4a', hat: { kind: 'hood', color: '#5e6e38' } },
  milling: { top: '#d8d0c0', hat: { kind: 'cap', color: '#e8e0d0' } },
  baking: { top: '#e8e0d0', hat: { kind: 'kerchief', color: '#f0ece0' } },
  sawing: { top: '#8a6a3a' },
  smelting: { top: '#7a6250' },
  smithing: { top: '#6a5040' },
  build: { top: '#a8784a', hat: { kind: 'cap', color: '#c89a3a' } },
  healing: { top: '#d8d4c8', hem: 50, robe: true },
  scholar: { top: '#4a5e9a', hem: 52, robe: true },
  mystic: { top: '#5a3a7a', hem: 54, robe: true, hat: { kind: 'hood', color: '#4a2a6a' } },
};

/** Shape and colouring every outfit shares. */
function bodyPart(b: Body): Outfit {
  const o: Outfit = { skin: b.skin, hair: b.hair };
  if (b.beard) o.beard = b.beard;
  if (b.ears) o.ears = 'pointed';
  if (b.tusks) o.tusks = true;
  if (b.height) o.height = b.height;
  if (b.widen) o.widen = b.widen;
  return o;
}

/** A villager at work (on the base body). Women wear a skirt unless their job has a robe. */
export function workerOutfit(b: Body, job: string | null, female: boolean): Outfit {
  const c = (job ? JOB_CLOTHES[job] : undefined) ?? {};
  const o: Outfit = { ...bodyPart(b), top: b.dress, legs: LEGS, boots: BOOTS, belt: BELT, ...c };
  if (female && !o.robe) {
    o.robe = true;
    o.hem = 50;
  }
  return o;
}

/** Only colouring, for the Farmer and VillageLeader art (they are already dressed). */
export function dressedOutfit(b: Body): Outfit {
  const o: Outfit = { skin: b.skin, hair: b.hair };
  if (b.tusks) o.tusks = true;
  if (b.height) o.height = b.height;
  if (b.widen) o.widen = b.widen;
  return o;
}

/**
 * A soldier: armour from their kit, the realm's colour on a tabard, sash or coat, by the age of the world
 * (0 spears and helmets, 1 muskets and broad hats, 2 rifles and shakos).
 */
export function soldierOutfit(b: Body, era: number, armour: string, realm: string): Outfit {
  const o: Outfit = { ...bodyPart(b), legs: '#4a4440', boots: '#2e2620', belt: BELT };
  if (era === 0) {
    o.top = armour === 'plate' ? '#c8ccd6' : armour === 'mail' ? '#7a7e86' : armour === 'padded' ? '#8a6a48' : '#7a6a58';
    o.tabard = realm;
    o.hat = { kind: 'helmet', color: '#a8aeb8' };
  } else if (era === 1) {
    o.top = '#7a5a3a';
    o.sash = realm;
    o.hat = { kind: 'broad', color: '#a8aeb8' };
  } else {
    o.top = realm;
    o.crossbelt = '#f0f0f0';
    o.legs = '#d8d4cc';
    o.boots = '#1e1a18';
    o.hat = { kind: 'shako', color: '#3a3e46', plume: realm };
  }
  return o;
}

/** A bandit: hooded and in dark rags. */
export function banditOutfit(b: Body): Outfit {
  return { ...bodyPart(b), top: '#4a3e30', legs: '#2a2420', boots: '#1e1a18', belt: '#6a4a2a', hat: { kind: 'hood', color: '#3a3228' } };
}

/** A travelling merchant: a coat in the cart's colour and a cap. */
export function merchantOutfit(b: Body, coat: string): Outfit {
  return { ...bodyPart(b), top: coat, hem: 40, legs: LEGS, boots: BOOTS, belt: BELT, hat: { kind: 'cap', color: '#5a3a2a' } };
}
