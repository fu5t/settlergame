// Armies and war: raising regiments, marching, battles that last days,
// sieges, occupation, war score and peace. Computer rulers plan wars, hunt
// monster lairs at peace and settle the land they clear.
import type { Army, Battle, Character, GrandResult, GrandWorld, Nation, PeaceDeal, Province, Regiment, War } from '@game/shared';
import { applyPeaceTerms, cleanDeal, counterDeal, dealWords, evaluatePeaceDeal, isEmptyDeal, mirrorDeal } from './peace';
import { fightOut, fightRound, pursue, sideMen, type BattleSide } from './battle';
import type { UnitDef } from './content/units';
import { alliesOf, atWar, atWarWith } from './diplomacy';
import { neighboursOf, relationOf } from './nations';
import { mod, modsToday } from './mods';
import { fireEvent } from './events';
import { breakAway } from './player';
import { callSubjects, subjectsAfterPeace, subjectWarProblem, subjugateProblem } from './subjects';
import { cfgOf, charOf, devOf, glog, grandInt, grandRandom } from './world';

// ---- Basics ----

export function controllerOf(p: Province): number | null {
  return p.controller ?? p.owner;
}

export function warsOf(world: GrandWorld, n: number): War[] {
  return world.wars.filter((w) => w.attackers.includes(n) || w.defenders.includes(n));
}

export function armiesOf(world: GrandWorld, n: number): Army[] {
  return world.armies.filter((a) => a.nation === n);
}

export function regimentCount(world: GrandWorld, n: number): number {
  return armiesOf(world, n).reduce((s, a) => s + a.regiments.length, 0);
}

export function forceLimit(world: GrandWorld, n: Nation): number {
  const cfg = cfgOf(world).army;
  const dev = world.provinces.reduce((s, p) => s + (p.owner === n.id ? devOf(p) : 0), 0);
  return Math.floor(cfg.forceLimitBase + dev * cfg.forceLimitPerDev);
}

export function regimentPower(world: GrandWorld, r: Regiment): number {
  const u = cfgOf(world).units[r.unit];
  if (!u) return 0;
  return (r.men / 1000) * (u.melee + u.ranged + u.defence) * (0.5 + r.morale / 2) * (1 + r.xp / 200);
}

export function armyPower(world: GrandWorld, a: Army): number {
  return a.regiments.reduce((s, r) => s + regimentPower(world, r), 0);
}

/** A rough measure of how dangerous a realm is (its armies and the men it could still raise). */
export function nationPower(world: GrandWorld, n: Nation): number {
  return armiesOf(world, n.id).reduce((s, a) => s + armyPower(world, a), 0) + (n.manpower / 1000) * 1.5 + Math.max(0, n.treasury) / 40;
}

export function armyMen(a: Army): number {
  return a.regiments.reduce((s, r) => s + r.men, 0);
}

/** Units this realm can raise. */
export function unitsFor(world: GrandWorld, n: Nation): [string, UnitDef][] {
  const cfg = cfgOf(world);
  return Object.entries(cfg.units).filter(([, u]) => !u.wild && (!u.races.length || u.races.includes(n.race)) && Object.entries(u.needs).every(([f, l]) => (n.levels[f] ?? 0) >= l));
}

// ---- Moving ----

/** May this realm's armies walk into the province? */
export function canEnter(world: GrandWorld, nation: number, p: Province): boolean {
  if (p.sea) return false;
  if (p.owner === null || p.owner === nation) return true;
  if (atWarWith(world, nation, p.owner)) return true;
  const owner = world.nations[p.owner]!;
  const rel = relationOf(owner, nation);
  return rel.alliance || rel.access;
}

export function daysToEnter(world: GrandWorld, p: Province, nation?: number): number {
  const cfg = cfgOf(world);
  const n = nation === undefined ? undefined : world.nations[nation];
  const speed = n ? 1 + mod(modsToday(world, n), 'move') : 1;
  return Math.max(2, Math.round((cfg.army.daysPerProvince * (cfg.terrains[p.terrain]?.move ?? 1)) / speed));
}

/** The realm's battle modifiers from knowledge and rulers (gear, drill, terror). */
export function battleMods(world: GrandWorld, nation: number): NonNullable<BattleSide['mods']> {
  const n = world.nations[nation];
  if (!n) return {};
  const m = modsToday(world, n);
  return { melee: mod(m, 'melee'), ranged: mod(m, 'ranged'), defence: mod(m, 'defence'), morale: mod(m, 'morale'), enemyMorale: mod(m, 'enemyMorale') };
}

/** Quickest path (by days) for a realm's army; next province first. Empty when there is no way. */
export function findPath(world: GrandWorld, nation: number, from: number, to: number): number[] {
  if (from === to) return [];
  const dist = new Map<number, number>([[from, 0]]);
  const prev = new Map<number, number>();
  const open: number[] = [from];
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (dist.get(open[i]!)! < dist.get(open[bi]!)!) bi = i;
    const cur = open.splice(bi, 1)[0]!;
    if (cur === to) break;
    for (const nb of world.provinces[cur]!.neighbors) {
      const q = world.provinces[nb]!;
      if (!canEnter(world, nation, q) && nb !== to) continue;
      if (q.sea) continue;
      const d = dist.get(cur)! + daysToEnter(world, q, nation);
      if (d < (dist.get(nb) ?? Infinity)) {
        dist.set(nb, d);
        prev.set(nb, cur);
        if (!open.includes(nb)) open.push(nb);
      }
    }
  }
  if (!prev.has(to)) return [];
  const path: number[] = [];
  for (let c = to; c !== from; c = prev.get(c)!) path.unshift(c);
  return path;
}

function sendTo(world: GrandWorld, a: Army, to: number): boolean {
  if (a.at === to) {
    a.path = [];
    return true;
  }
  if (a.path.length && a.path[a.path.length - 1] === to) return true;
  const path = findPath(world, a.nation, a.at, to);
  if (!path.length) return false;
  a.path = path;
  a.progress = 0;
  a.siege = null;
  return true;
}

// ---- Raising ----

function bestGeneral(world: GrandWorld, n: Nation): number | null {
  const used = new Set(armiesOf(world, n.id).map((a) => a.general));
  const pool = [n.ruler, n.heir, ...n.council].map((id) => charOf(world, id)).filter((c): c is Character => !!c && c.alive && !c.player && !used.has(c.id));
  pool.sort((a, b) => b.mil - a.mil);
  return pool[0]?.id ?? null;
}

export function recruit(world: GrandWorld, n: Nation, unit: string, province: number): GrandResult {
  const cfg = cfgOf(world);
  const u = cfg.units[unit];
  if (!u || !unitsFor(world, n).some(([id]) => id === unit)) return { ok: false, error: 'You cannot raise that unit.' };
  const p = world.provinces[province];
  if (!p || p.owner !== n.id || controllerOf(p) !== n.id) return { ok: false, error: 'Recruit in a province you hold.' };
  if (n.treasury < u.cost) return { ok: false, error: `Costs ${u.cost} gold.` };
  if (n.manpower < u.men) return { ok: false, error: `Needs ${u.men} men (you have ${Math.floor(n.manpower)}).` };
  n.treasury -= u.cost;
  n.manpower -= u.men;
  // Every regiment fields a full company; `men` on the unit is what it draws from manpower (the dead and golems draw few).
  const reg: Regiment = { id: world.nextId++, unit, men: cfg.army.regimentSize, morale: 0.6, xp: 0 };
  let army = world.armies.find((a) => a.nation === n.id && a.at === province && !a.battle && !a.path.length && !a.retreating);
  if (!army) {
    const count = armiesOf(world, n.id).length;
    army = { id: world.nextId++, nation: n.id, name: `${['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth'][count] ?? 'New'} ${n.adjective} Host`, at: province, path: [], progress: 0, regiments: [], general: bestGeneral(world, n), siege: null, battle: null, stance: 'aggressive', retreating: false };
    world.armies.push(army);
  }
  army.regiments.push(reg);
  return { ok: true, message: `${u.name} raised in ${p.name}.` };
}

/** Units a regiment of this kind can be retrained into (the next step on the soldier tree). */
export function retrainOptions(world: GrandWorld, n: Nation, unit: string): [string, UnitDef][] {
  return unitsFor(world, n).filter(([, u]) => u.from === unit);
}

/** Price of retraining: the difference in cost, at least a little. */
export function retrainCost(world: GrandWorld, from: string, to: string): number {
  const cfg = cfgOf(world);
  return Math.max(3, Math.round((cfg.units[to]?.cost ?? 0) - (cfg.units[from]?.cost ?? 0) * 0.5));
}

