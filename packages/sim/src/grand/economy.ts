// The living nation, month by month: taxes and goods, manpower, authority,
// knowledge, estates, government values drifting, unrest, buildings.
import type { GrandWorld, Nation, Province } from '@game/shared';
import { villageUnrest } from './village';
import { atWarWith, embargoBetween, embargoed } from './diplomacy';
import { mod, nationMods, skillFor, type Mods } from './mods';
import { cfgOf, charOf, devOf, glog, grandRandom } from './world';

/** Land hops from the capital to every province (through any land). */
export function hopsFromCapital(world: GrandWorld, nation: Nation): Map<number, number> {
  const seen = new Map<number, number>([[nation.capital, 0]]);
  const q = [nation.capital];
  while (q.length) {
    const c = q.shift()!;
    const d = seen.get(c)!;
    for (const n of world.provinces[c]!.neighbors) {
      const p = world.provinces[n]!;
      if (p.sea || seen.has(n)) continue;
      seen.set(n, d + 1);
      q.push(n);
    }
  }
  return seen;
}

/** How firmly the crown's orders reach a province (1 = fully), from distance: the messenger delay. */
export function controlOf(world: GrandWorld, mods: Mods, hops: number | undefined): number {
  const e = cfgOf(world).economy;
  const range = e.controlRange + mod(mods, 'controlRange');
  if (hops === undefined) return 0.4;
  return Math.max(0.3, 1 - Math.max(0, hops - range) * e.controlFalloff);
}

function localMod(world: GrandWorld, p: Province, key: string): number {
  const cfg = cfgOf(world);
  let m = 0;
  for (const b of p.buildings) m += cfg.buildings[b]?.mods[key] ?? 0;
  return m;
}

export interface ProvinceIncome {
  tax: number;
  prod: number;
  men: number;
  control: number;
  unrest: number;
  foreign: boolean;
  heretic: boolean;
}

/** One province's monthly yield for its owner (before the lord takes a share). */
export function provinceIncome(world: GrandWorld, nation: Nation, p: Province, mods: Mods, hops: number | undefined): ProvinceIncome {
  const cfg = cfgOf(world);
  const e = cfg.economy;
  const control = controlOf(world, mods, hops);
  const foreign = p.race !== nation.race;
  const heretic = p.religion !== nation.religion;
  const tol = (nation.policies.tolerance ?? 0) / 100;
  const foreignTax = foreign ? e.foreignRaceTax * (1 - Math.max(0, tol)) : 0;
  const faithTax = heretic ? e.foreignFaithTax * (1 - Math.max(0, tol)) : 0;
  const wear = 1 - p.devastation / 100;
  const occupied = (p.controller !== null && p.controller !== p.owner) || !!p.revolt;
  const tax = occupied ? 0 : p.dev.tax * e.taxPerDev * (1 + mod(mods, 'taxEff') + localMod(world, p, 'localTax')) * control * wear * (1 - foreignTax - faithTax);
  const price = cfg.goods[p.good]?.price ?? 2;
  const prod = occupied ? 0 : p.dev.prod * e.prodPerDev * price * (1 + mod(mods, 'prodEff') + localMod(world, p, 'localProd')) * control * wear;
  const men = p.revolt ? 0 : p.dev.man * e.menPerDev * (1 + mod(mods, 'manpower') + localMod(world, p, 'localMan')) * (foreign ? 0.6 : 1);
  // Unrest: strangers and heretics (unless tolerated), distance, the nation's troubles; buildings calm it.
  const unrest =
    (foreign ? 2 * (1 - tol) : 0) +
    (heretic ? 3 * (1 - tol) : 0) +
    (1 - control) * 4 +
    mod(mods, 'unrest') +
    (foreign ? mod(mods, 'foreignUnrest') : 0) +
    localMod(world, p, 'localUnrest') +
    p.devastation / 25 +
    villageUnrest(world, nation, p);
  return { tax, prod, men, control, unrest, foreign, heretic };
}

export function knowledgeCost(world: GrandWorld, level: number): number {
  const k = cfgOf(world).knowledge;
  return Math.round(k.base * k.growth ** level);
}

