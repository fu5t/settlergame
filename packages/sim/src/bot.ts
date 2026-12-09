// Stand-in players for headless runs and tests. They only use public commands,
// exactly as a real player would. Not part of the game itself.
//   good:  builds the whole economy (storage, bread, tools, fishing, market) and plans for winter.
//   naive: only farms, woodcutter camps and houses; no storage, no crafts.
//   neglect: builds the economy like 'good' but ignores unrest, sickness and defence:
//            no guards, healer, well or watchtower, never decides events or clears dens.
//   greedy: plays like 'good' but keeps tax and work hours at the maximum.
//   stable / thrashing / adaptive: build like 'good' but differ only in how they move people:
//            stable never rebalances (only puts idle people to work), thrashing swaps
//            between two plans every 5 days, adaptive rebalances once, at the start of winter.
//            Used to check that switching costs reward steady planning.
import { expeditionPlan } from './caves';
import { equipPlan, promoteCost, troopsAction } from './troops';
import type { BuildingType, EventCtx, Headcounts, Realm, StewardRules } from '@game/shared';
import { fieldPower } from './villagewar';
import { jobCapacity } from './assign';
import { hallProblem, studyProblem, upgradeProblem, workProblem } from './growth';
import { hamletProblem } from './hamlets';
import { caravanProblem } from './market';
import { applyCommand, canAfford, findBuildSpot } from './commands';
import type { EventEffects } from './config';
import { dayNumber, seasonOf, storageCap, storedNourishment } from './economy';
import { eventDef, missingForOption } from './events';
import { denStrength, raidStrength } from './monsters';
import { squadPower } from './squads';
import { unlockedGroups, unlockedJobs } from './unlocks';
import { currentCounts, sharesToHeadcounts } from './workforce';
import { buildingsOf, housingOf, villagersOf, type World } from './world';

export type BotProfile = 'good' | 'naive' | 'neglect' | 'greedy' | 'stable' | 'thrashing' | 'adaptive';
export const BOT_PROFILES: BotProfile[] = ['good', 'naive', 'neglect', 'greedy', 'stable', 'thrashing', 'adaptive'];

interface Ctx {
  world: World;
  realm: Realm;
  pop: number;
  day: number;
  count: (type: BuildingType) => number;
  built: (type: BuildingType) => number;
  free: number;
  underway: (type: BuildingType) => boolean;
  /** Enough food put by to feed more mouths through the coming winter? */
  winterReady: boolean;
  /** Looks after safety (guards, healer, well, watchtower)? */
  careful: boolean;
  /** A steward's standing orders (stand-in players have none: they may do everything). */
  rules: StewardRules;
  /** May this kind of thing be done? */
  may: (k: 'build' | 'jobs' | 'trade' | 'events' | 'soldiers' | 'policy' | 'growth' | 'neighbours') => boolean;
  /** Coin that may be spent now (above the steward's reserve). */
  spare: () => number;
}

type Want = [(c: Ctx) => boolean, BuildingType];

