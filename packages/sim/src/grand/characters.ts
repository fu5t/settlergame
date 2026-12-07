// People of rank: growing old, dying, heirs and succession.
import type { Character, GrandWorld, Nation } from '@game/shared';
import { makeCharacter } from './nations';
import { breakAway } from './player';
import { declareWar, recruit } from './war';
import { ageOf, cfgOf, charOf, glog, grandInt, grandRandom } from './world';

/** Yearly chance of dying of old age (and of being sickly). */
export function deathChance(world: GrandWorld, c: Character): number {
  const age = ageOf(world, c);
  const life = c.race === 'elves' ? 300 : c.race === 'dwarves' ? 180 : c.race === 'halflings' ? 100 : c.race === 'orcs' ? 60 : 75;
  const x = Math.max(0, age - life * 0.6) / (life * 0.5);
  return Math.min(0.9, 0.004 + x * x * 0.5 + (c.traits.includes('sickly') ? 0.05 : 0));
}

/** The ruler is gone: the heir takes over, or the strongest at court does (a crisis). */
export function succeed(world: GrandWorld, nation: Nation, reason: string): void {
  const old = charOf(world, nation.ruler);
  const title = cfgOf(world).governments[nation.government]?.ruler ?? 'Ruler';
  let heir = charOf(world, nation.heir);
  if (heir && !heir.alive) heir = undefined;
  if (heir) {
    heir.rank = 'ruler';
    heir.favour = 100;
    nation.ruler = heir.id;
    nation.heir = null;
    nation.legitimacy = Math.max(40, nation.legitimacy - 10);
    glog(world, nation.id, 'succession', `${old ? `${title} ${old.name} ${reason}.` : ''} ${heir.name} ${heir.dynasty} is the new ${title} of ${nation.name}.`);
  } else {
    // No heir: the councillor or lord with the most prestige claims the throne.
    const court = world.characters.filter((c) => c.alive && c.nation === nation.id && (c.rank === 'councillor' || c.rank === 'lord'));
    court.sort((a, b) => b.prestige - a.prestige || a.id - b.id);
    const next = court[0] ?? makeCharacter(world, nation.race, nation.sub, nation.id, 'ruler', grandInt(world, 25, 50));
    nation.council = nation.council.filter((id) => id !== next.id);
    next.rank = 'ruler';
    next.favour = 100;
    nation.ruler = next.id;
    nation.legitimacy = 35;
    nation.stability = Math.max(-3, nation.stability - 1);
    glog(world, nation.id, 'succession', `${old ? `${title} ${old.name} ${reason} with no heir.` : ''} ${next.name} ${next.dynasty}${next.player ? ' (a player!)' : ''} seized the throne of ${nation.name}. Legitimacy is low and stability falls.`);
    // Lords lose their province when they take the crown.
    for (const p of world.provinces) if (p.lord === next.id) p.lord = null;
    successionWar(world, nation, court.filter((c) => c.id !== next.id));
  }
  if (old) old.alive = false;
  if (!nation.heir && grandRandom(world) < 0.5) {
    const r = charOf(world, nation.ruler)!;
    nation.heir = makeCharacter(world, r.race, r.sub, nation.id, 'heir', grandInt(world, 0, 12), { dynasty: r.dynasty }).id;
  }
}

/** Once a year: old age, new heirs, empty council seats filled. */
export function charactersYear(world: GrandWorld): void {
  for (const c of world.characters) {
    if (!c.alive || c.player) continue;
    if (grandRandom(world) < deathChance(world, c)) {
      const nation = c.nation === null ? undefined : world.nations[c.nation];
      if (nation && nation.ruler === c.id) {
        succeed(world, nation, 'died');
        continue;
      }
      c.alive = false;
      if (nation) {
        if (nation.heir === c.id) {
          nation.heir = null;
          glog(world, nation.id, 'death', `The heir of ${nation.name}, ${c.name}, has died.`);
        }
        nation.council = nation.council.filter((id) => id !== c.id);
        for (const p of world.provinces) if (p.lord === c.id) p.lord = null;
      }
    }
  }
  for (const n of world.nations) {
    if (!n.alive) continue;
    const ruler = charOf(world, n.ruler)!;
    if (!n.heir && ageOf(world, ruler) > 18 && grandRandom(world) < 0.25) {
      const child = makeCharacter(world, ruler.race, ruler.sub, n.id, 'heir', 0, { dynasty: ruler.dynasty });
      n.heir = child.id;
      glog(world, n.id, 'birth', `An heir is born in ${n.name}: ${child.name} ${child.dynasty}.`);
    }
    while (n.council.length < 3) n.council.push(makeCharacter(world, n.race, n.sub, n.id, 'councillor', grandInt(world, 25, 60)).id);
  }
  // Forget the long dead (keep players and anyone still referenced).
  const keep = new Set<number>();
  for (const n of world.nations) [n.ruler, n.heir, ...n.council].forEach((id) => id !== null && keep.add(id));
  for (const p of world.provinces) if (p.lord !== null) keep.add(p.lord);
  world.characters = world.characters.filter((c) => c.alive || c.player || keep.has(c.id));
}

/** A disputed throne: the next strongest lord may refuse the new ruler, break away with their land and fight for the crown. */
function successionWar(world: GrandWorld, nation: Nation, rivals: Character[]): void {
  const lands = world.provinces.filter((p) => p.owner === nation.id).length;
  const rival = rivals.find((c) => !c.player && c.rank === 'lord' && world.provinces.some((p) => p.lord === c.id && p.owner === nation.id && p.id !== nation.capital));
  if (!rival || lands < 5 || grandRandom(world) >= 0.5) return;
  const pretender = breakAway(world, nation, rival);
  if (!pretender) return;
  glog(world, null, 'succession', `${rival.name} ${rival.dynasty} will not kneel to the new ruler of ${nation.name}: a war for the throne begins!`);
  const capital = world.provinces[nation.capital]!;
  if (!capital.claims.includes(pretender.id)) capital.claims.push(pretender.id);
  pretender.treasury = 150;
  for (let i = 0; i < 3; i++) recruit(world, pretender, 'levy', pretender.capital);
  declareWar(world, pretender, nation, nation.capital);
}
