// Feeds the "war declared on you" alert with world-map wars where your nation is a defender.
import { syncWars } from '../warAlert';
import { openGrandTalks } from './peace';
import type { GrandView } from './view';

export function syncGrandWars(gv: GrandView): void {
  const world = gv.world;
  const n = gv.myNation();
  if (!world || !n) return syncWars('grand', []);
  syncWars('grand', world.wars.filter((w) => w.defenders.includes(n.id) && !w.attackers.includes(n.id)).map((w) => {
    const lead = world.nations[w.attackers[0]!];
    const goal = w.goal.province !== null ? world.provinces[w.goal.province] : undefined;
    const cap = lead ? world.provinces[lead.capital] : undefined;
    const target = cap ?? goal;
    return {
      key: `g${w.id}`,
      who: lead?.name ?? 'A realm',
      why: w.why ?? (goal ? `they want ${goal.name}` : 'They gave no reason'),
      talks: () => openGrandTalks(gv, w.id),
      // Open the world map first (it may be hidden behind the village view), then focus the attacker.
      look: target ? () => { if (!gv.visible) gv.showScope('world'); gv.select(target.id, true); } : undefined,
    };
  }));
}
