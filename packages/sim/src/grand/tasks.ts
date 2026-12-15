// Tasks from the crown: now and then the ruler asks a village leader for something
// (clear a lair, pay a levy of gold, show soldiers at a muster). Doing it wins favour
// and prestige toward the next rank; letting it lapse or refusing costs favour.
import type { Character, CrownTask, GrandResult, GrandWorld } from '@game/shared';
import { rankTier } from './player';
import { cfgOf, charOf, glog, grandRandom } from './world';

const DEFAULTS = { monthlyChance: 0.3, lairDays: 300, otherDays: 150, failFavour: 4, refuseFavour: 2, minHall: 2, graceDays: 90, menShare: 0.6, goldShare: 0.5 };

function taskCfg(world: GrandWorld) {
  return cfgOf(world).tasks ?? DEFAULTS;
}

function newTask(world: GrandWorld, c: Character): CrownTask | null {
  const cfg = taskCfg(world);
  const tier = Math.max(0, rankTier(world, c.rank));
  const home = world.provinces[c.village!.province]!;
  const range = cfgOf(world).band.range;
  const lair = world.provinces
    .filter((p) => p.lair && !p.sea && p.owner === c.nation && Math.hypot(p.cx - home.cx, p.cy - home.cy) <= range)
    .sort((a, b) => Math.hypot(a.cx - home.cx, a.cy - home.cy) - Math.hypot(b.cx - home.cx, b.cy - home.cy))[0];
  const roll = grandRandom(world);
  if (lair && roll < 0.4) {
    const def = cfgOf(world).lairs[lair.lair!.kind];
    return { kind: 'lair', province: lair.id, amount: 0, due: world.day + cfg.lairDays, reward: { favour: 8, prestige: 8, gold: 15 }, text: `Clear the ${def?.name ?? 'lair'} in ${lair.name} (our realm, ${world.nations[c.nation!]?.name ?? 'the crown'}): the crown's roads are not safe while it stands.` };
  }
  if (roll < 0.7) {
    const gold = Math.max(10, Math.min(20 + tier * 15, Math.floor(Math.max(0, c.village!.wealth + c.gold) * (cfg.goldShare ?? 0.5))));
    return { kind: 'gold', amount: gold, due: world.day + cfg.otherDays, reward: { favour: 7, prestige: 3, gold: 0 }, text: `Pay a war levy of ${gold} gold to the royal treasury.` };
  }
  const men = Math.min(5 + tier * 3, Math.floor((c.village!.men ?? 0) * (cfg.menShare ?? 0.6)));
  if (men < 2) return null; // too few soldiers to show: ask nothing rather than something impossible
  return { kind: 'men', amount: men, due: world.day + cfg.otherDays, reward: { favour: 5, prestige: 5, gold: 0 }, text: `Show ${men} soldiers at the royal muster: the crown wants to know who can fight.` };
}

/** Monthly: tasks finish, lapse, or arrive. */
export function tasksMonth(world: GrandWorld): void {
  const cfg = taskCfg(world);
  for (const c of world.characters) {
    if (!c.alive || !c.player || !c.village || c.nation === null || c.rank === 'ruler') {
      if (c.task) c.task = null;
      continue;
    }
    const t = c.task;
    if (t) {
      if (t.kind === 'lair' && t.province !== undefined && !world.provinces[t.province]?.lair) {
        complete(world, c, t);
        continue;
      }
      if (world.day > t.due && !t.graced && t.kind !== 'lair' && taskProblem(world, c)) {
        // The village could not meet it in time: one extra stretch before favour is lost.
        t.graced = true;
        t.due += cfg.graceDays ?? 90;
        glog(world, c.nation, 'player', `The crown gives ${c.name} more time (${cfg.graceDays ?? 90} days) to meet its ask.`);
        continue;
      }
      if (world.day > t.due) {
        c.favour = Math.max(-100, c.favour - cfg.failFavour);
        glog(world, c.nation, 'player', `${c.name} did not do what the crown asked in time (favour -${cfg.failFavour}).`);
        c.task = null;
      }
      continue;
    }
    if ((c.village.hall ?? 1) < (cfg.minHall ?? 2)) continue; // the crown waits until the village hall is grown
    if (grandRandom(world) < cfg.monthlyChance) {
      c.task = newTask(world, c);
      const ruler = charOf(world, world.nations[c.nation]?.ruler);
      if (c.task) glog(world, c.nation, 'player', `${ruler ? `${ruler.name}, the ruler,` : 'The crown'} asks ${c.name}: ${c.task.text}`, c.task.province);
    }
  }
}

function complete(world: GrandWorld, c: Character, t: CrownTask): void {
  c.favour = Math.min(100, c.favour + t.reward.favour);
  c.prestige += t.reward.prestige;
  c.gold += t.reward.gold;
  glog(world, c.nation, 'player', `${c.name} did what the crown asked. Favour +${t.reward.favour}, prestige +${t.reward.prestige}${t.reward.gold ? `, ${t.reward.gold} gold` : ''}.`);
  c.task = null;
}

export function taskProblem(world: GrandWorld, c: Character): string | null {
  const t = c.task;
  if (!t) return 'The crown has asked nothing of you.';
  if (t.kind === 'gold' && c.gold < t.amount) return `You have only ${Math.floor(c.gold)} of ${t.amount} gold (take coin from your village in Your purse).`;
  if (t.kind === 'men' && (c.village?.men ?? 0) < t.amount) return `Your village has ${c.village?.men ?? 0} of ${t.amount} fit soldiers.`;
  if (t.kind === 'lair') return 'Clear the lair with your war band (or wait for someone else to): it counts as soon as it is gone.';
  return null;
}

export function taskCommand(world: GrandWorld, c: Character, action: 'deliver' | 'refuse'): GrandResult {
  const t = c.task;
  if (!t) return { ok: false, error: 'The crown has asked nothing of you.' };
  if (action === 'refuse') {
    const f = taskCfg(world).refuseFavour;
    c.favour = Math.max(-100, c.favour - f);
    c.task = null;
    return { ok: true, message: `You told the crown no (favour -${f}).` };
  }
  const problem = taskProblem(world, c);
  if (problem) return { ok: false, error: problem };
  if (t.kind === 'gold') {
    c.gold -= t.amount;
    const n = c.nation === null ? undefined : world.nations[c.nation];
    if (n) n.treasury += t.amount;
  }
  complete(world, c, t);
  return { ok: true, message: 'Done: the crown is pleased.' };
}
