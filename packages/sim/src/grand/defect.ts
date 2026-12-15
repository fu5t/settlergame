// Turning on a bad king: a village leader whose king has wronged them can break
// away and take the OTHER side of the realm's war. The leader's village becomes its
// own realm, an enemy of the king. The cost: a shaky new realm and a king who
// will not forget.
import type { Character, GrandResult, GrandWorld, Nation, War } from '@game/shared';
import { cfgOf, glog } from './world';
import { breakAway } from './player';
import { relationOf } from './nations';

/** Numbers for the king's favour (grievance) system. */
const DEFAULTS = {
  /** Favour at or below this lets you defect. */
  defectFavour: -20,
  /** When the king's war has no just cause, you may defect at this favour or below. */
  unjustDefectFavour: 10,
  /** Favour lost each month the realm is the attacker in a war without a just cause. */
  unjustWarMonthly: 1.5,
  /** Favour lost each month your own province is held by an enemy (the king failed to defend you). */
  occupiedMonthly: 2,
  /** Unrest added to your province when you defect, and the new realm's stability. */
  defectUnrest: 15,
  defectStability: -1,
  defectAuthority: 5,
  /** What the old realm loses. */
  kingPrestige: 5,
};

export function kingCfg(world: GrandWorld) {
  return { ...DEFAULTS, ...((cfgOf(world) as unknown as { king?: Partial<typeof DEFAULTS> }).king ?? {}) };
}

const warsIn = (world: GrandWorld, n: number): War[] => world.wars.filter((w) => w.attackers.includes(n) || w.defenders.includes(n));

/** A war this realm started without a just cause (it is the attacker). */
export function unjustWarOf(world: GrandWorld, n: number): War | undefined {
  return world.wars.find((w) => w.attackers.includes(n) && (w.why ?? '').startsWith('no just cause'));
}

/** Why this leader cannot defect right now, or null. */
export function defectProblem(world: GrandWorld, c: Character): string | null {
  const k = kingCfg(world);
  if (!c.player || !c.village || c.nation === null) return 'You serve no king.';
  const n = world.nations[c.nation]!;
  if (n.ruler === c.id) return 'You are the ruler: there is no king to defect from.';
  if (n.capital === c.village.province) return 'Your village is the capital: it cannot break away.';
  if (!warsIn(world, n.id).length) return 'Defecting means joining the other side of a war, and your realm is at peace.';
  const limit = unjustWarOf(world, n.id) ? k.unjustDefectFavour : k.defectFavour;
  if (c.favour > limit) return `You do not hate the king enough yet (favour must be ${limit} or lower; it is ${Math.floor(c.favour)}).`;
  return null;
}

/** Break away from the king and join the enemy's side of the war. */
export function defect(world: GrandWorld, c: Character): GrandResult {
  const problem = defectProblem(world, c);
  if (problem) return { ok: false, error: problem };
  const k = kingCfg(world);
  const old: Nation = world.nations[c.nation!]!;
  const war = warsIn(world, old.id)[0]!;
  const home = world.provinces[c.village!.province]!;
  if (c.levy !== null) {
    for (const a of world.armies) a.regiments = a.regiments.filter((r) => r.id !== c.levy);
    world.armies = world.armies.filter((a) => a.regiments.length);
    c.levy = null;
  }
  const fresh = breakAway(world, old, c);
  if (!fresh) return { ok: false, error: 'Your village cannot break away.' };
  const enemySide = war.attackers.includes(old.id) ? war.defenders : war.attackers;
  enemySide.push(fresh.id);
  fresh.stability = k.defectStability;
  fresh.authority = k.defectAuthority;
  home.unrest += k.defectUnrest;
  old.prestige = Math.max(0, old.prestige - k.kingPrestige);
  relationOf(old, fresh.id).opinion = -200;
  relationOf(fresh, old.id).opinion = -200;
  relationOf(old, fresh.id).rival = true;
  relationOf(fresh, old.id).rival = true;
  glog(world, null, 'war', `${c.name} turns on ${old.name}: ${fresh.name} joins the other side of the ${war.name}!`, home.id);
  return { ok: true, message: `You have broken with ${old.name}. ${fresh.name} now fights beside their enemies. Your village is shaky and the old king will come for you.` };
}

/** Monthly: a king who fights unjust wars or leaves your land to the enemy loses your trust. */
export function grievancesMonth(world: GrandWorld): void {
  const k = kingCfg(world);
  for (const c of world.characters) {
    if (!c.alive || !c.player || !c.village || c.nation === null) continue;
    const n = world.nations[c.nation];
    if (!n || n.ruler === c.id) continue;
    const before = c.favour;
    if (unjustWarOf(world, n.id)) c.favour = Math.max(-100, c.favour - k.unjustWarMonthly);
    const home = world.provinces[c.village.province];
    if (home && home.controller !== home.owner) c.favour = Math.max(-100, c.favour - k.occupiedMonthly);
    if (before > k.defectFavour && c.favour <= k.defectFavour && warsIn(world, n.id).length) {
      glog(world, n.id, 'player', `${c.name} has lost faith in the king. (You tab: you may now defect and join the other side of the war.)`);
    }
  }
}
