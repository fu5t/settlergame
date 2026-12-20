// Wars between villages, fought by hand on the village map.
// A village declares war on another (not an ally). From then on their squads fight wherever
// they meet: every moment, each squad strikes the nearest enemy squad within reach (archers reach
// further). Squads at their post or on guard go for enemies who come close to them. Squads ordered
// to attack an enemy village march to its town hall; if they get there and no enemy soldiers stand
// near, they sack it: they carry off coin and goods, set a building on fire, and head home.
// Peace is offered and accepted, like an alliance. Computer villages decide for themselves.
import { botGrudgeTurn } from './schemes';
import type { Realm, Squad, Villager, VillageWar } from '@game/shared';
import { dayNumber } from './economy';
import { log } from './log';
import { distance, isWalkable } from './map';
import { damageBuilding } from './monsters';
import { openNear, routeFor } from './roads';
import { randomInt, random } from './rng';
import { chaseTo, isFit, orderSquad, postOf, soldierPower, squadMembers, squadPower, woundSoldiers } from './squads';
import { gainXp, squadReach } from './troops';
import { angleTo, formationOf, groundCharge, isRouting, sideMult, sideOf, tactics, takenMult, turnToward, type Side } from './tactics';
import { shakeSquad } from './battle';
import { engageCfg, frontUnit, nearUnit, unitDist, unitsOf, type Unit } from './engage';
import { bodyOf, brawlCfg, brawlOn, cycleTicks, rollBlow, separate, settle, shove, swing, type Body } from './brawl';
import { chargeLands, chargeSpent, dealtMult, isCharging, lineOfFire, stanceOf, takenMultFor, wallBreak } from './stances';
import { buildingsOf, hutOf, type World } from './world';
import { removePeople } from './workforce';
import { signVillagePeace } from './villagepeace';
import { lootFallen, stealGear } from './gearwear';

const DEFAULTS = { sackCooldownDays: 5, lootPerSoldier: 15, coinShare: 0.25, goodsShare: 0.12, chaseRadius: 8, botDeclareFromDay: 40, botDeclareChance: 0.01, botDeclareRatio: 2, botAttackRatio: 1.3, botPeaceDays: 12, warUnrest: 2, deathShare: 0.35, raidTicks: 90, raidRange: 2.5, raidGuard: 4, raidShare: 0.2, holdRadius: 3, scorePerKill: 3, scorePerSack: 30, scorePerRaid: 10, botRaidChance: 0.2, botRaidRatio: 0.9, peaceCoinPerScore: 2, peaceWhiteMax: 15, takeoverScore: 60, truceDays: 20, reparationsPerDay: 3, reparationsScore: 15, humiliateGrievance: 10, humiliateScore: 10, embargoScore: 12, pactScore: 8 };

export function warCfg(world: World) {
  return { ...DEFAULTS, ...(world.config.villageWar ?? {}) };
}

export function warWith(realm: Realm, other: number): VillageWar | undefined {
  return realm.wars?.find((w) => w.with === other);
}

export function atWar(a: Realm, b: Realm | number): boolean {
  return !!warWith(a, typeof b === 'number' ? b : b.id);
}

export function enemiesOf(world: World, realm: Realm): Realm[] {
  return (realm.wars ?? []).map((w) => world.realms.find((r) => r.id === w.with)).filter((r): r is Realm => !!r);
}

function newWar(world: World, other: number, by?: number, why?: string): VillageWar {
  return { with: other, since: dayNumber(world), kills: 0, losses: 0, sacked: 0, wasSacked: 0, lastSack: -99, ...(by !== undefined ? { by, why: why ?? 'They gave no reason.' } : {}) };
}

/** Where attackers stand to sack a village: next to its town hall. */
export function sackSpot(world: World, target: Realm): { x: number; y: number } {
  const hut = hutOf(world, target);
  for (let r = 2; r <= 4; r++) {
    for (const [dx, dy] of [
      [0, r],
      [r, 0],
      [-r, 0],
      [0, -r],
      [r, r],
      [-r, r],
    ]) {
      if (isWalkable(world, hut.x + dx!, hut.y + dy!)) return { x: hut.x + dx!, y: hut.y + dy! };
    }
  }
  return { x: hut.x, y: hut.y + 2 };
}