/** Retrain a regiment into the next unit on its tree: it must stand in a province of its own realm, at peace there. */
export function retrain(world: GrandWorld, n: Nation, armyId: number, regimentId: number, to: string): GrandResult {
  const cfg = cfgOf(world);
  const a = world.armies.find((x) => x.id === armyId && x.nation === n.id);
  if (!a) return { ok: false, error: 'No such army.' };
  const r = a.regiments.find((x) => x.id === regimentId);
  if (!r) return { ok: false, error: 'No such regiment.' };
  if (a.battle !== null || a.path.length) return { ok: false, error: 'The army must be standing still, out of battle.' };
  const p = world.provinces[a.at]!;
  if (p.owner !== n.id || controllerOf(p) !== n.id) return { ok: false, error: 'Retrain in a province you hold.' };
  if (!retrainOptions(world, n, r.unit).some(([id]) => id === to)) return { ok: false, error: 'They cannot be retrained into that.' };
  const cost = retrainCost(world, r.unit, to);
  if (n.treasury < cost) return { ok: false, error: `Costs ${cost} gold.` };
  n.treasury -= cost;
  const was = cfg.units[r.unit]?.name ?? r.unit;
  r.unit = to;
  r.xp = Math.floor(r.xp / 2);
  r.morale = Math.min(r.morale, 0.7);
  return { ok: true, message: `${was} retrained as ${cfg.units[to]!.name}.` };
}

/** What a computer ruler raises next: a balanced host (foot, shooters, horse, pikes), the best it can afford. */
function pickUnit(world: GrandWorld, n: Nation): string | null {
  const cfg = cfgOf(world);
  const options = unitsFor(world, n).filter(([, u]) => u.cost <= n.treasury && u.men <= n.manpower);
  if (!options.length) return null;
  const have: Record<string, number> = { front: 0, ranged: 0, cavalry: 0 };
  for (const a of armiesOf(world, n.id)) for (const r of a.regiments) {
    const role = cfg.units[r.unit]?.role ?? 'infantry';
    have[role === 'ranged' || role === 'mage' ? 'ranged' : role === 'cavalry' ? 'cavalry' : 'front'] = (have[role === 'ranged' || role === 'mage' ? 'ranged' : role === 'cavalry' ? 'cavalry' : 'front'] ?? 0) + 1;
  }
  const total = have.front! + have.ranged! + have.cavalry! + 1;
  const want = { front: 0.55, ranged: 0.28, cavalry: 0.17 };
  const role = (Object.keys(want) as (keyof typeof want)[]).sort((a, b) => have[a]! / total - want[a] - (have[b]! / total - want[b]))[0]!;
  const fits = options.filter(([, u]) => (role === 'ranged' ? u.role === 'ranged' || u.role === 'mage' : role === 'cavalry' ? u.role === 'cavalry' : u.role === 'infantry' || u.role === 'spear' || u.role === 'monster'));
  const pool = fits.length ? fits : options;
  // Worth for the gold; a rich realm cares less about price (morale above 1.5 counts no more).
  const value = (u: UnitDef) => ((u.melee + u.ranged + u.defence) * Math.min(1.5, u.morale)) / (u.cost + 8 + Math.max(0, n.treasury) / 15);
  pool.sort((a, b) => value(b[1]) - value(a[1]));
  return pool[0]![0];
}

// ---- War ----

export function warName(world: GrandWorld, a: Nation, b: Nation): string {
  void world;
  return `${a.adjective}–${b.adjective} War`;
}

/** Why this war cannot be declared (empty when it can). */
export function warProblem(world: GrandWorld, a: Nation, b: Nation): string {
  if (!b.alive || a.id === b.id) return 'No such realm.';
  if (atWarWith(world, a.id, b.id)) return 'Already at war with them.';
  const rel = relationOf(a, b.id);
  if (rel.alliance) return 'They are your ally. Break the alliance first.';
  if (rel.truceUntil > world.day) return `A truce holds for ${rel.truceUntil - world.day} more days.`;
  return subjectWarProblem(world, a, b);
}

/** Best war goal: a province of theirs we claim, else their richest province next to us. */
export function warGoalFor(world: GrandWorld, a: Nation, b: Nation): Province | undefined {
  const theirs = world.provinces.filter((p) => p.owner === b.id);
  const claimed = theirs.filter((p) => p.cores.includes(a.id) || p.claims.includes(a.id));
  const border = theirs.filter((p) => p.neighbors.some((x) => world.provinces[x]!.owner === a.id));
  const pool = claimed.length ? claimed : border.length ? border : theirs;
  return pool.sort((x, y) => devOf(y) - devOf(x))[0];
}

function casusBelli(world: GrandWorld, a: Nation, b: Nation, goal: Province, justified: boolean): string {
  if (goal.cores.includes(a.id)) return `${goal.name} is a core land of ${a.name}`;
  if (goal.claims.includes(a.id)) return `${a.name} claims ${goal.name}`;
  if (relationOf(a, b.id).rival) return `${a.name} names ${b.name} its rival`;
  if (a.religion !== b.religion) return `a holy quarrel over faith`;
  return justified ? `a quarrel over ${goal.name}` : `no just cause: they simply want ${goal.name}`;
}

export function declareWar(world: GrandWorld, a: Nation, b: Nation, goalProvince?: number): GrandResult {
  const problem = warProblem(world, a, b);
  if (problem) return { ok: false, error: problem };
  const cfg = cfgOf(world);
  const goal = goalProvince !== undefined ? world.provinces[goalProvince] : warGoalFor(world, a, b);
  if (!goal || goal.owner !== b.id) return { ok: false, error: 'Pick a province of theirs as the war goal.' };
  const justified = goal.cores.includes(a.id) || goal.claims.includes(a.id) || relationOf(a, b.id).rival || a.religion !== b.religion;
  if (!justified) {
    a.stability = Math.max(-3, a.stability - cfg.war.noClaimStability);
    a.prestige = Math.max(0, a.prestige - 5);
  }
  const war: War = { id: world.nextId++, name: warName(world, a, b), attackers: [a.id], defenders: [b.id], goal: { kind: 'conquest', province: goal.id }, started: world.day, score: 0, battles: [0, 0], ticking: 0, why: casusBelli(world, a, b, goal, justified) };
  world.wars.push(war);
  relationOf(b, a.id).opinion -= 60;
  for (const x of [a, b]) {
    const r = relationOf(x, x === a ? b.id : a.id);
    r.access = false;
  }
  glog(world, null, 'war', `${a.name} declares war on ${b.name} over ${goal.name}${justified ? '' : ' (without a just cause)'}!`, goal.id);
  // Allies are called in.
  for (const ally of alliesOf(world, b)) {
    if (relationOf(ally, a.id).alliance) continue;
    if (atWarWith(world, ally.id, a.id) || war.defenders.includes(ally.id)) continue;
    if (grandRandom(world) < 0.85 && relationOf(ally, b.id).opinion > -20) {
      war.defenders.push(ally.id);
      glog(world, ally.id, 'war', `${ally.name} honours its alliance and joins ${b.name} against ${a.name}.`);
    } else {
      relationOf(ally, b.id).alliance = relationOf(b, ally.id).alliance = false;
      ally.prestige = Math.max(0, ally.prestige - 10);
      glog(world, ally.id, 'war', `${ally.name} abandons its ally ${b.name}. The alliance is broken.`);
    }
  }
  for (const ally of alliesOf(world, a)) {
    if (relationOf(ally, b.id).alliance || war.defenders.includes(ally.id) || war.attackers.includes(ally.id)) continue;
    if (grandRandom(world) < 0.6 && relationOf(ally, a.id).opinion > 20) {
      war.attackers.push(ally.id);
      glog(world, ally.id, 'war', `${ally.name} joins its ally ${a.name} in the war.`);
    }
  }
  callSubjects(world, war);
  return { ok: true, message: `War! ${war.name}.` };
}

function sideIn(war: War, n: number): 0 | 1 | null {
  return war.attackers.includes(n) ? 0 : war.defenders.includes(n) ? 1 : null;
}

