// The player's climb: you start as a village elder somewhere inside a
// computer-run nation and rise by prestige, favour, service and plots.
import type { Character, Faction, GrandResult, GrandWorld, Nation, Province } from '@game/shared';
import { succeed } from './characters';
import { makeCharacter } from './nations';
import { cfgOf, charOf, devOf, glog, grandInt, grandRandom, pickOf } from './world';

export function rankTier(world: GrandWorld, rank: string): number {
  return cfgOf(world).ranks[rank]?.tier ?? -1;
}

/** Place a new player as a village elder in a random province of a nation (preferring their race). */
export function spawnPlayer(world: GrandWorld, playerId: string, villageName: string, race?: string, sub?: string, realmId: number | null = null): Character {
  const cfg = cfgOf(world);
  const owned = world.provinces.filter((p) => !p.sea && p.owner !== null && world.nations[p.owner]!.alive);
  const sameRace = race ? owned.filter((p) => p.race === race) : [];
  const pool = sameRace.length ? sameRace : owned;
  const province = pickOf(world, pool)!;
  const r = race && cfg.peoples.kinds[race] ? race : province.race;
  const s = sub && cfg.peoples.kinds[r]?.subraces[sub] ? sub : province.race === r ? province.sub : Object.keys(cfg.peoples.kinds[r]!.subraces)[0]!;
  const c = makeCharacter(world, r, s, province.owner, 'elder', grandInt(world, 20, 30), {
    player: playerId,
    gold: cfg.player.gold,
    prestige: cfg.player.prestige,
    favour: cfg.player.favour,
    ambition: 'power',
    traits: [],
    village: { province: province.id, realmId, name: villageName, pop: cfg.player.villagePop, men: 0, wealth: 0 },
  });
  const nation = world.nations[province.owner!]!;
  glog(world, nation.id, 'player', `${c.name} ${c.dynasty} now leads the village of ${villageName} in ${province.name}, ${nation.name}.`, province.id);
  return c;
}

export function playerChar(world: GrandWorld, playerId: string): Character | undefined {
  return world.characters.find((c) => c.player === playerId && c.alive);
}

/** What the player needs for the next rank, in words (empty when ready). */
export function petitionProblem(world: GrandWorld, c: Character, rank: string): string {
  const cfg = cfgOf(world);
  const def = cfg.ranks[rank];
  if (!def) return 'No such rank.';
  if (c.nation === null) return 'You serve no realm.';
  if (def.tier !== rankTier(world, c.rank) + 1) return `You can only petition for the next rank up.`;
  if (rank === 'ruler') return 'The throne is not given by petition. Win it through a faction or succession.';
  const missing: string[] = [];
  if (c.prestige < def.prestige) missing.push(`prestige ${Math.floor(c.prestige)}/${def.prestige}`);
  if (c.favour < def.favour) missing.push(`favour ${Math.floor(c.favour)}/${def.favour}`);
  if (rank === 'lord' && !freeProvinceFor(world, c)) missing.push('a province without a lord near your village');
  if (rank === 'count' && !countLands(world, c).length) missing.push('crown land without a lord near your province to rule');
  return missing.length ? `You need ${missing.join(', ')}.` : '';
}

/** A province the crown could grant: your own village's, or crown land next to it. */
export function freeProvinceFor(world: GrandWorld, c: Character): Province | undefined {
  if (!c.village || c.nation === null) return undefined;
  const home = world.provinces[c.village.province]!;
  const n = world.nations[c.nation]!;
  const ok = (p: Province) => p.owner === c.nation && p.lord === null && p.id !== n.capital;
  if (ok(home)) return home;
  return home.neighbors.map((id) => world.provinces[id]!).find(ok);
}