export function warProblem(world: World, realm: Realm, other: Realm, action: 'war' | 'peace' | 'acceptPeace'): string | null {
  if (other.id === realm.id) return 'Pick another village.';
  if (action === 'war') {
    if (atWar(realm, other)) return `You are already at war with ${other.name}.`;
    if ((realm.allies ?? []).includes(other.id)) return `${other.name} is your ally: break the alliance first.`;
    if (other.conqueredBy !== undefined || realm.conqueredBy !== undefined) return 'That village is no more.';
    const truce = realm.truceUntil?.[other.id] ?? -1;
    if (truce >= dayNumber(world)) return `You made peace with ${other.name}: the truce lasts until day ${truce + 1}.`;
    return null;
  }
  const w = warWith(realm, other.id);
  if (!w) return `You are not at war with ${other.name}.`;
  if (action === 'acceptPeace' && !w.peaceOffer) return `${other.name} has not offered peace.`;
  if (action === 'peace' && warWith(other, realm.id)?.peaceOffer) return `You already offered peace. ${other.name} has not answered.`;
  return null;
}

export function warAction(world: World, realm: Realm, otherId: number, action: 'war' | 'peace' | 'acceptPeace', why?: string): string | null {
  const other = world.realms.find((r) => r.id === otherId);
  if (!other) return 'Pick another village.';
  const problem = warProblem(world, realm, other, action);
  if (problem) return problem;
  realm.wars ??= [];
  other.wars ??= [];
  if (action === 'war') {
    realm.wars.push(newWar(world, other.id, realm.id, why));
    other.wars.push(newWar(world, realm.id, realm.id, why));
    realm.allyOffers = (realm.allyOffers ?? []).filter((x) => x !== other.id);
    other.allyOffers = (other.allyOffers ?? []).filter((x) => x !== realm.id);
    realm.tradePacts = (realm.tradePacts ?? []).filter((x) => x !== other.id);
    other.tradePacts = (other.tradePacts ?? []).filter((x) => x !== realm.id);
    realm.grievance += warCfg(world).warUnrest;
    log(world, realm.id, 'squad', `You declared war on ${other.name}. Select a squad and right-click their town hall to attack. Your squads at their posts will meet any raiders.`);
    log(world, other.id, 'raid', `${realm.name} declared war on you${why ? ` (${why})` : ''}! Their soldiers may march on your village. Keep squads at their posts or on guard, or march on them yourself (Diplomacy tab).`);
    for (const id of [realm.id, other.id]) world.incidents.push({ kind: 'warning', realmId: id, x: hutOf(world, id === realm.id ? other : realm).x, y: hutOf(world, id === realm.id ? other : realm).y, tick: world.tick, text: 'War!' });
    return null;
  }
  if (action === 'peace') {
    warWith(other, realm.id)!.peaceOffer = true;
    log(world, realm.id, 'trade', `You offered ${other.name} peace.`);
    log(world, other.id, 'trade', `${realm.name} offers peace. Answer in the Diplomacy tab (D).`);
    return null;
  }
  // Accepting their offer: on their terms (coin, or the whole village), or a white peace.
  const deal = warWith(realm, other.id)?.peaceDeal ?? { coin: 0, takeover: false };
  signVillagePeace(world, other, realm, deal);
  return null;
}

export function makePeace(world: World, a: Realm, b: Realm): void {
  a.wars = (a.wars ?? []).filter((w) => w.with !== b.id);
  b.wars = (b.wars ?? []).filter((w) => w.with !== a.id);
  for (const [r, o] of [
    [a, b],
    [b, a],
  ] as const) {
    log(world, r.id, 'trade', `Peace with ${o.name}. Your soldiers come home.`);
    for (const s of r.squads) if (s.order.kind === 'attack' && s.order.targetRealm === o.id) goHome(world, r, s);
  }
}

function goHome(world: World, realm: Realm, s: Squad): void {
  delete s.backstep;
  const post = postOf(world, realm);
  s.order = { kind: 'post', x: post.x, y: post.y, by: '', tick: world.tick };
  s.path = routeFor(world, s, post) ?? [];
  s.moveTicks = 0;
  s.state = s.path.length ? 'marching' : 'holding';
}

