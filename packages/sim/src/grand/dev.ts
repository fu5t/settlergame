// Creative mode on the world map: a player's numbers laid bare, and cheats.
// The server decides who may use these.
import type { Character, GrandWorld } from '@game/shared';
import type { StatSection } from '../dev';
import { succeed } from './characters';
import { fireEvent } from './events';
import { nationMods } from './mods';
import { petition, petitionProblem, rankTier } from './player';
import { forceLimit, nationPower } from './war';
import { calendar, cfgOf, charOf, provincesOf } from './world';

const r1 = (n: number) => (Math.round(n * 10) / 10).toString();

export function grandStats(world: GrandWorld, c: Character): StatSection[] {
  const cfg = cfgOf(world);
  const nation = c.nation !== null ? world.nations[c.nation] : undefined;
  const next = Object.entries(cfg.ranks).find(([, d]) => d.tier === rankTier(world, c.rank) + 1)?.[0];
  const out: StatSection[] = [
    {
      title: 'You on the world map',
      rows: [
        { label: 'Date', value: calendar(world).text, note: `day ${world.day}; age ${world.age ?? 0}: ${cfg.ages[world.age ?? 0]?.name ?? ''}` },
        { label: 'Rank', value: cfg.ranks[c.rank]?.name ?? c.rank, note: next ? `next: ${cfg.ranks[next]!.name} (${petitionProblem(world, c, next) || 'ready to petition'})` : 'top rank' },
        { label: 'Gold', value: r1(c.gold) },
        { label: 'Prestige', value: r1(c.prestige), note: 'from monuments, hall level and town works each month, deeds and tasks' },
        { label: 'Favour with the crown', value: r1(c.favour), note: '-100..100: tribute, help in wars, crown tasks' },
        { label: 'Skills', value: `adm ${c.adm}, dip ${c.dip}, war ${c.mil}, magic ${c.mag}` },
        { label: 'Village', value: c.village ? `${c.village.name} in ${world.provinces[c.village.province]?.name ?? '?'}` : 'none', note: c.village ? `pop ${c.village.pop}, men ${c.village.men}` : '' },
        { label: 'Paying tribute', value: c.tribute ? 'yes' : 'no' },
      ],
    },
  ];
  if (nation) {
    const mods = nationMods(world, nation);
    out.push({
      title: `Your realm: ${nation.name}`,
      rows: [
        { label: 'Ruler', value: charOf(world, nation.ruler)?.name ?? '?' },
        { label: 'Provinces', value: String(provincesOf(world, nation.id).length) },
        { label: 'Treasury', value: r1(nation.treasury) },
        { label: 'Manpower', value: r1(nation.manpower) },
        { label: 'Stability / legitimacy / authority', value: `${nation.stability} / ${r1(nation.legitimacy)} / ${r1(nation.authority)}` },
        { label: 'Army strength / force limit', value: `${r1(nationPower(world, nation))} / ${r1(forceLimit(world, nation))}` },
        { label: 'Wars', value: String(world.wars.filter((w) => w.attackers.includes(nation.id) || w.defenders.includes(nation.id)).length) },
        { label: 'Modifiers in effect', value: String(Object.values(mods.total).filter((v) => v !== 0).length), note: 'see the next list' },
        { label: 'Last month', value: '', note: Object.entries(nation.ledger).map(([k, v]) => `${k} ${r1(v)}`).join(', ') },
      ],
    });
    out.push({
      title: 'Realm modifiers and where they come from',
      rows: Object.entries(mods.total)
        .filter(([, v]) => v !== 0)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => ({ label: k, value: `${v > 0 ? '+' : ''}${Math.round(v * 100) / 100}`, note: (mods.sources[k] ?? []).map(([src, n]) => `${src} ${n > 0 ? '+' : ''}${Math.round(n * 100) / 100}`).join(', ') })),
    });
  }
  return out;
}

/** A creative-mode change on the world map (not time skips: the host does those). Returns what happened; throws with a reason. */
export function devGrand(world: GrandWorld, c: Character, action: string, args: Record<string, unknown>): string {
  const cfg = cfgOf(world);
  const num = (k: string, min: number, max: number) => {
    const n = Number(args[k]);
    if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${k} must be between ${min} and ${max}.`);
    return n;
  };
  const nation = c.nation !== null ? world.nations[c.nation] : undefined;
  switch (action) {
    case 'gold':
      c.gold = num('value', 0, 1e7);
      return `Gold set to ${c.gold}.`;
    case 'prestige':
      c.prestige = num('value', 0, 1e6);
      return `Prestige set to ${c.prestige}.`;
    case 'favour':
      c.favour = num('value', -100, 100);
      return `Favour set to ${c.favour}.`;
    case 'rankUp': {
      const next = Object.entries(cfg.ranks).find(([, d]) => d.tier === rankTier(world, c.rank) + 1)?.[0];
      if (!next) throw new Error('Already at the top rank.');
      if (next === 'ruler') {
        if (!nation) throw new Error('You serve no realm.');
        nation.heir = c.id;
        succeed(world, nation, 'stepped down (creative mode)');
        return `You are now ruler of ${nation.name}.`;
      }
      const def = cfg.ranks[next]!;
      c.prestige = Math.max(c.prestige, def.prestige);
      c.favour = Math.max(c.favour, def.favour, 60);
      const problem = petitionProblem(world, c, next);
      if (problem) throw new Error(problem);
      for (let i = 0; i < 40 && c.rank !== next; i++) petition(world, c, next);
      if (c.rank !== next) throw new Error('The crown kept refusing. Try again.');
      return `You are now ${def.name}.`;
    }
    case 'treasury':
      if (!nation) throw new Error('You serve no realm.');
      nation.treasury = num('value', -1e6, 1e7);
      return `${nation.name}'s treasury set to ${nation.treasury}.`;
    case 'age': {
      const a = Math.floor(num('value', 0, cfg.ages.length - 1));
      world.age = a;
      return `The world is now in the ${cfg.ages[a]!.name}.`;
    }
    case 'event': {
      const id = String(args.id ?? '');
      if (!cfg.events[id]) throw new Error(`No such world event: ${id}.`);
      if (!nation) throw new Error('You serve no realm.');
      fireEvent(world, id, nation, null, c.id);
      return `World event "${cfg.events[id]!.title ?? id}" fired for ${nation.name}.`;
    }
    case 'peace': {
      if (!nation) throw new Error('You serve no realm.');
      const before = world.wars.length;
      world.wars = world.wars.filter((w) => !w.attackers.includes(nation.id) && !w.defenders.includes(nation.id));
      return `${before - world.wars.length} wars ended at once.`;
    }
    default:
      throw new Error(`Unknown creative action: ${action}.`);
  }
}
