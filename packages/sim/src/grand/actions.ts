// Things a ruler or lord can do: build, develop, take decisions, grant
// privileges, focus knowledge. Used by players' commands and by the computer.
import type { Character, GrandResult, GrandWorld, Nation, Province } from '@game/shared';
import { mod, nationMods } from './mods';
import { rankTier } from './player';
import { cfgOf, charOf, devOf, glog } from './world';

export function developCost(world: GrandWorld, p: Province): number {
  const e = cfgOf(world).economy;
  return Math.round(e.developCost * (1 + devOf(p) * e.developCostGrowth));
}

export function buildCost(world: GrandWorld, nation: Nation, type: string): number {
  const def = cfgOf(world).buildings[type];
  if (!def) return Infinity;
  return Math.round(def.cost * Math.max(0.4, 1 + mod(nationMods(world, nation), 'buildCost')));
}

/** Why this building cannot go here (empty when it can). */
export function buildProblem(world: GrandWorld, nation: Nation, p: Province, type: string): string {
  const def = cfgOf(world).buildings[type];
  if (!def) return 'Unknown building.';
  if (p.owner !== nation.id) return 'Not your province.';
  if (p.buildings.includes(type)) return 'Already built here.';
  if (p.building) return 'Something is already being built here.';
  for (const [f, lvl] of Object.entries(def.needs)) if ((nation.levels[f] ?? 0) < lvl) return `Needs ${cfgOf(world).schools[f]?.name ?? f} ${lvl}.`;
  if (def.terrain && !def.terrain.includes(p.terrain)) return `Only in ${def.terrain.join(', ')}.`;
  if (def.coastal && !p.coastal) return 'Only on the coast.';
  if (def.magic && !(p.magic[def.magic] ?? 0)) return `Needs ${cfgOf(world).schools[def.magic]?.name ?? def.magic} affinity here.`;
  return '';
}

/** Who pays: the ruler from the treasury, a lord from their own gold (in their own province). */
function payer(world: GrandWorld, c: Character, p: Province): { nation: Nation; pay: (n: number) => boolean } | string {
  if (c.nation === null) return 'You serve no realm.';
  const nation = world.nations[c.nation]!;
  if (nation.ruler === c.id) return { nation, pay: (n) => (nation.treasury >= n ? ((nation.treasury -= n), true) : false) };
  if (p.lord === c.id) return { nation, pay: (n) => (c.gold >= n ? ((c.gold -= n), true) : false) };
  return 'Only the ruler, or the lord of this province, can do that here.';
}

export function startBuilding(world: GrandWorld, c: Character, province: number, type: string): GrandResult {
  const p = world.provinces[province];
  if (!p) return { ok: false, error: 'No such province.' };
  const who = payer(world, c, p);
  if (typeof who === 'string') return { ok: false, error: who };
  const problem = buildProblem(world, who.nation, p, type);
  if (problem) return { ok: false, error: problem };
  const cost = buildCost(world, who.nation, type);
  if (!who.pay(cost)) return { ok: false, error: `Costs ${cost} gold.` };
  const def = cfgOf(world).buildings[type]!;
  p.building = { type, done: world.day + def.days };
  return { ok: true, message: `${def.name} started in ${p.name}; ready in ${def.days} days.` };
}

export function develop(world: GrandWorld, c: Character, province: number, kind: 'tax' | 'prod' | 'man'): GrandResult {
  const p = world.provinces[province];
  if (!p) return { ok: false, error: 'No such province.' };
  const who = payer(world, c, p);
  if (typeof who === 'string') return { ok: false, error: who };
  const cost = developCost(world, p);
  if (!who.pay(cost)) return { ok: false, error: `Costs ${cost} gold.` };
  p.dev[kind] += 1;
  c.prestige += 0.5;
  return { ok: true, message: `${p.name} developed (+1 ${kind === 'tax' ? 'tax' : kind === 'prod' ? 'production' : 'manpower'}).` };
}

/** Days until this character may take the decision again (0 = now). */
export function decisionCooldown(world: GrandWorld, c: Character, id: string): number {
  const def = cfgOf(world).decisions[id];
  const last = c.used[id];
  if (!def || last === undefined) return 0;
  return Math.max(0, last + def.cooldownDays - world.day);
}

