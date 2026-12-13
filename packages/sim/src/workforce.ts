// The workforce: fixed headcounts per job, organised in four groups (Resources,
import { returnKit } from './troops';
import { peopleWork } from './peoples';
// Crafting, Building, Security). People keep their job until the player moves
// them. Each worker builds proficiency in their group; moving people costs
// retraining time, more so between groups and while a group is still locked.
import type { Headcounts, Realm, Villager } from '@game/shared';
import type { GameConfig } from './config';
import { dayNumber } from './economy';
import { log } from './log';
import { unlockedJobs } from './unlocks';
import { jobCapacity } from './assign';
import { buildingsOf, villagersOf, type World } from './world';

/** The "new villagers join" choice that fills empty workplaces anywhere in the economy instead of one group. */
export const AUTO_FILL = 'fill';

export const groupIds = (c: GameConfig): string[] => Object.keys(c.workforce.groups);

export function groupOfJob(c: GameConfig, job: string | null): string | null {
  if (!job) return null;
  for (const [g, def] of Object.entries(c.workforce.groups)) if (def.jobs.includes(job)) return g;
  return null;
}

export function groupName(c: GameConfig, g: string | null): string {
  return g ? (c.workforce.groups[g]?.name ?? g) : 'the idle pool';
}

/** Proficiency (0..100) of a villager in the group of their current role. */
export function proficiency(world: World, v: Villager): number {
  const g = groupOfJob(world.config, v.role);
  return g ? (v.skill[g] ?? 0) : 0;
}

/** Work efficiency now, 0..1: lower while retraining after a move. */
export function efficiency(world: World, v: Villager): number {
  if (v.penalty <= 0 || v.penaltyDays <= 0) return 1;
  const done = (dayNumber(world) - v.penaltyFrom) / v.penaltyDays;
  return 1 - v.penalty * Math.max(0, Math.min(1, 1 - done));
}

/** Everything about this worker that speeds up or slows down their work. */
export function workerMultiplier(world: World, v: Villager): number {
  return (1 + (world.config.workforce.proficiencyBonus * proficiency(world, v)) / 100) * efficiency(world, v) * peopleWork(world, v, v.role);
}

/** People actually assigned to each job now. */
export function currentCounts(world: World, realm: Realm): Headcounts {
  const out: Headcounts = {};
  for (const v of villagersOf(world, realm.id)) if (v.role) out[v.role] = (out[v.role] ?? 0) + 1;
  return out;
}

export function groupTotal(c: GameConfig, jobs: Headcounts, g: string): number {
  return (c.workforce.groups[g]?.jobs ?? []).reduce((s, j) => s + (jobs[j] ?? 0), 0);
}

/** Days left on a group's lock (0 = unlocked). */
export function lockDaysLeft(world: World, realm: Realm, g: string): number {
  return Math.max(0, (realm.workforce.lockedUntil[g] ?? 0) - dayNumber(world));
}

/** What moving one person out of `from` into `to` would cost them right now. */
export function moveCost(world: World, realm: Realm, from: string | null, to: string | null): { penalty: number; days: number; keep: number } {
  const w = world.config.workforce;
  if (!from || !to) return { penalty: 0, days: 0, keep: 1 };
  if (from === to) return { penalty: w.fineTunePenalty, days: w.fineTuneDays, keep: 1 };
  const lockShare = lockDaysLeft(world, realm, from) / w.lockDays;
  return { penalty: Math.min(0.9, w.switchPenalty + w.earlyPenalty * lockShare), days: Math.round(w.switchDays + w.earlyDays * lockShare), keep: w.switchKeep };
}

function retrain(world: World, v: Villager, penalty: number, days: number): void {
  // Keep whichever slowdown is worse: an older one still wearing off, or the new one.
  const left = 1 - efficiency(world, v);
  if (left >= penalty) return;
  v.penalty = penalty;
  v.penaltyDays = days;
  v.penaltyFrom = dayNumber(world);
}

function dropWork(v: Villager): void {
  v.job = null;
  v.progress = 0;
  v.batchPaid = false;
  if (v.state === 'toWork' || v.state === 'working') {
    v.state = 'idle';
    v.path = [];
    v.moveTicks = 0;
  }
}

/** Give a villager a new role, applying the cost of the move. */
/** The job a villager's next move is costed from: their job, or the one they had before going idle. */
export function lastJob(v: Villager): string | null {
  return v.role ?? v.prevRole;
}

