// Goals: a short list of next steps that guides a new player, each with a hint
// and a small reward. Checked at the end of every day.
import type { Realm } from '@game/shared';
import type { GoalDef } from './config';
import { dayNumber, storedNourishment } from './economy';
import { log } from './log';
import { buildingsOf, villagersOf, type World } from './world';

/** How far along a goal is: [now, needed]. */
export function goalProgress(world: World, realm: Realm, g: GoalDef): [number, number] {
  const c = g.check;
  const mine = () => buildingsOf(world, realm.id);
  switch (c.kind) {
    case 'build':
      return [mine().filter((b) => b.type === c.type && b.built).length, c.count];
    case 'pop':
      return [villagersOf(world, realm.id).length, c.count];
    case 'soldiers':
      return [villagersOf(world, realm.id).filter((v) => v.role === 'guard').length, c.count];
    case 'den':
      return [world.dens.some((d) => d.realmId === realm.id && d.quietUntil > 0) ? 1 : 0, 1];
    case 'food':
      return [Math.floor(storedNourishment(world, realm)), c.amount];
    case 'hall':
      return [realm.hall, c.level];
    case 'gift':
      return [(realm.hamlets ?? []).some((h) => h.lastGift > -999) ? 1 : 0, 1];
    case 'study':
      return [realm.research.done.length, c.count];
    case 'pact':
      return [(realm.hamlets ?? []).some((h) => h.status !== 'free') ? 1 : 0, 1];
    case 'spell':
      return [realm.flags.cast_spell !== undefined ? 1 : 0, 1];
    case 'upgrade':
      return [mine().some((b) => (b.level ?? 1) >= 2) ? 1 : 0, 1];
    case 'hamlets':
      return [(realm.hamlets ?? []).filter((h) => h.status === 'yours').length, c.count];
    case 'winter':
      return [dayNumber(world) >= world.config.seasons.daysPerSeason * 4 ? 1 : 0, 1];
  }
}

/** The next few goals not reached yet (what the goals box shows). */
export function nextGoals(world: World, realm: Realm, count = 3): GoalDef[] {
  const done = new Set(realm.goals ?? []);
  return (world.config.goals ?? []).filter((g) => !done.has(g.id)).slice(0, count);
}

export function goalsEndOfDay(world: World, realm: Realm): void {
  realm.goals ??= [];
  for (const g of world.config.goals ?? []) {
    if (realm.goals.includes(g.id)) continue;
    const [now, need] = goalProgress(world, realm, g);
    if (now < need) continue;
    realm.goals.push(g.id);
    for (const [r, n] of Object.entries(g.reward)) realm.stock[r] = (realm.stock[r] ?? 0) + n;
    const reward = Object.entries(g.reward)
      .map(([r, n]) => `${n} ${world.config.resources[r]?.name.toLowerCase() ?? r}`)
      .join(', ');
    log(world, realm.id, 'unlock', `Goal reached: ${g.text}! Reward: ${reward}.`);
  }
}
