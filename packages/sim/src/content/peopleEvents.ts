// Events that only happen to villages founded by one people (two or three each).
// Original content: plain fantasy folk customs, nothing borrowed from other games.
import type { EventDef } from '../config';

export const PEOPLE_EVENTS: Record<string, EventDef> = {
  // Humans
  harvest_fair: {
    title: 'The harvest fair',
    text: 'The farmers want a fair after the harvest: a ploughing contest, a pie table and a dance on the green. Traders from the road would come too.',
    weight: 3,
    trigger: { people: ['humans'], seasons: [2], minDay: 20, buildings: ['farm'] },
    options: [
      { label: 'Hold the fair (20 grain)', result: 'A fine fair. Traders left coin behind and everyone is in good spirits.', cost: { grain: 20 }, effects: { unrest: -6, resources: { coin: 15 } } },
      { label: 'No time for fairs this year', result: 'The green stays quiet. Some grumble.', effects: { unrest: 2 }, safe: true },
    ],
  },
  town_charter: {
    title: 'Merchants ask for a charter',
    text: 'A group of merchants offer coin for the right to run the market tolls themselves. They would get rich, but so would the village chest.',
    weight: 2,
    trigger: { people: ['humans'], minDay: 40, minPop: 25, buildings: ['market'], once: true },
    options: [
      { label: 'Sell them the charter', result: 'The merchants paid well. Common folk mutter about the new tolls.', effects: { resources: { coin: 60 }, unrest: 4 } },
      { label: 'Keep the tolls for the village', result: 'The merchants went home disappointed.', effects: {}, safe: true },
    ],
  },
  // Dwarves
  ancestor_carving: {
    title: 'The ancestors want a face',
    text: 'The elders say a village without carved ancestors is a camp, not a hold. They ask for good stone to carve the founders into the rock.',
    weight: 3,
    trigger: { people: ['dwarves'], minDay: 15, minPop: 12 },
    options: [
      { label: 'Give them the stone (30)', result: 'The founders now look down on the square. The village stands taller.', cost: { stone: 30 }, effects: { unrest: -8 } },
      { label: 'Stone is for walls', result: 'The elders shake their heads.', effects: { unrest: 3 }, safe: true },
    ],
  },
  deep_echo: {
    title: 'An echo in the deep',
    text: 'Miners heard knocking from below the lowest shaft, where nobody has dug. The old ones say it is a sealed hall. The young ones want to find out.',
    weight: 2,
    trigger: { people: ['dwarves'], minDay: 25, buildings: ['mine'], notFlags: ['deep_sealed'] },
    options: [
      { label: 'Dig towards it', result: 'The miners dig. Ore comes up on the way down.', effects: { resources: { ore: 20 }, followUp: { event: 'deep_door', inDays: 4 } } },
      { label: 'Seal the shaft', result: 'The shaft is sealed. Some miners are relieved.', effects: { setFlags: { deep_sealed: 120 } }, safe: true },
    ],
  },
  deep_door: {
    title: 'A sealed door',
    text: 'Below the shaft the miners found a stone door covered in old runes. Something behind it is still warm.',
    weight: 1,
    trigger: { people: ['dwarves'], chainOnly: true },
    options: [
      { label: 'Open it', result: 'An old forge-hall full of metal, and something that fled into the hills. The dens grow bolder.', effects: { resources: { metal: 15, essence: 3 }, threat: 3 } },
      { label: 'Leave it sealed', result: 'The door stays shut. The knocking stops.', effects: { setFlags: { deep_sealed: 0 } }, safe: true },
    ],
  },
  // Elves
  long_council: {
    title: 'The long council',
    text: 'The elders have called a council under the trees. It may take many days. The young are impatient; the old say nothing good was ever decided quickly.',
    weight: 3,
    trigger: { people: ['elves'], minDay: 15, minPop: 10 },
    options: [
      { label: 'Let the council talk', result: 'Days of talk, and much old knowledge written down.', effects: { resources: { lore: 15 }, unrest: -3 } },
      { label: 'Cut it short', result: 'The council ends early. The elders are offended.', effects: { unrest: 3 }, safe: true },
    ],
  },
  white_stag: {
    title: 'A white stag',
    text: 'A white stag has been seen at the forest edge. Hunters want its hide; the mystics say it is a messenger of the wood.',
    weight: 2,
    trigger: { people: ['elves'], minDay: 20, seasons: [0, 1, 2] },
    options: [
      { label: 'Hunt it', result: 'The hide is beautiful. Many in the village will not look at the hunters.', effects: { resources: { hide: 10, bone: 4 }, unrest: 5 } },
      { label: 'Let it walk free', result: 'The stag walked through the village and left. The shrine feels full.', effects: { resources: { mana: 20 }, unrest: -3 }, safe: true },
    ],
  },
  // Orcs
  drum_challenge: {
    title: 'Challenge for the war drum',
    text: 'A young warrior wants to beat the war drum and lead the hunt. By old custom he must first beat the one who holds it.',
    weight: 3,
    trigger: { people: ['orcs'], minDay: 12, minPop: 10 },
    options: [
      { label: 'Let them fight', result: 'A loud fight, a bloody nose and a new drum-holder. The clan is pleased.', effects: { unrest: -7, sicken: 1 } },
      { label: 'Forbid it', result: 'The warrior sulks. So do his friends.', effects: { unrest: 4 }, safe: true },
    ],
  },
  great_hunt: {
    title: 'The great hunt',
    text: 'The clan wants a great hunt before winter. It is dangerous, but the meat, hides and stories would last all season.',
    weight: 2,
    trigger: { people: ['orcs'], seasons: [2], minDay: 20 },
    options: [
      { label: 'Go on the hunt', result: 'The hunters came back loaded with hides, bones and berries. One was gored.', effects: { resources: { hide: 12, bone: 10, berries: 30 }, unrest: -4, sicken: 1 } },
      { label: 'Stay home', result: 'No hunt this year.', effects: { unrest: 2 }, safe: true },
    ],
  },
  // Halflings
  extra_meal: {
    title: 'A quarrel about mealtimes',
    text: 'Half the village says there should be a meal between breakfast and lunch. The other half says that meal already exists and should be bigger.',
    weight: 3,
    trigger: { people: ['halflings'], minDay: 10, minPop: 10 },
    options: [
      { label: 'Add the extra meal (20 bread)', result: 'Everyone agrees this was the right answer.', cost: { bread: 20 }, effects: { unrest: -8 } },
      { label: 'Keep mealtimes as they are', result: 'The quarrel goes on in every kitchen.', effects: { unrest: 2 }, safe: true },
    ],
  },
  uncle_returns: {
    title: 'An old uncle comes home',
    text: 'An uncle everyone thought lost on the road has come home, older, thinner and carrying a bag of foreign coin and tall stories.',
    weight: 2,
    trigger: { people: ['halflings'], minDay: 30, once: true },
    options: [
      { label: 'Throw him a homecoming (15 grain)', result: 'A feast for the uncle. He gives the village half his coin and stays.', cost: { grain: 15 }, effects: { resources: { coin: 30 }, villagers: 1, unrest: -3 } },
      { label: 'A quiet welcome', result: 'The uncle settles in and pays his share.', effects: { resources: { coin: 12 }, villagers: 1 }, safe: true },
    ],
  },
};