/** Give a province to another realm (peace treaties). Its people and lord follow the new crown. */
export function cede(world: GrandWorld, p: Province, to: number): void {
  const from = p.owner;
  p.owner = to;
  p.controller = null;
  p.building = null;
  if (from !== null && !p.claims.includes(from)) p.claims.push(from);
  if (!p.cores.includes(to)) p.cores.push(to);
  const lord = charOf(world, p.lord);
  if (lord && !lord.player) p.lord = null;
  for (const c of world.characters) {
    if (!c.alive || !c.village || c.village.province !== p.id || c.nation === to) continue;
    // A player's village changes crowns: the new ruler knows them a little.
    c.nation = to;
    if (c.rank !== 'elder') c.rank = c.player && p.lord === c.id ? 'lord' : 'reeve';
    c.favour = 0;
    c.faction = null;
    glog(world, to, 'player', `${c.name}'s village of ${c.village.name} now answers to ${world.nations[to]!.name}.`, p.id);
  }
  if (from !== null && !world.provinces.some((q) => q.owner === from)) nationFalls(world, world.nations[from]!, to);
}

function nationFalls(world: GrandWorld, n: Nation, by: number): void {
  n.alive = false;
  world.armies = world.armies.filter((a) => a.nation !== n.id);
  for (const c of world.characters) if (c.nation === n.id && !c.village) c.nation = null;
  for (const w of world.wars) {
    w.attackers = w.attackers.filter((x) => x !== n.id);
    w.defenders = w.defenders.filter((x) => x !== n.id);
  }
  world.wars = world.wars.filter((w) => w.attackers.length && w.defenders.length);
  glog(world, null, 'war', `${n.name} is no more: its last lands fall to ${world.nations[by]?.name ?? 'its enemies'}.`);
}

/** War score for a side's leader: what a peace could demand. */
export function warScore(world: GrandWorld, war: War): number {
  const cfg = cfgOf(world).war;
  const holdOf = (mine: number[], theirs: number[]) => {
    let held = 0;
    let total = 0;
    for (const p of world.provinces) {
      if (p.owner === null || !theirs.includes(p.owner)) continue;
      total += devOf(p);
      const c = p.controller;
      if (c !== null && mine.includes(c)) held += devOf(p);
    }
    return total ? (held / total) * 100 * cfg.occupyScorePerDev * 1.5 : 0;
  };
  const occ = holdOf(war.attackers, war.defenders) - holdOf(war.defenders, war.attackers);
  const battles = Math.max(-30, Math.min(30, (war.battles[0] - war.battles[1]) * cfg.battleScore));
  return Math.max(-100, Math.min(100, Math.round(occ + battles + war.ticking)));
}

/** Score a peace would cost the loser (conquest of these provinces). */
export function peaceCost(world: GrandWorld, provinces: Province[], loserDev: number): number {
  return provinces.reduce((s, p) => s + Math.max(8, (devOf(p) / Math.max(1, loserDev)) * 150), 0);
}

/** What a computer winner asks for: land it can hold, or gold if it cannot or would rather. */
export function aiTerms(world: GrandWorld, war: War, winner: 0 | 1): 'conquer' | 'tribute' | PeaceDeal {
  const cfg = cfgOf(world);
  const w = world.nations[winner === 0 ? war.attackers[0]! : war.defenders[0]!]!;
  const l = world.nations[winner === 0 ? war.defenders[0]! : war.attackers[0]!]!;
  const sides = winner === 0 ? war.attackers : war.defenders;
  const held = world.provinces.filter((p) => p.owner === l.id && p.id !== l.capital && p.controller !== null && sides.includes(p.controller));
  const near = held.filter((p) => p.neighbors.some((id) => world.provinces[id]!.owner === w.id));
  const cap = world.provinces[l.capital];
  const capHeld = !!cap && cap.controller !== null && sides.includes(cap.controller);
  // A beaten realm with its capital taken may be made a subject instead of losing land.
  if (capHeld && cfg.subjects && !subjugateProblem(world, w, l) && grandRandom(world) < cfg.subjects.aiChance) return { provinces: [], gold: 0, clauses: ['subjugate'] };
  if (capHeld && Math.abs(war.score) >= cfg.war.annexScore) return 'conquer';
  if (!held.length) return 'tribute';
  const pers = cfg.personalities[w.ai] ?? cfg.personalities.builder!;
  // Claims, the war goal and greedy rulers favour land; a rich loser and a gentle ruler favour gold.
  let land = 0.6 + 0.3 * (pers.war - 1) + (near.length ? 0.3 : -0.3);
  if (war.goal.province !== null && held.some((p) => p.id === war.goal.province)) land += 0.4;
  if (held.some((p) => p.claims.includes(w.id) || p.cores.includes(w.id))) land += 0.3;
  if (l.treasury > 150) land -= 0.2;
  return grandRandom(world) < land ? 'conquer' : 'tribute';
}

/** One half of a signed deal: the leader of the other side than `side` hands over land, gold and terms. Returns the words for the peace message. */
function signHalf(world: GrandWorld, war: War, side: 0 | 1, terms: PeaceDeal): string[] {
  const w = world.nations[side === 0 ? war.attackers[0]! : war.defenders[0]!]!;
  const l = world.nations[side === 0 ? war.defenders[0]! : war.attackers[0]!]!;
  const take = terms.provinces.map((id) => world.provinces[id]).filter((p): p is Province => !!p && p.owner === l.id);
  const theirs = world.provinces.filter((p) => p.owner === l.id);
  if (take.some((p) => p.id === l.capital)) {
    const next = theirs.filter((p) => !take.includes(p)).sort((a, b) => devOf(b) - devOf(a))[0];
    if (next) l.capital = next.id;
  }
  for (const p of take) cede(world, p, w.id);
  const gold = Math.min(Math.max(0, Math.floor(terms.gold)), Math.max(0, Math.floor(l.treasury)));
  l.treasury -= gold;
  w.treasury += gold;
  const parts = [take.length ? `cedes ${take.map((p) => p.name).join(', ')} to ${w.name}` : '', gold ? `pays ${gold} gold to ${w.name}` : ''].filter(Boolean);
  parts.push(...applyPeaceTerms(world, war, side, terms, cede));
  return parts;
}

