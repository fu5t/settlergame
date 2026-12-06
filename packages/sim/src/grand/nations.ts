// Nations at the start of a campaign: capitals, borders, governments,
// rulers, heirs, councils and lords, and monster lairs in the wilds.
import type { Character, Estate, GrandWorld, Nation, Province, Relation } from '@game/shared';
import { adjectiveOf, personName, placeName } from './names';
import { cfgOf, DAYS_PER_YEAR, devOf, grandInt, grandRandom, pickOf } from './world';

/** A new character (ruler, heir, councillor, lord or player). */
export function makeCharacter(world: GrandWorld, race: string, sub: string, nation: number | null, rank: string, ageYears: number, opts: Partial<Character> = {}): Character {
  const cfg = cfgOf(world);
  const rng = () => grandRandom(world);
  const { name, dynasty } = personName(rng, race);
  const skill = () => Math.min(6, Math.floor((grandRandom(world) + grandRandom(world) + grandRandom(world)) * 2.4));
  const traitIds = Object.keys(cfg.traits);
  const traits: string[] = [];
  const nTraits = grandRandom(world) < 0.6 ? 1 : 2;
  for (let i = 0; i < nTraits; i++) {
    const t = pickOf(world, traitIds)!;
    if (!traits.includes(t)) traits.push(t);
  }
  const c: Character = {
    id: world.nextId++,
    name,
    dynasty,
    race,
    sub,
    born: world.day - ageYears * DAYS_PER_YEAR - grandInt(world, 0, DAYS_PER_YEAR - 1),
    adm: skill(),
    dip: skill(),
    mil: skill(),
    mag: race === 'elves' ? Math.min(6, skill() + 1) : skill(),
    traits,
    nation,
    rank,
    gold: 20,
    prestige: rank === 'ruler' ? 60 : rank === 'councillor' ? 80 : rank === 'lord' ? 40 : 0,
    favour: rank === 'ruler' ? 100 : grandInt(world, -10, 40),
    ambition: pickOf(world, Object.keys(cfg.ambitions))!,
    alive: true,
    player: null,
    village: null,
    faction: null,
    tribute: true,
    levy: null,
    used: {},
    ...opts,
  };
  world.characters.push(c);
  return c;
}

function nationColor(i: number): string {
  // Spread hues with the golden angle; avoid the pure red reserved for danger.
  let hue = (i * 137.508 + 20) % 360;
  if (hue < 12 || hue > 350) hue = (hue + 30) % 360;
  const sat = 45 + ((i * 7) % 3) * 12;
  const light = 42 + ((i * 11) % 4) * 6;
  return `hsl(${Math.round(hue)}, ${sat}%, ${light}%)`;
}

export function newRelation(): Relation {
  return { opinion: 0, alliance: false, rival: false, marriage: false, truceUntil: 0, access: false };
}

export function relationOf(a: Nation, b: number): Relation {
  const key = String(b);
  if (!a.relations[key]) a.relations[key] = newRelation();
  return a.relations[key]!;
}

/** Nations that border this one (by land). */
export function neighboursOf(world: GrandWorld, nation: number): number[] {
  const out = new Set<number>();
  for (const p of world.provinces) {
    if (p.owner !== nation) continue;
    for (const n of p.neighbors) {
      const o = world.provinces[n]!.owner;
      if (o !== null && o !== nation) out.add(o);
    }
  }
  return [...out].sort((a, b) => a - b);
}