export function decisionProblem(world: GrandWorld, c: Character, id: string): string {
  const cfg = cfgOf(world);
  const def = cfg.decisions[id];
  if (!def) return 'Unknown decision.';
  if (c.nation === null) return 'You serve no realm.';
  const nation = world.nations[c.nation]!;
  if (def.by === 'ruler' && nation.ruler !== c.id) return 'Only the ruler can decide this.';
  if (def.needs?.rank && rankTier(world, c.rank) < rankTier(world, def.needs.rank)) return `Needs the rank of ${cfg.ranks[def.needs.rank]?.name}.`;
  const cd = decisionCooldown(world, c, id);
  if (cd > 0) return `Can be taken again in ${cd} days.`;
  const gold = def.by === 'ruler' ? nation.treasury : c.gold;
  if ((def.cost.gold ?? 0) > gold) return `Costs ${def.cost.gold} gold.`;
  if ((def.cost.authority ?? 0) > nation.authority) return `Costs ${def.cost.authority} authority.`;
  if ((def.cost.prestige ?? 0) > (def.by === 'ruler' ? nation.prestige : c.prestige)) return `Costs ${def.cost.prestige} prestige.`;
  for (const [f, lvl] of Object.entries(def.needs?.levels ?? {})) if ((nation.levels[f] ?? 0) < lvl) return `Needs ${cfg.schools[f]?.name} ${lvl}.`;
  for (const [pid, v] of Object.entries(def.needs?.minPolicy ?? {})) if ((nation.policies[pid] ?? 0) < v) return `${cfg.policies[pid]?.name} must be at least ${v}.`;
  for (const [pid, v] of Object.entries(def.needs?.maxPolicy ?? {})) if ((nation.policies[pid] ?? 0) > v) return `${cfg.policies[pid]?.name} must be at most ${v}.`;
  return '';
}

/** Take a decision: pay, shift the government values, apply effects. */
export function takeDecision(world: GrandWorld, c: Character, id: string): GrandResult {
  const problem = decisionProblem(world, c, id);
  if (problem) return { ok: false, error: problem };
  const cfg = cfgOf(world);
  const def = cfg.decisions[id]!;
  const nation = world.nations[c.nation!]!;
  if (def.by === 'ruler') {
    nation.treasury -= def.cost.gold ?? 0;
    nation.prestige -= def.cost.prestige ?? 0;
  } else {
    c.gold -= def.cost.gold ?? 0;
    c.prestige -= def.cost.prestige ?? 0;
  }
  nation.authority -= def.cost.authority ?? 0;
  for (const [pid, v] of Object.entries(def.shift)) nation.policies[pid] = Math.max(-100, Math.min(100, (nation.policies[pid] ?? 0) + v));
  const e = def.effects;
  if (e.stability) nation.stability = Math.max(-3, Math.min(3, nation.stability + e.stability));
  if (e.legitimacy) nation.legitimacy = Math.max(0, Math.min(100, nation.legitimacy + e.legitimacy));
  if (e.prestige) {
    if (def.by === 'ruler') nation.prestige += e.prestige;
    else c.prestige += e.prestige;
  }
  if (e.favour) c.favour = Math.min(100, c.favour + e.favour);
  for (const [eid, ch] of Object.entries(e.estate ?? {})) {
    const est = nation.estates.find((x) => x.id === eid);
    if (!est) continue;
    est.loyalty = Math.max(0, Math.min(100, est.loyalty + (ch.loyalty ?? 0)));
    est.influence = Math.max(0, Math.min(100, est.influence + (ch.influence ?? 0)));
  }
  if (e.unrest) for (const p of world.provinces) if (p.owner === nation.id) p.unrest += e.unrest;
  c.used[id] = world.day;
  if (def.by === 'ruler') glog(world, nation.id, 'decision', `${charOf(world, nation.ruler)?.name ?? 'The ruler'} of ${nation.name}: ${def.name}.`);
  return { ok: true, message: `${def.name}: done.` };
}

export function grantPrivilege(world: GrandWorld, c: Character, privilege: string, revoke = false): GrandResult {
  const cfg = cfgOf(world);
  const def = cfg.privileges[privilege];
  if (!def || c.nation === null) return { ok: false, error: 'Unknown privilege.' };
  const nation = world.nations[c.nation]!;
  if (nation.ruler !== c.id) return { ok: false, error: 'Only the ruler grants privileges.' };
  const est = nation.estates.find((e) => e.id === def.estate);
  if (!est) return { ok: false, error: 'Your realm has no such estate.' };
  if (revoke) {
    if (!est.privileges.includes(privilege)) return { ok: false, error: 'Not granted.' };
    if (nation.authority < 50) return { ok: false, error: 'Revoking costs 50 authority.' };
    nation.authority -= 50;
    est.privileges = est.privileges.filter((x) => x !== privilege);
    est.loyalty = Math.max(0, est.loyalty - def.loyalty);
    return { ok: true, message: `${def.name} revoked. The ${cfg.estates[est.id]!.name} are angry.` };
  }
  if (est.privileges.includes(privilege)) return { ok: false, error: 'Already granted.' };
  est.privileges.push(privilege);
  est.loyalty = Math.min(100, est.loyalty + def.loyalty);
  est.influence = Math.min(100, est.influence + def.influence);
  return { ok: true, message: `${def.name} granted to the ${cfg.estates[est.id]!.name}.` };
}

/** Finish buildings whose time has come. */
export function buildingsDay(world: GrandWorld): void {
  const cfg = cfgOf(world);
  for (const p of world.provinces) {
    if (!p.building || p.building.done > world.day) continue;
    const t = p.building.type;
    p.building = null;
    if (p.owner === null) continue;
    p.buildings.push(t);
    if (t === 'fort') p.fort += 2;
    glog(world, p.owner, 'built', `${cfg.buildings[t]?.name ?? t} finished in ${p.name}.`, p.id);
  }
}