const PLANS: Record<BotProfile, Want[]> = {
  stable: [],
  thrashing: [],
  adaptive: [],
  naive: [
    [(c) => c.count('woodcutter') === 0, 'woodcutter'],
    [(c) => c.count('farm') * 3 < c.pop * 0.6, 'farm'],
    [(c) => c.free < 4 && !c.underway('house'), 'house'],
    [(c) => c.count('woodcutter') * 12 < c.pop, 'woodcutter'],
  ],
  neglect: [],
  greedy: [],
  good: [
    [(c) => c.count('woodcutter') === 0, 'woodcutter'],
    [(c) => c.count('farm') < 3, 'farm'],
    [(c) => c.count('quarry') === 0, 'quarry'],
    [(c) => c.count('fishinghut') === 0, 'fishinghut'],
    [(c) => c.count('watchtower') === 0 && c.careful && c.day > 8, 'watchtower'],
    [(c) => c.free < 4 && !c.underway('house') && c.winterReady, 'house'],
    [(c) => c.count('woodcutter') < 2, 'woodcutter'],
    [(c) => c.count('sawmill') === 0, 'sawmill'],
    [(c) => c.count('farm') < 4, 'farm'],
    [(c) => c.count('storehouse') === 0, 'storehouse'],
    [(c) => c.count('granary') === 0, 'granary'],
    [(c) => c.realm.hall >= 2 && c.count('school') === 0, 'school'],
    [(c) => c.realm.hall >= 2 && c.count('shrine') === 0, 'shrine'],
    [(c) => c.count('mill') === 0, 'mill'],
    [(c) => c.count('bakery') === 0, 'bakery'],
    [(c) => c.count('well') === 0 && c.careful, 'well'],
    [(c) => c.count('healer') === 0 && c.careful, 'healer'],
    [(c) => c.count('granary') < 2 && c.day > 40, 'granary'],
    [(c) => c.count('market') === 0 && c.day > 30, 'market'],
    [(c) => c.count('mine') === 0, 'mine'],
    [(c) => c.count('smelter') === 0, 'smelter'],
    [(c) => c.count('smithy') === 0, 'smithy'],
    [(c) => c.count('fishinghut') < 2, 'fishinghut'],
    [(c) => c.count('farm') * 3 < c.pop * 0.45, 'farm'],
    [(c) => c.count('woodcutter') * 9 < c.pop, 'woodcutter'],
    [(c) => c.count('storehouse') < 2 && c.day > 45, 'storehouse'],
    [(c) => c.count('mill') < 2 && c.pop > 35, 'mill'],
    [(c) => c.count('bakery') < 2 && c.pop > 35, 'bakery'],
    [(c) => c.count('granary') < 3 && c.pop > 30 && c.day > 50, 'granary'],
    [(c) => c.count('watchtower') < 2 && c.pop > 35 && c.careful, 'watchtower'],
    [(c) => c.count('healer') < 2 && c.pop > 40 && c.careful, 'healer'],
  ],
};
// Same economy plan; 'neglect' skips the safety buildings (see `careful`).
PLANS.neglect = PLANS.good;
PLANS.greedy = PLANS.good;
PLANS.stable = PLANS.good;
PLANS.thrashing = PLANS.good;
PLANS.adaptive = PLANS.good;

/** Place at most one building that the realm needs and can afford, and adjust the workforce. Returns what it placed. */
export function botTurn(world: World, realm: Realm, profile: BotProfile = 'good', rules: StewardRules = {}): BuildingType | null {
  const all = buildingsOf(world, realm.id);
  const pop = villagersOf(world, realm.id).length;
  const c: Ctx = {
    world,
    realm,
    pop,
    day: dayNumber(world),
    count: (t) => all.filter((b) => b.type === t).length,
    built: (t) => all.filter((b) => b.type === t && b.built).length,
    free: housingOf(world, realm.id) - pop,
    underway: (t) => all.some((b) => b.type === t && !b.built),
    winterReady: true,
    careful: profile !== 'neglect',
    rules,
    may: (k) => rules[k] !== false,
    spare: () => (realm.stock.coin ?? 0) - (rules.keepCoin ?? 0),
  };
  const economic = profile !== 'naive';
  if (economic) {
    const s = seasonOf(world);
    const daysToSpring = s.index === 3 ? s.daysLeft : 0;
    const winterAhead = s.index >= 1 ? 30 * 1.15 : 0;
    // Grow freely in spring; later only if the store covers winter for one more family.
    c.winterReady = s.index === 0 || storedNourishment(world, realm) > (pop + 6) * Math.max(winterAhead, daysToSpring * 1.15) * 0.8;
    if (c.may('trade')) trade(c);
  }
  if (economic && c.may('jobs')) planWorkforce(c, profile);
  if (economic && c.careful) {
    if (c.may('events')) decideEvents(c);
    if (c.may('soldiers')) commandSquads(c);
  }
  if (economic && c.may('policy')) setPolicy(c, profile);
  if (economic && c.careful) growTurn(c);
  if (!c.may('build')) return null;
  for (const [needed, type] of PLANS[profile]) {
    if (!needed(c)) continue;
    if (rules.only && !rules.only.includes(type)) continue;
    if ((world.config.buildings[type]?.cost.coin ?? 0) > c.spare()) continue;
    const spot = findBuildSpot(world, realm, type);
    if (!spot) continue; // e.g. no shore nearby for a fishing hut
    if (!canAfford(world, realm, type)) return null; // save up for the most urgent need
    const result = applyCommand(world, { type: 'PlaceBuilding', actor: realm.owner, realmId: realm.id, building: type, x: spot.x, y: spot.y });
    return result.ok ? type : null;
  }
  return null;
}

