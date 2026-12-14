// A player's own war band: their village soldiers marched across the world map
// by hand (right-click a province) to clear monster lairs. Fights go day by
// day, so a player can pull out of a fight that is going badly.
import type { Army, Character, GrandResult, GrandWorld, Province } from '@game/shared';
import { cfgOf, glog, grandRandom } from './world';
import { armyMen, armyPower, controllerOf, findPath, unitsFor, warsOf } from './war';

const menPer = (world: GrandWorld) => cfgOf(world).band.menPerSoldier ?? 60;

/** The realm is at war: the band marches as an army. */
export function bandAtWar(world: GrandWorld, c: Character): boolean {
  return c.nation !== null && warsOf(world, c.nation).length > 0;
}

export function bandArmy(world: GrandWorld, c: Character): Army | undefined {
  const id = c.band?.army;
  return id === undefined ? undefined : world.armies.find((a) => a.id === id);
}

/** The band takes the field as an army of the realm, led by its village leader (who moves it by hand). */
function raiseBandArmy(world: GrandWorld, c: Character): void {
  const band = c.band!;
  const n = world.nations[c.nation!]!;
  const units = unitsFor(world, n);
  const ranged = (c.village?.ranged ?? 0) > 0.5;
  const pick = units.filter(([, u]) => (ranged ? u.role === 'ranged' : u.role === 'infantry')).sort((a, b) => a[1].cost - b[1].cost)[0];
  const unit = pick?.[0] ?? (c.race === 'orcs' && cfgOf(world).units.warband ? 'warband' : 'levy');
  const quality = c.village?.quality ?? 1;
  const army: Army = {
    id: world.nextId++,
    nation: n.id,
    name: `${c.village?.name ?? c.name}'s war band`,
    at: band.at,
    path: [],
    progress: 0,
    regiments: [{ id: world.nextId++, unit, men: band.men * menPer(world), morale: 0.9, xp: Math.max(5, Math.min(100, Math.round((quality - 1) * 120))) }],
    general: c.id,
    siege: null,
    battle: null,
    stance: 'hold',
    retreating: false,
    ledBy: c.id,
  };
  world.armies.push(army);
  band.army = army.id;
  band.path = [];
  band.fighting = false;
  glog(world, c.nation, 'war', `${c.name}'s war band takes the field for ${n.name}: ${band.men} soldiers and ${band.men * menPer(world) - band.men} men of the district. March it yourself to meet the enemy.`, band.at);
}

/** Back from war footing to a plain band: the army leaves the map and the survivors carry on as a band. */
function standDownArmy(world: GrandWorld, c: Character, army: Army | undefined): void {
  const band = c.band!;
  if (army) {
    band.at = army.at;
    world.armies = world.armies.filter((a) => a.id !== army.id);
  }
  delete band.army;
  band.path = [];
  band.fighting = false;
}

