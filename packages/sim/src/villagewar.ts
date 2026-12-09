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
import { routeFor } from './roads';
import { randomInt, random } from './rng';
import { isFit, postOf, soldierPower, squadMembers, squadPower, woundSoldiers } from './squads';
import { gainXp, isRangedSquad, squadReach } from './troops';
import { angleTo, formationOf, groundCharge, isRouting, sideMult, sideOf, tactics, takenMult, turnToward, type Side } from './tactics';
import { shakeSquad } from './battle';
import { buildingsOf, hutOf, type World } from './world';
import { removePeople } from './workforce';

const DEFAULTS = { sackCooldownDays: 5, lootPerSoldier: 15, coinShare: 0.25, goodsShare: 0.12, chaseRadius: 8, botDeclareFromDay: 40, botDeclareChance: 0.01, botDeclareRatio: 2, botAttackRatio: 1.3, botPeaceDays: 12, warUnrest: 2, deathShare: 0.35 };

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

function newWar(world: World, other: number): VillageWar {
  return { with: other, since: dayNumber(world), kills: 0, losses: 0, sacked: 0, wasSacked: 0, lastSack: -99 };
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
    return null;
  }
  const w = warWith(realm, other.id);
  if (!w) return `You are not at war with ${other.name}.`;
  if (action === 'acceptPeace' && !w.peaceOffer) return `${other.name} has not offered peace.`;
  if (action === 'peace' && warWith(other, realm.id)?.peaceOffer) return `You already offered peace. ${other.name} has not answered.`;
  return null;
}

