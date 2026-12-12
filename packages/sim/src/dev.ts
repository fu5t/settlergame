// Creative mode (owner and trusted testers only): every number behind a
// village laid out with where it comes from, plus cheats that change the world
// directly. The server checks who may use these; this file only does the work.
import type { Realm } from '@game/shared';
import { allyHelp } from './alliance';
import { debtMultiplier, dailyFoodNeed, dailyUpkeep, seasonMultiplier, seasonOf, storageCap, storedNourishment, dayNumber } from './economy';
import { openEvent } from './events';
import { growthDefence, growthMultiplier, growthStorage, taxMultiplier, worksEffect } from './growth';
import { hamletPeople } from './hamlets';
import { averageOf, mixText } from './peoples';
import { log } from './log';
import { defenceOf, denName, launchRaid, raidStrength, denStrength, threatLevel } from './monsters';
import { sicknessRisk } from './sickness';
import { isSoldier, soldierPower, syncSquads } from './squads';
import { checkUnlocks } from './unlocks';
import { flagOutputMultiplier, rationMultiplier, taxPerVillager, unrestCauses, unrestMultiplier, workHoursMultiplier } from './unrest';
import { efficiency, proficiency, reconcile, groupOfJob, workerMultiplier } from './workforce';
import { addBuilding, buildingsOf, housingOf, spawnVillager, villagersOf, type World } from './world';
import { findBuildSpot } from './commands';

/** One line of the stats panel: what, how much, and where it comes from. */
export interface StatRow {
  label: string;
  value: string;
  note?: string;
}
export interface StatSection {
  title: string;
  rows: StatRow[];
}

const r1 = (n: number) => (Math.round(n * 10) / 10).toString();
const r2 = (n: number) => (Math.round(n * 100) / 100).toString();
const x = (n: number) => `x${r2(n)}`;
const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;