function addDeaths(deaths: Map<Squad, { realm: Realm; by: Realm; n: number }>, h: { realm: Realm; squad: Squad; by: Realm }, n: number): void {
  const d = deaths.get(h.squad);
  if (d) d.n += n;
  else deaths.set(h.squad, { realm: h.realm, by: h.by, n });
}

const fitOf = (world: World, s: Squad) => squadMembers(world, s).filter((v) => isFit(world, v));

/** Fit soldiers of every squad, found in one pass over the villagers (per-squad scans cost squads x villagers each tick). */
function fitIndex(world: World): (s: Squad) => Villager[] {
  const by = new Map<number, Villager[]>();
  for (const v of world.villagers) {
    if (v.squadId == null || !isFit(world, v)) continue;
    const list = by.get(v.squadId);
    if (list) list.push(v);
    else by.set(v.squadId, [v]);
  }
  return (s) => by.get(s.id) ?? [];
}

/** Squads in a fight this tick (they stand and fight instead of walking on, unless ordered away). */
const engagedBy = new WeakMap<World, Set<number>>();
export function isEngaged(world: World, squad: Squad): boolean {
  return engagedBy.get(world)?.has(squad.id) ?? false;
}

/** Every tick: enemy squads that are close fight; guards go for raiders; attackers who reach an undefended town hall sack it. */
export function updateClashes(world: World): void {
  const engaged = new Set<number>();
  engagedBy.set(world, engaged);
  if (world.clashBlows) {
    world.clashBlows = world.clashBlows.filter((x) => world.tick - x.tick <= brawlCfg(world).showTicks);
    if (!world.clashBlows.length) delete world.clashBlows;
  }
  const warring = world.realms.filter((r) => r.wars?.length);
  if (!warring.length) return;
  const cfg = world.config.squads.battle;
  const guard = world.config.monsters.guardPower;
  const woundRate = cfg.woundShare / (guard * cfg.evenFightTicks);
  const wc = warCfg(world);
  const tac = tactics(world);
  const hits: { realm: Realm; squad: Squad; unit: Unit; loss: number; by: Realm; side: Side }[] = [];
  const brawl = brawlOn(world);
  const bc = brawlCfg(world);
  // Blows of the last moments, for the screen.
  const blows: NonNullable<World['clashBlows']> = [];
  let swingNow = false;
  let fitNow = fitIndex(world);
  // Every fit soldier of every warring squad, standing in its formation slot.
  const unitsBy = new Map<number, Unit[]>();
  for (const realm of warring) for (const s of realm.squads) unitsBy.set(s.id, unitsOf(world, s, fitNow(s)));
  const step = engageCfg(world).step;
  if (brawl) {
    // Bodies in the press take up room: soldiers in a fight are pushed apart, never on top of each other.
    const fighting = [...unitsBy.values()].flat().filter((u) => u.v.fx);
    const bodies: Body[] = fighting.map((u) => ({ x: u.x, y: u.y, st: u.v.fx!, mass: 1 }));
    separate(world, bodies);
    fighting.forEach((u, i) => {
      u.x = bodies[i]!.x;
      u.y = bodies[i]!.y;
    });
  }
  for (const realm of warring) {
    const foes = enemiesOf(world, realm).flatMap((e) => e.squads.map((s) => ({ realm: e, squad: s, units: unitsBy.get(s.id) ?? unitsOf(world, s, fitNow(s)) }))).filter((x) => x.units.length > 0);
    if (!foes.length) continue;
    for (const s of realm.squads) {
      const units = unitsBy.get(s.id) ?? [];
      if (!units.length) continue;
      const routing = isRouting(world, s);
      const form = formationOf(world, s);
      const charging = isCharging(world, s) && form.charge > 0;
      const fallingBack = stanceOf(s) === 'fallback';
      // His own side, who may stand in an archer's line of fire.
      const friends = realm.squads.flatMap((o) => (distance(o, s) <= 8 ? (unitsBy.get(o.id) ?? []) : []));
      // Only enemy squads close enough for some soldier to reach are looked at.
      const span = squadReach(world, fitNow(s), cfg.reach) + step + 2;
      const close = foes.filter((f) => distance(f.squad, s) <= span);
      let struck = false;
      let charged: (typeof foes)[number] | undefined;
      for (const u of units) {
        // Each soldier strikes the nearest enemy soldier he can reach from his spot.
        if (brawl && u.v.fx) settle(world, u.v.fx);
        let best: { f: (typeof foes)[number]; t: Unit } | undefined;
        let bestD = Infinity;
        for (const f of close) {
          for (const t of f.units) {
            const d = unitDist(u, t);
            if (d <= u.reach && (d < bestD || (d === bestD && best && t.v.id < best.t.v.id))) {
              best = { f, t };
              bestD = d;
            }
          }
        }
        // Only soldiers in reach of an enemy (or still shaken from a fight) carry a fight state.
        const st = brawl && (best || u.v.fx) ? bodyOf(world, u.v, u.v.id) : undefined;
        if (st) swingNow = swing(world, st, !!best && !routing && !fallingBack, u.v.id) === 'strike';
        if (!best) continue;
        engaged.add(s.id);
        if (routing || fallingBack) continue;
        if (st && !swingNow && !(charging && !u.ranged)) continue;
        if (!struck && form.turns) s.facing = turnToward(world, s.facing, angleTo(s, best.f.squad));
        struck = true;
        // Same rules as den fights: facing, flanks, formations and charges. The blow lands on the
        // freshest enemy soldier in reach of this one (their front rank rotates).
        const picked = brawl ? nearUnit(u, best.f.units, u.reach, bc.cover, bc.coverReach) : undefined;
        const victim = picked?.unit ?? frontUnit(u, best.f.units, u.reach) ?? best.t;
        const side = sideOf(best.f.squad, best.f.squad.facing, u);
        const roll = brawl ? rollBlow(world, u.v.id, victim.v.id, victim.shield, side === 'front') : { mult: 1, out: 'hit' as const };
        // Roles and stances: a shield stops arrows from the front, breakers smash shield walls, archers need a clear line.
        const roleMult = dealtMult(world, s, u) * takenMultFor(world, best.f.squad, victim, side, u.ranged) * wallBreak(world, u, best.f.squad) * lineOfFire(world, u, best.t, friends);
        // Blow by blow, one blow is worth a whole swing's time of the steady damage.
        let loss = u.power * woundRate * form.attack * sideMult(world, side) * takenMult(world, best.f.squad, side, u.ranged) * roleMult * (brawl ? cycleTicks(world) * roll.mult : 1);
        const charges = !u.ranged && charging;
        if (charges) {
          // Set spears (or a braced squad) facing the charge blunt it.
          loss += u.power * woundRate * tac.chargeTicks * form.charge * groundCharge(world, u, best.f.squad) * sideMult(world, side) * takenMult(world, best.f.squad, side, false) * roleMult * chargeLands(world, best.f.squad, victim, side);
          charged ??= best.f;
        }
        if (brawl) {
          const staggered = loss > 0 && !u.ranged && shove(world, bodyOf(world, victim.v, victim.v.id), u, victim, loss, charges ? 3 : 1);
          const out = charges ? 'charge' : picked?.covered && roll.out === 'hit' ? 'cover' : staggered && roll.out === 'hit' ? 'stagger' : roll.out;
          blows.push({ tick: world.tick, by: 'squad', u: u.v.id, to: victim.v.id, out, dmg: Math.round(loss * 1000) / 1000 });
          if (loss <= 0) continue;
        }
        hits.push({ realm: best.f.realm, squad: best.f.squad, unit: victim, loss, by: realm, side });
        gainXp(world, [u.v], world.config.troops.xpPerFightTick);
      }
      if (struck) s.run = 0;
      if (charged) chargeSpent(s);
      if (charged) {
        const side = sideOf(charged.squad, charged.squad.facing, s);
        log(world, realm.id, 'squad', `${s.name} charges into ${charged.squad.name} of ${charged.realm.name}${side !== 'front' ? ` from the ${side === 'rear' ? 'back' : 'side'}` : ''}!`, s);
      }
      if (engaged.has(s.id)) continue;
      // Squads at their post or on guard go for raiders who come close.
      if ((s.order.kind === 'post' || s.order.kind === 'guard') && world.tick % 10 === 0) {
        const home = s.order.kind === 'post' ? hutOf(world, realm) : { x: s.order.x, y: s.order.y };
        const raider = foes.filter((f) => distance(f.squad, home) <= wc.chaseRadius + 4 && distance(f.squad, s) <= wc.chaseRadius * 2).sort((p, q) => distance(p.squad, s) - distance(q.squad, s))[0];
        if (raider) {
          chaseTo(world, s, raider.squad);
        } else if (s.state === 'holding' && distance(s, { x: s.order.x, y: s.order.y }) > 1.5) {
          // Raiders gone: back to the post or guard spot.
          chaseTo(world, s, { x: s.order.x, y: s.order.y }, false);
        }
      }
    }
  }
  // Blows land together, so neither side strikes first. Each lands on one soldier.
  const fitHp = world.config.squads.fitHp;
  const deaths = new Map<Squad, { realm: Realm; by: Realm; n: number }>();
  const struckDown: { h: (typeof hits)[number] }[] = [];
  for (const h of hits) {
    const v = h.unit.v;
    if (!world.villagers.includes(v)) continue;
    const standing = unitsBy.get(h.squad.id)?.length ?? 1;
    const wasUp = v.hp >= fitHp;
    const died = woundSoldiers(world, h.realm, [v], h.loss, true, h.by);
    shakeSquad(world, h.realm, h.squad, h.loss / standing, h.side, died);
    if (died) addDeaths(deaths, h, died);
    else if (wasUp && v.hp < fitHp) struckDown.push({ h });
  }
  if (blows.length) {
    for (const x of blows) if (!world.villagers.some((v) => v.id === x.to)) x.out = 'kill';
    world.clashBlows = [...(world.clashBlows ?? []), ...blows];
  }
  // Struck down: some die of their wounds, the rest are carried back to rest.
  for (const { h } of struckDown) {
    const v = h.unit.v;
    if (!world.villagers.includes(v) || v.hp <= 0 || random(world) >= wc.deathShare) continue;
    lootFallen(world, h.realm, [v], h.by);
    removePeople(world, h.realm, [v]);
    h.realm.deaths += 1;
    h.realm.grievance += world.config.unrest.perDeath;
    addDeaths(deaths, h, 1);
  }
  for (const [squad, d] of deaths) {
    const mine = warWith(d.realm, d.by.id);
    const theirs = warWith(d.by, d.realm.id);
    if (mine) mine.losses += d.n;
    if (theirs) theirs.kills += d.n;
    log(world, d.realm.id, 'death', `${d.n === 1 ? 'A soldier' : `${d.n} soldiers`} of ${squad.name} fell fighting ${d.by.name}.`, squad);
    log(world, d.by.id, 'squad', `Your soldiers killed ${d.n === 1 ? 'a soldier' : `${d.n} soldiers`} of ${d.realm.name}.`, squad);
  }
  // Attackers at an enemy town hall: sack it if nobody defends it. Raiders at one building: raid it.
  fitNow = fitIndex(world);
  for (const realm of warring) {
    for (const s of realm.squads) {
      const o = s.order;
      if (o.kind !== 'attack' || o.targetRealm === undefined || s.state !== 'holding' || engaged.has(s.id)) continue;
      const target = world.realms.find((r) => r.id === o.targetRealm);
      if (!target || !atWar(realm, target)) {
        goHome(world, realm, s);
        continue;
      }
      if (o.buildingId !== undefined) {
        raidStep(world, realm, target, s, o.buildingId);
        continue;
      }
      const hall = hutOf(world, target);
      if (distance(s, hall) > 5) {
        // Turned aside on the way (a fight, a squad holding the road): march on.
        resume(world, s, sackSpot(world, target));
        continue;
      }
      const defended = target.squads.some((d) => fitNow(d).length > 0 && distance(d, hall) <= 6);
      if (defended) continue;
      sack(world, realm, target);
    }
  }
  // Squads standing their ground draw passing enemies into a fight; the diverted carry on afterwards.
  if (world.tick % 10 === 0) holdGround(world, warring, engaged);
}