export function warAction(world: World, realm: Realm, otherId: number, action: 'war' | 'peace' | 'acceptPeace'): string | null {
  const other = world.realms.find((r) => r.id === otherId);
  if (!other) return 'Pick another village.';
  const problem = warProblem(world, realm, other, action);
  if (problem) return problem;
  realm.wars ??= [];
  other.wars ??= [];
  if (action === 'war') {
    realm.wars.push(newWar(world, other.id));
    other.wars.push(newWar(world, realm.id));
    realm.allyOffers = (realm.allyOffers ?? []).filter((x) => x !== other.id);
    other.allyOffers = (other.allyOffers ?? []).filter((x) => x !== realm.id);
    realm.grievance += warCfg(world).warUnrest;
    log(world, realm.id, 'squad', `You declared war on ${other.name}. Select a squad and right-click their town hall to attack. Your squads at their posts will meet any raiders.`);
    log(world, other.id, 'raid', `${realm.name} declared war on you! Their soldiers may march on your village. Keep squads at their posts or on guard, or march on them yourself (Diplomacy tab).`);
    for (const id of [realm.id, other.id]) world.incidents.push({ kind: 'warning', realmId: id, x: hutOf(world, id === realm.id ? other : realm).x, y: hutOf(world, id === realm.id ? other : realm).y, tick: world.tick, text: 'War!' });
    return null;
  }
  if (action === 'peace') {
    warWith(other, realm.id)!.peaceOffer = true;
    log(world, realm.id, 'trade', `You offered ${other.name} peace.`);
    log(world, other.id, 'trade', `${realm.name} offers peace. Answer in the Diplomacy tab (D).`);
    return null;
  }
  makePeace(world, realm, other);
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
  const post = postOf(world, realm);
  s.order = { kind: 'post', x: post.x, y: post.y, by: '', tick: world.tick };
  s.path = routeFor(world, s, post) ?? [];
  s.moveTicks = 0;
  s.state = s.path.length ? 'marching' : 'holding';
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
  const warring = world.realms.filter((r) => r.wars?.length);
  if (!warring.length) return;
  const cfg = world.config.squads.battle;
  const guard = world.config.monsters.guardPower;
  const woundRate = cfg.woundShare / (guard * cfg.evenFightTicks);
  const wc = warCfg(world);
  const tac = tactics(world);
  const hits: { realm: Realm; squad: Squad; loss: number; by: Realm; side: Side }[] = [];
  let fitNow = fitIndex(world);
  for (const realm of warring) {
    const foes = enemiesOf(world, realm).flatMap((e) => e.squads.map((s) => ({ realm: e, squad: s, fit: fitNow(s) }))).filter((x) => x.fit.length > 0);
    if (!foes.length) continue;
    for (const s of realm.squads) {
      const fit = fitNow(s);
      if (!fit.length) continue;
      const reach = squadReach(world, fit, cfg.reach);
      const near = foes.filter((f) => distance(f.squad, s) <= reach).sort((p, q) => distance(p.squad, s) - distance(q.squad, s) || p.squad.id - q.squad.id)[0];
      if (near && isRouting(world, s)) continue;
      if (near) {
        engaged.add(s.id);
        // Same rules as den fights: facing, flanks, formations and charges.
        const form = formationOf(world, s);
        if (form.turns) s.facing = turnToward(world, s.facing, angleTo(s, near.squad));
        const ranged = isRangedSquad(world, fit);
        const side = sideOf(near.squad, near.squad.facing, s);
        let loss = squadPower(world, s) * woundRate * form.attack * sideMult(world, side) * takenMult(world, near.squad, side, ranged);
        if (!ranged && (s.run ?? 0) >= tac.chargeTiles && form.charge > 0) {
          loss += squadPower(world, s) * woundRate * tac.chargeTicks * form.charge * groundCharge(world, s, near.squad) * sideMult(world, side) * takenMult(world, near.squad, side, false);
          log(world, realm.id, 'squad', `${s.name} charges into ${near.squad.name} of ${near.realm.name}${side !== 'front' ? ` from the ${side === 'rear' ? 'back' : 'side'}` : ''}!`, s);
        }
        s.run = 0;
        hits.push({ realm: near.realm, squad: near.squad, loss, by: realm, side });
        gainXp(world, fit, world.config.troops.xpPerFightTick);
        continue;
      }
      // Squads at their post or on guard go for raiders who come close.
      if ((s.order.kind === 'post' || s.order.kind === 'guard') && world.tick % 10 === 0) {
        const home = s.order.kind === 'post' ? hutOf(world, realm) : { x: s.order.x, y: s.order.y };
        const raider = foes.filter((f) => distance(f.squad, home) <= wc.chaseRadius + 4 && distance(f.squad, s) <= wc.chaseRadius * 2).sort((p, q) => distance(p.squad, s) - distance(q.squad, s))[0];
        if (raider) {
          const path = routeFor(world, s, { x: raider.squad.x, y: raider.squad.y });
          if (path) {
            s.path = path.slice(0, Math.max(0, path.length - 1));
            s.moveTicks = 0;
            s.state = s.path.length ? 'marching' : 'holding';
          }
        } else if (s.state === 'holding' && distance(s, { x: s.order.x, y: s.order.y }) > 1.5) {
          // Raiders gone: back to the post or guard spot.
          s.path = routeFor(world, s, { x: s.order.x, y: s.order.y }) ?? [];
          s.moveTicks = 0;
          s.state = s.path.length ? 'marching' : 'holding';
        }
      }
    }
  }
  // Blows land together, so neither side strikes first.
  const fitHp = world.config.squads.fitHp;
  for (const h of hits) {
    const members = squadMembers(world, h.squad);
    const standing = members.filter((v) => isFit(world, v));
    let died = woundSoldiers(world, h.realm, members, h.loss, true);
    if (standing.length) shakeSquad(world, h.realm, h.squad, h.loss / standing.length, h.side, died);
    // Struck down: some die of their wounds, the rest are carried back to rest.
    const fallen = standing.filter((v) => v.hp > 0 && v.hp < fitHp && world.villagers.includes(v));
    const dying = fallen.filter(() => random(world) < wc.deathShare);
    if (dying.length) {
      removePeople(world, h.realm, dying);
      h.realm.deaths += dying.length;
      h.realm.grievance += world.config.unrest.perDeath * dying.length;
      died += dying.length;
    }
    if (died) {
      const mine = warWith(h.realm, h.by.id);
      const theirs = warWith(h.by, h.realm.id);
      if (mine) mine.losses += died;
      if (theirs) theirs.kills += died;
      log(world, h.realm.id, 'death', `${died === 1 ? 'A soldier' : `${died} soldiers`} of ${h.squad.name} fell fighting ${h.by.name}.`, h.squad);
      log(world, h.by.id, 'squad', `Your soldiers killed ${died === 1 ? 'a soldier' : `${died} soldiers`} of ${h.realm.name}.`, h.squad);
    }
  }
  // Attackers at an enemy town hall: sack it if nobody defends it.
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
      const hall = hutOf(world, target);
      if (distance(s, hall) > 5) continue;
      const defended = target.squads.some((d) => fitNow(d).length > 0 && distance(d, hall) <= 6);
      if (defended) continue;
      sack(world, realm, target);
    }
  }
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
  }
  // A deep grudge (stolen grain, burnt fields, insults) can start a war on its own.
  botGrudgeTurn(world, realm);
  // Start a war: only well after the start, only on a much weaker village that is not an ally, and rarely.
  if (day < wc.botDeclareFromDay || (realm.wars ?? []).length || random(world) >= wc.botDeclareChance) return;
  const weak = world.realms.filter((r) => r.id !== realm.id && !(realm.allies ?? []).includes(r.id) && fieldPower(world, r) * wc.botDeclareRatio < mine && mine > 20);
  if (weak.length) warAction(world, realm, weak[randomInt(world, 0, weak.length - 1)]!.id, 'war');
}