export function generateNations(world: GrandWorld): void {
  const cfg = cfgOf(world);
  const land = world.provinces.filter((p) => !p.sea);
  const landNb = (p: Province) => p.neighbors.filter((n) => !world.provinces[n]!.sea);
  const usedNames = new Set(world.provinces.map((p) => p.name));
  const rng = () => grandRandom(world);

  // Capitals: rich provinces, at least 3 provinces apart.
  const ranked = [...land].sort((a, b) => devOf(b) + grandRandom(world) * 6 - (devOf(a) + grandRandom(world) * 6));
  const capitals: Province[] = [];
  const hopsFrom = (start: number, limit: number): Map<number, number> => {
    const seen = new Map<number, number>([[start, 0]]);
    const q = [start];
    while (q.length) {
      const c = q.shift()!;
      const d = seen.get(c)!;
      if (d >= limit) continue;
      for (const n of landNb(world.provinces[c]!)) if (!seen.has(n)) {
        seen.set(n, d + 1);
        q.push(n);
      }
    }
    return seen;
  };
  const near = new Set<number>();
  for (const p of ranked) {
    if (capitals.length >= cfg.nations.count) break;
    if (near.has(p.id)) continue;
    capitals.push(p);
    for (const id of hopsFrom(p.id, 2).keys()) near.add(id);
  }

  // Borders: each nation grows into neighbouring unowned land, preferring its own people.
  const targets = capitals.map(() => {
    const [lo, hi] = cfg.nations.size;
    const r = grandRandom(world);
    return Math.round(lo + (hi - lo) * r * r);
  });
  const ownedTarget = Math.round(land.length * (1 - cfg.nations.wildShare));
  capitals.forEach((c, i) => (c.owner = i));
  let owned = capitals.length;
  for (let round = 0; round < 80 && owned < ownedTarget; round++) {
    let grew = false;
    for (let i = 0; i < capitals.length && owned < ownedTarget; i++) {
      const mine = land.filter((p) => p.owner === i);
      if (round < 25 && mine.length >= targets[i]!) continue;
      const cap = capitals[i]!;
      let best: Province | null = null;
      let bestCost = Infinity;
      for (const p of mine) {
        for (const n of landNb(p)) {
          const q = world.provinces[n]!;
          if (q.owner !== null) continue;
          const cost = cfg.terrains[q.terrain].move + (q.race !== cap.race ? 2.5 : 0) + (q.religion !== cap.religion ? 1 : 0) + grandRandom(world);
          if (cost < bestCost) [best, bestCost] = [q, cost];
        }
      }
      if (best) {
        best.owner = i;
        owned++;
        grew = true;
      }
    }
    if (!grew && round >= 25) break;
  }

  // The nations themselves.
  capitals.forEach((cap, i) => {
    const race = cap.race;
    const sub = cap.sub;
    const govs = cfg.raceGovernment[race] ?? ['monarchy'];
    const government = govs[Math.floor(grandRandom(world) * govs.length)]!;
    const base = placeName(rng, race, usedNames);
    const policies: Record<string, number> = {};
    for (const [id, pol] of Object.entries(cfg.policies)) policies[id] = (pol.raceLean[race] ?? 0) + grandInt(world, -12, 12);
    const estates: Estate[] = cfg.governments[government]!.estates.map((id) => ({ id, loyalty: grandInt(world, 40, 60), influence: grandInt(world, 25, 45), privileges: [] }));
    const nation: Nation = {
      id: i,
      name: cfg.governments[government]!.title.replace('{name}', base),
      adjective: adjectiveOf(base),
      color: nationColor(i),
      race,
      sub,
      religion: cap.religion,
      government,
      policies,
      capital: cap.id,
      ruler: -1,
      heir: null,
      treasury: cfg.nations.startTreasury,
      manpower: 0,
      stability: 1,
      prestige: grandInt(world, 10, 40),
      legitimacy: grandInt(world, 60, 95),
      authority: 50,
      weariness: 0,
      research: {},
      levels: {},
      focus: null,
      estates,
      relations: {},
      player: null,
      ai: pickOf(world, Object.keys(cfg.personalities))!,
      ledger: {},
      flags: {},
      alive: true,
      council: [],
    };
    for (const f of Object.keys(cfg.schools)) {
      nation.research[f] = grandInt(world, 0, 30);
      nation.levels[f] = cfg.schools[f]!.kind === 'tech' ? (grandRandom(world) < 0.5 ? 1 : 0) : 0;
    }
    world.nations.push(nation);
    const ruler = makeCharacter(world, race, sub, i, 'ruler', grandInt(world, 22, 60));
    nation.ruler = ruler.id;
    if (grandRandom(world) < 0.75) nation.heir = makeCharacter(world, race, sub, i, 'heir', grandInt(world, 2, 20), { dynasty: ruler.dynasty }).id;
    for (let k = 0; k < 3; k++) nation.council.push(makeCharacter(world, race, sub, i, 'councillor', grandInt(world, 25, 65)).id);
  });

  // Lords: about half the provinces outside the capital are held by a lord.
  for (const p of land) {
    if (p.owner === null) continue;
    p.cores = [p.owner];
    p.controller = p.owner;
    const n = world.nations[p.owner]!;
    if (p.id === n.capital) continue;
    if (grandRandom(world) < 0.5) {
      const lord = makeCharacter(world, p.race === n.race ? n.race : p.race, p.race === n.race ? n.sub : p.sub, n.id, 'lord', grandInt(world, 20, 60));
      p.lord = lord.id;
    }
  }
  for (const n of world.nations) {
    const provs = land.filter((p) => p.owner === n.id);
    n.manpower = Math.round(provs.reduce((s, p) => s + p.dev.man, 0) * cfg.economy.menPerDev);
  }

  // Monster lairs in the wilds.
  for (const p of land) {
    if (p.owner !== null) continue;
    const kinds = Object.entries(cfg.lairs).filter(([, l]) => l.terrain.includes(p.terrain)).map(([id]) => id);
    if (!kinds.length || grandRandom(world) < 0.25) continue;
    p.lair = { kind: pickOf(world, kinds)!, threat: grandInt(world, 3, 10) };
  }

  // Opinions between neighbours.
  for (const n of world.nations) {
    for (const o of neighboursOf(world, n.id)) {
      const other = world.nations[o]!;
      const rel = relationOf(n, o);
      rel.opinion = (n.race === other.race ? 25 : -10) + (n.religion === other.religion ? 25 : -15) + grandInt(world, -25, 25);
    }
  }
  for (const n of world.nations) {
    for (const o of neighboursOf(world, n.id)) {
      const rel = relationOf(n, o);
      if (rel.opinion < -20 && grandRandom(world) < 0.4) {
        rel.rival = true;
        relationOf(world.nations[o]!, n.id).rival = true;
      }
    }
  }
}