/** Every number behind a village, grouped, each with where it comes from. */
export function devStats(world: World, realm: Realm): StatSection[] {
  const c = world.config;
  const people = villagersOf(world, realm.id);
  const pop = people.length;
  const out: StatSection[] = [];
  const season = seasonOf(world);

  // People and food.
  const roles: Record<string, number> = {};
  for (const v of people) roles[v.role ?? 'idle'] = (roles[v.role ?? 'idle'] ?? 0) + 1;
  const need = dailyFoodNeed(world, pop, realm);
  const stored = storedNourishment(world, realm);
  out.push({
    title: 'People and food',
    rows: [
      { label: 'Villagers', value: String(pop), note: Object.entries(roles).map(([k, n]) => `${c.jobs[k]?.name ?? k} ${n}`).join(', ') },
      { label: 'Living in neighbour villages you hold', value: String(hamletPeople(realm)) },
      { label: 'Housing', value: String(housingOf(world, realm.id)), note: pop >= housingOf(world, realm.id) ? 'full: no births, unrest from crowding' : 'room to grow' },
      { label: 'Food eaten per day', value: r1(need), note: `${pop} people x ${c.food.eatPerVillagerPerDay} (food.eatPerVillagerPerDay) x season ${r2(c.seasons.eatMultiplier[season.index] ?? 1)} x rations ${r2(rationMultiplier(world, realm))} x appetite of your peoples` },
      { label: 'Food in store (nourishment)', value: r1(stored), note: need > 0 ? `${r1(stored / need)} days of food` : '' },
      { label: 'Next birth', value: `${r1(realm.birthProgress)} / ${c.births.daysPerBirth} days`, note: `needs food above ${c.births.foodPerVillagerRequired} x population and free housing` },
      { label: 'Births / deaths so far', value: `${realm.births} / ${realm.deaths}` },
      { label: 'Days in a row without food', value: String(realm.daysWithoutFood), note: `deaths start after ${c.food.starvationGraceDays} (food.starvationGraceDays)` },
    ],
  });

  // The village's peoples: their traits, averaged over everyone living here.
  const trait = (label: string, pick: (p: { growth: number; appetite: number; cold: number; frailty: number; might: number }) => number, note: string) => {
    const v = averageOf(world, realm, pick);
    return { label, value: x(v), note: `${note} ${v > 1.005 ? `(${Math.round((v - 1) * 100)}% more than normal)` : v < 0.995 ? `(${Math.round((1 - v) * 100)}% less than normal)` : '(normal)'}` };
  };
  out.push({
    title: 'Your peoples (averages)',
    rows: [
      { label: 'Who lives here', value: '', note: mixText(world, realm) },
      trait('Children', (p) => p.growth, 'how fast children are born; higher is better'),
      trait('Appetite', (p) => p.appetite, 'food eaten per person; lower is better'),
      trait('Feels the cold', (p) => p.cold, 'firewood burned per person in autumn and winter; lower is better'),
      trait('Falls sick', (p) => p.frailty, 'chance of catching an illness; lower is better'),
      trait('Fighting', (p) => p.might, 'power of each soldier; higher is better'),
    ],
  });

  // Work speed for everyone.
  const debt = debtMultiplier(world, realm);
  const unrest = unrestMultiplier(world, realm);
  const hours = workHoursMultiplier(world, realm);
  out.push({
    title: 'Work speed (everyone)',
    rows: [
      { label: 'Debt', value: x(debt), note: (realm.stock.coin ?? 0) < 0 ? `coin is ${Math.floor(realm.stock.coin ?? 0)} (coin.debtPenaltyPerCoin)` : 'no debt' },
      { label: 'Unrest', value: x(unrest), note: `unrest ${Math.round(realm.unrest)}; slows work above ${c.unrest.penaltyFrom} (unrest.penaltyFrom), up to -${pct(c.unrest.maxPenalty)} at 100` },
      { label: 'Work hours', value: x(hours), note: `level ${c.policy.levels[realm.policy.workHours] ?? realm.policy.workHours} (policy.workHours.output)` },
      { label: 'Town works', value: `+${pct(worksEffect(world, realm, 'output'))}`, note: 'roads and the like (growth.works.*.per.output)' },
      { label: 'Tools', value: x(c.tools.bonus), note: 'for workers holding a tool (tools.bonus)' },
      { label: 'Season', value: season.name, note: `farm ${x(seasonMultiplier(world, 'farm'))}, fish ${x(seasonMultiplier(world, 'fish'))}, forage ${x(seasonMultiplier(world, 'forage'))} (seasons.curves)` },
      { label: 'All together', value: x(debt * unrest * hours) },
    ],
  });

  // Per job: what one worker makes per day and why.
  const jobRows: StatRow[] = [];
  const buildings = buildingsOf(world, realm.id);
  for (const [job, def] of Object.entries(c.jobs)) {
    const workers = people.filter((v) => v.role === job);
    if (!workers.length) continue;
    if (def.soldier || def.duty || job === 'build') {
      jobRows.push({ label: def.name, value: `${workers.length} people`, note: job === 'build' ? `build speed x${r2(growthMultiplier(world, realm, 'build', undefined))} from research and works` : 'a duty (no goods)' });
      continue;
    }
    const b = buildings.find((bb) => bb.built && c.buildings[bb.type]?.job === job);
    const bdef = b ? c.buildings[b.type] : undefined;
    const output = bdef?.output ?? (def.gather ? { resource: def.gather.output, perDay: def.gather.perDay, season: def.gather.season } : null);
    if (!output) continue;
    const season = seasonMultiplier(world, output.season);
    const flag = flagOutputMultiplier(world, realm, job);
    const growth = growthMultiplier(world, realm, job, b, output.resource);
    const skill = workers.reduce((s, v) => s + workerMultiplier(world, v), 0) / workers.length;
    const avgSkill = workers.reduce((s, v) => s + proficiency(world, v), 0) / workers.length;
    const retrain = workers.reduce((s, v) => s + efficiency(world, v), 0) / workers.length;
    const each = output.perDay * season * debt * unrest * hours * flag * growth * skill;
    jobRows.push({
      label: `${def.name} (${workers.length})`,
      value: `${r2(each)} ${c.resources[output.resource]?.name ?? output.resource}/day each`,
      note: `base ${output.perDay}${bdef ? ` (buildings.${b!.type}.output)` : ' by hand (jobs.' + job + '.gather)'} x season ${r2(season)} x village ${r2(debt * unrest * hours)} x events ${r2(flag)} x level/research/magic/age ${r2(growth)} x worker ${r2(skill)} (skill ${Math.round(avgSkill)}, retraining ${pct(retrain)}, peoples)${bdef && Object.keys(bdef.inputs ?? {}).length ? `; uses ${Object.entries(bdef.inputs).map(([k, n]) => `${n} ${k}`).join(', ')} per unit` : ''}`,
    });
  }
  out.push({ title: 'Output per worker', rows: jobRows.length ? jobRows : [{ label: 'Nobody is working', value: '' }] });

  // Coin.
  const tax = taxPerVillager(world, realm) * pop;
  out.push({
    title: 'Coin',
    rows: [
      { label: 'Coin', value: String(Math.floor(realm.stock.coin ?? 0)) },
      { label: 'Taxes per day', value: r1(tax), note: `${pop} x ${r2(c.policy.tax.coinPerVillager[realm.policy.tax] ?? 0)} (policy.tax.coinPerVillager) x research ${r2(taxMultiplier(world, realm))}` },
      { label: 'Building upkeep per day', value: r1(dailyUpkeep(world, realm.id)), note: 'sum of buildings.*.upkeep' },
    ],
  });

  // Defence and dens.
  const d = defenceOf(world, realm);
  const allies = allyHelp(world, realm);
  const soldiers = people.filter((v) => isSoldier(world, v));
  const defRows: StatRow[] = [
    { label: 'Soldiers fit to fight', value: `${d.guards} of ${soldiers.length}`, note: `each ${r2(c.monsters.guardPower)} (monsters.guardPower) x skill x health x peoples x age; total ${r1(soldiers.reduce((s, v) => s + soldierPower(world, v), 0))}` },
    { label: 'Defensive buildings', value: r1(d.buildings), note: 'sum of buildings.*.defence (only near the fight)' },
    { label: 'Spells and walls', value: r1(growthDefence(world, realm)), note: 'growth.spells.*.defence + growth.works.*.per.defence' },
    { label: 'Allies send', value: r1(allies.total), note: allies.from.join(', ') || 'no allies (alliance.helpShare)' },
    { label: 'Total defence (whole village)', value: r1(d.total + growthDefence(world, realm) + allies.total) },
  ];
  for (const den of world.dens.filter((dd) => dd.realmId === realm.id)) {
    defRows.push({ label: denName(world, den), value: `raid ${r1(raidStrength(world, den))} (${threatLevel(world, den)})`, note: `threat ${r1(den.threat)}; den strength ${r1(denStrength(world, den))}; ${den.discoveredBy.includes(realm.id) ? 'found' : 'hidden'}; next raid from day ${den.nextRaidDay}${den.quietUntil > dayNumber(world) ? `, quiet until day ${den.quietUntil}` : ''}` });
  }
  out.push({ title: 'Defence and monsters', rows: defRows });

  // Unrest.
  const cold = realm.flags.cold_snap !== undefined;
  const parts = unrestCauses(world, realm, cold);
  const target = Object.values(parts).reduce((a, b) => a + b, 0);
  out.push({
    title: 'Unrest',
    rows: [
      { label: 'Unrest now', value: r1(realm.unrest), note: `moves toward ${r1(Math.max(0, Math.min(100, target)))} each day` },
      ...Object.entries(parts)
        .filter(([, v]) => v !== 0)
        .map(([k, v]) => ({ label: c.unrest.labels[k] ?? k, value: `${v > 0 ? '+' : ''}${r1(v)}` })),
    ],
  });

  // Storage.
  out.push({
    title: 'Storage',
    rows: (['food', 'goods'] as const).map((cls) => ({
      label: `${cls} storage`,
      value: String(Math.floor(storageCap(world, realm.id, cls === 'food' ? 'grain' : 'wood'))),
      note: `base ${c.storage.base[cls]} (storage.base) + hall, research and works ${growthStorage(world, realm)} + buildings`,
    })),
  });

  // Sickness.
  const sick = sicknessRisk(world, realm, cold);
  out.push({
    title: 'Sickness',
    rows: [
      { label: 'Chance per person per day', value: pct(sick.chance), note: sick.reasons.length ? `raised by ${sick.reasons.join(', ')}` : `base ${pct(c.sickness.baseChance)} (sickness.baseChance)` },
      { label: 'Sick now', value: String(people.filter((v) => v.sick > 0).length) },
    ],
  });

  // Growth.
  const research = realm.research.current ? c.growth.research[realm.research.current] : undefined;
  out.push({
    title: 'Town, research, magic',
    rows: [
      { label: 'Town hall level', value: `${realm.hall} of ${c.growth.hall.length}` },
      { label: 'Studying', value: research ? `${research.name}: ${r1(realm.research.progress)} / ${research.cost}` : 'nothing', note: `${realm.research.done.length} studies learned` },
      { label: 'Land magic', value: `${realm.magic.school} ${realm.magic.power}/3`, note: `mana output x${r2(c.growth.manaByPower[realm.magic.power] ?? 1)} (growth.manaByPower)` },
      { label: 'Age of the world', value: String(realm.age ?? 0), note: c.ages ? `soldiers +${pct(c.ages.soldier[realm.age ?? 0] ?? 0)}, workshops +${pct(c.ages.workshop[realm.age ?? 0] ?? 0)}, mana ${pct(c.ages.mana[realm.age ?? 0] ?? 0)}` : '' },
      { label: 'Story flags', value: String(Object.keys(realm.flags).length), note: Object.keys(realm.flags).slice(0, 12).join(', ') },
    ],
  });
  return out;
}