/** Monthly knowledge points per field, with the reasons. */
export function knowledgeGain(world: GrandWorld, nation: Nation, mods: Mods): Record<string, number> {
  const cfg = cfgOf(world);
  const k = cfg.knowledge;
  const mine = world.provinces.filter((p) => p.owner === nation.id);
  const dev = mine.reduce((s, p) => s + devOf(p), 0);
  const ruler = charOf(world, nation.ruler);
  const learnPoints = mine.reduce((s, p) => s + localMod(world, p, 'learnPoints'), 0);
  const out: Record<string, number> = {};
  const raceLearning = (field: string) => {
    // Every people living in the nation adds its gift by its share of the development.
    let sum = 0;
    for (const p of mine) {
      const race = cfg.peoples.kinds[p.race];
      const sub = race?.subraces[p.sub];
      sum += devOf(p) * (race?.learning[field] ?? 1) * (sub?.learning?.[field] ?? 1);
    }
    return dev ? sum / dev : 1;
  };
  const faith = cfg.religions[nation.religion];
  for (const [field, school] of Object.entries(cfg.schools)) {
    let pts = (dev / 10) * k.perTenDev + (ruler ? ruler[skillFor(field, school.kind)] * k.perSkill : 0) + learnPoints;
    if (school.kind === 'magic') {
      // Magic needs the land: affinity in your provinces (places of power count most).
      let aff = 0;
      for (const p of mine) aff += (p.magic[field] ?? 0) * (1 + localMod(world, p, 'learnSchool') * (p.magic[field] ? 1 : 0));
      pts = pts * Math.min(1.5, 0.15 + aff * k.affinityWeight);
      pts *= 1 + mod(mods, 'magicLearning');
    } else {
      pts *= 1 + mod(mods, 'techLearning');
    }
    if (field === 'faith') pts *= 1 + mod(mods, 'faithLearning');
    pts *= 1 + mod(mods, 'learning');
    pts *= raceLearning(field);
    pts *= faith?.learning[field] ?? 1;
    for (const e of nation.estates) {
      const l = cfg.estates[e.id]?.learning[field];
      if (l && e.loyalty >= 50) pts *= 1 + (l - 1) * (e.influence / 50);
    }
    if (nation.focus === field) pts *= 1 + k.focus;
    out[field] = Math.max(0, pts);
  }
  return out;
}

/** Discount for knowledge neighbours already have. */
function neighbourDiscount(world: GrandWorld, nation: Nation, field: string, level: number): number {
  const k = cfgOf(world).knowledge;
  const seen = new Set<number>();
  for (const p of world.provinces) {
    if (p.owner !== nation.id) continue;
    for (const n of p.neighbors) {
      const o = world.provinces[n]!.owner;
      if (o !== null && o !== nation.id) seen.add(o);
    }
  }
  let ahead = 0;
  for (const o of seen) if ((world.nations[o]!.levels[field] ?? 0) > level) ahead++;
  return Math.min(k.neighbourMax, ahead * k.neighbourDiscount);
}

/** The player Reeve whose village stands in this (lordless) province, if any. */
function reeveOf(world: GrandWorld, p: Province) {
  if (p.lord !== null && p.lord !== undefined) return undefined;
  return world.characters.find((c) => c.alive && c.player && c.rank === 'reeve' && c.village?.province === p.id && c.nation === p.owner);
}

