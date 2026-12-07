/**
 * Peoples (species) as data. Each people is a set of sliding modifiers, never a class:
 * every people can do every job, fight and learn every school, just faster or slower.
 * All names and descriptions are original to this game.
 */

export interface PeopleLook {
  /** Skin colours (one is picked per villager). */
  skin: string[];
  hair: string[];
  /** Body height and width relative to a human (1). */
  height: number;
  build: number;
  ears: 'round' | 'pointed' | 'long';
  tusks: boolean;
  /** Chance a grown villager has a beard. */
  beard: number;
}

/** Numbers a race or subrace can change. A subrace's values multiply its race's. */
export interface PeopleTraits {
  /** How fast children are born (1 = normal, 1.2 = 20% faster, 0.8 = 20% slower). */
  growth: number;
  /** Food each person eats per day (1 = normal, 1.1 = eats 10% more; lower is better). */
  appetite: number;
  /** "Feels the cold": firewood each person burns per day in autumn and winter (1 = normal, 1.3 = 30% more; lower is better). Without firewood people get cold: unrest and sickness rise. */
  cold: number;
  /** Chance of falling sick each day (1 = normal, 1.2 = 20% likelier; lower is better). */
  frailty: number;
  /** Work speed by job (1 = normal, 1.15 = 15% faster; jobs not listed are normal). */
  work: Record<string, number>;
  /** Fighting power of each soldier (1 = normal, 1.25 = 25% stronger). */
  might: number;
  /** Study speed for each kind of knowledge (1 = normal; kinds not listed are normal). */
  learning: Record<string, number>;
}

export interface SubraceDef extends Partial<PeopleTraits> {
  name: string;
  desc: string;
  /** Replaces the race's skin or hair colours. */
  skin?: string[];
  hair?: string[];
  /** Clothing tint for this subrace (folk dress). */
  dress: string;
}

export interface PeopleDef extends PeopleTraits {
  /** Race name, plural ("Dwarves"). */
  name: string;
  /** One person, e.g. "a Dwarf". */
  one: string;
  desc: string;
  /** Terrain they come from (migrant bands of this race turn up more near it). */
  home: 'forest' | 'rock' | 'water' | 'grass';
  look: PeopleLook;
  /** Subraces: the first is the default. */
  subraces: Record<string, SubraceDef>;
}

export interface PeoplesConfig {
  kinds: Record<string, PeopleDef>;
  /** Founding race when none is chosen. */
  default: string;
  /** Unrest from living among strangers, at the most mixed (times 1 - largest share) and before people get used to each other. */
  mixUnrest: number;
  /** Familiarity gained per day (0..1). A newcomer band lowers it by twice its share of the village. */
  familiarityPerDay: number;
  /** Research bonus at a single-people village (falls to 0 as it mixes). Diverse villages get breadth instead: every people's learning counts by its share. */
  cohesionLearning: number;
  /** Migrant bands: earliest day, size range. */
  migrantMinDay: number;
  migrantSize: [number, number];
}

const HUMAN_SKIN = ['#f1c9a5', '#e0ac7e', '#c68a5c', '#8d5a3b', '#5e3b26'];
const HAIR = ['#2b1d14', '#5a3a1e', '#8a5a2b', '#c9a04a', '#d8d0c0', '#7a2e1a'];