/** Walk on toward `to` if standing still somewhere else. */
function resume(world: World, s: Squad, to: { x: number; y: number }): void {
  if (s.path.length) return;
  const path = routeFor(world, s, to);
  if (!path || !path.length) return;
  s.path = path;
  s.moveTicks = 0;
  s.state = 'marching';
}

/** Enemy squads marching past a squad that stands its ground turn to fight it. */
function holdGround(world: World, warring: Realm[], engaged: Set<number>): void {
  const wc = warCfg(world);
  for (const realm of warring) {
    const holders = enemiesOf(world, realm).flatMap((e) => e.squads.filter((h) => h.state === 'holding' && !isRouting(world, h) && fitOf(world, h).length > 0));
    for (const s of realm.squads) {
      if (s.state === 'marching' && !s.diverted && !isRouting(world, s) && s.order.kind !== 'post') {
        const h = holders.filter((x) => distance(x, s) <= wc.holdRadius).sort((a, b) => distance(a, s) - distance(b, s))[0];
        if (!h) continue;
        const path = routeFor(world, s, h);
        if (!path) continue;
        path.pop();
        s.path = path;
        s.moveTicks = 0;
        s.diverted = true;
        log(world, realm.id, 'squad', `${s.name} runs into ${h.name}, who hold their ground: they must fight their way past.`, s);
      } else if (s.diverted && !engaged.has(s.id) && !holders.some((x) => distance(x, s) <= wc.holdRadius)) {
        // The way is clear again: carry on with the order (attack orders are picked up above).
        s.diverted = false;
        if (s.order.kind === 'move' || s.order.kind === 'guard' || s.order.kind === 'scout') resume(world, s, { x: s.order.x, y: s.order.y });
      }
    }
  }
}

