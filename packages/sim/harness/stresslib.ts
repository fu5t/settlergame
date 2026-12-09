// Helpers for the stress harness and the robustness tests: state checks and command fuzzers.
import type { Command, GrandCommand, GrandWorld } from '@game/shared';
import type { GrandConfig, World } from '../src/index';

/** Small seeded random (harness only; the sim has its own). */
export class Rand {
  constructor(private s: number) {}
  next(): number {
    this.s = (this.s * 1664525 + 1013904223) >>> 0;
    return this.s / 4294967296;
  }
  int(n: number): number { return Math.floor(this.next() * n); }
  pick<T>(a: readonly T[]): T { return a[this.int(a.length)]!; }
}

/** Paths of every NaN / Infinity number in a state (JSON would quietly turn them into null). */
export function badNumbers(root: unknown, label: string, max = 10): string[] {
  const out: string[] = [];
  const seen = new Set<unknown>();
  const walk = (v: unknown, path: string): void => {
    if (out.length >= max) return;
    if (typeof v === 'number') { if (!Number.isFinite(v)) out.push(`${path} = ${v}`); return; }
    if (!v || typeof v !== 'object' || seen.has(v)) return;
    seen.add(v);
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
    else for (const [k, x] of Object.entries(v)) if (k !== 'config') walk(x, `${path}.${k}`);
  };
  walk(root, label);
  return out;
}

/** Things that must always hold in a village world. */
export function worldProblems(w: World): string[] {
  const out: string[] = [];
  const realms = new Set(w.realms.map((r) => r.id));
  const buildings = new Map(w.buildings.map((b) => [b.id, b]));
  const villagers = new Map(w.villagers.map((v) => [v.id, v]));
  const ids = new Set<number>();
  for (const b of w.buildings) {
    if (ids.has(b.id)) out.push(`duplicate id ${b.id}`);
    ids.add(b.id);
    if (!realms.has(b.realmId)) out.push(`building ${b.id} of missing realm ${b.realmId}`);
    if (b.x < 0 || b.y < 0 || b.x >= w.width || b.y >= w.height) out.push(`building ${b.id} off the map`);
    if (!w.config.buildings[b.type]) out.push(`building ${b.id} of unknown type ${b.type}`);
  }
  for (const v of w.villagers) {
    if (ids.has(v.id)) out.push(`duplicate id ${v.id}`);
    ids.add(v.id);
    if (!realms.has(v.realmId)) out.push(`villager ${v.id} of missing realm ${v.realmId}`);
    if (v.x < -1 || v.y < -1 || v.x > w.width || v.y > w.height) out.push(`villager ${v.id} off the map at ${v.x},${v.y}`);
    if (v.job?.buildingId != null && !buildings.has(v.job.buildingId)) out.push(`villager ${v.id} works at missing building ${v.job.buildingId}`);
    if (v.hp < 0) out.push(`villager ${v.id} hp ${v.hp}`);
    if (v.carryAmount < 0) out.push(`villager ${v.id} carries ${v.carryAmount}`);
  }
  if (ids.size && Math.max(...ids) >= w.nextId) out.push(`nextId ${w.nextId} not above used ids`);
  for (const r of w.realms) {
    if (!buildings.has(r.hutId)) out.push(`realm ${r.id} hut ${r.hutId} missing`);
    for (const [k, n] of Object.entries(r.stock)) if (k !== 'coin' && n < -1e-6) out.push(`realm ${r.id} stock ${k} = ${n}`);
    for (const [k, n] of Object.entries(r.workforce.jobs ?? {})) if (n < 0 || !Number.isInteger(n)) out.push(`realm ${r.id} workforce ${k} = ${n}`);
    for (const sq of r.squads) for (const v of w.villagers) if (v.squadId === sq.id && v.realmId !== r.id) out.push(`squad ${sq.id} has foreign member ${v.id}`);
    for (const e of r.events) if (!e || typeof e.uid !== 'number') out.push(`realm ${r.id} bad pending event`);
    if (r.unrest < 0 || r.unrest > 100.0001) out.push(`realm ${r.id} unrest ${r.unrest}`);
  }
  for (const v of w.villagers) if (v.squadId != null && !w.realms.some((r) => r.squads.some((s) => s.id === v.squadId))) out.push(`villager ${v.id} in missing squad ${v.squadId}`);
  void villagers;
  return out;
}