/** End a war. `winner` is 0 (attackers) or 1 (defenders) or null for a white peace. With a deal, `winner` is the side that made the offer. */
export function makePeace(world: GrandWorld, war: War, winner: 0 | 1 | null, terms: 'white' | 'conquer' | 'tribute' | PeaceDeal): string {
  const cfg = cfgOf(world);
  const lead = [world.nations[war.attackers[0]!]!, world.nations[war.defenders[0]!]!];
  let text = 'white peace';
  if (winner !== null && typeof terms === 'object') {
    // A deal the winner (the side that made the offer) picked: exactly this land, gold and terms, and what it gives back.
    const w = lead[winner]!;
    const l = lead[1 - winner]!;
    const got = signHalf(world, war, winner, terms);
    const gave = terms.give ? signHalf(world, war, winner === 0 ? 1 : 0, terms.give) : [];
    text = [got.length ? `${l.name} ${got.join(', ')}` : '', gave.length ? `${w.name} ${gave.join(', ')}` : ''].filter(Boolean).join('; ') || 'white peace';
    // Prestige goes to the side that comes out ahead without giving anything back.
    const up = got.length && !gave.length ? [w, l] : gave.length && !got.length ? [l, w] : null;
    if (up) {
      up[0]!.prestige = Math.min(100, up[0]!.prestige + 10);
      up[1]!.prestige = Math.max(0, up[1]!.prestige - 10);
      up[1]!.stability = Math.max(-3, up[1]!.stability - 1);
    }
  } else if (winner !== null && terms !== 'white') {
    const w = lead[winner]!;
    const l = lead[1 - winner]!;
    const score = winner === 0 ? war.score : -war.score;
    if (terms === 'conquer') {
      const loserDev = world.provinces.reduce((s, p) => s + (p.owner === l.id ? devOf(p) : 0), 0);
      const sides = winner === 0 ? war.attackers : war.defenders;
      const touches = (p: Province) => (p.neighbors.some((id) => world.provinces[id]!.owner === w.id) ? 1 : 0);
      const held = world.provinces
        .filter((p) => p.owner === l.id && p.controller !== null && sides.includes(p.controller) && p.id !== l.capital)
        .sort((a, b) => (a.id === war.goal.province ? -1 : b.id === war.goal.province ? 1 : touches(b) - touches(a) || devOf(b) - devOf(a)));
      const take: Province[] = [];
      const theirs = world.provinces.filter((p) => p.owner === l.id);
      const capital = world.provinces[l.capital];
      const capHeld = !!capital && capital.owner === l.id && capital.controller !== null && sides.includes(capital.controller);
      if (capHeld && score >= cfg.war.annexScore && theirs.every((p) => p.controller !== null && sides.includes(p.controller))) {
        // Every province and the capital are occupied: the realm is swallowed whole.
        take.push(...theirs);
      } else {
        for (const p of held) if (peaceCost(world, [...take, p], loserDev) <= Math.max(score, 10)) take.push(p);
        // A crushing win with the capital in hand may take the capital too, if the realm keeps other land.
        if (capHeld && capital && score >= cfg.war.capitalScore && theirs.length > take.length + 1) take.push(capital);
      }
      if (take.some((p) => p.id === l.capital)) {
        const rest = theirs.filter((p) => !take.includes(p));
        const next = rest.sort((a, b) => devOf(b) - devOf(a))[0];
        if (next) l.capital = next.id;
      }
      for (const p of take) cede(world, p, w.id);
      text = take.length ? `${l.name} cedes ${take.map((p) => p.name).join(', ')} to ${w.name}` : `${l.name} pays for peace`;
      if (!take.length) terms = 'tribute';
    }
    if (terms === 'tribute') {
      const gold = Math.round(Math.max(0, l.treasury) * 0.5 + 15);
      l.treasury -= gold;
      w.treasury += gold;
      text = `${l.name} pays ${gold} gold to ${w.name}`;
    }
    w.prestige = Math.min(100, w.prestige + 10);
    l.prestige = Math.max(0, l.prestige - 10);
    l.stability = Math.max(-3, l.stability - 1);
  }
  // Truces, occupations end, armies go home.
  const all = [...war.attackers, ...war.defenders];
  for (const id of all) world.nations[id]!.flags.recent_war = world.day + 1800;
  for (const a of war.attackers) for (const d of war.defenders) {
    const na = world.nations[a]!;
    const nd = world.nations[d]!;
    relationOf(na, d).truceUntil = relationOf(nd, a).truceUntil = world.day + cfg.war.truceDays;
  }
  world.wars = world.wars.filter((x) => x.id !== war.id);
  for (const p of world.provinces) {
    if (p.controller === null || !all.includes(p.controller)) continue;
    if (p.owner !== null && atWarWith(world, p.owner, p.controller)) continue;
    p.controller = null;
  }
  for (const a of world.armies) {
    if (!all.includes(a.nation)) continue;
    a.siege = null;
    const here = world.provinces[a.at]!;
    if (here.owner !== null && here.owner !== a.nation && !atWar(world, a.nation)) {
      const n = world.nations[a.nation]!;
      if (n.alive) {
        a.at = n.capital;
        a.path = [];
        a.progress = 0;
      }
    }
  }
  world.battles = world.battles.filter((b) => world.armies.some((a) => a.battle === b.id));
  subjectsAfterPeace(world, war, winner);
  glog(world, null, 'peace', `Peace in the ${war.name}: ${text}.`, war.goal.province ?? undefined);
  return text;
}

/**
 * A player ruler's peace offer. A computer leader signs, or counters with the nearest deal it would sign
 * (kept on the war as an offer to answer). A player leader gets the offer to accept, refuse or counter.
 * 'accept' and 'refuse' answer the offer waiting on the war.
 */
export function offerPeace(world: GrandWorld, n: Nation, warId: number, terms: 'white' | 'conquer' | 'tribute' | 'deal' | 'accept' | 'refuse', deal?: PeaceDeal): GrandResult {
  const war = world.wars.find((w) => w.id === warId);
  if (!war) return { ok: false, error: 'No such war.' };
  const side = sideIn(war, n.id);
  if (side === null || (side === 0 ? war.attackers[0] : war.defenders[0]) !== n.id) return { ok: false, error: 'Only the leader of a side can make peace.' };
  const other = world.nations[side === 0 ? war.defenders[0]! : war.attackers[0]!]!;
  if (terms === 'accept' || terms === 'refuse') {
    const offer = war.offer;
    if (!offer || offer.from !== other.id) return { ok: false, error: `${other.name} has not offered peace.` };
    delete war.offer;
    if (terms === 'refuse') {
      glog(world, other.id, 'peace', `${n.name} turns down your peace offer. The war goes on.`);
      return { ok: true, message: 'You turn down their offer. The war goes on.' };
    }
    const theirSide = side === 0 ? 1 : 0;
    const v = evaluatePeaceDeal(world, war, theirSide, offer.deal);
    if (v.problems.length) return { ok: false, error: `The offer no longer holds: ${v.problems.join(' ')}` };
    const text = makePeace(world, war, isEmptyDeal(offer.deal) ? null : theirSide, offer.deal);
    return { ok: true, message: `Peace: ${text}.` };
  }
  if (terms === 'deal') {
    const d = cleanDeal(deal ?? {});
    const v = evaluatePeaceDeal(world, war, side, d);
    if (v.problems.length) return { ok: false, error: v.problems.join(' ') };
    // Making an offer answers theirs: an offer of theirs still waiting is set aside.
    if (war.offer?.from === other.id) delete war.offer;
    if (charOf(world, other.ruler)?.player) {
      war.offer = { from: n.id, deal: d };
      glog(world, other.id, 'peace', `${n.name} offers peace: ${dealWords(world, d)}. Answer in the war card (World tab).`);
      return { ok: true, message: `You put your terms to ${other.name}. They answer when they can.` };
    }
    if (v.accept) {
      const text = makePeace(world, war, isEmptyDeal(d) ? null : side, d);
      return { ok: true, message: `Peace: ${text}.` };
    }
    const why = v.reasons.filter((r) => r.value < 0).map((r) => r.text).join('; ') || 'not enough war score';
    const counter = counterDeal(world, war, side, d);
    if (!counter) return { ok: true, message: `They refuse: ${why}.` };
    war.offer = { from: other.id, deal: mirrorDeal(counter) };
    return { ok: true, message: `They refuse (${why}) and counter: ${dealWords(world, war.offer.deal)}. Answer in the peace talks.` };
  }
  const mine = side === 0 ? war.score : -war.score;
  if (terms === 'white' && mine < -15) return { ok: true, message: 'They refuse: they are winning.' };
  if (terms === 'tribute' && mine < 25) return { ok: true, message: `They refuse: you need a war score of 25 (you have ${mine}).` };
  if (terms === 'conquer' && mine < 15) return { ok: true, message: `They refuse: you need a war score of at least 15 (you have ${mine}).` };
  const text = makePeace(world, war, terms === 'white' ? null : side, terms);
  return { ok: true, message: `Peace: ${text}.` };
}

// ---- Daily: marching, battles, sieges ----

function hostileArmiesAt(world: GrandWorld, nation: number, province: number): Army[] {
  return world.armies.filter((a) => a.at === province && a.nation !== nation && atWarWith(world, a.nation, nation));
}

function startBattle(world: GrandWorld, attacker: Army, province: number): void {
  const defenders = hostileArmiesAt(world, attacker.nation, province).filter((a) => !a.retreating);
  if (!defenders.length) return;
  const friends = world.armies.filter((a) => a.at === province && !a.retreating && !a.battle && !atWarWith(world, a.nation, attacker.nation) && defenders.some((d) => atWarWith(world, d.nation, a.nation)));
  const b: Battle = { id: world.nextId++, province, started: world.day, attackers: friends.map((a) => a.id), defenders: defenders.map((a) => a.id), round: 0, lost: [0, 0], story: [] };
  if (!b.attackers.includes(attacker.id)) b.attackers.push(attacker.id);
  world.battles.push(b);
  for (const id of [...b.attackers, ...b.defenders]) {
    const a = world.armies.find((x) => x.id === id)!;
    a.battle = b.id;
    a.path = [];
    a.progress = 0;
    a.siege = null;
  }
}

function retreat(world: GrandWorld, a: Army): void {
  // Back toward the nearest province of our own with no enemy in it.
  const seen = new Set([a.at]);
  const queue = [a.at];
  let home: number | null = null;
  while (queue.length && home === null) {
    const cur = queue.shift()!;
    for (const nb of world.provinces[cur]!.neighbors) {
      const p = world.provinces[nb]!;
      if (seen.has(nb) || p.sea || !canEnter(world, a.nation, p)) continue;
      seen.add(nb);
      if (controllerOf(p) === a.nation && !hostileArmiesAt(world, a.nation, nb).length) {
        home = nb;
        break;
      }
      queue.push(nb);
    }
  }
  a.retreating = true;
  a.siege = null;
  const n = world.nations[a.nation]!;
  const to = home ?? n.capital;
  a.path = findPath(world, a.nation, a.at, to);
  if (!a.path.length) a.retreating = false;
}

