// Dual control, per owner. A village is held in two ways at once, each 0..100, and never stored:
//   physical   - garrisons, armies, forts and the holder's writ: hard power over the village as a whole.
//   leadership - how much the village's leaders like, trust and respect that owner, plus who the leader is.
// Decisions pass through the leadership, so a hostile leader resists even when physical control is high.
// Owners are keys ("n<id>" realm, "c<id>" a person acting for themselves), so the player's side and
// every computer realm run on the same rules.
import type { Character, GrandWorld, Province, Standing, Village } from '@game/shared';
import { garrisonOf, holderKey, keyNation, leaderIf, makeLocal, nKey, ownerKeys, vcfg, vrand, clamp } from './village';
import { cfgOf, charOf, glog } from './world';

export interface Control {
  physical: number;
  leadership: number;
}

/** Steps from a realm's capital to every reachable land province (the messenger's road). */
export function hopsTo(world: GrandWorld, nation: number): Map<number, number> {
  const start = world.nations[nation]?.capital;
  const seen = new Map<number, number>();
  if (start === undefined) return seen;
  seen.set(start, 0);
  const q = [start];
  for (let i = 0; i < q.length; i++) {
    const d = seen.get(q[i]!)!;
    for (const n of world.provinces[q[i]!]!.neighbors) {
      if (world.provinces[n]!.sea || seen.has(n)) continue;
      seen.set(n, d + 1);
      q.push(n);
    }
  }
  return seen;
}

/** What a village thinks of an owner it has no history with. */
export function baselineStanding(world: GrandWorld, v: Village, key: string): Standing {
  const p = world.provinces[v.id]!;
  const k = vcfg(world).standing;
  const nation = keyNation(key);
  let race: string;
  let faith: string;
  let renown: number;
  if (nation !== null) {
    const n = world.nations[nation];
    race = n?.race ?? '';
    faith = n?.religion ?? '';
    renown = ((n?.prestige ?? 50) + (n?.legitimacy ?? 50)) / 2;
  } else {
    const c = charOf(world, Number(key.slice(1)));
    race = c?.race ?? '';
    faith = '';
    renown = 40 + (c?.prestige ?? 0) / 2;
  }
  const opinion = (race === p.race ? k.baseSameRace : k.baseOtherRace) + (!faith || faith === p.religion ? k.baseSameFaith : k.baseOtherFaith);
  return { opinion: clamp(opinion, -100, 100), trust: clamp(opinion * 0.6, -100, 100), respect: clamp((renown - 50) * 0.6, -100, 100) };
}

/** The village's attitude to an owner (a copy: the recorded one, or the baseline). */
export function standingOf(world: GrandWorld, v: Village, key: string): Standing {
  return { ...(v.standing[key] ?? baselineStanding(world, v, key)) };
}

/** Change a village's attitude to an owner (records it). */
export function bumpStanding(world: GrandWorld, v: Village, key: string, d: Partial<Standing>): void {
  const s = (v.standing[key] ??= baselineStanding(world, v, key));
  s.opinion = clamp(s.opinion + (d.opinion ?? 0), -100, 100);
  s.trust = clamp(s.trust + (d.trust ?? 0), -100, 100);
  s.respect = clamp(s.respect + (d.respect ?? 0), -100, 100);
}

/** Hard power of one owner over the village, 0..100. */
export function physicalControl(world: GrandWorld, v: Village, key: string, hops?: Map<number, number>): number {
  const p = world.provinces[v.id]!;
  const cfg = vcfg(world).control;
  const need = Math.max(1, v.pop * cfg.garrisonRatio);
  const power = (k: string): number => {
    let x = cfg.garrisonPoints * Math.min(1, garrisonOf(world, v, k) / need);
    if (keyNation(k) !== null && p.controller !== null && p.controller !== p.owner && k === nKey(p.controller)) x += cfg.occupation;
    return x;
  };
  let x = power(key);
  const nation = keyNation(key);
  if (nation !== null && p.owner === nation) {
    // The owner's writ, thinner the farther the capital (the messenger delay), and its forts.
    const e = cfgOf(world).economy;
    const h = (hops ?? hopsTo(world, nation)).get(v.id);
    const reach = h === undefined ? 0.4 : Math.max(0.3, 1 - Math.max(0, h - e.controlRange) * e.controlFalloff);
    x += cfg.writ * reach + p.fort * cfg.fortPoints;
    if (p.controller !== null && p.controller !== nation) x -= cfg.writ * reach * 0.8; // occupied: the writ no longer runs
  }
  let rivals = 0;
  for (const k of ownerKeys(world, v)) if (k !== key) rivals += power(k);
  return clamp(x - rivals * cfg.contested, 0, 100);
}