function assignRole(world: World, realm: Realm, v: Villager, job: string | null): void {
  const c = world.config;
  const was = lastJob(v);
  const from = groupOfJob(c, was);
  const to = groupOfJob(c, job);
  if (was && job && was !== job) {
    const cost = moveCost(world, realm, from, to);
    if (from !== to && from) v.skill[from] = (v.skill[from] ?? 0) * cost.keep;
    retrain(world, v, cost.penalty, cost.days);
  }
  // Going idle remembers the old job: a later move is costed from there (no free switches via the idle pool).
  v.prevRole = job === null ? was : null;
  v.role = job;
  if (!c.jobs[job ?? '']?.soldier) {
    v.squadId = null;
    returnKit(realm, v);
  }
  dropWork(v);
}

function idleRank(c: GameConfig, v: Villager, job: string, group: string | null): number {
  if (v.prevRole === job) return 0;
  if (v.prevRole === null) return 2;
  return groupOfJob(c, v.prevRole) === group ? 1 : 3;
}

/** Who the idle pool would send to `job` next (for the People tab's cost preview). */
export function nextFromIdle(world: World, realm: Realm, job: string): Villager | undefined {
  const c = world.config;
  const group = groupOfJob(c, job);
  return villagersOf(world, realm.id)
    .filter((v) => v.role === null)
    .sort((a, b) => idleRank(c, a, job, group) - idleRank(c, b, job, group) || a.id - b.id)[0];
}

export interface Move {
  from: string | null;
  to: string | null;
  fromJob: string | null;
  toJob: string | null;
  n: number;
  penalty: number;
  days: number;
}

/**
 * Move people until each job has its headcount: newcomers from the idle pool
 * first, then people from other jobs in the same group, then from other groups.
 * People no job wants go to the idle pool.
 */
export function reconcile(world: World, realm: Realm): Move[] {
  const c = world.config;
  const target = realm.workforce.jobs;
  const people = villagersOf(world, realm.id);
  const byJob = new Map<string, Villager[]>();
  for (const v of people) if (v.role) byJob.set(v.role, [...(byJob.get(v.role) ?? []), v]);
  // Extras: the least proficient leave first (ties: newest).
  const surplus: Villager[] = [];
  for (const [job, list] of byJob) {
    const extra = list.length - (target[job] ?? 0);
    if (extra <= 0) continue;
    // People the player placed by hand stay where they are.
    const movable = list.filter((v) => !v.pinned);
    movable.sort((a, b) => proficiency(world, a) - proficiency(world, b) || b.id - a.id);
    surplus.push(...movable.slice(0, extra));
  }
  const idle = people.filter((v) => v.role === null && !v.pinned);
  const moves = new Map<string, Move>();
  const record = (v: Villager, job: string | null) => {
    const was = lastJob(v);
    const from = groupOfJob(c, was);
    const to = groupOfJob(c, job);
    const cost = was && job && was !== job ? moveCost(world, realm, from, to) : { penalty: 0, days: 0 };
    const key = from === to ? `${was}>${job}` : `${from}>${to}`;
    const m = moves.get(key) ?? { from, to, fromJob: was, toJob: job, n: 0, penalty: cost.penalty, days: cost.days };
    m.n++;
    moves.set(key, m);
    assignRole(world, realm, v, job);
  };
  const jobOrder = Object.values(c.workforce.groups).flatMap((g) => g.jobs);
  for (const job of jobOrder) {
    let need = (target[job] ?? 0) - (byJob.get(job)?.length ?? 0);
    if (need <= 0) continue;
    const group = groupOfJob(c, job);
    // From the idle pool, cheapest first: back to their old job, then the same group, then newcomers, then others.
    idle.sort((a, b) => idleRank(c, a, job, group) - idleRank(c, b, job, group) || a.id - b.id);
    while (need > 0 && idle.length) {
      record(idle.shift()!, job);
      need--;
    }
    // Same group first (cheap), then others; most proficient in the new group first.
    const pick = (sameGroup: boolean) => {
      const pool = surplus.filter((v) => (groupOfJob(c, v.role) === group) === sameGroup).sort((a, b) => (b.skill[group!] ?? 0) - (a.skill[group!] ?? 0) || a.id - b.id);
      for (const v of pool) {
        if (need <= 0) break;
        surplus.splice(surplus.indexOf(v), 1);
        record(v, job);
        need--;
      }
    };
    pick(true);
    pick(false);
  }
  for (const v of surplus) record(v, null);
  return [...moves.values()];
}