/** A creative-mode change to one village. Returns what happened, in words; throws with a reason when it can't. */
export function devVillage(world: World, realm: Realm, action: string, args: Record<string, unknown>): string {
  const c = world.config;
  const num = (k: string, min: number, max: number) => {
    const n = Math.floor(Number(args[k]));
    if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${k} must be between ${min} and ${max}.`);
    return n;
  };
  switch (action) {
    case 'give': {
      const res = String(args.resource ?? '');
      const amount = num('amount', -100000, 100000);
      const all = res === 'all' ? Object.keys(c.resources) : [res];
      for (const r of all) {
        if (!c.resources[r]) throw new Error(`No such goods: ${r}.`);
        realm.stock[r] = Math.max(r === 'coin' ? -100000 : 0, (realm.stock[r] ?? 0) + amount);
      }
      return `${amount >= 0 ? 'Gave' : 'Took'} ${Math.abs(amount)} ${res === 'all' ? 'of every good' : c.resources[res]!.name} (storage limits ignored).`;
    }
    case 'fill': {
      for (const r of Object.keys(c.resources)) {
        const cap = storageCap(world, realm.id, r);
        realm.stock[r] = Number.isFinite(cap) ? cap : Math.max(realm.stock[r] ?? 0, 1000);
      }
      return 'Every store filled to its limit (coin to 1000).';
    }
    case 'villagers': {
      const n = num('count', 1, 200);
      for (let i = 0; i < n; i++) spawnVillager(world, realm, true);
      return `${n} villagers arrived.`;
    }
    case 'soldiers': {
      const n = num('count', 1, 100);
      const job = Object.keys(c.jobs).find((j) => c.jobs[j]!.soldier) ?? 'guard';
      const group = groupOfJob(c, job);
      for (let i = 0; i < n; i++) {
        const v = spawnVillager(world, realm, false);
        v.role = job;
        if (group) v.skill[group] = num('skill', 0, 100);
      }
      realm.workforce.jobs[job] = (realm.workforce.jobs[job] ?? 0) + n;
      reconcile(world, realm);
      syncSquads(world, realm);
      // Soldiers need the Soldiers tab: put up a Watchtower if there is none.
      if (!world.buildings.some((b) => b.realmId === realm.id && b.type === 'watchtower' && b.built)) {
        const spot = findBuildSpot(world, realm, 'watchtower');
        if (spot) addBuilding(world, realm.id, 'watchtower', spot.x, spot.y, true);
      }
      checkUnlocks(world, realm);
      return `${n} soldiers joined (skill ${num('skill', 0, 100)}).`;
    }
    case 'skill': {
      const n = num('skill', 0, 100);
      for (const v of villagersOf(world, realm.id)) {
        const g = groupOfJob(c, v.role);
        if (g) v.skill[g] = n;
        v.penalty = 0;
      }
      return `Every worker's skill set to ${n}, no retraining.`;
    }
    case 'heal': {
      for (const v of villagersOf(world, realm.id)) {
        v.sick = 0;
        v.hp = 1;
        v.striking = false;
      }
      return 'Everyone healed.';
    }
    case 'unrest': {
      realm.unrest = num('value', 0, 100);
      realm.grievance = 0;
      return `Unrest set to ${realm.unrest}, old grievances forgotten.`;
    }
    case 'hall': {
      realm.hall = num('level', 1, c.growth.hall.length);
      checkUnlocks(world, realm);
      return `Town hall is now level ${realm.hall} (${c.growth.hall[realm.hall - 1]?.name ?? ''}).`;
    }
    case 'research': {
      const id = String(args.id ?? 'all');
      const ids = id === 'all' ? Object.keys(c.growth.research) : [id];
      for (const r of ids) {
        if (!c.growth.research[r]) throw new Error(`No such study: ${r}.`);
        if (!realm.research.done.includes(r)) realm.research.done.push(r);
        if (!realm.research.discovered.includes(r)) realm.research.discovered.push(r);
      }
      if (realm.research.current && realm.research.done.includes(realm.research.current)) {
        realm.research.current = null;
        realm.research.progress = 0;
      }
      return id === 'all' ? 'Every study learned.' : `Learned ${c.growth.research[id]!.name}.`;
    }
    case 'finishBuilds': {
      let n = 0;
      for (const b of buildingsOf(world, realm.id)) {
        if (b.built) continue;
        b.workDone = b.workNeeded;
        b.built = true;
        b.damaged = null;
        n++;
      }
      checkUnlocks(world, realm);
      return `${n} buildings finished at once.`;
    }
    case 'unlockAll': {
      realm.hall = c.growth.hall.length;
      for (const r of Object.keys(c.growth.research)) if (!realm.research.done.includes(r)) realm.research.done.push(r);
      for (const r of Object.keys(c.growth.research)) if (!realm.research.discovered.includes(r)) realm.research.discovered.push(r);
      for (const [id, w] of Object.entries(c.growth.works)) realm.works = { ...(realm.works ?? {}), [id]: w.levels.length };
      checkUnlocks(world, realm);
      return 'Highest town hall, every study and every town work. (Buildings that need another building built still need it.)';
    }
    case 'event': {
      const id = String(args.id ?? '');
      if (!c.events.list[id]) throw new Error(`No such event: ${id}.`);
      openEvent(world, realm, id);
      return `Event "${c.events.list[id]!.title}" opened (look at the event card).`;
    }
    case 'raid': {
      const dens = world.dens.filter((dd) => dd.realmId === realm.id);
      const den = args.denId !== undefined ? dens.find((dd) => dd.id === Number(args.denId)) : dens.sort((a, b) => b.threat - a.threat)[0];
      if (!den) throw new Error('This village has no dens.');
      if (args.threat !== undefined) den.threat = num('threat', 0, 500);
      launchRaid(world, den);
      return `A raid set out from ${denName(world, den)} (strength ${r1(raidStrength(world, den))}).`;
    }
    case 'threat': {
      const v = num('threat', 0, 500);
      for (const den of world.dens.filter((dd) => dd.realmId === realm.id)) den.threat = v;
      return `Every den's threat set to ${v}.`;
    }
    case 'revealDens': {
      let n = 0;
      for (const den of world.dens.filter((dd) => dd.realmId === realm.id)) {
        if (!den.discoveredBy.includes(realm.id)) {
          den.discoveredBy.push(realm.id);
          n++;
        }
      }
      return `${n} hidden dens are now on your map.`;
    }
    case 'clearMonsters': {
      const raids = (world.battles ?? []).filter((b) => b.kind === 'raid' && b.realmId === realm.id);
      const n = world.monsters.filter((m) => m.realmId === realm.id).length + raids.reduce((s, b) => s + b.foes.length, 0);
      world.monsters = world.monsters.filter((m) => m.realmId !== realm.id);
      world.battles = (world.battles ?? []).filter((b) => !raids.includes(b));
      world.incidents = world.incidents.filter((i) => i.realmId !== realm.id || i.kind !== 'warning');
      return `${n} monsters removed.`;
    }
    case 'flag': {
      const id = String(args.id ?? '').trim();
      if (!id) throw new Error('Name a flag.');
      if (args.remove) delete realm.flags[id];
      else realm.flags[id] = args.days ? dayNumber(world) + num('days', 1, 9999) : 0;
      return args.remove ? `Flag ${id} removed.` : `Flag ${id} set.`;
    }
    default:
      throw new Error(`Unknown creative action: ${action}.`);
  }
}