/** Crown land a new count would take over: unlorded provinces of the realm next to the count's own (not the capital). */
export function countLands(world: GrandWorld, c: Character): Province[] {
  if (!c.village || c.nation === null) return [];
  const n = world.nations[c.nation]!;
  const mine = world.provinces.filter((p) => p.lord === c.id);
  const near = new Set<number>();
  for (const p of mine) for (const id of p.neighbors) near.add(id);
  return [...near]
    .map((id) => world.provinces[id]!)
    .filter((p) => p.owner === c.nation && p.lord === null && p.id !== n.capital)
    .sort((a, b) => devOf(b) - devOf(a))
    .slice(0, 2);
}

/** The crown's answer to a petition: likelier with more favour. */
export function petition(world: GrandWorld, c: Character, rank: string): GrandResult {
  const problem = petitionProblem(world, c, rank);
  if (problem) return { ok: false, error: problem };
  const cfg = cfgOf(world);
  const nation = world.nations[c.nation!]!;
  const ruler = charOf(world, nation.ruler);
  const chance = Math.min(0.95, 0.4 + c.favour / 100);
  if (grandRandom(world) > chance) {
    c.favour -= 5;
    glog(world, nation.id, 'player', `${ruler?.name ?? 'The ruler'} refused ${c.name}'s petition to be made ${cfg.ranks[rank]!.name}. Try again with more favour.`);
    return { ok: true, message: 'The crown refused. More favour makes it likelier.' };
  }
  c.rank = rank;
  if (rank === 'lord') {
    const p = freeProvinceFor(world, c)!;
    p.lord = c.id;
    glog(world, nation.id, 'player', `${c.name} ${c.dynasty} is made Lord of ${p.name} by ${ruler?.name ?? 'the crown'}.`, p.id);
  } else if (rank === 'count') {
    const lands = countLands(world, c);
    for (const p of lands) p.lord = c.id;
    glog(world, nation.id, 'player', `${c.name} ${c.dynasty} is raised to Count, with ${lands.map((p) => p.name).join(' and ')} added to the lands they hold.`, lands[0]?.id);
  } else if (rank === 'councillor') {
    const seats = nation.council.map((id) => charOf(world, id)!).filter(Boolean);
    seats.sort((a, b) => a.prestige - b.prestige);
    const out = seats[0];
    if (out) {
      nation.council = nation.council.filter((id) => id !== out.id);
      out.rank = 'lord';
      out.favour -= 20;
    }
    nation.council.push(c.id);
    glog(world, nation.id, 'player', `${c.name} ${c.dynasty} takes a seat on the council of ${nation.name}${out ? `, replacing ${out.name}, who is not pleased` : ''}.`);
  } else {
    glog(world, nation.id, 'player', `${c.name} ${c.dynasty} is recognised as ${cfg.ranks[rank]!.name} of ${world.provinces[c.village!.province]!.name}.`);
  }
  return { ok: true, message: `You are now ${cfg.ranks[rank]!.name}.` };
}

/** Strength of a lair's monsters, and of the men a character can send. */
export function lairStrength(world: GrandWorld, p: Province): number {
  return p.lair ? p.lair.threat * 30 : 0;
}

export function clearLair(world: GrandWorld, c: Character, province: number): GrandResult {
  const cfg = cfgOf(world);
  const p = world.provinces[province];
  if (!p || !p.lair || !c.village) return { ok: false, error: 'There is no lair there.' };
  const home = world.provinces[c.village.province]!;
  const dist = Math.hypot(p.cx - home.cx, p.cy - home.cy);
  if (dist > 40) return { ok: false, error: 'Too far from your village: lairs within a few provinces only.' };
  const men = c.village.men;
  if (men <= 0) return { ok: false, error: 'You have no soldiers. Put people into Security in your village (it needs a Watchtower).' };
  const lair = cfg.lairs[p.lair.kind]!;
  const power = men * 10 * (1 + c.mil * 0.08);
  const need = lairStrength(world, p);
  const odds = Math.max(0.05, Math.min(0.95, power / (power + need) * 1.2 - 0.1));
  const nation = c.nation === null ? null : c.nation;
  if (grandRandom(world) < odds) {
    const loot = Math.round(lair.loot * (0.6 + grandRandom(world) * 0.8));
    c.gold += loot;
    c.prestige += 6 + p.lair.threat * 2;
    c.favour += 4;
    glog(world, nation, 'lair', `${c.name}'s men cleared the ${lair.name} in ${p.name}: ${loot} gold of loot and great renown.`, p.id);
    p.lair = null;
    return { ok: true, message: `Victory! +${loot} gold, prestige and favour.` };
  }
  c.prestige = Math.max(0, c.prestige - 3);
  c.village.men = Math.max(0, men - Math.ceil(men / 3));
  p.lair.threat = Math.min(15, p.lair.threat + 1);
  glog(world, nation, 'lair', `${c.name}'s men were beaten back from the ${lair.name} in ${p.name}.`, p.id);
  return { ok: true, message: 'Beaten back. Some of your soldiers were lost (odds were about ' + Math.round(odds * 100) + '%).' };
}