/** Taxes, goods, upkeep, manpower, authority and knowledge for one nation. */
export function nationMonth(world: GrandWorld, nation: Nation): void {
  const cfg = cfgOf(world);
  const e = cfg.economy;
  const mods = nationMods(world, nation);
  const hops = hopsFromCapital(world, nation);
  const ledger: Record<string, number> = {};
  const add = (k: string, v: number) => (ledger[k] = (ledger[k] ?? 0) + v);
  let maxMen = 0;
  const paid = new Map<number, number>();
  for (const p of world.provinces) {
    if (p.owner !== nation.id) continue;
    const inc = provinceIncome(world, nation, p, mods, hops.get(p.id));
    // A Reeve has no province of their own but collects the one their village stands in.
    const lord = charOf(world, p.lord) ?? reeveOf(world, p);
    const share = lord ? (cfg.ranks[lord.rank]?.taxShare ?? 0.35) : 0;
    add('Taxes', inc.tax * (1 - share));
    add('Goods and trade', inc.prod * (1 - share * 0.5));
    if (lord) {
      const cut = inc.tax * share + inc.prod * share * 0.5;
      lord.gold += cut;
      if (lord.player) paid.set(lord.id, (paid.get(lord.id) ?? 0) + cut);
    }
    maxMen += inc.men;
    // Unrest moves toward its target; development heals and grows slowly in peace.
    p.unrest += (inc.unrest - p.unrest) * 0.25;
    if (p.devastation > 0) p.devastation = Math.max(0, p.devastation - 2);
  }
  for (const c of world.characters) if (c.player && c.nation === nation.id) c.rankIncome = paid.get(c.id) ?? 0;
  // Trade pacts: both partners earn from the smaller one's goods, more when the partner sells what we lack.
  const myGoods = ledger['Goods and trade'] ?? 0;
  for (const [id, rel] of Object.entries(nation.relations)) {
    if (!rel.trade) continue;
    const o = world.nations[Number(id)];
    if (!o?.alive || atWarWith(world, nation.id, o.id) || embargoBetween(world, nation, o)) continue;
    const theirs = o.ledger?.['Goods and trade'] ?? myGoods;
    const mineSet = new Set(world.provinces.filter((p) => p.owner === nation.id).map((p) => p.good));
    const theirList = world.provinces.filter((p) => p.owner === o.id).map((p) => p.good);
    const fresh = theirList.length ? theirList.filter((g) => !mineSet.has(g)).length / theirList.length : 0;
    add('Trade pacts', Math.min(myGoods, theirs) * cfg.diplomacy.tradeShare * (1 + cfg.diplomacy.tradeNewGood * fresh));
  }
  // Embargoes on us: each realm that bars us costs a share of our trade-pact income (at most two count).
  const barred = Math.min(2, Object.values(world.nations).filter((o) => o.alive && embargoed(world, o, nation.id)).length);
  if (barred) add('Trade embargo', -Math.max(0, myGoods) * cfg.diplomacy.embargoCut * barred);
  // Upkeep.
  const regiments = world.armies.filter((a) => a.nation === nation.id && a.ledBy === undefined).reduce((s, a) => s + a.regiments.reduce((t, r) => t + (cfg.units[r.unit]?.upkeep ?? 1), 0), 0);
  if (regiments) add('Army upkeep', -regiments * e.regimentUpkeep * (1 + mod(mods, 'upkeep')));
  const forts = world.provinces.filter((p) => p.owner === nation.id && p.buildings.includes('fort')).length;
  if (forts) add('Fort upkeep', -forts * e.fortUpkeep);
  if (nation.treasury < 0) add('Interest on debt', nation.treasury * e.debtInterest);
  let net = 0;
  for (const v of Object.values(ledger)) net += v;
  nation.treasury += net;
  ledger.Balance = net;
  nation.ledger = ledger;
  // Manpower regrows toward its maximum.
  const regrow = maxMen / (e.manpowerRegrowYears * 12);
  nation.manpower = Math.min(maxMen, nation.manpower + regrow);
  // Authority.
  const ruler = charOf(world, nation.ruler);
  nation.authority = Math.min(e.authorityCap, nation.authority + Math.max(0, e.authorityBase * (1 + mod(mods, 'authority')) + (ruler ? ruler.adm * 0.3 : 0)));
  // Legitimacy drifts toward 70; prestige toward 0.
  nation.legitimacy += (70 + mod(mods, 'legitimacy') * 10 - nation.legitimacy) * 0.03;
  nation.prestige += (mod(mods, 'prestige') * 5 - nation.prestige) * 0.02;
  // Knowledge.
  const gain = knowledgeGain(world, nation, mods);
  for (const [field, pts] of Object.entries(gain)) {
    const level = nation.levels[field] ?? 0;
    const levels = cfg.knowledge.fields[field] ?? [];
    if (level >= levels.length) continue;
    nation.research[field] = (nation.research[field] ?? 0) + pts;
    const cost = knowledgeCost(world, level) * (1 - neighbourDiscount(world, nation, field, level));
    if (nation.research[field]! >= cost) {
      nation.research[field]! -= cost;
      nation.levels[field] = level + 1;
      const l = levels[level]!;
      glog(world, nation.id, 'knowledge', `${nation.name} learned ${cfg.schools[field]!.name} ${level + 1}: ${l.name}. ${l.desc}`);
    }
  }
  // Estates: loyalty drifts toward what the government's values give them.
  for (const est of nation.estates) {
    let target = 50;
    for (const [pid, value] of Object.entries(nation.policies)) target += ((cfg.policies[pid]?.estates[est.id] ?? 0) * value) / 5;
    for (const pr of est.privileges) target += (cfg.privileges[pr]?.loyalty ?? 0) * 0.5;
    est.loyalty += (Math.max(0, Math.min(100, target)) - est.loyalty) * 0.05;
    let inf = 35;
    for (const pr of est.privileges) inf += cfg.privileges[pr]?.influence ?? 0;
    est.influence += (Math.min(100, inf) - est.influence) * 0.03;
    if (est.influence > 70 && est.loyalty < 30 && grandRandom(world) < 0.08) {
      nation.stability = Math.max(-3, nation.stability - 1);
      nation.authority = Math.max(0, nation.authority - 40);
      glog(world, nation.id, 'estate', `The ${cfg.estates[est.id]?.name ?? est.id} defy the crown in ${nation.name}: stability falls. Grant them a privilege or win back their loyalty.`);
    }
  }
  // Government values drift slowly back toward the nation's lean (race, faith, history).
  for (const [pid, value] of Object.entries(nation.policies)) {
    const lean = cfg.policies[pid]?.raceLean[nation.race] ?? 0;
    nation.policies[pid] = value + ((lean - value) * cfg.policyDrift) / 12;
  }
  // War-weariness fades in peace.
  const atWar = world.wars.some((w) => w.attackers.includes(nation.id) || w.defenders.includes(nation.id));
  nation.weariness = atWar ? Math.min(20, nation.weariness + cfg.war.wearinessPerMonth) : Math.max(0, nation.weariness - 0.5);
}

/** Yearly: development grows a little in calm, rich provinces. */
export function provincesYear(world: GrandWorld): void {
  for (const p of world.provinces) {
    if (p.sea || p.owner === null) continue;
    const calm = p.unrest < 3 && p.devastation < 10;
    if (calm && grandRandom(world) < 0.12) {
      const k = (['tax', 'prod', 'man'] as const)[Math.floor(grandRandom(world) * 3)]!;
      p.dev[k] += 1;
    }
  }
}
