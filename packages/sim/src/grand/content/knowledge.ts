// Knowledge: every field (engineering, statecraft, warfare and the magic
// schools) is learned in levels. Points come from development, buildings,
// rulers, estates and how attuned the land is to each school. Each level
// gives a permanent effect; buildings and units ask for levels.

export interface LevelDef {
  name: string;
  desc: string;
  mods: Record<string, number>;
}

export interface KnowledgeConfig {
  /** Points needed for level 1; each later level costs this much more (times growth). */
  base: number;
  growth: number;
  /** Monthly points: per 10 development (all fields), from the ruler's matching skill, and the focus bonus (share). */
  perTenDev: number;
  perSkill: number;
  focus: number;
  /** Magic schools also need affinity: points times (0.25 + affinity/10) summed over provinces, capped. */
  affinityWeight: number;
  /** Neighbours that know a level make it cheaper (share per neighbour ahead, max). */
  neighbourDiscount: number;
  neighbourMax: number;
  /** Levels per field. */
  fields: Record<string, LevelDef[]>;
}

const L = (name: string, desc: string, mods: Record<string, number> = {}): LevelDef => ({ name, desc, mods });

export const KNOWLEDGE: KnowledgeConfig = {
  base: 1200,
  growth: 1.4,
  perTenDev: 1,
  perSkill: 0.6,
  focus: 0.5,
  affinityWeight: 0.12,
  neighbourDiscount: 0.06,
  neighbourMax: 0.3,
  fields: {
    tech: [
      L('Waterwheels', 'Mills and better tools. Workshops can be built.', { prodEff: 0.05 }),
      L('Deep mining', 'Shafts and pumps. Deep mines can be built.', { prodEff: 0.05 }),
      L('Cranes and vaults', 'Bigger buildings for less. Crossbows.', { buildCost: -0.1 }),
      L('Printing', 'Books for everyone: all knowledge a little faster.', { learning: 0.05 }),
      L('Blackpowder', 'Powder and handguns. Thunderers.', { morale: 0.05 }),
      L('Clockwork', 'Precise gears: production up, machines possible.', { prodEff: 0.1 }),
      L('Cannon', 'Siege guns: forts fall faster.', { siege: 0.3 }),
      L('Steam', 'The first engines. Production soars.', { prodEff: 0.15 }),
      L('Rail', 'Iron roads: armies march faster.', { move: 0.2 }),
      L('Industry', 'Factories. Production and armies of a new age.', { prodEff: 0.2, manpower: 0.1 }),
    ],
    statecraft: [
      L('Written law', 'Libraries can be built; better tax collection.', { taxEff: 0.05 }),
      L('Royal courts', 'Provinces further from the capital obey better.', { controlRange: 1 }),
      L('Bureaucracy', 'More taxes, more authority.', { taxEff: 0.1, authority: 0.25 }),
      L('Embassies', 'Better relations; allies stay loyal; your envoys report what they see (+10% knowledge of foreign lands).', { opinion: 15, intel: 0.1 }),
      L('Universities', 'Universities can be built.', { learning: 0.05 }),
      L('Standing ministries', 'More control of distant lands.', { controlRange: 1, taxEff: 0.05 }),
      L('Census', 'Know your people: unrest falls.', { unrest: -1 }),
      L('Constitution', 'Stability comes easier.', { stability: 0.5 }),
      L('Civil service', 'Distant provinces feel close.', { controlRange: 2 }),
      L('The modern state', 'Taxes, control and authority.', { taxEff: 0.15, authority: 0.5 }),
    ],
    warfare: [
      L('Drill', 'Footmen; forts can be built.', { morale: 0.05 }),
      L('Pike and shot', 'Pike blocks, boar riders and Ironguard.', { morale: 0.05 }),
      L('Chivalry', 'Knights and bladedancers.', { morale: 0.05 }),
      L('Logistics', 'Bigger armies can be fed.', { supply: 0.25 }),
      L('Professional armies', 'Better morale, cheaper upkeep.', { morale: 0.1, upkeep: -0.1 }),
      L('Field fortifications', 'Defenders hold longer.', { defence: 0.1 }),
      L('Combined arms', 'Every arm supports the others.', { morale: 0.1 }),
      L('Conscription', 'More men.', { manpower: 0.2 }),
      L('Rifling', 'Ranged fire far deadlier.', { ranged: 0.25 }),
      L('Total war', 'Everything for the front.', { morale: 0.15, manpower: 0.2 }),
    ],
    nature: [
      L('Herb lore', 'Sacred groves; armies heal faster.', { recover: 0.2 }),
      L('Green growth', 'Crops grow strong: more tax from farmland and plains.', { taxEff: 0.05 }),
      L('Beast speech', 'Tamed beasts can be raised.', { morale: 0.05 }),
      L('Healing waters', 'Plagues fade; fewer losses to attrition.', { attrition: -0.3 }),
      L('Walking woods', 'Forests fight for you.', { defence: 0.1 }),
      L('Heart of the wild', 'The land itself answers.', { taxEff: 0.1, recover: 0.2 }),
    ],
    earth: [
      L('First runes', 'Rune forges; forts are stronger.', { fort: 0.5 }),
      L('Runes of iron', 'Weapons that do not dull.', { melee: 0.1 }),
      L('Stoneshaping', 'Cheaper buildings and forts.', { buildCost: -0.1 }),
      L('Runes of warding', 'Armour that turns blades.', { defence: 0.1 }),
      L('Living stone', 'The mountains move a little.', { fort: 1 }),
      L('Runes of the deep', 'The oldest words.', { melee: 0.15, defence: 0.15 }),
    ],
    artifice: [
      L('Enchanted lenses', 'Mage towers can be built.', { learning: 0.05 }),
      L('Spellwork engines', 'Production aided by bound spells.', { prodEff: 0.1 }),
      L('Golemcraft', 'Golems can be built.', { buildCost: -0.05 }),
      L('Arcane industry', 'Magic and machine together.', { prodEff: 0.15, learning: 0.05 }),
      L('Skyships', 'Armies move faster.', { move: 0.2 }),
      L('The thinking engine', 'Knowledge pours in.', { learning: 0.15 }),
    ],
    faith: [
      L('Blessings', 'Stability comes easier.', { stability: 0.25 }),
      L('Wards', 'Monsters and curses kept out: less unrest.', { unrest: -1 }),
      L('Holy orders', 'War priests and cathedrals.', { morale: 0.05 }),
      L('Miracles of healing', 'Armies recover faster.', { recover: 0.3 }),
      L('Sacred kingship', 'The ruler is chosen by the heavens.', { legitimacy: 1 }),
      L('Apotheosis', 'Faith made flesh.', { stability: 0.5, morale: 0.1 }),
    ],
    storm: [
      L('Calling the wind', 'Ships and armies move faster.', { move: 0.1 }),
      L('Firebolts', 'Battle mages can be trained.', { ranged: 0.1 }),
      L('Lightning lances', 'Mages strike harder.', { ranged: 0.15 }),
      L('Weather working', 'Harvests and sieges at your command.', { siege: 0.2, taxEff: 0.05 }),
      L('Firestorms', 'Whole armies burn.', { ranged: 0.2 }),
      L('Master of storms', 'The sky is yours.', { morale: 0.1, ranged: 0.1 }),
    ],
    shadow: [
      L('Whispers', 'Spies hear more; bone pits.', { opinion: -10 }),
      L('Raising the dead', 'Risen thralls cost no manpower.', { manpower: 0.05 }),
      L('Curses', 'Enemies lose heart.', { enemyMorale: -0.05 }),
      L('Night terrors', 'Enemy morale breaks sooner.', { enemyMorale: -0.1 }),
      L('Lichcraft', 'Rulers who do not die.', { legitimacy: 1 }),
      L('The long night', 'Death serves you.', { enemyMorale: -0.1, morale: 0.1 }),
    ],
  },
};