/** Losses in the army come off the band (hired swords first). */
function syncLosses(c: Character, survivors: number): void {
  const band = c.band!;
  const lost = Math.max(0, band.men - survivors);
  if (!lost) return;
  band.men -= lost;
  const mercsLost = Math.min(band.mercs ?? 0, lost);
  if (mercsLost) band.mercs = (band.mercs ?? 0) - mercsLost;
  band.casualties += lost - mercsLost;
}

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
    const at = bandArmy(world, c)?.at ?? c.band.at;
    if (at !== c.village.province || c.band.path.length || bandArmy(world, c)?.path.length) return 'Hired swords join at your village: bring the band home first.';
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
  const army = bandArmy(world, c);
  const range = army ? (cfgOf(world).band.warRange ?? cfgOf(world).band.range * 2) : cfgOf(world).band.range;
  if (Math.hypot(p.cx - h.cx, p.cy - h.cy) > range) return 'Too far from your village for a war band.';
  if (army?.battle !== null && army?.battle !== undefined) return 'Your band is in a battle: it fights until one side breaks.';
  const from = army ? army.at : c.band.at;
  if (p.id !== from && !(army ? findPath(world, army.nation, from, p.id).length || bandPath(world, from, p.id).length : bandPath(world, from, p.id).length)) return 'No way there over land.';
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
    const reg = bandArmy(world, c)?.regiments[0];
    if (reg) reg.men += n * menPer(world);
    return { ok: true, message: `${n} hired swords join your band for ${n * (bc.mercCost ?? 6)} gold. They fall first and leave when the band stands down.` };
  }
  if (action === 'muster') {
    const men = c.village!.men;
    c.band = { at: c.village!.province, path: [], progress: 0, men, mustered: men, casualties: 0, returning: false, fighting: false };
    if (bandAtWar(world, c)) {
      raiseBandArmy(world, c);
      return { ok: true, message: `${men} soldiers gather at your village and take the field. Select the band and right-click a province: march it into enemy armies to fight them, and onto enemy towns to besiege them.` };
    }
    return { ok: true, message: `${men} soldiers gather at your village. Select the band and right-click a province to march.` };
  }
  const band = c.band!;
  const army = bandArmy(world, c);
  if (army) {
    const to2 = action === 'home' ? c.village!.province : to!;
    army.path = findPath(world, army.nation, army.at, to2);
    if (!army.path.length && army.at !== to2) army.path = bandPath(world, army.at, to2);
    army.progress = 0;
    army.siege = null;
    band.returning = action === 'home';
    if (action === 'home' && army.at === to2) {
      standDownArmy(world, c, army);
      c.band = null;
      return { ok: true, message: 'Your band is home and stood down.' };
    }
    return { ok: true, message: action === 'home' ? 'Your band heads home.' : `Marching: ${army.path.length} provinces.` };
  }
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
    // At war: the band marches as an army (the army code moves it, fights its battles and sieges).
    if (band.army === undefined && bandAtWar(world, c) && !band.returning && !band.fighting) raiseBandArmy(world, c);
    if (band.army !== undefined) {
      const army = bandArmy(world, c);
      if (!army) {
        syncLosses(c, 0);
        glog(world, c.nation, 'war', `${c.name}'s war band was destroyed in battle.`, band.at);
        c.prestige = Math.max(0, c.prestige - 5);
        c.band = null;
        continue;
      }
      syncLosses(c, Math.round(armyMen(army) / menPer(world)));
      band.at = army.at;
      band.path = [...army.path];
      band.fighting = army.battle !== null || !!army.siege;
      if (band.returning && !army.path.length && army.at === c.village?.province) {
        standDownArmy(world, c, army);
        c.band = null;
        glog(world, c.nation, 'war', `${c.name}'s war band is home and stood down.`, army.at);
        continue;
      }
      if (!bandAtWar(world, c)) {
        standDownArmy(world, c, army);
        glog(world, c.nation, 'war', `The war is over: ${c.name}'s war band is a band again.`, band.at);
      }
      continue;
    }
    if (band.path.length) {
      band.fighting = false;
      band.progress += 1;
      const next = world.provinces[band.path[0]!]!;
      const need = Math.max(1, Math.round(cfg.band.daysPerProvince * (cfg.terrains[next.terrain]?.move ?? 1)));
      if (band.progress >= need) {
        band.from = band.at;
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
    // On the ground as squads (someone is watching): its fights there are live, on the tiles.
    if (!p.lair || (band.onSite !== undefined && band.onSite >= world.day - 1)) {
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

/**
 * A computer-run village leader's war band, so computer villages do what players can:
 * at war they muster, march on the nearest enemy town they can take, and come home when beaten.
 */
export function botBandTurn(world: GrandWorld, c: Character): void {
  if (!c.village || !c.alive || c.nation === null) return;
  if (!c.band) {
    if (bandAtWar(world, c) && c.village.men >= 5 && !bandProblem(world, c, 'muster')) bandCommand(world, c, 'muster');
    return;
  }
  const army = bandArmy(world, c);
  if (!army) {
    if (!bandAtWar(world, c) && !c.band.returning && !c.band.path.length && !c.band.fighting) bandCommand(world, c, 'home');
    return;
  }
  if (army.battle !== null || army.path.length || army.siege) return;
  if (c.band.men < c.band.mustered * 0.5 || army.retreating) {
    if (!bandProblem(world, c, 'home')) bandCommand(world, c, 'home');
    return;
  }
  const enemies = new Set<number>();
  for (const w of warsOf(world, c.nation)) for (const e of w.attackers.includes(c.nation) ? w.defenders : w.attackers) enemies.add(e);
  const me = armyPower(world, army);
  const here = world.provinces[army.at]!;
  const targets = world.provinces
    .filter((p) => !p.sea && p.owner !== null && enemies.has(controllerOf(p) ?? -1) && p.fort <= 1)
    .filter((p) => !world.armies.some((a) => a.at === p.id && enemies.has(a.nation) && armyPower(world, a) > me * 0.8))
    .sort((a, b) => Math.hypot(a.cx - here.cx, a.cy - here.cy) - Math.hypot(b.cx - here.cx, b.cy - here.cy));
  for (const p of targets.slice(0, 4)) if (!bandProblem(world, c, 'move', p.id)) return void bandCommand(world, c, 'move', p.id);
}