export function validateJobs(world: World, realm: Realm, jobs: unknown): string | null {
  if (typeof jobs !== 'object' || jobs === null) return 'Bad headcounts.';
  const known = new Set(Object.values(world.config.workforce.groups).flatMap((g) => g.jobs));
  const open = new Set(unlockedJobs(world, realm));
  let sum = 0;
  for (const [job, n] of Object.entries(jobs as Record<string, unknown>)) {
    if (!known.has(job)) return `Unknown job ${job}.`;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0) return 'Headcounts must be whole numbers, 0 or more.';
    // Jobs not open yet cannot gain people (people already there may stay).
    if (!open.has(job) && n > (realm.workforce.jobs[job] ?? 0)) return `${world.config.jobs[job]?.name ?? job} is not available yet.${world.config.jobs[job]?.soldier ? ' Build a Watchtower or Barracks first.' : ' Build its workplace first.'}`;
    sum += n;
  }
  const pop = villagersOf(world, realm.id).length;
  if (sum > pop) return `That needs ${sum} people but you have ${pop}.`;
  return null;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Set new headcounts (player command). Locks the groups that changed. Returns an error or null. */
export function setWorkforce(world: World, realm: Realm, jobs: Headcounts, autoAssign?: string | null): string | null {
  const c = world.config;
  const problem = validateJobs(world, realm, jobs);
  if (problem) return problem;
  if (autoAssign !== undefined && autoAssign !== null && !c.workforce.groups[autoAssign] && autoAssign !== AUTO_FILL) return 'Unknown group.';
  const clean: Headcounts = {};
  for (const [j, n] of Object.entries(jobs)) if (n > 0) clean[j] = n;
  const before = { ...realm.workforce.jobs };
  realm.workforce.jobs = clean;
  if (autoAssign !== undefined) realm.workforce.autoAssign = autoAssign;
  if (realm.workforce.autoAssign === AUTO_FILL) fillEmptyJobs(world, realm);
  const moves = reconcile(world, realm);
  // Lock every group whose people changed.
  const day = dayNumber(world);
  for (const g of groupIds(c)) {
    const changed = c.workforce.groups[g]!.jobs.some((j) => (before[j] ?? 0) !== (clean[j] ?? 0));
    if (changed) realm.workforce.lockedUntil[g] = day + c.workforce.lockDays;
  }
  const lines = moves.map((m) => {
    const what = m.from === m.to ? `${m.n} from ${c.jobs[m.fromJob ?? '']?.name ?? 'idle'} to ${c.jobs[m.toJob ?? '']?.name ?? 'idle'}` : `${m.n} from ${groupName(c, m.from)} to ${groupName(c, m.to)}`;
    return m.penalty > 0 ? `${what} (retraining: ${pct(1 - m.penalty)} speed, full again in ${m.days} days)` : what;
  });
  if (lines.length) log(world, realm.id, 'work', `Workforce changed: ${lines.join('; ')}.`);
  return null;
}

/** Turn wanted shares per job into headcounts for the current population (used by migration and stand-in players). */
export function sharesToHeadcounts(shares: Record<string, number>, total: number, capacity: Record<string, number>): Headcounts {
  const out: Headcounts = {};
  const jobs = Object.keys(capacity);
  for (const j of jobs) out[j] = 0;
  let active = jobs.filter((j) => (shares[j] ?? 0) > 0 && capacity[j]! > 0);
  let remaining = total;
  for (;;) {
    const sum = active.reduce((s, j) => s + shares[j]!, 0);
    if (sum <= 0 || remaining <= 0) break;
    const capped = active.filter((j) => (shares[j]! / sum) * remaining >= capacity[j]!);
    if (capped.length === 0) break;
    for (const j of capped) {
      out[j] = capacity[j]!;
      remaining -= capacity[j]!;
    }
    active = active.filter((j) => !capped.includes(j));
  }
  const sum = active.reduce((s, j) => s + shares[j]!, 0);
  if (sum > 0 && remaining > 0) {
    const rems: { j: string; rem: number }[] = [];
    let given = 0;
    for (const j of active) {
      const exact = (shares[j]! / sum) * remaining;
      out[j] = Math.floor(exact);
      given += out[j]!;
      rems.push({ j, rem: exact - out[j]! });
    }
    rems.sort((a, b) => b.rem - a.rem);
    for (let i = 0; given < remaining && rems.length > 0; i++, given++) out[rems[i % rems.length]!.j]! += 1;
  }
  for (const j of Object.keys(out)) if (!out[j]) delete out[j];
  return out;
}