/** Note in the village log that creative mode changed something (so testers see it in the history). */
export function devLog(world: World, realm: Realm, text: string): void {
  log(world, realm.id, 'info', `[Creative] ${text}`);
}

/**
 * Change one setting in a config by its path ("food.eatPerVillagerPerDay",
 * "buildings.farm.output.perDay", "seasons.eatMultiplier.3"). Only existing
 * settings, and only to a value of the same kind. Returns the old value.
 */
export function setConfigValue(config: object, path: string, value: unknown): unknown {
  const parts = path.split('.').filter(Boolean);
  if (!parts.length || parts.some((p) => p === '__proto__' || p === 'constructor' || p === 'prototype')) throw new Error('Bad setting name.');
  let node: unknown = config;
  for (const p of parts.slice(0, -1)) {
    if (node === null || typeof node !== 'object' || !Object.prototype.hasOwnProperty.call(node, p)) throw new Error(`No setting ${path}.`);
    node = (node as Record<string, unknown>)[p];
  }
  const last = parts[parts.length - 1]!;
  if (node === null || typeof node !== 'object' || !Object.prototype.hasOwnProperty.call(node, last)) throw new Error(`No setting ${path}.`);
  const obj = node as Record<string, unknown>;
  const old = obj[last];
  if (typeof old === 'number') {
    const n = Number(value);
    if (!Number.isFinite(n)) throw new Error(`${path} needs a number.`);
    obj[last] = n;
  } else if (typeof old === 'boolean') {
    obj[last] = value === true || value === 'true';
  } else if (typeof old === 'string') {
    obj[last] = String(value).slice(0, 2000);
  } else if (Array.isArray(old) && old.every((v) => typeof v === 'number')) {
    const list = Array.isArray(value) ? value : String(value).split(',');
    const nums = list.map((v) => Number(v));
    if (nums.some((n) => !Number.isFinite(n))) throw new Error(`${path} needs numbers separated by commas.`);
    obj[last] = nums;
  } else {
    throw new Error(`${path} is a group of settings, not one value.`);
  }
  return old;
}
