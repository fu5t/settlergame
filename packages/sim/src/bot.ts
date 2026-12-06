// Stand-in players for headless runs and tests. They only use public commands,
// exactly as a real player would. Not part of the game itself.
//   good:  builds the whole economy (storage, bread, tools, fishing, market) and plans for winter.
//   naive: only farms, woodcutter camps and houses; no storage, no crafts.
//   neglect: builds the economy like 'good' but ignores unrest, sickness and defence:
//            no guards, healer, well or watchtower, never decides events or clears dens.
//   greedy: plays like 'good' but keeps tax and work hours at the maximum.
import type { BuildingType, Realm } from '@game/shared';
import { applyCommand, canAfford, findBuildSpot } from './commands';
import type { EventEffects } from './config';
import { dayNumber, seasonOf, storageCap, storedNourishment } from './economy';
import { eventDef, missingForOption } from './events';
import { defenceOf, denStrength, guardsOnDuty, raidStrength } from './monsters';
import { buildingsOf, housingOf, villagersOf, type World } from './world';

export type BotProfile = 'good' | 'naive' | 'neglect' | 'greedy';
export const BOT_PROFILES: BotProfile[] = ['good', 'naive', 'neglect', 'greedy'];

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
}

type Want = [(c: Ctx) => boolean, BuildingType];

const PLANS: Record<BotProfile, Want[]> = {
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
    [(c) => c.free < 4 && !c.underway('house') && c.winterReady, 'house'],
    [(c) => c.count('woodcutter') < 2, 'woodcutter'],
    [(c) => c.count('sawmill') === 0, 'sawmill'],
    [(c) => c.count('farm') < 4, 'farm'],
    [(c) => c.count('storehouse') === 0, 'storehouse'],
    [(c) => c.count('granary') === 0, 'granary'],
    [(c) => c.count('mill') === 0, 'mill'],
    [(c) => c.count('bakery') === 0, 'bakery'],
    [(c) => c.count('watchtower') === 0 && c.careful, 'watchtower'],
    [(c) => c.count('well') === 0 && c.careful, 'well'],
    [(c) => c.count('healer') === 0 && c.careful, 'healer'],
    [(c) => c.count('market') === 0 && c.day > 30, 'market'],
    [(c) => c.count('mine') === 0, 'mine'],
    [(c) => c.count('smelter') === 0, 'smelter'],
    [(c) => c.count('smithy') === 0, 'smithy'],
    [(c) => c.count('fishinghut') < 2, 'fishinghut'],
    [(c) => c.count('granary') < 2 && c.day > 40, 'granary'],
    [(c) => c.count('farm') * 3 < c.pop * 0.45, 'farm'],
    [(c) => c.count('woodcutter') * 9 < c.pop, 'woodcutter'],
    [(c) => c.count('storehouse') < 2 && c.day > 45, 'storehouse'],
    [(c) => c.count('mill') < 2 && c.pop > 35, 'mill'],
    [(c) => c.count('bakery') < 2 && c.pop > 35, 'bakery'],
    [(c) => c.count('granary') < 3 && c.pop > 40, 'granary'],
    [(c) => c.count('watchtower') < 2 && c.pop > 35 && c.careful, 'watchtower'],
    [(c) => c.count('healer') < 2 && c.pop > 40 && c.careful, 'healer'],
  ],
};
// Same economy plan; 'neglect' skips the safety buildings (see `careful`).
PLANS.neglect = PLANS.good;
PLANS.greedy = PLANS.good;

/** Place at most one building that the realm needs and can afford, and adjust priorities. Returns what it placed. */
export function botTurn(world: World, realm: Realm, profile: BotProfile = 'good'): BuildingType | null {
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
  };
  const economic = profile === 'good' || profile === 'neglect' || profile === 'greedy';
  if (economic) {
    const s = seasonOf(world);
    const daysToSpring = s.index === 3 ? s.daysLeft : 0;
    const winterAhead = s.index >= 1 ? 30 * 1.15 : 0;
    // Grow freely in spring; later only if the store covers winter for one more family.
    c.winterReady = s.index === 0 || storedNourishment(world, realm) > (pop + 6) * Math.max(winterAhead, daysToSpring * 1.15) * 0.8;
    trade(c);
  }
  if (economic) planPriorities(c);
  if (economic && c.careful) {
    decideEvents(c);
    clearDens(c);
  }
  if (economic) setPolicy(c, profile);
  for (const [needed, type] of PLANS[profile]) {
    if (!needed(c)) continue;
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
  const need = c.pop * 1.15;
  if (storedNourishment(c.world, c.realm) < need * 3 && (st.coin ?? 0) > 20) {
    applyCommand(c.world, { type: 'Trade', actor: c.realm.owner, realmId: c.realm.id, resource: 'grain', amount: Math.min(40, Math.floor((st.coin ?? 0) / 1.5)) });
  }
}