function battleDay(world: GrandWorld, b: Battle): void {
  const cfg = cfgOf(world);
  const p = world.provinces[b.province]!;
  const arm = (ids: number[]) => ids.map((id) => world.armies.find((a) => a.id === id)).filter((a): a is Army => !!a);
  const att = arm(b.attackers);
  const def = arm(b.defenders);
  const general = (armies: Army[]) => Math.max(0, ...armies.map((a) => charOf(world, a.general)?.mil ?? 0));
  const side = (armies: Army[], defending: boolean): BattleSide => {
    const regs = armies.flatMap((a) => a.regiments);
    return { regs, mil: general(armies), defending, routed: new Set(regs.filter((r) => r.morale <= 0.01).map((r) => r.id)), lost: 0, mods: armies[0] ? battleMods(world, armies[0].nation) : {} };
  };
  const homeSide = def.length && controllerOf(p) !== null && def.some((a) => a.nation === controllerOf(p));
  const sides: [BattleSide, BattleSide] = [side(att, !homeSide), side(def, !!homeSide)];
  const name = (armies: Army[]) => world.nations[armies[0]?.nation ?? 0]?.adjective ?? '?';
  const names: [string, string] = [name(att), name(def)];
  if (!att.length || !def.length || !sides[0].regs.length || !sides[1].regs.length) {
    // One side has melted away (merged, disbanded or starved): no battle to report.
    for (const a of [...att, ...def]) a.battle = null;
    world.battles = world.battles.filter((x) => x.id !== b.id);
    return;
  }
  const r = att.length && def.length ? fightRound(cfg, sides, b.round, p.terrain, () => grandRandom(world), names) : { broken: (att.length ? 1 : 0) as 0 | 1, story: [] as string[] };
  b.round += 1;
  b.lost[0] += sides[0].lost;
  b.lost[1] += sides[1].lost;
  for (const s of r.story) if (b.story.length < 8) b.story.push(`Day ${b.round}: ${s}`);
  let broken = r.broken as 0 | 1 | null;
  if (broken === null && b.round >= cfg.army.maxRounds) broken = sideMen(sides[0]) >= sideMen(sides[1]) ? 1 : 0;
  if (broken === null) return;
  const winner = (1 - broken) as 0 | 1;
  const killed = pursue(cfg, sides[winner], sides[broken]);
  b.lost[broken] += killed;
  const winners = winner === 0 ? att : def;
  const losers = winner === 0 ? def : att;
  for (const a of [...att, ...def]) {
    a.battle = null;
    a.regiments = a.regiments.filter((reg) => reg.men >= 50);
  }
  for (const a of winners) for (const reg of a.regiments) reg.xp = Math.min(100, reg.xp + 6);
  // A player's war band in the battle: renown and the crown's thanks for a win, shame for a rout.
  for (const a of [...winners, ...losers]) {
    const leader = a.ledBy !== undefined ? charOf(world, a.ledBy) : null;
    if (!leader) continue;
    const won = winners.includes(a);
    leader.prestige = Math.max(0, leader.prestige + (won ? 6 : -2));
    leader.favour = Math.max(-100, Math.min(100, leader.favour + (won ? 4 : 0)));
    glog(world, a.nation, 'war', `${leader.name}'s war band ${won ? 'fought and won' : 'was beaten'} at ${p.name}.`, p.id);
  }
  for (const a of losers) retreat(world, a);
  world.armies = world.armies.filter((a) => a.regiments.length);
  // War score.
  const wn = winners[0]?.nation;
  const ln = losers[0]?.nation;
  if (wn !== undefined && ln !== undefined) {
    for (const w of world.wars) {
      const sw = sideIn(w, wn);
      const sl = sideIn(w, ln);
      if (sw === null || sl === null || sw === sl) continue;
      w.battles[sw] += Math.min(3, 0.5 + (b.lost[broken] / 1000) * 0.4);
    }
  }
  const W = world.nations[wn ?? 0]!;
  const L = world.nations[ln ?? 0]!;
  const startMen = [0, 1].map((i) => (i === 0 ? att : def).reduce((t, a) => t + armyMen(a), 0) + b.lost[i as 0 | 1]);
  const fmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n)));
  const text = `Battle of ${p.name}: ${W.name} (${fmt(startMen[winner]!)}) defeats ${L.name} (${fmt(startMen[broken]!)}) after ${b.round} days. Losses ${fmt(b.lost[winner])} against ${fmt(b.lost[broken])}.${b.story.length ? ' ' + b.story.slice(0, 3).join(' ') : ''}`;
  glog(world, null, 'battle', text, p.id);
  world.battles = world.battles.filter((x) => x.id !== b.id);
}

function fightLair(world: GrandWorld, a: Army, p: Province): void {
  const cfg = cfgOf(world);
  if (!p.lair) return;
  const lair = cfg.lairs[p.lair.kind]!;
  const count = Math.max(1, Math.round(p.lair.threat / 3));
  const monsters: Regiment[] = Array.from({ length: count }, (_, i) => ({ id: -1 - i, unit: lair.unit, men: Math.round(300 + p.lair!.threat * 60), morale: 1, xp: 20 }));
  const mine: BattleSide = { regs: a.regiments, mil: charOf(world, a.general)?.mil ?? 0, defending: false, routed: new Set(a.regiments.filter((r) => r.morale <= 0.01).map((r) => r.id)), lost: 0, mods: battleMods(world, a.nation) };
  const them: BattleSide = { regs: monsters, mil: 2, defending: true, routed: new Set(), lost: 0 };
  const n = world.nations[a.nation]!;
  const res = fightOut(cfg, [mine, them], p.terrain, () => grandRandom(world), [n.adjective, lair.monsters]);
  a.regiments = a.regiments.filter((r) => r.men >= 50);
  if (res.winner === 0) {
    const loot = Math.round(lair.loot * (0.6 + grandRandom(world) * 0.8));
    n.treasury += loot;
    n.prestige = Math.min(100, n.prestige + 4);
    for (const r of a.regiments) r.xp = Math.min(100, r.xp + 8);
    glog(world, n.id, 'lair', `${a.name} destroys the ${lair.name} in ${p.name} (${mine.lost} men lost): ${loot} gold of loot. The land can now be settled.`, p.id);
    p.lair = null;
  } else {
    p.lair.threat = Math.min(15, p.lair.threat + 1);
    glog(world, n.id, 'lair', `${a.name} is thrown back by the ${lair.monsters} of ${p.name}, losing ${mine.lost} men.`, p.id);
    retreat(world, a);
  }
  if (!a.regiments.length) world.armies = world.armies.filter((x) => x.id !== a.id);
}

// ---- Rebels ----

/** How strong a rising is, on the same scale as armyPower (rebels fight like levies). */
export function rebelPower(p: Province): number {
  // Monsters fight far harder than peasants with pitchforks.
  return p.revolt ? (p.revolt.men / 1000) * 1.7 * (p.revolt.kind === 'horde' ? 2.5 : 1) : 0;
}

/** Rebels rise where unrest runs high, grow while left alone, and win if nobody comes. */
export function revoltsMonth(world: GrandWorld): void {
  const cfg = cfgOf(world);
  const rc = cfg.revolt;
  for (const p of world.provinces) {
    if (p.owner === null) {
      p.revolt = null;
      continue;
    }
    const n = world.nations[p.owner]!;
    if (p.revolt?.kind === 'horde') {
      hordeMonth(world, p);
      continue;
    }
    if (p.revolt) {
      p.revolt.men = Math.round(p.revolt.men * (1 + rc.growth));
      p.devastation = Math.min(100, p.devastation + 2);
      if (world.day - p.revolt.since >= rc.winMonths * 30) rebelsWin(world, n, p);
      continue;
    }
    if (p.unrest < rc.threshold || (p.controller !== null && p.controller !== p.owner)) continue;
    if ((n.flags[`calm_${p.id}`] ?? 0) > world.day) continue;
    if (grandRandom(world) >= (p.unrest - rc.threshold + 1) * rc.chancePerUnrest) continue;
    const kind = p.race !== n.race || p.religion !== n.religion ? 'separatists' : 'peasants';
    p.revolt = { men: Math.round(rc.startMen + devOf(p) * rc.menPerDev), since: world.day, kind };
    glog(world, n.id, 'revolt', kind === 'separatists' ? `${p.name} rises against ${n.name}: its people want to rule themselves (${p.revolt.men} rebels).` : `Peasants rise in ${p.name}, angry at ${n.name}'s lords and taxes (${p.revolt.men} rebels).`, p.id);
    // Village leaders living there must choose a side.
    for (const c of world.characters) if (c.player && c.alive && c.village?.province === p.id && c.nation === n.id) fireEvent(world, 'revolt_home', n, p.id, c.id);
  }
}