export const PEOPLES: PeoplesConfig = {
  default: 'humans',
  mixUnrest: 14,
  familiarityPerDay: 0.012,
  cohesionLearning: 0.15,
  migrantMinDay: 18,
  migrantSize: [3, 6],
  kinds: {
    humans: {
      name: 'Humans',
      one: 'a Human',
      desc: 'Adaptable and quick to spread. No great strengths and no great weaknesses; quicker than most with new tools and machines.',
      growth: 1,
      appetite: 1,
      cold: 1,
      frailty: 1,
      work: {},
      might: 1,
      learning: { tech: 1.15, faith: 1.05 },
      home: 'grass',
      look: { skin: HUMAN_SKIN, hair: HAIR, height: 1, build: 1, ears: 'round', tusks: false, beard: 0.3 },
      subraces: {
        lowlanders: { name: 'Lowlanders', desc: 'Townsfolk and farmers of the river plains: the measure every other people is compared with. Quick learners.', dress: '#5a7aa8', learning: { tech: 1.05 } },
        highlanders: { name: 'Highlanders', desc: 'Hardy hill clans. Shrug off the cold and fight hard.', dress: '#6a8a4a', cold: 0.8, might: 1.1, work: { stone: 1.1, food: 0.95 } },
        coastfolk: { name: 'Coastfolk', desc: 'Sailors and fishers. At home on the water, restless on land.', dress: '#3a8a9a', work: { fishing: 1.25, wood: 1.05, food: 0.95 } },
        steppefolk: { name: 'Steppefolk', desc: 'Riders of the open grass. Many children, quick to war, slow to settle.', dress: '#a86a3a', growth: 1.1, might: 1.1, work: { build: 0.95, herbs: 1.1 }, learning: { faith: 1.1, tech: 0.95 } },
      },
    },
    dwarves: {
      name: 'Dwarves',
      one: 'a Dwarf',
      desc: 'Short, broad and long-lived folk of the rock. Slow to have children. Tireless with pick and hammer, hard to knock down, at home in the cold.',
      growth: 0.7,
      appetite: 1.1,
      cold: 0.6,
      frailty: 0.85,
      work: { stone: 1.25, mining: 1.3, smelting: 1.15, smithing: 1.2, build: 1.1, food: 0.9, herbs: 0.85 },
      might: 1.15,
      learning: { earth: 1.4, tech: 1.15, nature: 0.7 },
      home: 'rock',
      look: { skin: ['#e4b896', '#c99a74', '#a87a58', '#8a6448'], hair: ['#6b3b1b', '#a0522d', '#3a2a1a', '#b8b0a0', '#d08a3a'], height: 0.8, build: 1.3, ears: 'round', tusks: false, beard: 0.9 },
      subraces: {
        hill: { name: 'Hill dwarves', desc: 'Dwarves who farm the foothills and trade with everyone. The most easy-going of their kind.', dress: '#7a5a3a', work: { food: 1.1, build: 1.05 }, frailty: 0.95 },
        deep: { name: 'Deep dwarves', desc: 'Miners of the deepest halls. Unmatched underground, pale and sickly in the sun.', dress: '#4a4a5a', skin: ['#d8c8b8', '#c8b8a8', '#b8a898'], work: { mining: 1.15, stone: 1.1, food: 0.9 }, frailty: 1.1, learning: { earth: 1.15 } },
        forge: { name: 'Forge dwarves', desc: 'Smiths and engineers. Metal, tools and machines come easily to them; magic does not.', dress: '#8a3a2a', work: { smelting: 1.15, smithing: 1.15 }, learning: { tech: 1.2, earth: 0.9 } },
      },
    },
    elves: {
      name: 'Elves',
      one: 'an Elf',
      desc: 'Tall, slow-growing and long-lived, with long memories. Fine foresters and healers, gifted in the old magics; uneasy with smoke and machines.',
      growth: 0.6,
      appetite: 0.9,
      cold: 1,
      frailty: 0.8,
      work: { wood: 1.1, herbs: 1.35, healing: 1.2, fishing: 1.05, stone: 0.85, smelting: 0.85 },
      might: 1,
      learning: { nature: 1.35, faith: 1.1, artifice: 1.1, tech: 0.8 },
      home: 'forest',
      look: { skin: ['#f3dcc0', '#e2c4a2', '#cfae8a', '#b89a7a'], hair: ['#e8e0c8', '#c9a04a', '#3a2a1a', '#6b8a4a', '#9a7ab0'], height: 1.15, build: 0.85, ears: 'pointed', tusks: false, beard: 0 },
      subraces: {
        wood: { name: 'Wood elves', desc: 'Hunters and herbalists of the deep forest. Nature magic is in their blood.', dress: '#3a6a3a', work: { herbs: 1.1, wood: 1.1 }, learning: { nature: 1.15, artifice: 0.85 } },
        high: { name: 'High elves', desc: 'Scholars of old cities. The finest artificers and the slowest to grow.', dress: '#e8e0c8', growth: 0.85, learning: { artifice: 1.3, faith: 1.1, nature: 0.95 }, work: { herbs: 0.95 } },
        dusk: { name: 'Dusk elves', desc: 'A sterner people of the twilight valleys. Better fighters, fewer friends.', dress: '#4a3a6a', skin: ['#b8a8c8', '#a898b8', '#c8b8d8'], hair: ['#f0f0f0', '#d8d0e8', '#2a2a3a'], might: 1.2, learning: { earth: 1.15, nature: 0.95 } },
      },
    },
    orcs: {
      name: 'Orcs',
      one: 'an Orc',
      desc: 'Big, hungry and quick to grow. Fearsome in a fight and strong haulers, impatient at a workbench. Their shamans keep old faiths.',
      growth: 1.35,
      appetite: 1.25,
      cold: 0.85,
      frailty: 0.85,
      work: { wood: 1.15, stone: 1.15, build: 1.15, mining: 1.1, milling: 0.85, baking: 0.85, smithing: 0.9, healing: 0.85 },
      might: 1.35,
      learning: { faith: 1.25, earth: 1.05, tech: 0.9, artifice: 0.8 },
      home: 'rock',
      look: { skin: ['#7a9a5a', '#6a8a4a', '#8aa86a', '#5a7a44'], hair: ['#1a1a14', '#3a2a1a', '#5a3a1e'], height: 1.1, build: 1.25, ears: 'round', tusks: true, beard: 0.1 },
      subraces: {
        mountain: { name: 'Mountain orcs', desc: 'Clans of the high passes. Hard rock and hard winters made them tough.', dress: '#5a4a3a', cold: 0.85, work: { stone: 1.1, mining: 1.1 } },
        marsh: { name: 'Marsh orcs', desc: 'Fen-dwellers who fish, forage and almost never fall sick.', dress: '#4a5a3a', skin: ['#6a7a4a', '#5a6a44', '#7a8a5a'], frailty: 0.75, work: { fishing: 1.2, herbs: 1.15, build: 0.95 } },
        ash: { name: 'Ash orcs', desc: 'Warrior clans of the burnt lands. The strongest fighters, the hungriest eaters.', dress: '#6a2a2a', skin: ['#8a8a7a', '#7a7a6a', '#9a9a8a'], might: 1.15, appetite: 1.1, learning: { faith: 1.1 } },
      },
    },
    halflings: {
      name: 'Halflings',
      one: 'a Halfling',
      desc: 'Small, cheerful lovers of home and table. Wonderful farmers, millers and bakers, and they eat little. Poor soldiers.',
      growth: 1.15,
      appetite: 0.8,
      cold: 1.1,
      frailty: 1,
      work: { food: 1.2, baking: 1.25, milling: 1.15, fishing: 1.05, herbs: 1.1, stone: 0.85, mining: 0.85 },
      might: 0.6,
      learning: { nature: 1.1, artifice: 1.15, tech: 1.05 },
      home: 'grass',
      look: { skin: ['#f1c9a5', '#e0ac7e', '#c68a5c', '#a06a44'], hair: ['#5a3a1e', '#8a5a2b', '#c9a04a', '#2b1d14'], height: 0.72, build: 1.05, ears: 'round', tusks: false, beard: 0.05 },
      subraces: {
        meadow: { name: 'Meadow halflings', desc: 'Farmers of the rolling hills. Bigger harvests, bigger families.', dress: '#8a7a3a', work: { food: 1.1 }, growth: 1.05 },
        river: { name: 'River halflings', desc: 'Boat folk and traders. Fishing, trade and a nose for coin.', dress: '#3a6a8a', work: { fishing: 1.2, food: 0.95 }, learning: { tech: 1.1 } },
        stout: { name: 'Stout halflings', desc: 'Sturdier than their cousins. They can hold a spear line when they must.', dress: '#6a4a2a', might: 1.4, appetite: 1.1, cold: 0.9 },
      },
    },
  },
};

/** One "migrant band" event card per people, generated from the data above. */
export function migrantEvents(peoples: PeoplesConfig): Record<string, import('../config').EventDef> {
  const out: Record<string, import('../config').EventDef> = {};
  for (const [id, p] of Object.entries(peoples.kinds)) {
    out[`migrants_${id}`] = {
      title: `${p.name} at the gate`,
      text: `A band of ${p.name} on the road asks to settle with you. ${p.desc} Strangers take getting used to: a mixed village grumbles at first, but learns from everyone in it.`,
      weight: 0.7,
      trigger: { minDay: peoples.migrantMinDay, minPop: 12, nearTerrain: p.home },
      options: [
        { label: 'Welcome all of them', result: `Five ${p.name} settled in the village.`, effects: { joinPeople: { people: id, count: 5 }, unrest: 2 } },
        { label: 'Take in two families', result: `Two ${p.name} were taken in; the rest moved on.`, effects: { joinPeople: { people: id, count: 2 } } },
        { label: 'Send them on their way', result: `The ${p.name} moved on.`, effects: {}, safe: true },
      ],
    };
  }
  return out;
}