/** The good player sells surplus for coin and buys food when short. */
function trade(c: Ctx): void {
  if (c.world.tick % c.world.config.time.ticksPerDay !== 0 || c.built('market') === 0) return;
  const st = c.realm.stock;
  const sell = (r: string, keep: number) => {
    const extra = Math.floor((st[r] ?? 0) - keep);
    if (extra >= 5) applyCommand(c.world, { type: 'Trade', actor: c.realm.owner, realmId: c.realm.id, resource: r, amount: -Math.min(extra, 20) });
  };
  if ((st.coin ?? 0) < 60) {
    sell('stone', 50);
    sell('planks', 40);
    sell('metal', 20);
    sell('wood', 120);
  }
  // Piles of wood and stone go to a far market by caravan.
  for (const r of ['wood', 'stone']) {
    if ((st[r] ?? 0) > 320 && !caravanProblem(c.world, c.realm, r, 200)) applyCommand(c.world, { type: 'Caravan', actor: c.realm.owner, realmId: c.realm.id, resource: r, amount: 200 });
  }
  const need = c.pop * 1.15;
  if (storedNourishment(c.world, c.realm) < need * 3 && c.spare() > 20) {
    applyCommand(c.world, { type: 'Trade', actor: c.realm.owner, realmId: c.realm.id, resource: 'grain', amount: Math.min(40, Math.floor(c.spare() / 1.5)) });
  }
}

/** How a stand-in player moves people between jobs. */
type Rebalance = 'seasonal' | 'never' | 'every5' | 'winter';
const REBALANCE: Record<BotProfile, Rebalance> = { good: 'seasonal', neglect: 'seasonal', greedy: 'seasonal', naive: 'never', stable: 'never', thrashing: 'every5', adaptive: 'winter' };

/** The good player's wanted split of workers (shares, not headcounts) for this season. */
function wantedShares(c: Ctx, season: number): Record<string, number> {
  const p: Record<string, number> = { food: 50, fishing: 10, wood: 20, stone: 5, mining: 5, herbs: 3, milling: 5, baking: 5, sawing: 5, smelting: 5, smithing: 5, healing: 5, build: 15, scholar: 4, mystic: 3 };
  const woodFull = (c.realm.stock.wood ?? 0) > storageCap(c.world, c.realm.id, 'wood') * 0.9;
  if (season === 3) Object.assign(p, { food: 8, fishing: 25, wood: 25, milling: 10, baking: 10 });
  else if (season === 2) Object.assign(p, { food: 60, milling: 10, baking: 10 });
  if (season === 2) p.wood = 30; // firewood for winter
  // Food running short: everyone who can fetches food.
  if (season === 3 && foodDays(c) < 10) Object.assign(p, { fishing: p.fishing! + 25, food: p.food! + 10, sawing: 0, mining: 0, smelting: 0, smithing: 0, herbs: 0 });
  if ((c.realm.stock.wood ?? 0) < 40 && !woodFull) p.wood = Math.max(p.wood!, 35);
  if (woodFull) p.wood = 5;
  // Saving stone for the next hall.
  if (c.careful && (c.realm.stock.stone ?? 0) < 130 && c.pop >= 22 && c.realm.hall < 3) p.stone = Math.max(p.stone!, 12);
  if (!c.careful) p.healing = 0;
  if ((c.realm.stock.herbs ?? 0) > 20) p.herbs = 0;
  // Only make what is needed: stop crafts whose product is plentiful.
  const st = c.realm.stock;
  if ((st.planks ?? 0) > 40) p.sawing = 0;
  if ((st.ore ?? 0) > 30) p.mining = 0;
  if ((st.metal ?? 0) > 20) p.smelting = 0;
  if ((st.tools ?? 0) > 15) p.smithing = 0;
  if ((st.flour ?? 0) > 60) p.milling = 0;
  return p;
}