/** How much the village's leadership backs one owner, 0..100. */
export function leadershipControl(world: GrandWorld, v: Village, key: string): number {
  const cfg = vcfg(world).control;
  const s = standingOf(world, v, key);
  let x = 50 + (s.opinion * cfg.wOpinion + s.trust * cfg.wTrust + s.respect * cfg.wRespect) / 2;
  const leader = leaderIf(world, v);
  if (leader) {
    const nation = keyNation(key);
    if (nation !== null) {
      if (leader.race === world.nations[nation]?.race) x += cfg.sameRace;
      if (leader.nation === nation) x += cfg.sameFaith;
    }
    if (v.backer === key) x += cfg.sponsored;
  }
  // A shaky leader speaks for the village less: the mood of the people shows through.
  x = 50 + (x - 50) * (1 - cfg.supportShare * (1 - v.support / 100));
  return clamp(x, 0, 100);
}

export function villageControl(world: GrandWorld, v: Village, key: string, hops?: Map<number, number>): Control {
  return { physical: physicalControl(world, v, key, hops), leadership: leadershipControl(world, v, key) };
}

/** Hard power over an unfriendly village, 0..1 (lots of soldiers, little goodwill). */
export function presenceOf(c: Control): number {
  return (c.physical / 100) * (1 - c.leadership / 100);
}

/** Monthly: attitudes drift, react to how the holder rules, and the leader's support follows the mood. */
function villageMind(world: GrandWorld, v: Village, p: Province, cache: Map<number, Map<number, number>>): void {
  const cfg = vcfg(world).standing;
  const holder = holderKey(p);
  const hopsFor = (key: string) => {
    const n = keyNation(key);
    if (n === null) return undefined;
    if (!cache.has(n)) cache.set(n, hopsTo(world, n));
    return cache.get(n);
  };
  if (holder && !v.standing[holder]) v.standing[holder] = baselineStanding(world, v, holder);
  for (const key of Object.keys(v.standing)) {
    const s = v.standing[key]!;
    const base = baselineStanding(world, v, key);
    s.opinion += (base.opinion - s.opinion) * cfg.drift;
    s.trust += (base.trust - s.trust) * cfg.drift;
    s.respect += (base.respect - s.respect) * cfg.drift;
    const here = garrisonOf(world, v, key) > 0 || key === holder;
    if (!here) continue;
    const c = villageControl(world, v, key, hopsFor(key));
    const presence = presenceOf(c);
    s.opinion -= cfg.presenceOpinion * presence;
    if (key === holder) {
      if (v.food > 60 && p.unrest < 3) s.opinion += cfg.calmOpinion;
      if (p.unrest > 3) s.trust -= (cfg.unrestTrust * (p.unrest - 3)) / 3;
      const n = keyNation(key) !== null ? world.nations[keyNation(key)!] : undefined;
      if (n && n.legitimacy < 50) s.trust -= (50 - n.legitimacy) / 50;
      if (n && n.weariness > 8) s.respect -= 0.5;
      s.respect += cfg.strengthRespect * (c.physical - 50);
      // Heavy hands on a cold village breed fear and, in time, defiance.
      if (presence > 0.25) v.fear = clamp(v.fear + presence * 6, 0, 100);
      if (c.leadership < 35) v.defiance = clamp(v.defiance + (35 - c.leadership) / 10 + 1, 0, 100);
    }
    s.opinion = clamp(s.opinion, -100, 100);
    s.trust = clamp(s.trust, -100, 100);
    s.respect = clamp(s.respect, -100, 100);
  }
  const lead = vcfg(world).leader;
  const mood = clamp(30 + v.food * 0.4 + (10 - Math.min(10, p.unrest)) * 3, 0, 100);
  v.support = clamp(v.support + (mood - v.support) * lead.supportSpeed, 0, 100);
}