/** Things that must always hold on the world map. */
export function grandProblems(g: GrandWorld): string[] {
  const out: string[] = [];
  const n = g.nations.length;
  for (const p of g.provinces) {
    if (p.owner !== null && (p.owner < 0 || p.owner >= n)) out.push(`province ${p.id} owner ${p.owner}`);
    if (p.owner !== null && !g.nations[p.owner]!.alive) out.push(`province ${p.id} owned by dead nation ${p.owner}`);
  }
  for (const a of g.armies) {
    if (!g.provinces[a.at]) out.push(`army ${a.id} at missing province ${a.at}`);
    if (!g.nations[a.nation]?.alive) out.push(`army ${a.id} of dead/missing nation ${a.nation}`);
    if (!a.regiments.length) out.push(`army ${a.id} has no regiments`);
    for (const r of a.regiments) if (r.men < 0) out.push(`army ${a.id} regiment men ${r.men}`);
  }
  for (const w of g.wars) for (const id of [...w.attackers, ...w.defenders]) if (!g.nations[id]?.alive) out.push(`war ${w.id} has dead side ${id}`);
  return out;
}

const junk: readonly unknown[] = [-1, 0, 1, 2, 0.5, -0.5, 1e9, -1e9, 1e308, -1e308, 3.7, 'x', '', '__proto__', 'constructor', null, undefined, {}, [], true];

function junkOr<T>(r: Rand, good: readonly T[]): unknown {
  return r.next() < 0.6 && good.length ? r.pick(good) : r.pick(junk);
}