/** Once a day: the town hall, a study, spells and the neighbour villages. */
function growTurn(c: Ctx): void {
  const { world, realm } = c;
  if (world.tick % world.config.time.ticksPerDay !== 0) return;
  const act = (cmd: { action: 'hall' | 'upgrade' | 'study' | 'cast'; id?: string; buildingId?: number }) => applyCommand(world, { type: 'Growth', actor: realm.owner, realmId: realm.id, ...cmd }).ok;
  const g = world.config.growth;
  if (!c.may('growth')) return neighbourTurn(c);
  // Keep a winter's food before spending on the hall. Big enough but a few goods short? Buy them at the market.
  const nextHall = g.hall[realm.hall];
  if (nextHall && c.pop >= nextHall.minPop && c.built('market') > 0 && c.spare() > 150 && c.may('trade')) {
    for (const [r, n] of Object.entries(nextHall.cost)) {
      const short = Math.ceil(n - (realm.stock[r] ?? 0));
      if (r !== 'coin' && short > 0 && short <= 40) applyCommand(world, { type: 'Trade', actor: realm.owner, realmId: realm.id, resource: r, amount: short });
    }
  }
  if (foodDays(c) > 6 && !hallProblem(world, realm)) act({ action: 'hall' });
  if (!realm.research.current) {
    const next = Object.keys(g.research).find((id) => !studyProblem(world, realm, id));
    if (next) act({ action: 'study', id: next });
  }
  const sick = villagersOf(world, realm.id).filter((v) => v.sick > 0).length;
  if (sick >= 3) act({ action: 'cast', id: 'mend' });
  if (seasonOf(world).index <= 1) act({ action: 'cast', id: 'bless' });
  // Rich enough: upgrade the busiest workplaces.
  if (c.spare() > 150 && c.day % 5 === 0) {
    const b = buildingsOf(world, realm.id).find((x) => (x.type === 'farm' || x.type === 'woodcutter' || x.type === 'fishinghut') && !upgradeProblem(world, realm, x));
    if (b) act({ action: 'upgrade', buildingId: b.id });
  }
  // Surplus piling up: spend it on town works, keeping a reserve.
  if (c.day % 7 === 3 && foodDays(c) > 10) {
    const keep: Record<string, number> = { stone: 100, wood: 80, coin: Math.max(100, c.rules.keepCoin ?? 0), planks: 30 };
    const id = ['walls', 'roads', 'gardens', 'vaults', 'statues'].find((w) => {
      const cost = g.works[w]?.levels[realm.works?.[w] ?? 0];
      return cost && !workProblem(world, realm, w) && Object.entries(cost).every(([r, n]) => (realm.stock[r] ?? 0) - n >= (keep[r] ?? 0));
    });
    if (id) applyCommand(world, { type: 'Growth', actor: realm.owner, realmId: realm.id, action: 'work', id });
  }
  neighbourTurn(c);
}

/** Neighbours: gifts while rich, a pact when friendly, and an invitation when they will come. */
function neighbourTurn(c: Ctx): void {
  const { world, realm } = c;
  if (!c.may('neighbours')) return;
  for (const h of realm.hamlets ?? []) {
    const hc = (action: 'gift' | 'pact' | 'invite' | 'aid') => !hamletProblem(world, realm, h, action) && applyCommand(world, { type: 'Hamlet', actor: realm.owner, realmId: realm.id, hamletId: h.id, action }).ok;
    if (foodDays(c) < 6 && hc('aid')) continue;
    if (hc('invite') || hc('pact')) continue;
    if (c.spare() > 80 && foodDays(c) > 12) hc('gift');
  }
}