/** Every village's attitudes move one month. */
export function villageMindMonth(world: GrandWorld): void {
  const cache = new Map<number, Map<number, number>>();
  for (const p of world.provinces) if (!p.sea) villageMind(world, world.villages![p.id]!, p, cache);
}

// ---------------------------------------------------------------------------------------------
// Leadership diplomacy: win the leaders, back a local figure, put them in charge, or push the leader out.

export type LeadershipAction = 'gift' | 'sponsor' | 'install' | 'remove';

export function ownerOf(world: GrandWorld, actor: number): { key: string; nation: number | null; purse: () => number; pay: (g: number) => void } | null {
  const c = charOf(world, actor);
  if (!c || !c.alive) return null;
  const n = c.nation !== null ? world.nations[c.nation] : undefined;
  if (n && n.ruler === c.id) return { key: nKey(n.id), nation: n.id, purse: () => n.treasury, pay: (g) => void (n.treasury -= g) };
  return { key: `c${c.id}`, nation: null, purse: () => c.gold, pay: (g) => void (c.gold -= g) };
}

export function hopsFromOwn(world: GrandWorld, key: string, province: number, actor: number): number {
  const nation = keyNation(key);
  const starts: number[] = nation !== null ? world.provinces.filter((p) => p.owner === nation).map((p) => p.id) : [];
  const c = charOf(world, actor);
  if (c?.village) starts.push(c.village.province);
  if (!starts.length) return 99;
  const seen = new Map<number, number>(starts.map((s) => [s, 0]));
  const q = [...starts];
  for (let i = 0; i < q.length; i++) {
    const d = seen.get(q[i]!)!;
    if (q[i] === province) return d;
    for (const n of world.provinces[q[i]!]!.neighbors) {
      if (world.provinces[n]!.sea || seen.has(n)) continue;
      seen.set(n, d + 1);
      q.push(n);
    }
  }
  return 99;
}

export function leadershipProblem(world: GrandWorld, actor: number, province: number, action: string, gold: number): string | null {
  const owner = ownerOf(world, actor);
  const p = world.provinces[province];
  const v = world.villages?.[province];
  if (!owner || !p || p.sea || !v) return 'There is no village there.';
  const cfg = vcfg(world).diplomacy;
  const c = charOf(world, actor)!;
  if (c.village?.province === province) return 'You cannot buy your own village leaders: you are one of them.';
  if (hopsFromOwn(world, owner.key, province, actor) > cfg.reach) return 'That village is too far from your lands.';
  if (world.day - (v.last[`ld${owner.key}`] ?? -999) < cfg.cooldown) return `You worked on this village's leaders recently (wait ${Math.ceil(cfg.cooldown - (world.day - v.last[`ld${owner.key}`]!))} days).`;
  if (action === 'gift') {
    if (!(gold >= 5)) return 'Give at least 5 gold.';
    if (owner.purse() < Math.min(gold, cfg.maxGift)) return 'You do not have that much gold.';
    return null;
  }
  const cost = action === 'sponsor' ? cfg.sponsorCost : action === 'install' ? cfg.installCost : 0;
  if (owner.purse() < cost) return `That costs ${cost} gold.`;
  if (action === 'sponsor') return v.notables.length >= 3 && !v.notables.some((n) => n.backer === owner.key) ? 'The village has no room for another candidate.' : null;
  const n = owner.nation !== null ? world.nations[owner.nation]! : null;
  if ((action === 'install' || action === 'remove') && n && n.authority < cfg.authority) return `That needs ${cfg.authority} authority.`;
  if (action === 'install' && !v.notables.some((x) => x.backer === owner.key && charOf(world, x.char)?.alive)) return 'Back a local figure first (sponsor), then put them in charge.';
  if (action === 'remove') {
    const phys = physicalControl(world, v, owner.key);
    if (phys < 55) return `Pushing a leader out needs hard power here (physical control ${Math.round(phys)} of 55).`;
  }
  if (action !== 'install' && action !== 'remove' && action !== 'sponsor') return 'Unknown action.';
  return null;
}