// ---- Factions ----

export function crownStrength(world: GrandWorld, nation: Nation): number {
  return 40 + nation.legitimacy * 0.5 + nation.stability * 12 + nation.authority * 0.1 + nation.prestige * 0.3;
}

export function factionPower(world: GrandWorld, f: Faction): number {
  let p = 0;
  for (const id of [f.leader, ...f.members]) {
    const c = charOf(world, id);
    if (!c || !c.alive) continue;
    p += 10 + c.prestige * 0.4 + rankTier(world, c.rank) * 10 + (c.village ? c.village.men * 0.5 : 0);
  }
  return p;
}

export function startFaction(world: GrandWorld, c: Character, goal: string): GrandResult {
  const cfg = cfgOf(world);
  if (!cfg.factionGoals[goal]) return { ok: false, error: 'No such goal.' };
  if (c.nation === null) return { ok: false, error: 'You serve no realm.' };
  if (rankTier(world, c.rank) < 1) return { ok: false, error: 'Nobody follows a village elder. Become a Reeve first.' };
  if (c.faction !== null) return { ok: false, error: 'Leave your faction first.' };
  const f: Faction = { id: world.nextId++, nation: c.nation, goal, leader: c.id, members: [], candidate: goal === 'throne' ? c.id : null, power: 0, ultimatum: null };
  world.factions.push(f);
  c.faction = f.id;
  c.favour -= 10;
  glog(world, c.nation, 'faction', `${c.name} ${c.dynasty} gathers a faction for "${cfg.factionGoals[goal]!.name}" in ${world.nations[c.nation]!.name}.`);
  return { ok: true, message: 'Faction founded. Lords who share your goal may join over time.' };
}