/** A monster horde burns the land, then moves on to a neighbour or melts back into the wild. */
function hordeMonth(world: GrandWorld, p: Province): void {
  const cfg = cfgOf(world);
  const h = p.revolt!;
  p.devastation = Math.min(100, p.devastation + 8);
  p.unrest += 1;
  if (world.day - h.since < cfg.war.hordeMonths * 30) return;
  const name = cfg.lairs[h.lair ?? '']?.monsters ?? 'monsters';
  const next = p.neighbors.map((id) => world.provinces[id]!).filter((q) => !q.sea && q.owner !== null && !q.revolt);
  p.revolt = null;
  h.men = Math.round(h.men * 0.75);
  if (h.men < 800 || !next.length || grandRandom(world) < 0.35) {
    glog(world, p.owner, 'raid', `The horde of ${name} leaves ${p.name} and scatters into the wilds.`, p.id);
    return;
  }
  const to = next[grandInt(world, 0, next.length - 1)]!;
  to.revolt = { ...h, since: world.day };
  glog(world, to.owner, 'raid', `The horde of ${name} moves on from ${p.name} into ${to.name} (${h.men} strong).`, to.id);
}

/** Unchecked rebels get their way: separatists break free, peasants force concessions. */
function rebelsWin(world: GrandWorld, n: Nation, p: Province): void {
  const kind = p.revolt?.kind;
  const leader = charOf(world, p.revolt?.leader ?? null);
  p.revolt = null;
  p.unrest = 0;
  n.flags[`calm_${p.id}`] = world.day + cfgOf(world).revolt.calmDays;
  // A village leader at the head of the rising wins with it.
  if (leader?.alive && leader.nation === n.id) {
    if (kind === 'separatists' && p.id !== n.capital) {
      const free = breakAway(world, n, leader);
      if (free) {
        glog(world, free.id, 'revolt', `The rising in ${p.name} is won: ${leader.name} now rules ${free.name}.`, p.id);
        return;
      }
    }
    leader.prestige += 20;
    glog(world, n.id, 'revolt', `${leader.name} led the rebels of ${p.name} to victory and is a hero of the common folk.`, p.id);
  }
  const hasPlayer = world.characters.some((c) => c.player && c.village?.province === p.id);
  if (kind === 'separatists' && p.id !== n.capital && !hasPlayer) {
    p.owner = null;
    p.controller = null;
    if (!p.claims.includes(n.id)) p.claims.push(n.id);
    glog(world, n.id, 'revolt', `${p.name} breaks free of ${n.name}. Its people now rule themselves.`, p.id);
    return;
  }
  n.stability = Math.max(-3, n.stability - 1);
  n.authority = Math.max(0, n.authority - 30);
  n.policies.centralisation = Math.max(-100, (n.policies.centralisation ?? 0) - 5);
  glog(world, n.id, 'revolt', `The rebels of ${p.name} force ${n.name} to give way: lower taxes and fewer royal officials.`, p.id);
}

/** An army of the realm marches in to put the rising down. */
function fightRevolt(world: GrandWorld, a: Army, p: Province): void {
  const cfg = cfgOf(world);
  if (!p.revolt) return;
  const n = world.nations[a.nation]!;
  const count = Math.max(1, Math.round(p.revolt.men / 1000));
  const per = Math.round(p.revolt.men / count);
  const horde = p.revolt.kind === 'horde' ? cfg.lairs[p.revolt.lair ?? ''] : undefined;
  const rebels: Regiment[] = Array.from({ length: count }, (_, i) => ({ id: -100 - i, unit: horde?.unit ?? 'levy', men: per, morale: 1, xp: horde ? 20 : 10 }));
  const mine: BattleSide = { regs: a.regiments, mil: charOf(world, a.general)?.mil ?? 0, defending: false, routed: new Set(a.regiments.filter((r) => r.morale <= 0.01).map((r) => r.id)), lost: 0, mods: battleMods(world, a.nation) };
  const them: BattleSide = { regs: rebels, mil: 1, defending: true, routed: new Set(), lost: 0 };
  const res = fightOut(cfg, [mine, them], p.terrain, () => grandRandom(world), [n.adjective, horde ? horde.monsters : 'rebel']);
  a.regiments = a.regiments.filter((r) => r.men >= 50);
  if (horde && res.winner === 0) {
    const loot = Math.round(cfg.war.hordeLoot * (0.6 + grandRandom(world) * 0.8));
    n.treasury += loot;
    n.prestige = Math.min(100, n.prestige + 6);
    glog(world, n.id, 'raid', `${a.name} destroys the horde of ${horde.monsters} in ${p.name} (${mine.lost} men lost, ${loot} gold of loot).`, p.id);
    p.revolt = null;
    for (const r of a.regiments) r.xp = Math.min(100, r.xp + 6);
  } else if (horde) {
    p.revolt.men = Math.max(400, rebels.reduce((s, r) => s + r.men, 0));
    glog(world, n.id, 'raid', `${a.name} is beaten by the horde of ${horde.monsters} in ${p.name}, losing ${mine.lost} men.`, p.id);
    retreat(world, a);
  } else if (res.winner === 0) {
    glog(world, n.id, 'revolt', `${a.name} crushes the rising in ${p.name} (${mine.lost} men lost).`, p.id);
    const leader = charOf(world, p.revolt.leader ?? null);
    if (leader?.alive && leader.nation === n.id) {
      leader.favour = Math.max(-100, leader.favour - 30);
      leader.prestige = Math.max(0, leader.prestige - 10);
      leader.gold = Math.floor(leader.gold / 2);
      glog(world, n.id, 'revolt', `${leader.name}, who led the rebels, is fined half their gold and loses the crown's trust.`, p.id);
    }
    p.revolt = null;
    p.unrest = Math.max(0, p.unrest - 3);
    n.flags[`calm_${p.id}`] = world.day + cfg.revolt.calmDays;
    for (const r of a.regiments) r.xp = Math.min(100, r.xp + 4);
  } else {
    p.revolt.men = Math.max(200, rebels.reduce((s, r) => s + r.men, 0));
    glog(world, n.id, 'revolt', `${a.name} is beaten by the rebels of ${p.name}, losing ${mine.lost} men.`, p.id);
    retreat(world, a);
  }
  if (!a.regiments.length) world.armies = world.armies.filter((x) => x.id !== a.id);
}

function siegeDay(world: GrandWorld, a: Army): void {
  const cfg = cfgOf(world).army;
  const p = world.provinces[a.at]!;
  const holder = controllerOf(p);
  const reclaim = p.owner === a.nation && holder !== a.nation;
  if (holder === null || holder === a.nation || (!reclaim && !atWarWith(world, a.nation, holder))) {
    a.siege = null;
    return;
  }
  if (hostileArmiesAt(world, a.nation, p.id).some((h) => !h.retreating)) return;
  const owner = p.owner === null ? undefined : world.nations[p.owner];
  const fort = p.fort + (owner?.capital === p.id ? 1 : 0) + (owner && p.fort > 0 ? Math.floor(mod(modsToday(world, owner), 'fort')) : 0);
  const need = fort > 0 ? cfg.siegeDays + fort * cfg.siegePerFort : Math.round(cfg.siegeDays / 3);
  if (!a.siege || a.siege.province !== p.id) a.siege = { province: p.id, days: need, progress: 0 };
  a.siege.progress += Math.min(1, a.regiments.length / 3) * (1 + mod(modsToday(world, world.nations[a.nation]!), 'siege'));
  if (a.siege.progress < need) return;
  a.siege = null;
  p.controller = reclaim ? null : a.nation;
  if (!reclaim) {
    p.devastation = Math.min(100, p.devastation + 15);
    glog(world, a.nation, 'war', `${a.name} takes ${p.name}.`, p.id);
    const leader = a.ledBy !== undefined ? charOf(world, a.ledBy) : null;
    if (leader) {
      leader.prestige += 5;
      leader.favour = Math.min(100, leader.favour + 3);
    }
    if (p.owner !== null) glog(world, p.owner, 'war', `${p.name} falls to ${world.nations[a.nation]!.name}.`, p.id);
  } else glog(world, a.nation, 'war', `${a.name} retakes ${p.name}.`, p.id);
}