/** Events by the faith of the land the village stands on (set from the world map). */
export const FAITH_EVENTS: Record<string, EventDef> = {
  dawn_procession: {
    title: 'The dawn procession',
    text: 'The priests of the Radiant Choir want to lead the whole village out at sunrise on the first days of spring, singing, with fresh bread for the poor.',
    weight: 3,
    trigger: { faiths: ['radiance'], seasons: [0], minDay: 20 },
    options: [
      { label: 'Give the bread (15)', result: 'A fine procession. People walk back to work humming.', cost: { bread: 15 }, effects: { unrest: -6 } },
      { label: 'Sing, but keep the bread', result: 'The singing is thinner without breakfast.', effects: { unrest: -1 }, safe: true },
    ],
  },
  ancestor_day: {
    title: 'The day of the ancestors',
    text: 'In the Ancestor Halls the dead are fed once a year: a feast where the old stories are told again and written down.',
    weight: 3,
    trigger: { faiths: ['ancestors'], seasons: [2, 3], minDay: 20 },
    options: [
      { label: 'Hold the feast (20 grain)', result: 'The old stories are told and written down. The village feels its roots.', cost: { grain: 20 }, effects: { unrest: -5, resources: { lore: 8 } } },
      { label: 'A quiet remembrance', result: 'Candles in the windows, nothing more.', effects: {}, safe: true },
    ],
  },
  grove_asks: {
    title: 'The grove asks for a tree',
    text: 'The keepers of the Green Covenant say the forest spirits are uneasy: for every hundred trees cut, one must be planted and tended.',
    weight: 3,
    trigger: { faiths: ['verdance'], minDay: 15, buildings: ['woodcutter'] },
    options: [
      { label: 'Plant and tend a sapling (10 wood)', result: 'A sapling is planted with songs. The forest seems to breathe easier.', cost: { wood: 10 }, effects: { resources: { mana: 15 }, unrest: -3 } },
      { label: 'Cut harder instead', result: 'The woodcutters bring in a pile of timber. The keepers are furious.', effects: { resources: { wood: 30 }, unrest: 5 } },
      { label: 'Promise to think about it', result: 'The keepers wait.', effects: {}, safe: true },
    ],
  },
  storm_drums: {
    title: 'The storm drums',
    text: 'The shamans of the Spirit Drums want to drum through the night to warn the beasts of the hills away from the village.',
    weight: 3,
    trigger: { faiths: ['spirits'], minDay: 15 },
    options: [
      { label: 'Let them drum all night', result: 'Nobody slept, but the dens have gone quiet.', effects: { threat: -2, unrest: -3 } },
      { label: 'Not tonight', result: 'The shamans grumble and pack their drums.', effects: { unrest: 1 }, safe: true },
    ],
  },
  lantern_lecture: {
    title: 'A lantern lecture',
    text: 'A travelling lecturer of the Lantern Society offers to teach for a week: measuring, mapping, and why things fall down.',
    weight: 3,
    trigger: { faiths: ['reason'], minDay: 15 },
    options: [
      { label: 'Pay for the week (20 coin)', result: 'A week of lectures, and the scholars took notes.', cost: { coin: 20 }, effects: { resources: { lore: 20 } } },
      { label: 'No, thank you', result: 'The lecturer moves on to the next town.', effects: {}, safe: true },
    ],
  },
  graveyard_whispers: {
    title: 'Whispers in the graveyard',
    text: 'Hooded followers of the Hollow Crown meet at night in the old graveyard. They offer the shrine a share of what they gather there, if they are left alone.',
    weight: 3,
    trigger: { faiths: ['hollow'], minDay: 15 },
    options: [
      { label: 'Leave them be', result: 'The shrine hums with dark power. People cross the street to avoid the graveyard.', effects: { resources: { mana: 25 }, unrest: 5 } },
      { label: 'Drive them out', result: 'The hooded ones are gone, for now.', effects: { unrest: -2 }, safe: true },
    ],
  },
};