/** A random command: sometimes sensible, often garbage, sometimes from the wrong player. */
export function fuzzCommand(w: World, r: Rand): Command {
  const realm = r.pick(w.realms);
  const other = r.pick(w.realms);
  const ids = [...w.buildings.map((b) => b.id), ...w.villagers.slice(0, 50).map((v) => v.id)];
  const squads = realm.squads.map((s) => s.id);
  const dens = w.dens.map((d) => d.id);
  const res = Object.keys(w.config.resources);
  const types = Object.keys(w.config.buildings);
  const jobs = Object.keys(w.config.jobs);
  const coord = (): unknown => (r.next() < 0.7 ? r.int(w.width + 4) - 2 : r.pick(junk));
  const actor = r.next() < 0.9 ? realm.owner : r.pick(['nobody', other.owner, '']);
  const base = { actor, realmId: r.next() < 0.95 ? realm.id : (r.pick(junk) as number) };
  const anyObj = (o: Record<string, unknown>): Command => ({ ...base, ...o }) as unknown as Command;
  const jobsObj = (): unknown => {
    if (r.next() < 0.2) return r.pick(junk);
    const o: Record<string, unknown> = {};
    for (let i = 0; i < 4; i++) o[r.next() < 0.8 ? r.pick(jobs) : String(r.pick(junk))] = r.next() < 0.7 ? r.int(30) : r.pick(junk);
    return o;
  };
  switch (r.int(16)) {
    case 0: return anyObj({ type: 'PlaceBuilding', building: junkOr(r, types), x: coord(), y: coord() });
    case 1: return anyObj({ type: 'Demolish', buildingId: junkOr(r, ids) });
    case 2: return anyObj({ type: 'SetWorkforce', jobs: jobsObj(), autoAssign: r.next() < 0.5 ? undefined : junkOr(r, ['food', 'wood', null]) });
    case 3: return anyObj({ type: 'SquadOrder', squadId: junkOr(r, squads), order: r.next() < 0.1 ? r.pick(junk) : { kind: junkOr(r, ['post', 'move', 'attack', 'guard', 'scout', 'engage']), x: coord(), y: coord(), denId: junkOr(r, dens), targetRealm: junkOr(r, w.realms.map((x) => x.id)), battleId: junkOr(r, [1, 2]), foeId: junkOr(r, [1]), face: r.pick(junk), hamletId: junkOr(r, [1, 2]) } });
    case 4: return anyObj({ type: 'SquadFormation', squadId: junkOr(r, squads), formation: junkOr(r, ['line', 'shieldwall', 'loose', 'wedge']) });
    case 5: return anyObj({ type: 'Trade', resource: junkOr(r, res), amount: r.next() < 0.5 ? r.int(40) - 20 : r.pick(junk) });
    case 6: return anyObj({ type: 'SetPolicy', policy: r.next() < 0.2 ? r.pick(junk) : { tax: junkOr(r, [0, 1, 2]), rations: junkOr(r, [0, 1, 2]), workHours: junkOr(r, [0, 1, 2]) } });
    case 7: return anyObj({ type: 'ChooseEvent', uid: junkOr(r, realm.events.map((e) => e.uid)), option: junkOr(r, [0, 1, 2, 3]) });
    case 8: return anyObj({ type: 'Growth', action: junkOr(r, ['hall', 'upgrade', 'study', 'cast', 'festival', 'work', 'steward', 'stewardRules']), buildingId: junkOr(r, ids), id: junkOr(r, ['farming', 'smithing', 'heal', 'off', 'always', 'away']), denId: junkOr(r, dens), rules: r.pick(junk) });
    case 9: return anyObj({ type: 'ClearDen', denId: junkOr(r, dens) });
    case 10: return anyObj({ type: 'Troops', action: junkOr(r, ['design', 'deleteDesign', 'assign', 'equip', 'promote', 'forge']), squadId: junkOr(r, squads), designId: junkOr(r, [0, 1, 2]), design: r.next() < 0.3 ? r.pick(junk) : { name: junkOr(r, ['A']), weapon: junkOr(r, ['spear', 'sword', 'bow']), armour: junkOr(r, ['none', 'leather']), shield: junkOr(r, ['none', 'wood']) }, gear: junkOr(r, ['spear', 'leather']) });
    case 11: return anyObj({ type: 'Give', to: junkOr(r, w.realms.map((x) => x.id)), resource: junkOr(r, res), amount: r.next() < 0.5 ? r.int(50) : r.pick(junk) });
    case 12: return anyObj({ type: 'Caravan', resource: junkOr(r, res), amount: r.next() < 0.5 ? r.int(50) : r.pick(junk) });
    case 13: return anyObj({ type: 'Scheme', to: junkOr(r, w.realms.map((x) => x.id)), kind: junkOr(r, ['steal', 'rumours', 'lure', 'tribute', 'feast']) });
    case 14: return anyObj({ type: 'Alliance', to: junkOr(r, w.realms.map((x) => x.id)), action: junkOr(r, ['propose', 'accept', 'decline', 'break', 'envoy', 'war', 'peace', 'acceptPeace']) });
    default: return anyObj({ type: junkOr(r, ['Hamlet', 'Nope']), hamletId: junkOr(r, realm.hamlets.map((h) => h.id)), action: junkOr(r, ['gift', 'pact', 'invite', 'aid', 'envoy']) });
  }
}