/** Rebels are always fought; a monster horde only by an army that stands a chance (or a player's order to stop there). */
function dareFight(world: GrandWorld, a: Army, p: Province, stopping: boolean): boolean {
  if (p.revolt?.kind !== 'horde') return true;
  const ruler = charOf(world, world.nations[a.nation]?.ruler ?? null);
  if (ruler?.player && stopping) return true;
  return armyPower(world, a) >= rebelPower(p) * 0.9;
}

export function armiesDay(world: GrandWorld): void {
  const cfg = cfgOf(world);
  for (const b of [...world.battles]) battleDay(world, b);
  for (const a of [...world.armies]) {
    if (!world.armies.includes(a) || a.battle !== null) continue;
    if (a.path.length) {
      a.progress += 1;
      const next = world.provinces[a.path[0]!]!;
      if (!canEnter(world, a.nation, next)) {
        a.path = [];
        a.progress = 0;
        a.retreating = false;
        continue;
      }
      if (a.progress >= daysToEnter(world, next, a.nation)) {
        a.at = next.id;
        a.path.shift();
        a.progress = 0;
        if (!a.path.length) a.retreating = false;
        if (next.lair && next.owner === null && !a.retreating) {
          fightLair(world, a, next);
          continue;
        }
        if (next.revolt && next.owner === a.nation && !a.retreating && dareFight(world, a, next, !a.path.length)) {
          fightRevolt(world, a, next);
          continue;
        }
        if (!a.retreating && hostileArmiesAt(world, a.nation, a.at).some((h) => !h.retreating)) startBattle(world, a, a.at);
      }
    } else {
      const here = world.provinces[a.at]!;
      if (here.revolt && here.owner === a.nation && !a.retreating && dareFight(world, a, here, true)) fightRevolt(world, a, here);
      else if (!a.retreating && hostileArmiesAt(world, a.nation, a.at).some((h) => !h.retreating)) startBattle(world, a, a.at);
      else siegeDay(world, a);
    }
    const recover = 1 + mod(modsToday(world, world.nations[a.nation]!), 'recover');
    for (const r of a.regiments) r.morale = Math.min(1, r.morale + cfg.army.moraleRecover * 0.25 * recover);
  }
}

// ---- Monthly ----

export function warsMonth(world: GrandWorld): void {
  const cfg = cfgOf(world);
  for (const war of [...world.wars]) {
    // An earlier peace this month may have ended this war too (a realm fell).
    if (!world.wars.includes(war) || !war.attackers.length || !war.defenders.length) continue;
    const goal = war.goal.province === null ? undefined : world.provinces[war.goal.province];
    if (goal && goal.controller !== null && war.attackers.includes(goal.controller)) war.ticking = Math.min(25, war.ticking + cfg.war.goalScore);
    else war.ticking = Math.max(0, war.ticking - cfg.war.goalScore);
    war.score = warScore(world, war);
    // Computer leaders make peace when the score says so.
    const lead = [world.nations[war.attackers[0]!]!, world.nations[war.defenders[0]!]!];
    const human = (n: Nation) => !!charOf(world, n.ruler)?.player;
    const age = world.day - war.started;
    const want = age > 360 ? 25 : 35;
    const tired = Math.max(lead[0]!.weariness, lead[1]!.weariness) > 8;
    if (war.score >= want && !human(lead[0]!) && (!human(lead[1]!) || war.score >= 80)) makePeace(world, war, 0, aiTerms(world, war, 0));
    else if (war.score <= -want && !human(lead[1]!) && (!human(lead[0]!) || war.score <= -80)) makePeace(world, war, 1, aiTerms(world, war, 1));
    else if ((age > cfg.war.whitePeaceDays || (tired && age > 720)) && Math.abs(war.score) < 25 && !human(lead[0]!) && !human(lead[1]!)) makePeace(world, war, null, 'white');
  }
  // Attrition: armies bigger than the land can feed lose men.
  for (const a of world.armies) {
    const p = world.provinces[a.at]!;
    const am = modsToday(world, world.nations[a.nation]!);
    const supply = Math.max(2, Math.round((cfg.terrains[p.terrain]?.supply ?? 1) * (3 + devOf(p) / 3) * (1 + mod(am, 'supply'))));
    const attr = cfg.army.attrition * Math.max(0, 1 + mod(am, 'attrition'));
    if (a.regiments.length > supply) for (const r of a.regiments) r.men = Math.max(0, Math.round(r.men * (1 - attr * (a.regiments.length / supply))));
    if (p.owner !== a.nation) for (const r of a.regiments) r.men = Math.max(0, Math.round(r.men * (1 - attr * 0.5)));
    // Regiments at home slowly refill from manpower.
    const n = world.nations[a.nation]!;
    if (p.owner === a.nation && !a.battle) {
      for (const r of a.regiments) {
        const u = cfg.units[r.unit];
        const full = cfg.army.regimentSize;
        if (!u || r.men >= full) continue;
        const draw = u.men / full;
        const add = Math.min(full - r.men, Math.round(full * 0.1), draw > 0 ? Math.floor(n.manpower / draw) : full);
        r.men += add;
        n.manpower -= add * draw;
      }
    }
    a.regiments = a.regiments.filter((r) => r.men >= 50);
  }
  world.armies = world.armies.filter((a) => a.regiments.length);
  // Monsters raid the realms around their lairs.
  for (const p of world.provinces) {
    if (!p.lair || grandRandom(world) > p.lair.threat * cfg.war.lairRaid) continue;
    const targets = p.neighbors.map((id) => world.provinces[id]!).filter((q) => !q.sea && q.owner !== null);
    if (!targets.length) continue;
    const t = targets[grandInt(world, 0, targets.length - 1)]!;
    if (p.lair.threat >= cfg.war.hordeThreat && !t.revolt && grandRandom(world) < cfg.war.hordeChance / Math.max(0.01, p.lair.threat * cfg.war.lairRaid)) {
      // The lair spills over: a horde marches out and holds the province until driven off.
      const lairDef = cfg.lairs[p.lair.kind]!;
      t.revolt = { men: p.lair.threat * cfg.war.hordeMenPerThreat, since: world.day, kind: 'horde', lair: p.lair.kind };
      p.lair.threat = Math.max(2, Math.floor(p.lair.threat / 2));
      glog(world, null, 'raid', `A horde of ${lairDef.monsters} pours out of ${p.name} into ${t.name} (${world.nations[t.owner!]?.name ?? ''}): ${t.revolt.men} strong. Nobody is safe until an army drives them off.`, t.id);
      continue;
    }
    t.devastation = Math.min(100, t.devastation + 10 + p.lair.threat * 2);
    t.unrest += 2;
    const lair = cfg.lairs[p.lair.kind]!;
    glog(world, t.owner, 'raid', `${lair.monsters[0]!.toUpperCase()}${lair.monsters.slice(1)} from ${p.name} raid ${t.name}: farms burned, people taken.`, t.id);
  }
}

/** Yearly: lairs grow, and new ones appear in the empty wild. */
export function lairsYear(world: GrandWorld): void {
  const cfg = cfgOf(world);
  for (const p of world.provinces) {
    if (p.sea || p.owner !== null) continue;
    if (p.lair) p.lair.threat = Math.min(15, p.lair.threat + (grandRandom(world) < 0.4 ? 1 : 0));
    else if (grandRandom(world) < 0.08) {
      const kinds = Object.entries(cfg.lairs).filter(([, l]) => l.terrain.includes(p.terrain)).map(([id]) => id);
      if (!kinds.length) continue;
      p.lair = { kind: kinds[grandInt(world, 0, kinds.length - 1)]!, threat: grandInt(world, 2, 5) };
      glog(world, null, 'lair', `Something has made its lair in ${p.name}.`, p.id);
    }
  }
  // The wilds never empty: when few lairs are left, monsters creep into the hinterland of the realms
  // (rough land far from any capital), where village war bands can hunt them.
  const lairs = world.provinces.filter((p) => p.lair).length;
  const capitals = new Set(world.nations.map((n) => n.capital));
  for (let i = lairs; i < cfg.war.minLairs; i++) {
    const spots = world.provinces.filter((p) => !p.sea && !p.lair && !capitals.has(p.id) && Object.values(cfg.lairs).some((l) => l.terrain.includes(p.terrain)));
    const p = spots[grandInt(world, 0, spots.length - 1)];
    if (!p) break;
    const kinds = Object.entries(cfg.lairs).filter(([, l]) => l.terrain.includes(p.terrain)).map(([id]) => id);
    p.lair = { kind: kinds[grandInt(world, 0, kinds.length - 1)]!, threat: grandInt(world, 2, 6) };
    glog(world, p.owner, 'lair', `Monsters have made a lair in ${p.name}, deep in the countryside. Village war bands may hunt them for loot and renown.`, p.id);
  }
}