/** Monthly: lords join or leave factions; strong factions send ultimatums; the crown answers. */
export function factionsMonth(world: GrandWorld): void {
  const cfg = cfgOf(world);
  // Computer lords start factions when unhappy. Their standing with the crown drifts with how the realm is doing.
  for (const c of world.characters) {
    if (!c.alive || c.player || c.nation === null) continue;
    const home = world.nations[c.nation];
    if (home && c.rank !== 'ruler') c.favour += ((home.stability * 8 + home.legitimacy / 4 + (c.ambition === 'loyal' ? 20 : 0)) - c.favour) * 0.05;
    if (c.faction !== null) {
      // Content members drift away.
      if (c.favour > 30 && grandRandom(world) < 0.05) {
        const f = world.factions.find((x) => x.id === c.faction);
        if (f && f.leader !== c.id) {
          f.members = f.members.filter((id) => id !== c.id);
          c.faction = null;
        }
      }
      continue;
    }
    if (c.rank !== 'lord' && c.rank !== 'count' && c.rank !== 'councillor') continue;
    const nation = world.nations[c.nation]!;
    if (!nation.alive) continue;
    const open = world.factions.filter((f) => f.nation === c.nation);
    const wants = c.ambition === 'power' ? 'throne' : c.ambition === 'freedom' ? 'independence' : c.ambition === 'wealth' ? 'lowtax' : c.ambition === 'faith' ? 'faith' : c.ambition === 'land' ? 'liberty' : null;
    if (!wants) continue;
    const join = open.find((f) => f.goal === wants);
    const unhappy = c.favour < 10 || nation.stability < 0 || nation.legitimacy < 50;
    if (join && unhappy && grandRandom(world) < 0.08) {
      join.members.push(c.id);
      c.faction = join.id;
    } else if (!join && unhappy && grandRandom(world) < 0.006) {
      const f: Faction = { id: world.nextId++, nation: c.nation, goal: wants, leader: c.id, members: [], candidate: wants === 'throne' ? c.id : null, power: 0, ultimatum: null };
      world.factions.push(f);
      c.faction = f.id;
      glog(world, c.nation, 'faction', `${c.name} ${c.dynasty} gathers a faction for "${cfg.factionGoals[wants]!.name}" in ${nation.name}.`);
    }
    // Content lords drift away from factions (handled below for members).
  }
  for (const f of [...world.factions]) {
    const nation = world.nations[f.nation]!;
    f.members = f.members.filter((id) => charOf(world, id)?.alive);
    const leader = charOf(world, f.leader);
    if (!leader || !leader.alive || !nation.alive) {
      disband(world, f);
      continue;
    }
    f.power = Math.round((factionPower(world, f) / crownStrength(world, nation)) * 100);
    if (f.power >= 100 && f.ultimatum === null) {
      f.ultimatum = world.day;
      glog(world, nation.id, 'faction', `The faction of ${leader.name} sends ${nation.name} an ultimatum: "${cfg.factionGoals[f.goal]!.name}" — or they rise.`);
    }
    if (f.ultimatum !== null && world.day - f.ultimatum >= 30) resolveUltimatum(world, f);
  }
}

function disband(world: GrandWorld, f: Faction): void {
  for (const id of [f.leader, ...f.members]) {
    const c = charOf(world, id);
    if (c && c.faction === f.id) c.faction = null;
  }
  world.factions = world.factions.filter((x) => x.id !== f.id);
}

/** The crown gives in, or the faction rises and wins or loses (a short civil war). */
function resolveUltimatum(world: GrandWorld, f: Faction): void {
  const cfg = cfgOf(world);
  const nation = world.nations[f.nation]!;
  const leader = charOf(world, f.leader)!;
  const crown = crownStrength(world, nation);
  const rebels = factionPower(world, f);
  const ruler = charOf(world, nation.ruler);
  const playerRuler = ruler?.player ? true : false;
  // A computer ruler gives in when clearly outmatched; otherwise it is decided by arms.
  const givesIn = !playerRuler && rebels > crown * 1.3;
  const rebelsWin = givesIn || grandRandom(world) < rebels / (rebels + crown);
  if (rebelsWin) {
    applyConcession(world, f);
    leader.prestige += 20;
    glog(world, nation.id, 'faction', `${givesIn ? 'The crown gave in' : 'The rising succeeded'}: ${cfg.factionGoals[f.goal]!.concession}`);
    if (!givesIn) nation.stability = Math.max(-3, nation.stability - 1);
  } else {
    leader.favour = -50;
    leader.prestige = Math.max(0, leader.prestige - 20);
    nation.stability = Math.min(3, nation.stability + 1);
    nation.legitimacy = Math.min(100, nation.legitimacy + 10);
    if (leader.rank === 'lord' || leader.rank === 'count' || leader.rank === 'councillor') {
      for (const p of world.provinces) if (p.lord === leader.id) p.lord = null;
      nation.council = nation.council.filter((id) => id !== leader.id);
      leader.rank = leader.village ? 'elder' : 'lord';
    }
    glog(world, nation.id, 'faction', `The rising of ${leader.name} was crushed. ${leader.name} is stripped of titles; the crown stands stronger.`);
  }
  disband(world, f);
}

