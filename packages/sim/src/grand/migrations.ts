// Peoples on the move. Now and then a band leaves a war-torn or crowded land and walks
// toward a new home: empty wild land (where it founds a small realm of its own) or a
// thinly settled province of another realm (which may take it in, or turn it away).
import type { GrandWorld, Migration, Nation, Province } from '@game/shared';
import { makeCharacter } from './nations';
import { cfgOf, devOf, glog, grandRandom } from './world';

const DEFAULTS = { yearlyChance: 0.45, devastation: 35, crowded: 16, maxSteps: 9, people: [800, 2600] as [number, number], foundRealm: 1400, welcome: 0.55 };

export function migrationCfg(world: GrandWorld) {
  return cfgOf(world).migration ?? DEFAULTS;
}

function peopleName(world: GrandWorld, race: string, sub: string): string {
  const kind = cfgOf(world).peoples.kinds[race];
  return kind?.subraces[sub]?.name ?? kind?.name ?? race;
}

/** Shortest land path (not counting `from`) to the first province that `want` accepts, at most `maxSteps` long. */
function seek(world: GrandWorld, from: number, maxSteps: number, want: (p: Province) => boolean, avoid: Set<number>): number[] | null {
  const prev = new Map<number, number>([[from, -1]]);
  let frontier = [from];
  for (let step = 0; step < maxSteps && frontier.length; step++) {
    const next: number[] = [];
    for (const id of frontier) {
      for (const nb of world.provinces[id]!.neighbors) {
        const p = world.provinces[nb]!;
        if (p.sea || prev.has(nb)) continue;
        prev.set(nb, id);
        if (want(p) && !avoid.has(nb)) {
          const path: number[] = [];
          for (let c = nb; c !== from; c = prev.get(c)!) path.unshift(c);
          return path;
        }
        next.push(nb);
      }
    }
    // Look at nearer places in a fixed order so the result is the same on every machine.
    frontier = next;
  }
  return null;
}

function isEmptyLand(p: Province): boolean {
  return !p.sea && p.owner === null && (!p.lair || p.lair.threat <= 3) && !p.revolt;
}

function isThin(p: Province, m: Migration): boolean {
  return !p.sea && p.owner !== null && !p.revolt && devOf(p) <= 7 && p.id !== m.from;
}

function findHome(world: GrandWorld, m: Migration, tried: Set<number>): number[] | null {
  const steps = migrationCfg(world).maxSteps;
  return seek(world, m.at, steps, isEmptyLand, tried) ?? seek(world, m.at, steps, (p) => isThin(p, m), tried);
}

/** Yearly: maybe a people sets out. */
export function migrationsYear(world: GrandWorld): Migration | null {
  const cfg = migrationCfg(world);
  world.migrations ??= [];
  if (world.migrations.length >= 3 || grandRandom(world) >= cfg.yearlyChance) return null;
  const score = (p: Province) => (p.devastation >= cfg.devastation ? p.devastation : 0) + (devOf(p) >= cfg.crowded ? devOf(p) * 2 : 0);
  const candidates = world.provinces.filter((p) => !p.sea && p.owner !== null && score(p) > 0).sort((a, b) => score(b) - score(a) || a.id - b.id).slice(0, 6);
  const src = candidates[Math.floor(grandRandom(world) * candidates.length)];
  if (!src) return null;
  return startMigration(world, src);
}

/** A band leaves this province. Exported for tests and events. */
export function startMigration(world: GrandWorld, src: Province): Migration | null {
  const cfg = migrationCfg(world);
  world.migrations ??= [];
  const m: Migration = {
    id: world.nextId++,
    race: src.race,
    sub: src.sub,
    religion: src.religion,
    people: Math.round(cfg.people[0] + grandRandom(world) * (cfg.people[1] - cfg.people[0])),
    at: src.id,
    path: [],
    from: src.id,
    tries: 0,
    since: world.day,
  };
  const path = findHome(world, m, new Set());
  if (!path) return null;
  m.path = path;
  // The land they leave is poorer for it.
  const d = src.dev;
  if (d.man > 1) d.man -= 1;
  else if (d.tax > 1) d.tax -= 1;
  const goal = world.provinces[path[path.length - 1]!]!;
  const why = src.devastation >= cfg.devastation ? 'fleeing the ruin of war' : 'too many mouths for the land';
  glog(world, src.owner, 'migration', `A people on the move: ${m.people} ${peopleName(world, m.race, m.sub)} leave ${src.name} (${why}) and head for ${goal.name}${goal.owner === null ? ', empty land where they mean to found a home of their own' : ''}.`, src.id);
  world.migrations.push(m);
  return m;
}