/** The good player shifts people with the seasons: farm hard before winter, craft and cut wood in winter. */
function planPriorities(c: Ctx): void {
  if (c.world.tick % c.world.config.time.ticksPerDay !== 0) return;
  const s = seasonOf(c.world);
  const p = { ...c.world.config.defaultPriorities };
  const woodFull = (c.realm.stock.wood ?? 0) > storageCap(c.world, c.realm.id, 'wood') * 0.9;
  if (s.index === 3) {
    p.food = 8;
    p.fishing = 25;
    p.wood = 25;
    p.milling = 10;
    p.baking = 10;
  } else if (s.index === 2) {
    p.food = 60;
    p.milling = 10;
    p.baking = 10;
  }
  if (woodFull) p.wood = 5;
  // Enough guards to beat the strongest raid that could come (careful players only).
  p.guard = 0;
  p.healing = c.careful ? 5 : 0;
  if (c.careful) {
    // Only from shortly before the first raid can come.
    const dens = c.world.dens.filter((d) => d.realmId === c.realm.id && d.nextRaidDay - c.day <= 6);
    const worst = Math.max(0, ...dens.map((d) => raidStrength(c.world, d) + 2));
    const fromBuildings = defenceOf(c.world, c.realm).buildings;
    const want = dens.length === 0 ? 0 : Math.min(Math.ceil(c.pop * 0.25), Math.max(1, Math.ceil((worst - fromBuildings) / c.world.config.monsters.guardPower)));
    const others = Object.entries(p).reduce((s, [k, v]) => (k === 'guard' ? s : s + v), 0);
    p.guard = want === 0 ? 0 : Math.ceil((want / Math.max(1, c.pop - want)) * others) + 1;
  }
  // Only make what is needed: stop crafts whose product is plentiful.
  const st = c.realm.stock;
  if ((st.planks ?? 0) > 40) p.sawing = 0;
  if ((st.ore ?? 0) > 30) p.mining = 0;
  if ((st.metal ?? 0) > 20) p.smelting = 0;
  if ((st.tools ?? 0) > 15) p.smithing = 0;
  if ((st.flour ?? 0) > 60) p.milling = 0;
  applyCommand(c.world, { type: 'SetPriorities', actor: c.realm.owner, realmId: c.realm.id, priorities: p });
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
  if (policy.tax !== r.policy.tax || policy.rations !== r.policy.rations || policy.workHours !== r.policy.workHours) {
    applyCommand(c.world, { type: 'SetPolicy', actor: r.owner, realmId: r.id, policy });
  }
}

/** How much the stand-in player likes an option (a rough rule of thumb, not part of the game). */
const FLAG_VALUE: Record<string, number> = { blight: -30, plague_near: -12, quarantine: -4, stone_blessing: 25, schism: -10, shrine: 12, new_faith: 3, deserter: -5 };
function optionScore(c: Ctx, eff: EventEffects, cost: Record<string, number>): number {
  const price = (r: string) => (r === 'coin' ? 1 : c.world.config.resources[r]?.basePrice ?? 1);
  let s = -(eff.unrest ?? 0) * 1.5;
  for (const [r, n] of Object.entries(eff.resources ?? {})) s += n * price(r);
  for (const [r, n] of Object.entries(cost)) s -= n * price(r) * ((c.realm.stock.coin ?? 0) < 40 && r === 'coin' ? 2 : 1);
  s -= Object.values(eff.loseShare ?? {}).reduce((a, b) => a + b, 0) * 200;
  s -= (eff.steal ?? 0) * 150;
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
      const score = optionScore(c, o.effects, o.cost ?? {});
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    });
    if (best >= 0) applyCommand(c.world, { type: 'ChooseEvent', actor: c.realm.owner, realmId: c.realm.id, uid: e.uid, option: best });
  }
}

/** Attack known dens when the guards are strong enough. */
function clearDens(c: Ctx): void {
  if (c.world.tick % c.world.config.time.ticksPerDay !== 0) return;
  const power = guardsOnDuty(c.world, c.realm).length * c.world.config.monsters.guardPower;
  for (const den of c.world.dens) {
    if (den.realmId !== c.realm.id || !den.discoveredBy.includes(c.realm.id) || c.day < den.quietUntil) continue;
    if (power >= denStrength(c.world, den)) applyCommand(c.world, { type: 'ClearDen', actor: c.realm.owner, realmId: c.realm.id, denId: den.id });
  }
}