function applyConcession(world: GrandWorld, f: Faction): void {
  const nation = world.nations[f.nation]!;
  const leader = charOf(world, f.leader)!;
  if (f.goal === 'throne') {
    const cand = charOf(world, f.candidate) ?? leader;
    const old = charOf(world, nation.ruler);
    if (old) old.alive = false;
    nation.ruler = -1;
    cand.rank = 'councillor';
    nation.council = nation.council.filter((id) => id !== cand.id);
    // Make the candidate the heir, then let succession run.
    nation.heir = cand.id;
    succeed(world, nation, 'was deposed');
  } else if (f.goal === 'liberty') {
    nation.policies.centralisation = (nation.policies.centralisation ?? 0) - 25;
    nation.policies.authority = (nation.policies.authority ?? 0) - 20;
  } else if (f.goal === 'lowtax') {
    nation.policies.centralisation = (nation.policies.centralisation ?? 0) - 15;
    for (const id of [f.leader, ...f.members]) {
      const c = charOf(world, id);
      if (c) c.gold += 50;
    }
  } else if (f.goal === 'faith') {
    nation.policies.tolerance = (nation.policies.tolerance ?? 0) - 20;
  } else if (f.goal === 'independence') {
    breakAway(world, nation, leader, f);
  }
}

/** The faction's provinces become a new realm with its leader as ruler. */
export function breakAway(world: GrandWorld, from: Nation, leader: Character, f?: Faction): Nation | null {
  const members = new Set([leader.id, ...(f?.members ?? [])]);
  const lands = world.provinces.filter((p) => p.owner === from.id && p.id !== from.capital && ((p.lord !== null && members.has(p.lord)) || (leader.village && p.id === leader.village.province)));
  if (!lands.length) return null;
  const cfg = cfgOf(world);
  const id = world.nations.length;
  const capital = lands.sort((a, b) => devOf(b) - devOf(a))[0]!;
  const gov = cfg.raceGovernment[leader.race]?.[0] ?? 'monarchy';
  const nation: Nation = {
    ...JSON.parse(JSON.stringify(from)),
    id,
    name: cfg.governments[gov]!.title.replace('{name}', capital.name),
    adjective: capital.name,
    color: `hsl(${(id * 137.508 + 20) % 360}, 55%, 48%)`,
    race: leader.race,
    sub: leader.sub,
    government: gov,
    capital: capital.id,
    ruler: leader.id,
    heir: null,
    treasury: 50,
    manpower: 2000,
    stability: 0,
    prestige: 10,
    legitimacy: 50,
    authority: 20,
    relations: {},
    player: leader.player,
    council: [],
    ledger: {},
    flags: {},
    alive: true,
  };
  world.nations.push(nation);
  for (const p of lands) {
    p.owner = id;
    p.controller = id;
    p.cores = [...new Set([...p.cores, id])];
    if (p.lord !== null && members.has(p.lord)) {
      const lord = charOf(world, p.lord)!;
      lord.nation = id;
      if (lord.id !== leader.id) lord.rank = 'councillor';
      if (lord.id !== leader.id) nation.council.push(lord.id);
      p.lord = lord.id === leader.id ? null : p.lord;
    }
  }
  leader.rank = 'ruler';
  leader.nation = id;
  leader.favour = 100;
  while (nation.council.length < 3) nation.council.push(makeCharacter(world, nation.race, nation.sub, id, 'councillor', 30).id);
  glog(world, null, 'independence', `${nation.name} declares independence from ${from.name}, led by ${leader.name} ${leader.dynasty}!`, capital.id);
  return nation;
}

