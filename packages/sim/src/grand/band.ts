// A player's own war band: their village soldiers marched across the world map
// by hand (right-click a province) to clear monster lairs. Fights go day by
// day, so a player can pull out of a fight that is going badly.
import type { Character, GrandResult, GrandWorld, Province, WarBand } from '@game/shared';
import { cfgOf, glog, grandRandom } from './world';

export function bandPower(world: GrandWorld, c: Character, men: number): number {
  return men * cfgOf(world).band.powerPerMan * (1 + c.mil * 0.08);
}

/** Land route between two provinces (any owner: a small band slips through). */
export function bandPath(world: GrandWorld, from: number, to: number): number[] {
  if (from === to) return [];
  const prev = new Map<number, number>([[from, -1]]);
  const queue = [from];
  while (queue.length) {
    const id = queue.shift()!;
    if (id === to) break;
    for (const n of world.provinces[id]!.neighbors) {
      if (prev.has(n) || world.provinces[n]!.sea) continue;
      prev.set(n, id);
      queue.push(n);
    }
  }
  if (!prev.has(to)) return [];
  const path: number[] = [];
  for (let at = to; at !== from; at = prev.get(at)!) path.unshift(at);
  return path;
}

function home(world: GrandWorld, c: Character): Province | null {
  return c.village ? (world.provinces[c.village.province] ?? null) : null;
}

export function bandProblem(world: GrandWorld, c: Character, action: 'muster' | 'move' | 'home' | 'hire', to?: number): string | null {
  if (!c.village) return 'You have no village.';
  if (action === 'hire') {
    const bc = cfgOf(world).band;
    if (!c.band) return 'Muster your war band first.';
    if (c.band.at !== c.village.province || c.band.path.length) return 'Hired swords join at your village: bring the band home first.';
    const own = c.band.men - (c.band.mercs ?? 0);
    if ((c.band.mercs ?? 0) + (bc.mercBatch ?? 5) > own * (bc.mercRatio ?? 2)) return `At most ${(bc.mercRatio ?? 2)}x your own soldiers can be hired swords.`;
    const cost = (bc.mercBatch ?? 5) * (bc.mercCost ?? 6);
    if (c.gold < cost) return `Needs ${cost} gold (you have ${Math.floor(c.gold)}).`;
    return null;
  }
  if (action === 'muster') {
    if (c.band) return 'Your war band is already out.';
    if (c.village.men <= 0) return 'You have no fit soldiers. In your village, build a Watchtower and raise soldiers in the Soldiers tab.';
    return null;
  }
  if (!c.band) return 'Muster your war band first.';
  if (action === 'home') return null;
  const p = to === undefined ? undefined : world.provinces[to];
  if (!p || p.sea) return 'Pick a land province.';
  const h = home(world, c)!;
  if (Math.hypot(p.cx - h.cx, p.cy - h.cy) > cfgOf(world).band.range) return 'Too far from your village for a war band.';
  if (!bandPath(world, c.band.at, p.id).length && p.id !== c.band.at) return 'No way there over land.';
  return null;
}

export function bandCommand(world: GrandWorld, c: Character, action: 'muster' | 'move' | 'home' | 'hire', to?: number): GrandResult {
  const problem = bandProblem(world, c, action, to);
  if (problem) return { ok: false, error: problem };
  if (action === 'hire') {
    const bc = cfgOf(world).band;
    const n = bc.mercBatch ?? 5;
    c.gold -= n * (bc.mercCost ?? 6);
    c.band!.mercs = (c.band!.mercs ?? 0) + n;
    c.band!.men += n;
    c.band!.mustered += n;
    return { ok: true, message: `${n} hired swords join your band for ${n * (bc.mercCost ?? 6)} gold. They fall first and leave when the band stands down.` };
  }
  if (action === 'muster') {
    const men = c.village!.men;
    c.band = { at: c.village!.province, path: [], progress: 0, men, mustered: men, casualties: 0, returning: false, fighting: false };
    return { ok: true, message: `${men} soldiers gather at your village. Select the band and right-click a province to march.` };
  }
  const band = c.band!;
  if (action === 'home') {
    band.path = bandPath(world, band.at, c.village!.province);
    band.progress = 0;
    band.returning = true;
    band.fighting = false;
    if (!band.path.length) c.band = null;
    return { ok: true, message: 'Your band heads home.' };
  }
  band.path = bandPath(world, band.at, to!);
  band.progress = 0;
  band.returning = false;
  band.fighting = false;
  return { ok: true, message: `Marching: ${band.path.length} provinces.` };
}