function foodDays(c: Ctx): number {
  return storedNourishment(c.world, c.realm) / Math.max(1, c.pop * 1.15);
}

/** Soldiers wanted: enough to beat the strongest raid that is coming (careful players only, once Security is open). */
function soldiersWanted(c: Ctx): number {
  if (!c.careful || !unlockedGroups(c.world, c.realm).includes('security')) return 0;
  const dens = c.world.dens.filter((d) => d.realmId === c.realm.id && c.day >= d.quietUntil);
  const soon = dens.filter((d) => d.nextRaidDay - c.day <= 8);
  const already = c.realm.workforce.jobs.guard ?? 0;
  // At war: a fifth of the village under arms.
  if (c.realm.wars?.length) return Math.max(already, Math.ceil(c.pop * 0.2));
  if (soon.length === 0) return already;
  const worst = Math.max(...soon.map((d) => raidStrength(c.world, d) + 2));
  const need = Math.ceil(worst / (c.world.config.monsters.guardPower * 1.05)) + 1;
  return Math.min(Math.ceil(c.pop * 0.25), Math.max(already, need));
}

/** Headcounts for the realm: soldiers first, then the shares spread over the rest. */
function plan(c: Ctx, shares: Record<string, number>, soldiers: number): Headcounts {
  const cap = jobCapacity(c.world, c.realm, new Map());
  // Builders: keep a steady crew rather than hiring and firing with each site.
  cap.build = Infinity;
  delete cap.guard;
  const open = new Set(unlockedJobs(c.world, c.realm));
  for (const j of Object.keys(cap)) if (!open.has(j)) cap[j] = 0;
  const out = sharesToHeadcounts(shares, c.pop - soldiers, cap);
  if (soldiers > 0) out.guard = soldiers;
  return out;
}

/** Put the plan in place: idle people always fill gaps; whole rebalances follow the profile. */
function planWorkforce(c: Ctx, profile: BotProfile): void {
  if (c.world.tick % c.world.config.time.ticksPerDay !== 0) return;
  const mode = REBALANCE[profile];
  const s = seasonOf(c.world);
  const seasonStart = s.daysLeft === c.world.config.seasons.daysPerSeason || c.day === 0;
  const season = mode === 'never' ? 0 : mode === 'winter' ? (s.index === 3 ? 3 : 0) : s.index;
  const soldiers = soldiersWanted(c);
  const shares = wantedShares(c, season);
  // Thrashing: every other 5 days, shift a block of people from gathering into crafting and building, then back.
  if (mode === 'every5' && Math.floor(c.day / 5) % 2 === 1) Object.assign(shares, { food: shares.food! - 20, wood: shares.wood! - 5, build: shares.build! + 10, sawing: shares.sawing! + 5, milling: shares.milling! + 5, baking: shares.baking! + 5 });
  const wanted = plan(c, shares, soldiers);
  const current = c.realm.workforce.jobs;
  const cur = currentCounts(c.world, c.realm);
  const send = (jobs: Headcounts) => {
    const same = Object.keys({ ...jobs, ...current }).every((j) => (jobs[j] ?? 0) === (current[j] ?? 0));
    if (!same) applyCommand(c.world, { type: 'SetWorkforce', actor: c.realm.owner, realmId: c.realm.id, jobs });
  };
  const full =
    (mode === 'seasonal' && (seasonStart || s.dayOfSeason === 16 || (s.index === 3 && foodDays(c) < 10 && c.day % 5 === 0))) ||
    (mode === 'every5' && c.day % 5 === 0) ||
    (mode === 'winter' && seasonStart && s.index === 3) ||
    (soldiers !== (current.guard ?? 0)) ||
    // A new workplace nobody works at yet.
    Object.entries(wanted).some(([j, n]) => n > 0 && (cur[j] ?? 0) === 0 && j !== 'build');
  if (full) return send(wanted);
  // Otherwise only give the idle pool something to do, where the plan has room.
  const idle = c.pop - Object.values(current).reduce((a, b) => a + b, 0);
  if (idle <= 0) return;
  const jobs = { ...current };
  let left = idle;
  for (const [j, n] of Object.entries(wanted).sort((a, b) => b[1] - (jobs[b[0]] ?? 0) - (a[1] - (jobs[a[0]] ?? 0)))) {
    const gap = n - (jobs[j] ?? 0);
    if (gap <= 0 || left <= 0) continue;
    const add = Math.min(gap, left);
    jobs[j] = (jobs[j] ?? 0) + add;
    left -= add;
  }
  send(jobs);
}

