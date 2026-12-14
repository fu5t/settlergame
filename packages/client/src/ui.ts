// Plain helpers for the side panel: what to list, and how +/- buttons change
// headcounts. No DOM here, so they can be tested.
import type { Headcounts, LogEntry } from '@game/shared';
import type { GameConfig } from '@game/sim';

export const TABS = ['build', 'people', 'town', 'research', 'diplo', 'security', 'economy', 'events', 'log'] as const;
export type Tab = (typeof TABS)[number];
export const TAB_INFO: Record<Tab, { label: string; icon: string; key: string; help: string }> = {
  build: { label: 'Build', icon: '⚒', key: 'b', help: 'Place buildings (B)' },
  people: { label: 'People', icon: '☺', key: 'p', help: 'Who does which job, plus tax, rations and work hours (P)' },
  town: { label: 'Town', icon: '⌂', key: 't', help: 'Upgrade your town hall and buildings, town works and the steward (T)' },
  diplo: { label: 'Diplo', icon: '⚑', key: 'd', help: 'Every village around you: what you know of them, envoys, gifts, pacts, alliances. Click one to fly there (D)' },
  research: { label: 'Research', icon: '✎', key: 'r', help: 'What your scholars study, and the magic of this land (R)' },
  security: { label: 'Soldiers', icon: '⚔', key: 's', help: 'Raise soldiers, command squads, find and attack monster dens (S). Raising soldiers needs a Watchtower.' },
  economy: { label: 'Economy', icon: '⚖', key: 'e', help: 'All goods, storage and the market (E)' },
  events: { label: 'Story', icon: '!', key: 'v', help: 'Decisions waiting for you, stories in progress, all goals and recent events (V)' },
  log: { label: 'Log', icon: '≡', key: 'l', help: 'Everything that happened, with Locate buttons (L)' },
};

export const BUILD_CATEGORIES = ['Food', 'Materials', 'Industry', 'Civic', 'Defence'] as const;

/** The Build tab: only buildings the realm has unlocked, by category, in config order. Locked ones are not listed at all. */
export function buildCategories(config: GameConfig, unlocked: readonly string[]): { name: string; types: string[] }[] {
  const open = new Set(unlocked);
  return BUILD_CATEGORIES.map((name) => ({
    name,
    types: Object.entries(config.buildings)
      .filter(([type, def]) => def.placeable && def.group === name && open.has(type))
      .map(([type]) => type),
  })).filter((c) => c.types.length > 0);
}

/** How many placeable buildings are still locked (for "N more unlock as you build"). */
export function lockedCount(config: GameConfig, unlocked: readonly string[], people?: string): number {
  const open = new Set(unlocked);
  return Object.entries(config.buildings).filter(([t, d]) => d.placeable && !open.has(t) && (!d.people || people === undefined || d.people.includes(people))).length;
}

/** Groups and jobs the realm can use (from the realm's unlocked list: "job:<id>"). */
export function openJobs(config: GameConfig, unlocked: readonly string[]): { group: string; jobs: string[] }[] {
  const open = new Set(unlocked.filter((u) => u.startsWith('job:')).map((u) => u.slice(4)));
  return Object.entries(config.workforce.groups)
    .map(([group, def]) => ({ group, jobs: def.jobs.filter((j) => open.has(j)) }))
    .filter((g) => g.jobs.length > 0);
}

/** Which tab a new log line should light up. */
export function tabForLog(e: LogEntry): Tab | null {
  if (e.type === 'unlock' && /^Goal reached/.test(e.message)) return null;
  if (e.type === 'unlock') return /Soldiers/.test(e.message) ? 'security' : /New job/.test(e.message) ? 'people' : 'build';
  if (e.type === 'raid' || e.type === 'den' || e.type === 'squad') return 'security';
  if (e.type === 'event') return 'events';
  if (e.type === 'knowledge') return 'research';
  return null;
}

/**
 * The new headcounts after a +/- click. "+" takes someone from the idle pool;
 * with nobody idle, a job's "+" borrows from the biggest other job in the same
 * group (a cheap fine-tune). "-" sends someone to the idle pool.
 * A group's buttons act on its biggest open job.
 */