/** A random world-map command from one of the players. */
export function fuzzGrandCommand(g: GrandWorld, r: Rand): GrandCommand {
  const players = g.characters.filter((c) => c.player).map((c) => c.player as string);
  const actor = r.next() < 0.95 && players.length ? r.pick(players) : 'nobody';
  const provs = g.provinces.map((p) => p.id);
  const armies = g.armies.map((a) => a.id);
  const nations = g.nations.map((n) => n.id);
  const wars = g.wars.map((w) => w.id);
  const p = (): unknown => junkOr(r, provs);
  const o = (x: Record<string, unknown>): GrandCommand => ({ actor, ...x }) as unknown as GrandCommand;
  switch (r.int(26)) {
    case 0: return o({ type: 'Build', province: p(), building: junkOr(r, Object.keys((g.config as GrandConfig).buildings)) });
    case 1: return o({ type: 'Develop', province: p(), kind: junkOr(r, ['tax', 'prod', 'man']) });
    case 2: return o({ type: 'SetFocus', field: junkOr(r, ['war', 'trade', null]) });
    case 3: return o({ type: 'Recruit', province: p(), unit: junkOr(r, ['levy', 'militia', 'spearmen']), count: r.next() < 0.5 ? r.int(5) : r.pick(junk) });
    case 4: return o({ type: 'MoveArmy', army: junkOr(r, armies), to: p() });
    case 5: return o({ type: 'ArmyStance', army: junkOr(r, armies), stance: junkOr(r, ['hold', 'march', 'siege']) });
    case 6: return o({ type: 'SplitArmy', army: junkOr(r, armies) });
    case 7: return o({ type: 'MergeArmies', armies: r.next() < 0.2 ? r.pick(junk) : [junkOr(r, armies), junkOr(r, armies)] });
    case 8: return o({ type: 'Diplomacy', action: junkOr(r, ['alliance', 'improve', 'insult', 'royalMarriage', 'breakAlliance']), target: junkOr(r, nations) });
    case 9: return o({ type: 'Retrain', army: junkOr(r, armies), regiment: junkOr(r, [0, 1]), unit: junkOr(r, ['levy', 'spearmen']) });
    case 10: return o({ type: 'DeclareWar', target: junkOr(r, nations), goal: junkOr(r, ['conquest', 'tribute', 'humiliate']), province: p() });
    case 11: return o({ type: 'OfferPeace', war: junkOr(r, wars), terms: junkOr(r, ['white', 'conquer', 'tribute']), provinces: r.next() < 0.2 ? r.pick(junk) : [p(), p()] });
    case 12: return o({ type: 'EstateAction', estate: junkOr(r, ['nobles', 'clergy', 'burghers']), action: junkOr(r, ['grant', 'revoke', 'seize']), privilege: r.pick(junk) });
    case 13: return o({ type: 'ChooseEvent', uid: junkOr(r, g.events.map((e) => e.uid)), option: junkOr(r, [0, 1, 2]) });
    case 14: return o({ type: 'Decision', decision: junkOr(r, ['centralize', 'reform']) });
    case 15: return o({ type: 'Petition', rank: junkOr(r, ['baron', 'count', 'duke', 'king']) });
    case 16: return o({ type: 'Tribute', pay: junkOr(r, [true, false]) });
    case 17: return o({ type: 'CrownTask', action: junkOr(r, ['deliver', 'refuse']) });
    case 18: return o({ type: 'Gift', gold: r.next() < 0.5 ? r.int(100) : r.pick(junk) });
    case 19: return o({ type: 'SendLevy', send: junkOr(r, [true, false]) });
    case 20: return o({ type: 'ClearLair', province: p() });
    case 21: return o({ type: 'Band', action: junkOr(r, ['muster', 'move', 'home', 'hire']), to: p() });
    case 22: return o({ type: 'Purse', action: junkOr(r, ['deposit', 'withdraw']), gold: r.next() < 0.5 ? r.int(100) : r.pick(junk) });
    case 23: return o({ type: 'Settle', province: p() });
    case 24: return o({ type: junkOr(r, ['StartFaction', 'JoinFaction', 'LeaveFaction', 'PressFaction']), goal: junkOr(r, ['independence', 'king']), faction: junkOr(r, [0, 1]) });
    default: return o({ type: 'Nope' });
  }
}