/** Events that only come in later ages of the world (the age is set from the world map). */
export const AGE_EVENTS: Record<string, EventDef> = {
  printing_press: {
    title: 'A printing press for sale',
    text: 'A pedlar has a heavy wooden press and boxes of metal letters. With it, the school could copy books in days instead of years.',
    weight: 3,
    trigger: { minAge: 2, minDay: 20, buildings: ['school'], once: true },
    options: [
      { label: 'Buy it (60 coin)', result: 'The press clatters in the school. Books, pamphlets, and a great deal of argument.', cost: { coin: 60 }, effects: { resources: { lore: 40 }, unrest: 2 } },
      { label: 'Books are fine as they are', result: 'The pedlar sells it in the next town.', effects: {}, safe: true },
    ],
  },
  powder_drill: {
    title: 'A drill-master with a musket',
    text: 'An old soldier of the realm\'s wars offers to teach your guards the new drill: load, aim, fire, in ranks.',
    weight: 3,
    trigger: { minAge: 2, minDay: 15, minPop: 20 },
    options: [
      { label: 'Hire him for a season (30 coin)', result: 'The guards drill every morning. The dens hear the volleys.', cost: { coin: 30 }, effects: { threat: -3, unrest: -2 } },
      { label: 'Spears were good enough for our parents', result: 'The drill-master shrugs and moves on.', effects: {}, safe: true },
    ],
  },
  clockmaker: {
    title: 'The clockmaker\'s offer',
    text: 'A clockmaker will build a clock for the hall tower. Everyone would start and stop work at the same hour. Some think that is a fine idea.',
    weight: 2,
    trigger: { minAge: 3, minDay: 20, once: true },
    options: [
      { label: 'Build the clock (20 metal, 40 coin)', result: 'The bell rings the hours. Workshops run to time (+10% for good); the old folk grumble about it.', cost: { metal: 20, coin: 40 }, effects: { setFlags: { hall_clock: 0 }, unrest: 3 } },
      { label: 'The sun is our clock', result: 'The clockmaker packs up his gears.', effects: {}, safe: true },
    ],
  },
  iron_road: {
    title: 'Surveyors for the iron road',
    text: 'Surveyors with brass instruments are marking a line for an iron road. It could pass right by the village, or around it.',
    weight: 3,
    trigger: { minAge: 4, minDay: 20, once: true },
    options: [
      { label: 'Welcome it (40 stone, 20 planks)', result: 'The line will run past the village. Traders come already, and so does the soot.', cost: { stone: 40, planks: 20 }, effects: { resources: { coin: 120 }, unrest: 4 } },
      { label: 'Keep it away from our fields', result: 'The road will go around. The village stays quiet.', effects: { unrest: -2 }, safe: true },
    ],
  },
  factory_offer: {
    title: 'A mill-owner from the city',
    text: 'A mill-owner wants to build a steam workshop by your river. Wages would be good. The work would be long and loud.',
    weight: 2,
    trigger: { minAge: 5, minDay: 20, minPop: 30 },
    options: [
      { label: 'Let him build', result: 'The workshop smokes day and night. Coin comes in; so do complaints.', effects: { resources: { coin: 80, tools: 10 }, unrest: 6 } },
      { label: 'Not on our river', result: 'He finds another river.', effects: {}, safe: true },
    ],
  },
};