/** One day for every war band: march, then fight a lair if standing on one. */
export function bandsDay(world: GrandWorld): void {
  const cfg = cfgOf(world);
  const fighting = new Map<number, Character[]>();
  for (const c of world.characters) {
    const band = c.band;
    if (!band || !c.alive) continue;
    if (band.path.length) {
      band.fighting = false;
      band.progress += 1;
      const next = world.provinces[band.path[0]!]!;
      const need = Math.max(1, Math.round(cfg.band.daysPerProvince * (cfg.terrains[next.terrain]?.move ?? 1)));
      if (band.progress >= need) {
        band.at = band.path.shift()!;
        band.progress = 0;
      }
      if (!band.path.length && band.returning) {
        c.band = null;
        glog(world, c.nation, 'lair', `${c.name}'s war band is home and stood down.`, band.at);
      }
      continue;
    }
    const p = world.provinces[band.at]!;
    if (!p.lair) {
      band.fighting = false;
      continue;
    }
    fighting.set(p.id, [...(fighting.get(p.id) ?? []), c]);
  }
  // Bands standing at the same lair fight it together: one shared fight, losses and loot split by strength.
  for (const [pid, group] of fighting) fightLair(world, group, world.provinces[pid]!);
}

function fightLair(world: GrandWorld, group: Character[], p: Province): void {
  const cfg = cfgOf(world);
  const lair = cfg.lairs[p.lair!.kind]!;
  const bands = group.map((c) => ({ c, band: c.band! }));
  const fresh = bands.filter((x) => !x.band.fighting);
  if (fresh.length) {
    const names = bands.map((x) => x.c.name);
    const who = names.length === 1 ? `${names[0]}'s war band` : `The war bands of ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}, side by side,`;
    glog(world, bands[0]!.c.nation, 'lair', `${who} ${names.length === 1 ? 'attacks' : 'attack'} the ${lair.name} in ${p.name}.`, p.id);
  }
  const powers = bands.map((x) => bandPower(world, x.c, x.band.men));
  const power = powers.reduce((a, b) => a + b, 0);
  const foe = p.lair!.threat * 30;
  const share = power / (power + foe);
  // Damage to the lair, and men lost, both a little random each day.
  p.lair!.threat -= share * cfg.band.dailyDamage * (0.6 + grandRandom(world) * 0.8);
  for (const { band } of bands) {
    band.fighting = true;
    // Whole men only: the fraction is a chance of losing one more.
    const expected = (1 - share) * band.men * cfg.band.dailyLoss * (0.5 + grandRandom(world));
    const lost = Math.min(band.men, Math.floor(expected + grandRandom(world)));
    band.men -= lost;
    // Hired swords stand in front: they die first, and none of them are village men.
    const mercsLost = Math.min(band.mercs ?? 0, lost);
    if (mercsLost) band.mercs = (band.mercs ?? 0) - mercsLost;
    band.casualties += lost - mercsLost;
  }
  if (p.lair!.threat <= 0) {
    const loot = Math.round(lair.loot * (0.8 + grandRandom(world) * 0.6));
    bands.forEach(({ c, band }, i) => {
      const part = Math.round((loot * powers[i]!) / Math.max(1, power));
      c.gold += part;
      c.prestige += 8;
      c.favour = Math.min(100, c.favour + 4);
      band.fighting = false;
      glog(world, c.nation, 'lair', `${c.name}'s war band ${bands.length > 1 ? 'helped clear' : 'cleared'} the ${lair.name} in ${p.name}: ${part} gold of loot${bands.length > 1 ? ' as their share' : ''} and great renown.`, p.id);
    });
    p.lair = null;
    return;
  }
  for (const { c, band } of bands) {
    if (band.men <= 0) {
      glog(world, c.nation, 'lair', `${c.name}'s war band was wiped out at the ${lair.name} in ${p.name}.`, p.id);
      c.prestige = Math.max(0, c.prestige - 5);
      c.band = null;
      continue;
    }
    if (band.men < band.mustered * cfg.band.breakAt) {
      glog(world, c.nation, 'lair', `${c.name}'s war band breaks at the ${lair.name} in ${p.name} and runs for home.`, p.id);
      c.prestige = Math.max(0, c.prestige - 2);
      band.path = bandPath(world, band.at, c.village?.province ?? band.at);
      band.returning = true;
      band.fighting = false;
      if (!band.path.length) c.band = null;
    }
  }
}