/** Settle a cleared wild province next to the realm. */
export function settle(world: GrandWorld, n: Nation, province: number): GrandResult {
  const cfg = cfgOf(world);
  const p = world.provinces[province];
  if (!p || p.sea || p.owner !== null) return { ok: false, error: 'Only wild land can be settled.' };
  if (p.lair) return { ok: false, error: 'Monsters live there. Clear the lair first.' };
  if (!p.neighbors.some((id) => world.provinces[id]!.owner === n.id)) return { ok: false, error: 'It must border your realm.' };
  if (n.treasury < cfg.army.settleCost) return { ok: false, error: `Costs ${cfg.army.settleCost} gold.` };
  n.treasury -= cfg.army.settleCost;
  p.owner = n.id;
  p.controller = null;
  p.cores = [...new Set([...p.cores, n.id])];
  glog(world, n.id, 'settle', `${n.name} settles ${p.name}.`, p.id);
  return { ok: true, message: `${p.name} is now part of ${n.name}.` };
}

// ---- Computer generals and war councils ----

export function aiWar(world: GrandWorld, n: Nation): void {
  const cfg = cfgOf(world);
  const ruler = charOf(world, n.ruler);
  if (!ruler || ruler.player) return;
  const pers = cfg.personalities[n.ai] ?? cfg.personalities.builder!;
  const wars = warsOf(world, n.id);
  const fl = forceLimit(world, n);
  const target = wars.length ? fl : Math.round(fl * (0.3 + 0.25 * pers.war));
  // Raise regiments (two at a time at most), keeping a little gold back.
  for (let i = 0; i < 2 && regimentCount(world, n.id) < target; i++) {
    const unit = pickUnit(world, n);
    if (!unit || n.treasury - cfg.units[unit]!.cost < (wars.length ? 0 : 25)) break;
    recruit(world, n, unit, n.capital);
  }
  // Retrain one old regiment a month or so, if the purse allows.
  if (!wars.length && n.treasury > 80 && grandRandom(world) < 0.3) {
    for (const a of armiesOf(world, n.id)) {
      if (a.battle !== null || a.path.length || a.ledBy !== undefined) continue;
      const r = a.regiments.find((x) => retrainOptions(world, n, x.unit).length);
      if (!r) continue;
      const best = retrainOptions(world, n, r.unit).sort((x, y) => y[1].cost - x[1].cost)[0]!;
      if (retrainCost(world, r.unit, best[0]) < n.treasury - 60) retrain(world, n, a.id, r.id, best[0]);
      break;
    }
  }
  // Armies standing together join up. (Players' war bands go their own way.)
  const mine = armiesOf(world, n.id).filter((a) => !a.battle && !a.retreating && !a.path.length && a.ledBy === undefined);
  for (const a of mine) {
    const other = mine.find((b) => b !== a && b.at === a.at && world.armies.includes(b));
    if (other && world.armies.includes(a)) {
      a.regiments.push(...other.regiments);
      world.armies = world.armies.filter((x) => x.id !== other.id);
    }
  }
  const armies = armiesOf(world, n.id).filter((a) => !a.battle && !a.retreating && a.ledBy === undefined);
  if (wars.length) {
    const enemies = new Set<number>();
    for (const w of wars) for (const e of w.attackers.includes(n.id) ? w.defenders : w.attackers) enemies.add(e);
    for (const a of armies) {
      const mePow = armyPower(world, a);
      const foes = world.armies.filter((e) => enemies.has(e.nation) && !e.retreating);
      // Fight an enemy army we can beat, if it is close.
      const prey = foes
        .map((e) => ({ e, d: Math.hypot(world.provinces[e.at]!.cx - world.provinces[a.at]!.cx, world.provinces[e.at]!.cy - world.provinces[a.at]!.cy) }))
        .filter(({ e, d }) => {
          // Bolder on home ground: enemies in our own land are met even at slight odds against us.
          const onOurLand = world.provinces[e.at]!.owner === n.id;
          return d < 45 && armyPower(world, e) * (onOurLand ? 0.85 : 1.1) < mePow;
        })
        .sort((x, y) => x.d - y.d)[0];
      if (prey && sendTo(world, a, prey.e.at)) continue;
      // Run from one we cannot.
      const danger = foes.find((e) => Math.hypot(world.provinces[e.at]!.cx - world.provinces[a.at]!.cx, world.provinces[e.at]!.cy - world.provinces[a.at]!.cy) < 20 && armyPower(world, e) > mePow * 1.8);
      if (danger) {
        sendTo(world, a, n.capital);
        continue;
      }
      if (a.siege) continue;
      // Retake our own land, then take theirs: the war goal first.
      const lost = world.provinces.filter((p) => p.owner === n.id && ((p.controller !== null && enemies.has(p.controller)) || (p.revolt && rebelPower(p) * 1.3 < mePow)));
      const goals = wars.map((w) => w.goal.province).filter((id): id is number => id !== null).map((id) => world.provinces[id]!).filter((p) => p.owner !== null && enemies.has(controllerOf(p)!));
      const theirs = world.provinces.filter((p) => p.owner !== null && enemies.has(p.owner) && enemies.has(controllerOf(p)!));
      const near = (list: Province[]) => list.sort((x, y) => Math.hypot(x.cx - world.provinces[a.at]!.cx, x.cy - world.provinces[a.at]!.cy) - Math.hypot(y.cx - world.provinces[a.at]!.cx, y.cy - world.provinces[a.at]!.cy));
      for (const p of [...near(lost), ...near(goals), ...near(theirs)].slice(0, 6)) if (sendTo(world, a, p.id)) break;
    }
    return;
  }
  // At peace: put down risings, hunt lairs near home, settle cleared land, otherwise wait at the capital.
  const risings = world.provinces.filter((p) => p.owner === n.id && p.revolt);
  for (const a of armies) {
    if (a.path.length) continue;
    const mePow = armyPower(world, a);
    const rising = risings.find((p) => rebelPower(p) * 1.3 < mePow);
    if (rising && sendTo(world, a, rising.id)) continue;
    const lair = world.provinces
      .filter((p) => p.lair && p.owner === null && p.neighbors.some((id) => world.provinces[id]!.owner === n.id) && p.lair.threat * 1.1 < mePow)
      .sort((x, y) => x.lair!.threat - y.lair!.threat)[0];
    if (lair && grandRandom(world) < 0.5 * pers.war + 0.2 && sendTo(world, a, lair.id)) continue;
    if (a.at !== n.capital) sendTo(world, a, n.capital);
  }
  if (n.treasury > cfg.army.settleCost + 40 && grandRandom(world) < 0.3 * pers.build + 0.1) {
    const land = world.provinces.find((p) => !p.sea && p.owner === null && !p.lair && p.neighbors.some((id) => world.provinces[id]!.owner === n.id));
    if (land) settle(world, n, land.id);
  }
  // Plan a war: a weaker neighbour, best with a claim or a grudge.
  if (world.day < 360 || n.stability < 0 || n.weariness > 4 || grandRandom(world) > 0.08 * pers.war) return;
  const mePow = nationPower(world, n) + alliesOf(world, n).reduce((s, x) => s + nationPower(world, x) * 0.5, 0);
  let best: { t: Nation; score: number } | null = null;
  for (const id of neighboursOf(world, n.id)) {
    const t = world.nations[id]!;
    if (warProblem(world, n, t)) continue;
    const theirPow = nationPower(world, t) + alliesOf(world, t).reduce((s, x) => s + nationPower(world, x) * 0.8, 0);
    const rel = relationOf(n, t.id);
    const claims = world.provinces.some((p) => p.owner === t.id && (p.claims.includes(n.id) || p.cores.includes(n.id)));
    const score = (mePow / Math.max(1, theirPow)) * pers.war * (claims ? 1.4 : 1) * (rel.rival ? 1.3 : 1) * (rel.opinion < -50 ? 1.2 : 1);
    if (!best || score > best.score) best = { t, score };
  }
  if (best && best.score > 1.45) declareWar(world, n, best.t);
}