/** Raiders next to one enemy building: after a while unopposed, carry off what it holds and set it alight. */
function raidStep(world: World, realm: Realm, target: Realm, s: Squad, buildingId: number): void {
  const wc = warCfg(world);
  const b = world.buildings.find((x) => x.id === buildingId);
  if (!b || !b.built || b.realmId !== target.id) {
    log(world, realm.id, 'squad', `${s.name}: there is nothing left to raid there. They come home.`, s);
    s.raidTicks = 0;
    goHome(world, realm, s);
    return;
  }
  if (distance(s, b) > wc.raidRange) {
    resume(world, s, openNear(world, b));
    return;
  }
  if (target.squads.some((d) => fitOf(world, d).length > 0 && distance(d, b) <= wc.raidGuard)) {
    s.raidTicks = 0;
    return;
  }
  s.raidTicks = (s.raidTicks ?? 0) + 1;
  if (s.raidTicks < wc.raidTicks) return;
  s.raidTicks = 0;
  const def = world.config.buildings[b.type];
  const what = def?.name.toLowerCase() ?? b.type;
  // What this building holds: food in a granary or a food workplace, materials in a storehouse, coin at a market.
  const kinds = new Set<string>();
  if (def?.storage?.food) for (const [r, d] of Object.entries(world.config.resources)) if (d.storage === 'food') kinds.add(r);
  if (def?.storage?.goods) for (const [r, d] of Object.entries(world.config.resources)) if (d.storage === 'goods') kinds.add(r);
  if (b.type === 'market') kinds.add('coin');
  if (def?.output?.resource) kinds.add(def.output.resource);
  let room = fitOf(world, s).length * wc.lootPerSoldier;
  const took: string[] = [];
  for (const r of kinds) {
    if (room <= 0) break;
    const n = Math.min(room, Math.floor((target.stock[r] ?? 0) * wc.raidShare));
    if (n <= 0) continue;
    target.stock[r] = (target.stock[r] ?? 0) - n;
    realm.stock[r] = (realm.stock[r] ?? 0) + n;
    room -= n;
    took.push(`${n} ${r === 'coin' ? 'coin' : (world.config.resources[r]?.name.toLowerCase() ?? r)}`);
  }
  const gearTaken = b.type === 'armoury' || b.type === 'smithy' || b.type === 'barracks' ? stealGear(world, target, realm, wc2(world).raidShare) : '';
  if (gearTaken) took.push(gearTaken);
  damageBuilding(world, b, `${realm.name}'s raiders`);
  const mine = warWith(realm, target.id);
  const theirs = warWith(target, realm.id);
  if (mine) mine.raided = (mine.raided ?? 0) + 1;
  if (theirs) theirs.wasRaided = (theirs.wasRaided ?? 0) + 1;
  target.grievance += 1;
  const loot = took.length ? took.join(', ') : 'nothing worth carrying';
  log(world, realm.id, 'squad', `${s.name} raided the ${what} of ${target.name}: they carry off ${loot} and set it alight.`, b);
  log(world, target.id, 'raid', `Raiders from ${realm.name} burnt your ${what} and carried off ${loot}!`, b);
  world.incidents.push({ kind: 'loot', realmId: realm.id, x: b.x, y: b.y, tick: world.tick, text: 'Raided!' });
  gainXp(world, fitOf(world, s), world.config.troops.xpForWin);
  goHome(world, realm, s);
}