/** Free workplace slots per open job: built workplaces minus the people already planned for that job. */
export function freeWorkplaces(world: World, realm: Realm): Record<string, number> {
  const open = new Set(unlockedJobs(world, realm));
  const cap: Record<string, number> = {};
  for (const b of buildingsOf(world, realm.id)) {
    const def = world.config.buildings[b.type];
    if (b.built && def?.job && def.workers) cap[def.job] = (cap[def.job] ?? 0) + def.workers;
  }
  const out: Record<string, number> = {};
  for (const [j, n] of Object.entries(cap)) {
    const jd = world.config.jobs[j];
    if (!open.has(j) || !jd || jd.soldier || j === 'build') continue;
    const free = n - (realm.workforce.jobs[j] ?? 0);
    if (free > 0) out[j] = free;
  }
  return out;
}

/** Auto-fill: put idle people into empty workplaces (most free slots first); anyone left over farms. */
export function fillEmptyJobs(world: World, realm: Realm): void {
  const planned = Object.values(realm.workforce.jobs).reduce((s, n) => s + n, 0);
  let spare = villagersOf(world, realm.id).length - planned;
  if (spare <= 0) return;
  const free = freeWorkplaces(world, realm);
  for (const [j, n] of Object.entries(free).sort((a, b) => b[1] - a[1])) {
    const take = Math.min(n, spare);
    realm.workforce.jobs[j] = (realm.workforce.jobs[j] ?? 0) + take;
    spare -= take;
  }
  if (spare > 0 && new Set(unlockedJobs(world, realm)).has('food')) realm.workforce.jobs.food = (realm.workforce.jobs.food ?? 0) + spare;
}

/** A newcomer (birth or arrival): idle pool, or the auto-assign group's job with the most room. */
export function welcomeNewcomer(world: World, realm: Realm, v: Villager): void {
  v.role = null;
  const g = realm.workforce.autoAssign;
  if (g === AUTO_FILL) {
    // Count the newcomer as idle, fill, then give them whichever job gained a person they don't yet fill.
    const before = { ...realm.workforce.jobs };
    fillEmptyJobs(world, realm);
    const counts = currentCounts(world, realm);
    const job = Object.keys(realm.workforce.jobs).find((j) => (realm.workforce.jobs[j] ?? 0) > (counts[j] ?? 0) && (realm.workforce.jobs[j] ?? 0) > (before[j] ?? 0));
    if (job) v.role = job;
    return;
  }
  const def = g ? world.config.workforce.groups[g] : undefined;
  if (!def) return;
  const counts = currentCounts(world, realm);
  // The job in that group that is furthest below its headcount, else its biggest job, else its first.
  const jobs = def.jobs;
  const short = jobs.filter((j) => (counts[j] ?? 0) < (realm.workforce.jobs[j] ?? 0));
  const job = short[0] ?? [...jobs].sort((a, b) => (realm.workforce.jobs[b] ?? 0) - (realm.workforce.jobs[a] ?? 0))[0]!;
  if (short.length === 0) realm.workforce.jobs[job] = (realm.workforce.jobs[job] ?? 0) + 1;
  v.role = job;
}

/**
 * Who goes first when people die of hunger or leave: from the group with the
 * lowest average proficiency (the idle pool counts as lowest), its least
 * proficient member (ties: newest). Their job's headcount drops with them.
 */