export function applyStep(
  config: GameConfig,
  jobs: Headcounts,
  population: number,
  open: { group: string; jobs: string[] }[],
  target: { group: string; job?: string },
  delta: 1 | -1,
  /** People who have this job but nowhere to work: they are the first to be moved when nobody is idle. */
  stuck: Record<string, number> = {},
): { jobs: Headcounts } | { error: string } {
  const next: Headcounts = { ...jobs };
  const g = open.find((x) => x.group === target.group);
  if (!g) return { error: 'That group is not open yet.' };
  const count = (j: string) => next[j] ?? 0;
  const job = target.job ?? (delta > 0 ? [...g.jobs].sort((a, b) => count(b) - count(a))[0]! : [...g.jobs].sort((a, b) => count(b) - count(a)).find((j) => count(j) > 0));
  if (!job) return { error: `Nobody works in ${config.workforce.groups[target.group]?.name ?? target.group}.` };
  if (delta < 0) {
    if (count(job) <= 0) return { error: `Nobody is assigned to ${config.jobs[job]?.name ?? job}.` };
    next[job] = count(job) - 1;
    return { jobs: next };
  }
  const assigned = Object.values(next).reduce((a, b) => a + b, 0);
  if (assigned < population) {
    next[job] = count(job) + 1;
    return { jobs: next };
  }
  {
    // Nobody idle: take someone who has no workplace first (any group), else from the biggest other job in this group.
    const stuckDonor = Object.keys(stuck).filter((j) => j !== job && (stuck[j] ?? 0) > 0 && count(j) > 0).sort((a, b) => (stuck[b] ?? 0) - (stuck[a] ?? 0))[0];
    const donor = stuckDonor ?? g.jobs.filter((j) => j !== job && count(j) > 0).sort((a, b) => count(b) - count(a))[0];
    if (donor) {
      next[donor] = count(donor) - 1;
      next[job] = count(job) + 1;
      return { jobs: next };
    }
  }
  return { error: 'Nobody is idle. Press − on another job first: they wait in the idle pool until you give them a new job.' };
}

/** "26% speed for 25 days" style text for a retraining cost. */
export function costText(cost: { penalty: number; days: number; keep: number }, sameGroup: boolean): string {
  if (cost.penalty <= 0) return 'no retraining needed';
  return `works at ${Math.round((1 - cost.penalty) * 100)}% speed, back to full over ${cost.days} days${sameGroup ? ', keeps their skill' : `, keeps ${Math.round(cost.keep * 100)}% of their old skill`}`;
}

/** Plain-language strengths and weaknesses of a people, from its numbers. */
export function peopleTraits(c: GameConfig, id: string): string {
  const p = c.peoples.kinds[id];
  if (!p) return '';
  const d = (m: number) => Math.round(Math.abs(m - 1) * 100);
  const good: string[] = [];
  const bad: string[] = [];
  // Higher is better for these...
  const add = (m: number, more: string, less: string) => {
    if (m > 1.001) good.push(more.replace('#', String(d(m))));
    else if (m < 0.999) bad.push(less.replace('#', String(d(m))));
  };
  for (const [job, m] of Object.entries(p.work)) add(m, `${c.jobs[job]?.name ?? job} work #% faster`, `${c.jobs[job]?.name ?? job} work #% slower`);
  add(p.might, 'soldiers #% stronger', 'soldiers #% weaker');
  add(p.growth, 'children come #% faster', 'children come #% slower');
  // ...and lower is better for these.
  const less = (m: number, fewer: string, more: string) => {
    if (m < 0.999) good.push(fewer.replace('#', String(d(m))));
    else if (m > 1.001) bad.push(more.replace('#', String(d(m))));
  };
  less(p.appetite, 'eat #% less food', 'eat #% more food');
  less(p.cold, 'burn #% less firewood in autumn and winter', 'burn #% more firewood in autumn and winter');
  less(p.frailty, '#% less likely to fall sick', '#% more likely to fall sick');
  for (const [school, m] of Object.entries(p.learning)) add(m, `learn ${school} #% faster`, `learn ${school} #% slower`);
  return `${p.name}: ${p.desc}${good.length ? ` Better: ${good.join(', ')}.` : ''}${bad.length ? ` Worse: ${bad.join(', ')}.` : ''}`;
}
