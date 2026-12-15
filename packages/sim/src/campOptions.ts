// Scouting and camp options: what you can do about a living camp besides marching in.
// A scout report is a snapshot (headcount, leader, the daily routine) that goes stale. With a fresh one you
// can wait for the patrol to leave, ambush the patrol on its route, or bait part of the camp out. Without
// one you can still pay the camp off (it leaves you alone for a while) or trade with it (it grows bolder).
// No random draws: everything follows from the den, the hour and config.
import type { DenBattle as Battle, CampScout, Den, Foe, Realm, Tile } from '@game/shared';
import { campKind, campSpot, isOutRole } from './camps';
import { dayNumber, eat, storedNourishment } from './economy';
import { log } from './log';
import { distance } from './map';
import { dealWithDen, denLabel, monstersName } from './monsters';
import { freeSquad, orderSquad } from './squads';
import type { World } from './world';

export type CampOptionId = 'scout' | 'attack' | 'wait' | 'ambush' | 'lure' | 'bribe' | 'trade' | 'expedition';

export interface CampOptionInfo {
  id: CampOptionId;
  label: string;
  desc: string;
  /** What it costs, in words ("" = nothing). */
  cost: string;
  /** Why it cannot be done now (null = it can). */
  problem: string | null;
}

/** The scout report this realm holds on a den, with its age in days and whether it is stale. */
export function scoutReport(world: World, den: Den, realmId: number): { report: CampScout; age: number; stale: boolean } | null {
  const report = den.scout;
  if (!report || report.realmId !== realmId) return null;
  const age = dayNumber(world) - report.day;
  return { report, age, stale: age > world.config.monsters.camps.options.staleDays };
}

/** A squad close to a den takes stock of its camp and writes a report. */
export function scoutCamp(world: World, realm: Realm, den: Den): void {
  const camp = den.camp;
  const kind = campKind(world, den);
  if (!camp || !kind) return;
  den.scout = {
    realmId: realm.id,
    day: dayNumber(world),
    size: camp.occupants.length,
    outers: camp.occupants.filter((o) => isOutRole(o.role)).length,
    chief: camp.occupants.find((o) => o.role === 'chief')?.name ?? null,
    outFrom: kind.outFrom,
    outTo: kind.outTo,
    sleepFrom: kind.sleepFrom,
    sleepTo: kind.sleepTo,
  };
  log(world, realm.id, 'squad', `Scouts report on ${denLabel(world, den)}: ${reportText(world, den, den.scout)}`, { x: den.x, y: den.y, denId: den.id });
}

const hh = (h: number): string => `${String(h).padStart(2, '0')}:00`;

/** "6 live there, 2 go out between 19:00 and 05:00, led by Grubnak." */
export function reportText(world: World, den: Den, r: CampScout): string {
  const kind = campKind(world, den);
  const out = r.outers ? `${r.outers} ${kind?.outText ?? 'go out'} between ${hh(r.outFrom)} and ${hh(r.outTo)}` : 'nobody goes out';
  return `${r.size} live there, ${out}; they sleep ${hh(r.sleepFrom)} to ${hh(r.sleepTo)}${r.chief ? `, led by ${r.chief}` : ''}.`;
}

function costText(world: World, cost: Record<string, number>): string {
  return Object.entries(cost)
    .map(([r, n]) => `${n} ${world.config.resources[r]?.name?.toLowerCase() ?? r}`)
    .join(' and ');
}

function bribeCost(world: World, den: Den): number {
  return Math.max(1, den.camp?.occupants.length ?? 1) * world.config.monsters.camps.options.bribePerHead;
}

function canAfford(world: World, realm: Realm, cost: Record<string, number>): boolean {
  return Object.entries(cost).every(([r, n]) => (realm.stock[r] ?? 0) >= n);
}