/** The leadership diplomacy command. */
export function leadershipCommand(world: GrandWorld, actor: number, province: number, action: LeadershipAction, goldIn = 20): { ok: boolean; error?: string; message?: string } {
  const gold = Math.floor(Number(goldIn) || 0);
  const bad = leadershipProblem(world, actor, province, action, gold);
  if (bad) return { ok: false, error: bad };
  const owner = ownerOf(world, actor)!;
  const v = world.villages![province]!;
  const p = world.provinces[province]!;
  const cfg = vcfg(world).diplomacy;
  const n = owner.nation !== null ? world.nations[owner.nation]! : null;
  const who = n ? n.name : charOf(world, actor)!.name;
  v.last[`ld${owner.key}`] = world.day;
  if (action === 'gift') {
    const g = Math.min(gold, cfg.maxGift);
    owner.pay(g);
    const pts = g / cfg.goldPerPoint;
    bumpStanding(world, v, owner.key, { opinion: pts, trust: pts * 0.5 });
    return { ok: true, message: `The leaders of ${v.name} warm to you (+${pts.toFixed(0)} opinion).` };
  }
  if (action === 'sponsor') {
    owner.pay(cfg.sponsorCost);
    let nb = v.notables.find((x) => x.backer === owner.key && charOf(world, x.char)?.alive);
    if (!nb) {
      const c = makeNotable(world, v);
      nb = { char: c.id, support: 10, backer: owner.key };
      v.notables.push(nb);
    }
    nb.support = Math.min(90, nb.support + cfg.sponsorSupport);
    return { ok: true, message: `${charOf(world, nb.char)!.name} of ${v.name} now has your backing (support ${Math.round(nb.support)}).` };
  }
  if (n) n.authority -= cfg.authority;
  if (action === 'remove') {
    const old = leaderIf(world, v);
    v.leader = null;
    v.backer = null;
    bumpStanding(world, v, owner.key, { opinion: -20, trust: -20, respect: 5 });
    p.unrest += cfg.failUnrest;
    v.fear = clamp(v.fear + 15, 0, 100);
    v.defiance = clamp(v.defiance + 10, 0, 100);
    const next = makeNotableLeader(world, v);
    glog(world, owner.nation, 'village', `${who} pushes ${old?.name ?? 'the leader'} out of ${v.name}; ${next.name} takes the place.`, province);
    return { ok: true, message: `${old?.name ?? 'The leader'} is gone. The village is angry.` };
  }
  // install
  owner.pay(cfg.installCost);
  const nb = v.notables.find((x) => x.backer === owner.key && charOf(world, x.char)?.alive)!;
  const phys = physicalControl(world, v, owner.key);
  const chance = clamp(0.25 + phys / 200 + (nb.support - v.support) / 200, 0.05, 0.95);
  const roll = vrand(world, province, `install${nb.char}`);
  if (roll < chance) {
    const old = leaderIf(world, v);
    v.notables = v.notables.filter((x) => x !== nb);
    v.leader = nb.char;
    v.backer = owner.key;
    v.support = Math.max(40, nb.support);
    bumpStanding(world, v, owner.key, { opinion: 20, trust: 20 });
    glog(world, owner.nation, 'village', `${who} sees ${charOf(world, nb.char)!.name} installed as leader of ${v.name}${old ? `, in place of ${old.name}` : ''}.`, province);
    return { ok: true, message: `${charOf(world, nb.char)!.name} now leads ${v.name}.` };
  }
  nb.support = Math.max(0, nb.support - 15);
  bumpStanding(world, v, owner.key, { opinion: cfg.failOpinion, trust: cfg.failOpinion / 2 });
  p.unrest += cfg.failUnrest;
  glog(world, owner.nation, 'village', `${who}'s attempt to install a leader in ${v.name} failed; the people resent the meddling.`, province);
  return { ok: true, message: `The attempt failed: ${v.name} resents the meddling.` };
}

function makeNotable(world: GrandWorld, v: Village): Character {
  return makeLocal(world, v, `notable${v.notables.length}${world.day}`);
}

function makeNotableLeader(world: GrandWorld, v: Village): Character {
  const c = makeLocal(world, v, `newlead${world.day}`);
  v.leader = c.id;
  v.support = vcfg(world).leader.startSupport;
  return c;
}