/** How the war with `otherId` is going for `realm`, from -100 (lost) to 100 (won). */
export function warScore(world: World, realm: Realm, otherId: number): number {
  const w = warWith(realm, otherId);
  if (!w) return 0;
  const wc = warCfg(world);
  const v = (w.kills - w.losses) * wc.scorePerKill + (w.sacked - w.wasSacked) * wc.scorePerSack + ((w.raided ?? 0) - (w.wasRaided ?? 0)) * wc.scorePerRaid;
  return Math.max(-100, Math.min(100, Math.round(v)));
}

/** Carry off coin and goods, set a building alight, and go home. */
function sack(world: World, realm: Realm, target: Realm): void {
  const wc = warCfg(world);
  const war = warWith(realm, target.id)!;
  const day = dayNumber(world);
  const team = realm.squads.filter((s) => s.order.kind === 'attack' && s.order.targetRealm === target.id && s.state === 'holding' && distance(s, hutOf(world, target)) <= 5);
  if (day - war.lastSack < wc.sackCooldownDays) {
    log(world, realm.id, 'squad', `${target.name} was sacked only ${day - war.lastSack} days ago: there is nothing left to take. Your soldiers come home.`);
    for (const s of team) goHome(world, realm, s);
    return;
  }
  const carriers = team.reduce((a, s) => a + fitOf(world, s).length, 0);
  let room = carriers * wc.lootPerSoldier;
  const took: string[] = [];
  const coin = Math.min(room, Math.floor((target.stock.coin ?? 0) * wc.coinShare));
  if (coin > 0) {
    target.stock.coin! -= coin;
    realm.stock.coin = (realm.stock.coin ?? 0) + coin;
    room -= coin;
    took.push(`${coin} coin`);
  }
  for (const r of ['bread', 'grain', 'metal', 'tools', 'planks', 'wood', 'fish', 'hide']) {
    if (room <= 0) break;
    const n = Math.min(room, Math.floor((target.stock[r] ?? 0) * wc.goodsShare));
    if (n <= 0) continue;
    target.stock[r] = (target.stock[r] ?? 0) - n;
    realm.stock[r] = (realm.stock[r] ?? 0) + n;
    room -= n;
    took.push(`${n} ${world.config.resources[r]?.name.toLowerCase() ?? r}`);
  }
  const burnable = buildingsOf(world, target.id).filter((b) => b.built && b.type !== 'hut' && b.type !== 'road');
  const burnt = burnable.length ? burnable[randomInt(world, 0, burnable.length - 1)]! : null;
  if (burnt) damageBuilding(world, burnt, `${realm.name}'s soldiers`);
  const gearTaken = stealGear(world, target, realm, wc2(world).sackShare);
  if (gearTaken) took.push(gearTaken);
  war.sacked += 1;
  war.lastSack = day;
  const theirs = warWith(target, realm.id);
  if (theirs) {
    theirs.wasSacked += 1;
    theirs.lastSack = day;
  }
  target.grievance += 4;
  const what = took.length ? took.join(', ') : 'very little';
  const hall = hutOf(world, target);
  log(world, realm.id, 'squad', `Your soldiers sacked ${target.name}: they carry off ${what}${burnt ? ` and set their ${world.config.buildings[burnt.type]?.name.toLowerCase()} alight` : ''}.`, hall);
  log(world, target.id, 'raid', `${realm.name}'s soldiers sacked your village! They took ${what}${burnt ? ` and set your ${world.config.buildings[burnt.type]?.name.toLowerCase()} alight` : ''}.`, hall);
  world.incidents.push({ kind: 'loot', realmId: realm.id, x: hall.x, y: hall.y, tick: world.tick, text: 'Sacked!' });
  for (const s of team) {
    gainXp(world, fitOf(world, s), world.config.troops.xpForWin);
    goHome(world, realm, s);
  }
}