/** Squads guard where the next raid will strike, and clear dens they can beat together. */
/** Once a day: hand out gear when it costs no more than half of what is in store, and promote soldiers who earned it. */
function armSquads(c: Ctx): void {
  if (c.world.tick % c.world.config.time.ticksPerDay !== 0) return;
  for (const s of c.realm.squads) {
    const plan = equipPlan(c.world, c.realm, s);
    if (plan.problem || plan.changes === 0) continue;
    const coin = plan.cost.coin ?? 0;
    if (coin > c.spare() * 0.5) continue;
    if (Object.entries(plan.cost).every(([r, n]) => n <= (c.realm.stock[r] ?? 0) * 0.5)) troopsAction(c.world, c.realm, { action: 'equip', squadId: s.id });
  }
  const members = c.world.villagers.filter((v) => v.realmId === c.realm.id && v.squadId !== null);
  const cost = promoteCost(c.world, members);
  if (cost > 0 && cost <= c.spare() * 0.4) troopsAction(c.world, c.realm, { action: 'promote' });
}

function commandSquads(c: Ctx): void {
  armSquads(c);
  if (c.world.tick % 60 !== 0 || c.realm.squads.length === 0) return;
  const cfg = c.world.config;
  // Leave the soldiers alone while monsters are out.
  if (c.world.monsters.some((m) => m.realmId === c.realm.id) || c.world.fights.some((f) => f.realmId === c.realm.id) || (c.world.battles ?? []).some((b) => b.realmId === c.realm.id)) return;
  const dens = c.world.dens.filter((d) => d.realmId === c.realm.id && c.day >= d.quietUntil).sort((a, b) => a.nextRaidDay - b.nextRaidDay || a.id - b.id);
  const free = c.realm.squads.filter((s) => s.state !== 'fighting' && s.order.kind !== 'attack');
  const power = free.reduce((a, s) => a + squadPower(c.world, s), 0);
  // Clear a known den when all free squads together clearly beat it and no raid is close.
  const soonest = dens[0] ? dens[0].nextRaidDay - c.day : 99;
  // Careful players clear a cave for good when their whole force comfortably outweighs every stage left (wounds carry over).
  if (c.careful && soonest > 3) {
    for (const d of c.world.dens) {
      if (d.realmId !== c.realm.id || d.cleared || !d.discoveredBy.includes(c.realm.id)) continue;
      const plan = expeditionPlan(c.world, c.realm, d);
      const left = plan.stages.slice(plan.from).reduce((a, st) => a + st.strength, 0);
      if (plan.error || plan.power < left * 1.3) continue;
      applyCommand(c.world, { type: 'ClearDen', actor: c.realm.owner, realmId: c.realm.id, denId: d.id, mode: 'expedition' });
      return;
    }
  }
  const target = dens.find((d) => d.discoveredBy.includes(c.realm.id) && power >= denStrength(c.world, d) * 1.15);
  if (target && soonest > 2) {
    applyCommand(c.world, { type: 'ClearDen', actor: c.realm.owner, realmId: c.realm.id, denId: target.id });
    return;
  }
  // Otherwise stand guard where the next warned raid will strike (split between two if both are warned).
  const warned = dens.filter((d) => d.raidAt);
  if (warned.length === 0) return;
  free.forEach((s, i) => {
    const den = warned[warned.length > 1 && i % 2 === 1 ? 1 : 0]!;
    const at = den.raidAt!;
    if (s.order.kind === 'guard' && Math.hypot(s.order.x - at.x, s.order.y - at.y) <= cfg.squads.defendRadius - 1) return;
    applyCommand(c.world, { type: 'SquadOrder', actor: c.realm.owner, realmId: c.realm.id, squadId: s.id, order: { kind: 'guard', x: at.x, y: at.y } });
  });
}