/** The options for one camp, each with its cost and why it is closed (the pop-up shows this; the server checks again). */
export function campOptions(world: World, realm: Realm, den: Den): CampOptionInfo[] {
  const o = world.config.monsters.camps.options;
  const sc = scoutReport(world, den, realm.id);
  const closed = den.cleared ? 'It is cleared for good.' : dayNumber(world) < den.quietUntil ? 'It is empty: cleared recently.' : den.expedition ? 'An expedition is under way.' : null;
  const needFresh = !sc ? 'Send scouts first to learn the camp.' : sc.stale ? `The scout report is ${sc.age} days old: scout again.` : null;
  const noOut = sc && !sc.report.outers ? 'Nobody in this camp ever goes out.' : null;
  const free = freeSquad(world, realm, den) ? null : 'No free squad.';
  const trade = o.tradeCost;
  const out: CampOptionInfo[] = [
    { id: 'scout', label: 'Scout', desc: 'Send the nearest free squad to look: headcount, leader and routine.', cost: '', problem: closed ?? free },
    { id: 'attack', label: 'Attack now', desc: 'March in. Whoever is home fights, and out-goers close enough hurry back.', cost: '', problem: closed ?? free },
    { id: 'wait', label: 'Wait for the patrol to leave', desc: `The squads set out once the camp's out-goers have really walked off, so fewer defend it (gives up after ${o.waitDays} days).`, cost: '', problem: closed ?? needFresh ?? noOut ?? free },
    { id: 'ambush', label: 'Ambush the patrol', desc: 'Catch the out-goers on their route, away from the camp and by surprise. Only they fight.', cost: '', problem: closed ?? needFresh ?? noOut ?? free },
    { id: 'lure', label: 'Lure some out', desc: `Leave bait: about ${Math.round(o.lureShare * 100)}% of the home camp comes out to it, the rest stay inside.`, cost: `${o.lureBait} food`, problem: closed ?? needFresh ?? free ?? (storedNourishment(world, realm) >= o.lureBait ? null : 'Not enough food for bait.') },
    { id: 'bribe', label: 'Pay them off', desc: `They leave you alone for ${o.bribeDays} days (and stop robbing your carts), and prey on others instead.`, cost: costText(world, { coin: bribeCost(world, den) }), problem: closed ?? (canAfford(world, realm, { coin: bribeCost(world, den) }) ? null : 'Not enough coin.') },
    { id: 'trade', label: 'Trade with them', desc: `Buy their goods for ${o.tradeDays} days of peace. Your coin makes them stronger.`, cost: costText(world, trade), problem: closed ?? (canAfford(world, realm, trade) ? null : 'Not enough coin.') },
  ];
  return out;
}

/** Carry out one option for a realm. Returns an error or null. */
export function campOption(world: World, realm: Realm, denId: number, option: string, by: string): string | null {
  const den = world.dens.find((d) => d.id === denId);
  if (!den || !den.discoveredBy.includes(realm.id)) return 'You do not know of that camp.';
  const info = campOptions(world, realm, den).find((i) => i.id === option);
  if (!info) return 'Unknown camp option.';
  if (info.problem) return info.problem;
  const o = world.config.monsters.camps.options;
  const day = dayNumber(world);
  const name = denLabel(world, den);
  switch (info.id) {
    case 'scout': {
      const squad = freeSquad(world, realm, den);
      return squad ? orderSquad(world, realm, squad.id, { kind: 'scout', x: den.x, y: den.y }, by) : 'No free squad.';
    }
    case 'attack':
      return dealWithDen(world, realm, den.id, by);
    case 'wait':
      den.plan = { realmId: realm.id, kind: 'wait', until: day + o.waitDays };
      log(world, realm.id, 'squad', `Your squads will move on ${name} when its ${monstersName(world, den).toLowerCase()} go out (${hh(den.scout!.outFrom)}). If they have not by day ${den.plan.until + 1}, the plan lapses.`, { x: den.x, y: den.y, denId: den.id });
      return null;
    case 'ambush':
    case 'lure': {
      if (info.id === 'lure') eat(world, realm, o.lureBait);
      const err = dealWithDen(world, realm, den.id, by);
      if (err) return err;
      den.plan = { realmId: realm.id, kind: info.id, until: day + o.planDays };
      return null;
    }
    case 'bribe': {
      realm.stock.coin = (realm.stock.coin ?? 0) - bribeCost(world, den);
      den.truce = { realmId: realm.id, until: day + o.bribeDays, kind: 'paid' };
      den.nextRaidDay = Math.max(den.nextRaidDay, den.truce.until);
      log(world, realm.id, 'raid', `You paid off ${name}: its ${monstersName(world, den).toLowerCase()} will leave you alone for ${o.bribeDays} days. They will prey on others instead.`, { x: den.x, y: den.y, denId: den.id });
      return null;
    }
    case 'trade': {
      for (const [r, n] of Object.entries(o.tradeCost)) realm.stock[r] = (realm.stock[r] ?? 0) - n;
      const kind = world.config.monsters.kinds[den.kind];
      const got: Record<string, number> = {};
      for (const [r, chance] of Object.entries(kind?.drops ?? {})) if (r !== 'coin') got[r] = Math.round(3 + chance * o.tradeGoods);
      for (const [r, n] of Object.entries(got)) realm.stock[r] = (realm.stock[r] ?? 0) + n;
      den.threat = Math.min(world.config.monsters.maxThreat, den.threat + o.tradeThreat);
      den.truce = { realmId: realm.id, until: day + o.tradeDays, kind: 'trade' };
      den.nextRaidDay = Math.max(den.nextRaidDay, den.truce.until);
      log(world, realm.id, 'raid', `You traded with ${name}: ${Object.keys(got).length ? costText(world, got) + ' came back' : 'nothing worth having'}. They are friendly for ${o.tradeDays} days, but your coin makes them stronger.`, { x: den.x, y: den.y, denId: den.id });
      return null;
    }
    default:
      return 'Unknown camp option.';
  }
}