/** The fighting power a village can put in the field (fit soldiers). */
export function fieldPower(world: World, realm: Realm): number {
  return world.villagers.filter((v) => v.realmId === realm.id && v.squadId !== null).reduce((a, v) => a + soldierPower(world, v), 0);
}

/** A computer village at war: answers peace offers, marches on its enemies when strong enough, and may start a war of its own. Called once a day. */
export function botWarTurn(world: World, realm: Realm): void {
  const wc = warCfg(world);
  const day = dayNumber(world);
  const mine = fieldPower(world, realm);
  for (const w of [...(realm.wars ?? [])]) {
    const enemy = world.realms.find((r) => r.id === w.with);
    if (!enemy) continue;
    const theirs = fieldPower(world, enemy);
    const losing = w.losses > w.kills + 1 || w.wasSacked > w.sacked || mine < theirs * 0.8;
    if (w.peaceOffer && (losing || day - w.since >= wc.botPeaceDays)) {
      warAction(world, realm, enemy.id, 'acceptPeace');
      continue;
    }
    if (losing && day - w.since >= 4 && !warWith(enemy, realm.id)?.peaceOffer) warAction(world, realm, enemy.id, 'peace');
    // March: all squads but one when clearly stronger.
    if (mine > theirs * wc.botAttackRatio && realm.squads.length >= 2 && !realm.squads.some((s) => s.order.kind === 'attack' && s.order.targetRealm === enemy.id)) {
      const ready = realm.squads.filter((s) => fitOf(world, s).length >= 3 && s.order.kind !== 'attack').sort((a, b) => squadPower(world, b) - squadPower(world, a));
      const spot = sackSpot(world, enemy);
      for (const s of ready.slice(0, ready.length - 1)) {
        const path = routeFor(world, s, spot);
        if (!path) continue;
        s.order = { kind: 'attack', x: spot.x, y: spot.y, by: realm.name, tick: world.tick, targetRealm: enemy.id };
        s.path = path;
        s.moveTicks = 0;
        s.state = path.length ? 'marching' : 'holding';
      }
      log(world, enemy.id, 'raid', `Soldiers of ${realm.name} are marching on your village!`, hutOf(world, realm));
    }
    // Not much weaker: now and then send one squad to raid a building (a field, a storehouse, the market).
    else if (mine > theirs * wc.botRaidRatio && random(world) < wc.botRaidChance && !realm.squads.some((s) => s.order.kind === 'attack' && s.order.targetRealm === enemy.id)) {
      const raider = realm.squads.filter((s) => fitOf(world, s).length >= 3 && s.order.kind !== 'attack').sort((a, b) => squadPower(world, b) - squadPower(world, a))[0];
      const targets = buildingsOf(world, enemy.id).filter((b) => b.built && b.type !== 'road' && b.id !== enemy.hutId);
      if (raider && targets.length && realm.squads.length >= 2) {
        const b = targets[randomInt(world, 0, targets.length - 1)]!;
        if (!orderSquad(world, realm, raider.id, { kind: 'attack', targetRealm: enemy.id, buildingId: b.id }, realm.name)) log(world, enemy.id, 'raid', `Raiders of ${realm.name} are heading for your ${world.config.buildings[b.type]?.name.toLowerCase() ?? b.type}!`, b);
      }
    }
  }
  // A deep grudge (stolen grain, burnt fields, insults) can start a war on its own.
  botGrudgeTurn(world, realm);
  // Start a war: only well after the start, only on a much weaker village that is not an ally, and rarely.
  if (day < wc.botDeclareFromDay || (realm.wars ?? []).length || random(world) >= wc.botDeclareChance) return;
  const weak = world.realms.filter((r) => r.id !== realm.id && !(realm.allies ?? []).includes(r.id) && fieldPower(world, r) * wc.botDeclareRatio < mine && mine > 20);
  if (weak.length) warAction(world, realm, weak[randomInt(world, 0, weak.length - 1)]!.id, 'war', 'they think your village is weak and ripe for the taking');
}

const wc2 = (world: World) => world.config.troops.wear.loot;