/** Tax, rations and work hours. */
function setPolicy(c: Ctx, profile: BotProfile): void {
  if (c.world.tick % c.world.config.time.ticksPerDay !== 0) return;
  const r = c.realm;
  let policy = { ...r.policy };
  if (profile === 'greedy') policy = { tax: 4, rations: 2, workHours: 4 };
  else if (profile === 'good') {
    const days = storedNourishment(c.world, r) / Math.max(1, c.pop);
    policy = { tax: r.unrest > 45 ? 1 : 2, rations: days > 30 ? 3 : 2, workHours: r.unrest > 55 ? 1 : 2 };
  }
  if (c.rules.maxTax !== undefined) policy.tax = Math.min(policy.tax, c.rules.maxTax);
  if (policy.tax !== r.policy.tax || policy.rations !== r.policy.rations || policy.workHours !== r.policy.workHours) {
    applyCommand(c.world, { type: 'SetPolicy', actor: r.owner, realmId: r.id, policy });
  }
}

/** How much the stand-in player likes an option (a rough rule of thumb, not part of the game). */
const FLAG_VALUE: Record<string, number> = { blight: -30, plague_near: -12, quarantine: -4, stone_blessing: 25, schism: -10, shrine: 12, new_faith: 3, deserter: -5 };
function optionScore(c: Ctx, eff: EventEffects, cost: Record<string, number>, ctx?: EventCtx): number {
  const price = (r: string) => (r === 'coin' ? 1 : c.world.config.resources[r]?.basePrice ?? 1);
  let s = -(eff.unrest ?? 0) * 1.5;
  for (const [r, n] of Object.entries(eff.resources ?? {})) s += n * price(r);
  for (const [r, n] of Object.entries(cost)) s -= n * price(r) * ((c.realm.stock.coin ?? 0) < 40 && r === 'coin' ? 2 : 1);
  s -= Object.values(eff.loseShare ?? {}).reduce((a, b) => a + b, 0) * 200;
  s -= (eff.steal ?? 0) * 150;
  // Cards about another village: loot is good, and giving in is wise only when they are much stronger.
  if (eff.takeN) s += (ctx?.n ?? 0) * price(eff.takeN);
  s += (eff.regard ?? 0) * 0.3;
  const other = ctx?.realm === undefined ? undefined : c.world.realms.find((r) => r.id === ctx.realm);
  if (eff.yields && other) s += fieldPower(c.world, other) >= fieldPower(c.world, c.realm) * c.world.config.schemes.tribute.powerRatio ? 500 : -50;
  if (eff.war && other) s += fieldPower(c.world, c.realm) > fieldPower(c.world, other) * 1.5 ? 20 : -100;
  s += (eff.villagers ?? 0) * 15;
  s -= (eff.sicken ?? 0) * 10;
  s += Math.min(eff.cure ?? 0, villagersOf(c.world, c.realm.id).filter((v) => v.sick > 0).length) * 8;
  s -= (eff.damage ?? 0) * 20;
  s -= (eff.threat ?? 0) * 3;
  for (const f of Object.keys(eff.setFlags ?? {})) s += FLAG_VALUE[f] ?? 0;
  return s;
}

function decideEvents(c: Ctx): void {
  for (const e of [...c.realm.events]) {
    const def = eventDef(c.world, e.event);
    if (!def) continue;
    let best = -1;
    let bestScore = -Infinity;
    def.options.forEach((o, i) => {
      if (missingForOption(c.world, c.realm, def, i).length) return;
      const score = optionScore(c, o.effects, o.cost ?? {}, e.ctx);
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    });
    if (best >= 0) applyCommand(c.world, { type: 'ChooseEvent', actor: c.realm.owner, realmId: c.realm.id, uid: e.uid, option: best });
  }
}