/** Monthly: every band walks one province; at the end of its road it settles, or is turned away. */
export function migrationsMonth(world: GrandWorld): void {
  const list = world.migrations;
  if (!list?.length) return;
  for (const m of [...list]) {
    const next = m.path.shift();
    if (next !== undefined) m.at = next;
    if (m.path.length) continue;
    arrive(world, m);
  }
}

function done(world: GrandWorld, m: Migration): void {
  world.migrations = (world.migrations ?? []).filter((x) => x.id !== m.id);
}

function arrive(world: GrandWorld, m: Migration): void {
  const cfg = migrationCfg(world);
  const p = world.provinces[m.at]!;
  const who = peopleName(world, m.race, m.sub);
  if (p.owner === null && !p.revolt) {
    if (p.lair && p.lair.threat > 0) {
      // They clear the last monsters out themselves, losing some on the way.
      m.people = Math.round(m.people * 0.8);
      p.lair = null;
    }
    if (m.people >= cfg.foundRealm) {
      const n = foundRealm(world, m, p);
      glog(world, null, 'migration', `The ${who} who left ${world.provinces[m.from]!.name} have settled the empty land of ${p.name} and founded a new realm: ${n.name}.`, p.id);
    } else {
      p.dev = { tax: 1, prod: 1, man: 1 };
      p.race = m.race;
      p.sub = m.sub;
      p.religion = m.religion;
      glog(world, null, 'migration', `The ${who} who left ${world.provinces[m.from]!.name} have made a home in the wilds of ${p.name}. Too few to found a realm, they wait for a lord to claim them.`, p.id);
    }
    done(world, m);
    return;
  }
  const owner = p.owner === null ? undefined : world.nations[p.owner];
  if (owner && p.owner !== null && (owner.race === m.race || grandRandom(world) < cfg.welcome)) {
    p.dev.tax += 1;
    p.dev.man += 1;
    const shift = devOf(p) <= 6;
    if (shift) {
      p.race = m.race;
      p.sub = m.sub;
    }
    glog(world, p.owner, 'migration', `${owner.name} takes in ${m.people} ${who} in ${p.name}${shift ? ': they soon outnumber the old folk, and the province is theirs in all but name' : ''}. More hands, more soldiers.`, p.id);
    done(world, m);
    return;
  }
  m.tries += 1;
  m.turned = [...(m.turned ?? []), p.id];
  const path = m.tries < 3 ? findHome(world, m, new Set(m.turned)) : null;
  if (!path) {
    glog(world, p.owner, 'migration', `Turned away from ${p.name} once too often, the ${who} scatter into the countryside.`, p.id);
    done(world, m);
    return;
  }
  m.path = path;
  glog(world, p.owner, 'migration', `${owner?.name ?? 'The locals'} turned the ${who} away from ${p.name}. They walk on toward ${world.provinces[path[path.length - 1]!]!.name}.`, p.id);
}

/** A small new realm in empty land, run by the computer. */
function foundRealm(world: GrandWorld, m: Migration, p: Province): Nation {
  const cfg = cfgOf(world);
  const alive = world.nations.filter((n) => n.alive);
  const template = alive.find((n) => n.race === m.race) ?? alive[0] ?? world.nations[0]!;
  const id = world.nations.length;
  const gov = cfg.raceGovernment[m.race]?.[0] ?? template.government;
  const ruler = makeCharacter(world, m.race, m.sub, id, 'ruler', 35);
  const nation: Nation = {
    ...(JSON.parse(JSON.stringify(template)) as Nation),
    id,
    name: (cfg.governments[gov]?.title ?? '{name}').replace('{name}', p.name),
    adjective: p.name,
    color: `hsl(${(id * 137.508 + 20) % 360}, 55%, 48%)`,
    race: m.race,
    sub: m.sub,
    religion: m.religion,
    government: gov,
    capital: p.id,
    ruler: ruler.id,
    heir: null,
    treasury: 30,
    manpower: Math.round(m.people / 2),
    stability: 0,
    prestige: 5,
    legitimacy: 50,
    authority: 10,
    weariness: 0,
    relations: {},
    player: null,
    ledger: {},
    flags: {},
    alive: true,
    council: [],
  };
  world.nations.push(nation);
  p.owner = id;
  p.controller = id;
  p.cores = [id];
  p.claims = [];
  p.lord = null;
  p.race = m.race;
  p.sub = m.sub;
  p.religion = m.religion;
  p.dev = { tax: 2, prod: 1, man: 2 };
  p.devastation = 0;
  while (nation.council.length < 3) nation.council.push(makeCharacter(world, m.race, m.sub, id, 'councillor', 30).id);
  return nation;
}