/** Monthly for players: tribute, favour and renown from their village. */
export function playersMonth(world: GrandWorld): void {
  const cfg = cfgOf(world);
  for (const c of world.characters) {
    if (!c.alive || !c.player || !c.village) continue;
    const nation = c.nation === null ? undefined : world.nations[c.nation];
    // The village's own wealth is reported by the village view; tribute is a share of it.
    const income = Math.max(0, c.village.wealth) * 0.02 + c.village.pop * 0.05;
    if (nation && nation.ruler !== c.id) {
      if (c.tribute) {
        const paid = income * cfg.player.tribute;
        nation.treasury += paid;
        c.gold += income - paid;
        c.favour = Math.min(100, c.favour + cfg.player.tributeFavour);
      } else {
        c.gold += income;
        c.favour = Math.max(-100, c.favour - cfg.player.withholdFavour);
      }
    } else {
      c.gold += income;
    }
    // Village men serving in the realm's war.
    if (c.levy !== null) {
      const reg = world.armies.flatMap((a) => a.regiments).find((r) => r.id === c.levy);
      const atWarNow = nation && world.wars.some((w) => w.attackers.includes(nation.id) || w.defenders.includes(nation.id));
      if (!reg) {
        c.levy = null;
        c.prestige += 3;
        c.favour = Math.min(100, c.favour + 3);
        glog(world, c.nation, 'player', `The men of ${c.village.name} fell in the war. The crown will remember their sacrifice.`);
      } else if (!atWarNow) {
        for (const a of world.armies) a.regiments = a.regiments.filter((r) => r.id !== c.levy);
        world.armies = world.armies.filter((a) => a.regiments.length);
        c.levy = null;
        c.prestige += 5;
        glog(world, c.nation, 'player', `The men of ${c.village.name} come home from the war with stories and scars.`);
      } else {
        c.prestige += 1;
        c.favour = Math.min(100, c.favour + 2);
      }
    }
    // A growing village earns renown slowly.
    c.prestige += Math.min(2, c.village.pop / 30);
  }
}

/** Send your village's men to the realm's war (they join its biggest army), or call them home. */
export function sendLevy(world: GrandWorld, c: Character, send: boolean): GrandResult {
  if (c.nation === null || !c.village) return { ok: false, error: 'You serve no realm.' };
  const n = world.nations[c.nation]!;
  if (n.ruler === c.id) return { ok: false, error: 'As ruler, raise regiments in the Place tab instead.' };
  if (!send) {
    if (c.levy === null) return { ok: false, error: 'Your men are at home.' };
    for (const a of world.armies) a.regiments = a.regiments.filter((r) => r.id !== c.levy);
    world.armies = world.armies.filter((a) => a.regiments.length);
    c.levy = null;
    c.favour = Math.max(-100, c.favour - 8);
    return { ok: true, message: 'You call your men home. The crown is displeased.' };
  }
  if (c.levy !== null) return { ok: false, error: 'Your men already serve.' };
  if (!world.wars.some((w) => w.attackers.includes(n.id) || w.defenders.includes(n.id))) return { ok: false, error: 'The realm is at peace.' };
  if (rankTier(world, c.rank) < 1) return { ok: false, error: 'The crown takes no levies from an elder\'s village. Become a Reeve first.' };
  if (c.village.men < 3) return { ok: false, error: 'You need at least 3 soldiers in your village (Security).' };
  const army = world.armies.filter((a) => a.nation === n.id && !a.retreating).sort((a, b) => b.regiments.length - a.regiments.length)[0];
  if (!army) return { ok: false, error: 'The realm has no army in the field to join.' };
  const cfg = cfgOf(world);
  // Each soldier of the village leads a band of the province's men.
  const unit = c.race === 'orcs' ? 'warband' : c.race === 'halflings' ? 'slingers' : 'levy';
  const reg = { id: world.nextId++, unit: cfg.units[unit] ? unit : 'levy', men: Math.min(cfg.army.regimentSize, c.village.men * 60), morale: 0.8, xp: 10 };
  army.regiments.push(reg);
  c.levy = reg.id;
  glog(world, n.id, 'player', `${c.name} sends the men of ${c.village.name} (${reg.men}) to join ${army.name}.`);
  return { ok: true, message: `Your men (${reg.men}) march to join ${army.name}. Favour and renown each month they serve.` };
}