/** Is a deal in force with this realm? */
export function truceActive(world: World, den: Den, realmId?: number): boolean {
  return !!den.truce && dayNumber(world) < den.truce.until && (realmId === undefined || den.truce.realmId === realmId);
}

/** Each tick: a 'wait' plan sets the squads off when the out-goers leave; plans lapse. */
export function updatePlans(world: World): void {
  const day = dayNumber(world);
  for (const den of world.dens) {
    const plan = den.plan;
    if (!plan) continue;
    if (day > plan.until || den.cleared) {
      delete den.plan;
      continue;
    }
    if (plan.kind !== 'wait' || !den.camp || !den.scout) continue;
    // Only once the out-goers have really walked off, beyond earshot of the den.
    const far = world.config.monsters.camps.hearRange;
    const out = den.camp.occupants.filter((occ) => isOutRole(occ.role) && campSpot(world, den, occ, world.tick).state === 'out');
    if (!out.length || den.camp.outing?.back || out.some((occ) => distance(campSpot(world, den, occ, world.tick), den) <= far)) continue;
    const realm = world.realms.find((r) => r.id === plan.realmId);
    delete den.plan;
    if (realm) {
      log(world, realm.id, 'squad', `The ${monstersName(world, den).toLowerCase()} of ${denLabel(world, den)} have gone out: your squads move in.`, { x: den.x, y: den.y, denId: den.id });
      dealWithDen(world, realm, den.id, '');
    }
  }
}

export interface Shaped {
  defenders: { occ: { id: number }; at: Tile }[];
  /** Foes start hurt and shaken (ambush). */
  surprise: boolean;
  note: string;
}

/** The plan for this fight, if any, takes the defenders it picks. Spent once the fight starts. A deal in force is broken by attacking. */
export function shapeFight(world: World, den: Den, realm: Realm, defenders: { occ: { id: number }; at: Tile }[]): Shaped {
  const plan = den.plan && den.plan.realmId === realm.id ? den.plan : undefined;
  delete den.plan;
  if (den.truce && den.truce.realmId === realm.id && dayNumber(world) < den.truce.until) {
    log(world, realm.id, 'raid', `Your attack on ${denLabel(world, den)} breaks the deal you made with it.`, { x: den.x, y: den.y, denId: den.id });
    delete den.truce;
  }
  const o = world.config.monsters.camps.options;
  const camp = den.camp;
  if (!plan || !camp) return { defenders, surprise: false, note: '' };
  if (plan.kind === 'ambush') {
    const out = camp.occupants.flatMap((occ) => {
      const s = campSpot(world, den, occ, world.tick);
      return s.state === 'out' ? [{ occ, at: { x: s.x, y: s.y } }] : [];
    });
    if (!out.length) return { defenders, surprise: false, note: ' Nobody was out on the route, so the camp turned out in full.' };
    return { defenders: out, surprise: true, note: ` Ambush! Only the ${out.length} out on the route fight, caught by surprise.` };
  }
  if (plan.kind === 'lure') {
    const home = defenders.filter((d) => !isOutRole(camp.occupants.find((x) => x.id === d.occ.id)?.role ?? 'young'));
    const pool = home.length ? home : defenders;
    const take = Math.max(1, Math.ceil(pool.length * o.lureShare));
    return { defenders: pool.slice(0, take), surprise: false, note: ` Lured: only ${take} came out to the bait.` };
  }
  return { defenders, surprise: false, note: '' };
}

/** Ambushed foes start hurt and with shaken spirit. */
export function applySurprise(world: World, battle: Battle): void {
  const o = world.config.monsters.camps.options;
  for (const f of battle.foes as Foe[]) {
    f.hp = f.maxHp * (1 - o.ambushHurt);
    f.morale = o.ambushMorale;
  }
}

/** For the den card: a short line on the scout report. */
export function scoutLine(world: World, den: Den, realmId: number): string {
  const s = scoutReport(world, den, realmId);
  if (!s) return '';
  return `${reportText(world, den, s.report)} (${s.age === 0 ? 'today' : `${s.age} day${s.age === 1 ? '' : 's'} ago`}${s.stale ? ', stale' : ''})`;
}
