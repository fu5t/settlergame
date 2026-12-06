// Unit types for the grand campaign. Battles use the rules in battle.ts:
// a front line of melee units, ranged units shooting over it, cavalry on the
// flanks, morale that breaks before the men are all dead. Stats are per
// regiment of 1000 at full strength.

export type UnitRole = 'infantry' | 'spear' | 'ranged' | 'cavalry' | 'mage' | 'monster';

export interface UnitDef {
  name: string;
  role: UnitRole;
  desc: string;
  /** Melee damage, ranged damage (from the back rows), defence (damage taken is divided by it), morale (1 = normal). */
  melee: number;
  ranged: number;
  defence: number;
  morale: number;
  /** Bonus damage against cavalry (spears) or against infantry in the flank (cavalry). */
  antiCav: number;
  flank: number;
  /** Gold to raise, monthly upkeep multiplier, and men drawn from manpower. */
  cost: number;
  upkeep: number;
  men: number;
  /** Knowledge needed (field: level) and races that can raise it (empty = all). */
  needs: Record<string, number>;
  races: string[];
  /** Only for monsters in the wild (not recruitable). */
  wild?: boolean;
}

export const UNITS: Record<string, UnitDef> = {
  levy: { name: 'Levies', role: 'infantry', desc: 'Farmers with spears and shields. Cheap, and they run first.', melee: 0.8, ranged: 0, defence: 0.8, morale: 0.7, antiCav: 0.2, flank: 0, cost: 6, upkeep: 0.6, men: 1000, needs: {}, races: [] },
  footmen: { name: 'Footmen', role: 'infantry', desc: 'Sword and shield. The backbone of any line.', melee: 1.1, ranged: 0, defence: 1.1, morale: 1, antiCav: 0, flank: 0, cost: 10, upkeep: 1, men: 1000, needs: { warfare: 1 }, races: [] },
  pikes: { name: 'Pike block', role: 'spear', desc: 'Long spears in tight ranks. Horses die on them.', melee: 0.9, ranged: 0, defence: 1.2, morale: 1, antiCav: 1, flank: 0, cost: 11, upkeep: 1, men: 1000, needs: { warfare: 2 }, races: [] },
  archers: { name: 'Archers', role: 'ranged', desc: 'Shoot over the front line. Weak if caught in melee.', melee: 0.5, ranged: 1, defence: 0.7, morale: 0.9, antiCav: 0, flank: 0, cost: 10, upkeep: 1, men: 1000, needs: {}, races: [] },
  crossbows: { name: 'Crossbowmen', role: 'ranged', desc: 'Slow to reload, hard to stop.', melee: 0.6, ranged: 1.3, defence: 0.9, morale: 0.95, antiCav: 0, flank: 0, cost: 13, upkeep: 1.1, men: 1000, needs: { tech: 3 }, races: [] },
  riders: { name: 'Light riders', role: 'cavalry', desc: 'Fast horsemen who hit the flanks and chase the fleeing.', melee: 1.1, ranged: 0.2, defence: 0.9, morale: 1, antiCav: 0, flank: 0.6, cost: 16, upkeep: 1.4, men: 1000, needs: {}, races: [] },
  knights: { name: 'Knights', role: 'cavalry', desc: 'Armoured lances. Nothing breaks a line faster.', melee: 1.8, ranged: 0, defence: 1.4, morale: 1.2, antiCav: 0, flank: 0.8, cost: 28, upkeep: 2, men: 1000, needs: { warfare: 3 }, races: ['humans'] },
  ironguard: { name: 'Ironguard', role: 'infantry', desc: 'Dwarven heavy infantry in rune-cut plate. They do not move and do not die.', melee: 1.3, ranged: 0, defence: 1.8, morale: 1.3, antiCav: 0.5, flank: 0, cost: 22, upkeep: 1.6, men: 1000, needs: { warfare: 2 }, races: ['dwarves'] },
  thunderers: { name: 'Thunderers', role: 'ranged', desc: 'Dwarven handgunners. Loud, slow and devastating.', melee: 0.7, ranged: 1.7, defence: 1.1, morale: 1.1, antiCav: 0, flank: 0, cost: 24, upkeep: 1.6, men: 1000, needs: { tech: 5 }, races: ['dwarves', 'humans', 'halflings'] },
  wardens: { name: 'Wood wardens', role: 'ranged', desc: 'Elven longbows. They hit from further than anyone.', melee: 0.8, ranged: 1.6, defence: 0.9, morale: 1.1, antiCav: 0, flank: 0, cost: 20, upkeep: 1.4, men: 1000, needs: { nature: 1 }, races: ['elves'] },
  bladedancers: { name: 'Bladedancers', role: 'infantry', desc: 'Elite elven swordsmen. Few, fast, terrible.', melee: 1.9, ranged: 0, defence: 1.2, morale: 1.3, antiCav: 0, flank: 0.3, cost: 30, upkeep: 2, men: 1000, needs: { warfare: 3 }, races: ['elves'] },
  warband: { name: 'Orc warband', role: 'infantry', desc: 'Big, angry and many. They hit harder than anyone and care little for orders.', melee: 1.5, ranged: 0, defence: 0.9, morale: 1.1, antiCav: 0.1, flank: 0, cost: 9, upkeep: 0.9, men: 1000, needs: {}, races: ['orcs'] },
  boarriders: { name: 'Boar riders', role: 'cavalry', desc: 'Orcs on giant boars. Crude and crushing.', melee: 1.6, ranged: 0, defence: 1.1, morale: 1.1, antiCav: 0, flank: 0.6, cost: 20, upkeep: 1.5, men: 1000, needs: { warfare: 2 }, races: ['orcs'] },
  slingers: { name: 'Slingers', role: 'ranged', desc: 'Halfling stones fly true and they cost nothing.', melee: 0.4, ranged: 0.9, defence: 0.7, morale: 0.9, antiCav: 0, flank: 0, cost: 6, upkeep: 0.7, men: 1000, needs: {}, races: ['halflings'] },
  battlemages: { name: 'Battle mages', role: 'mage', desc: 'Fire and lightning from the rear ranks. Each mage is worth a hundred bows.', melee: 0.4, ranged: 2.2, defence: 0.7, morale: 1, antiCav: 0, flank: 0, cost: 40, upkeep: 2.5, men: 200, needs: { storm: 2 }, races: [] },
  warpriests: { name: 'War priests', role: 'mage', desc: 'Prayers that steady the line: friendly morale breaks slower.', melee: 0.8, ranged: 0.6, defence: 1, morale: 1.5, antiCav: 0, flank: 0, cost: 25, upkeep: 1.5, men: 300, needs: { faith: 2 }, races: [] },
  golems: { name: 'Golems', role: 'monster', desc: 'Stone and clockwork soldiers. They never break, but they are slow and costly.', melee: 1.6, ranged: 0, defence: 2.2, morale: 3, antiCav: 0.5, flank: 0, cost: 50, upkeep: 2, men: 100, needs: { artifice: 3 }, races: [] },
  thralls: { name: 'Risen thralls', role: 'infantry', desc: 'The raised dead. Cost no manpower and feel no fear; the living hate them.', melee: 0.9, ranged: 0, defence: 0.9, morale: 5, antiCav: 0.2, flank: 0, cost: 12, upkeep: 0.8, men: 0, needs: { shadow: 2 }, races: [] },
  beastmasters: { name: 'Tamed beasts', role: 'monster', desc: 'Wolves and bears trained to the leash, with their keepers.', melee: 1.5, ranged: 0, defence: 1, morale: 1.2, antiCav: 0, flank: 0.5, cost: 22, upkeep: 1.4, men: 300, needs: { nature: 3 }, races: [] },
  direwolves: { name: 'Dire wolves', role: 'monster', desc: 'A hunting pack.', melee: 1.3, ranged: 0, defence: 0.8, morale: 1, antiCav: 0, flank: 0.5, cost: 0, upkeep: 0, men: 1000, needs: {}, races: [], wild: true },
  trolls: { name: 'Trolls', role: 'monster', desc: 'Huge, regenerating, stupid.', melee: 2, ranged: 0, defence: 1.6, morale: 1.4, antiCav: 0.3, flank: 0, cost: 0, upkeep: 0, men: 1000, needs: {}, races: [], wild: true },
  skeletons: { name: 'Skeletons', role: 'infantry', desc: 'The restless dead.', melee: 0.9, ranged: 0.3, defence: 1, morale: 5, antiCav: 0.2, flank: 0, cost: 0, upkeep: 0, men: 1000, needs: {}, races: [], wild: true },
  drakes: { name: 'Drakes', role: 'monster', desc: 'Small dragons. Not small enough.', melee: 2.4, ranged: 1, defence: 1.8, morale: 1.5, antiCav: 0, flank: 0.4, cost: 0, upkeep: 0, men: 1000, needs: {}, races: [], wild: true },
  spiders: { name: 'Giant spiders', role: 'monster', desc: 'Venom and webs.', melee: 1.4, ranged: 0.4, defence: 1, morale: 1.1, antiCav: 0.3, flank: 0.3, cost: 0, upkeep: 0, men: 1000, needs: {}, races: [], wild: true },
};