export function pickLeast(world: World, realm: Realm, n: number): Villager[] {
  const people = [...villagersOf(world, realm.id)];
  const out: Villager[] = [];
  for (let i = 0; i < n && people.length; i++) {
    const groups = new Map<string, Villager[]>();
    for (const v of people) {
      const g = groupOfJob(world.config, v.role) ?? '';
      groups.set(g, [...(groups.get(g) ?? []), v]);
    }
    const avg = (list: Villager[]) => list.reduce((s, v) => s + proficiency(world, v), 0) / list.length;
    const [, list] = [...groups.entries()].sort((a, b) => (a[0] === '' ? -1 : b[0] === '' ? 1 : avg(a[1]) - avg(b[1])))[0]!;
    const v = list.sort((a, b) => proficiency(world, a) - proficiency(world, b) || b.id - a.id)[0]!;
    out.push(v);
    people.splice(people.indexOf(v), 1);
  }
  return out;
}

/** Remove villagers who died or left; their jobs' headcounts drop by one each. Returns a description. */
export function removePeople(world: World, realm: Realm, gone: Villager[]): string {
  const ids = new Set(gone.map((v) => v.id));
  world.villagers = world.villagers.filter((v) => !ids.has(v.id));
  const where: string[] = [];
  for (const v of gone) {
    if (v.role) {
      realm.workforce.jobs[v.role] = Math.max(0, (realm.workforce.jobs[v.role] ?? 0) - 1);
      where.push(world.config.jobs[v.role]?.name ?? v.role);
    } else where.push('idle');
  }
  return where.join(', ');
}

/** Daily: proficiency grows for everyone who stayed in their group; gaps are filled from the idle pool. */
export function workforceEndOfDay(world: World, realm: Realm): void {
  const w = world.config.workforce;
  for (const v of villagersOf(world, realm.id)) {
    const g = groupOfJob(world.config, v.role);
    if (g) v.skill[g] = Math.min(100, (v.skill[g] ?? 0) + w.proficiencyPerDay);
  }
  if (realm.workforce.autoAssign === AUTO_FILL) fillEmptyJobs(world, realm);
  reconcile(world, realm);
}

/** Headcount that is assigned but has nowhere to work (no building slot, no land to gather on). */
export function stuckWorkers(world: World, realm: Realm): Record<string, number> {
  const out: Record<string, number> = {};
  for (const v of villagersOf(world, realm.id)) {
    if (!v.role || v.job || v.sick > 0 || v.striking || world.config.jobs[v.role]?.soldier) continue;
    if (v.state === 'toRest' || v.state === 'resting' || v.state === 'toStore') continue;
    out[v.role] = (out[v.role] ?? 0) + 1;
  }
  return out;
}

/**
 * Put one person in a job by hand (player command) and keep them there. Job null = the idle pool.
 * The job's headcount follows them, so the sliders and the roster always agree. Moving costs retraining as usual.
 */
export function assignPerson(world: World, realm: Realm, villagerId: number, job: string | null, pin: boolean): string | null {
  const c = world.config;
  const v = villagersOf(world, realm.id).find((x) => x.id === villagerId);
  if (!v) return 'No such person.';
  if (job !== null && !groupOfJob(c, job)) return 'Unknown job.';
  if (c.jobs[job ?? '']?.soldier || c.jobs[v.role ?? '']?.soldier) return 'Soldiers are managed in the Security tab and the Armoury.';
  if (!pin && job === v.role) {
    v.pinned = false;
    return null;
  }
  if (job !== v.role) {
    if (job !== null) {
      if (!new Set(unlockedJobs(world, realm)).has(job)) return `${c.jobs[job]?.name ?? job} is not available yet.`;
      const room = jobCapacity(world, realm, new Map())[job] ?? 0;
      if ((currentCounts(world, realm)[job] ?? 0) >= room) return `Every place for ${c.jobs[job]?.name ?? job} is taken.`;
    }
    const was = v.role;
    assignRole(world, realm, v, job);
    // The headcounts follow the move (the sliders show what the roster says).
    const jobs = { ...realm.workforce.jobs };
    if (was) jobs[was] = Math.max(0, (jobs[was] ?? 0) - 1);
    if (job) jobs[job] = (jobs[job] ?? 0) + 1;
    realm.workforce.jobs = jobs;
    const day = dayNumber(world);
    for (const g of new Set([groupOfJob(c, was), groupOfJob(c, job)])) if (g) realm.workforce.lockedUntil[g] = day + c.workforce.lockDays;
    log(world, realm.id, 'work', `${v.name ?? 'A villager'} now ${job ? `works as ${c.jobs[job]?.name.toLowerCase() ?? job}` : 'rests in the idle pool'}.`);
  }
  v.pinned = pin;
  return null;
}
