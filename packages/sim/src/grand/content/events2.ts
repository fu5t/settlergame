// More grand campaign events: longer chains with gambles, and flavour for each
// people. Same format as events.ts (merged into EVENTS there).
import type { GEventDef } from './events';

const E = (d: GEventDef): GEventDef => d;

export const EVENTS_2: Record<string, GEventDef> = {
  // ---- Chain: the stranger's map (village leader) ----
  map_1: E({
    title: 'The stranger\'s map',
    text: 'A feverish traveller dies in your hall at {village}. Among his things is a map, marked with a tower in the wild lands and the word "gold".',
    who: 'leader',
    meanDays: 1600,
    when: { once: true },
    options: [
      { label: 'Send out an expedition', result: 'Six of your boldest set off with ropes, torches and the map.', cost: { charGold: 15 }, effects: { followUp: { event: 'map_treasure', days: 40, or: { event: 'map_lair', chance: 0.4 } } }, ai: 1 },
      { label: 'Sell the map in the market', result: 'A merchant pays well for a dead man\'s dream.', effects: { char: { gold: 12 } }, safe: true, ai: 1 },
      { label: 'Burn it', result: 'Some doors are best left closed.', effects: { char: { prestige: 1 } }, ai: 1 },
    ],
  }),
  map_treasure: E({
    title: 'The tower in the wilds',
    text: 'Your expedition returns, sunburnt and grinning. The tower was real, and so was the old lord\'s hoard beneath it.',
    who: 'leader',
    meanDays: 0,
    when: { chainOnly: true },
    options: [
      { label: 'Share it with the village', result: 'Everyone gets a coin; songs are sung about you.', effects: { char: { gold: 30, prestige: 12 } }, ai: 1 },
      { label: 'Send the best piece to the crown', result: 'A jewelled cup for the {ruler}, who will remember it.', effects: { char: { gold: 20, favour: 12 } }, ai: 1 },
    ],
  }),
  map_lair: E({
    title: 'Something lived in the tower',
    text: 'Only four of your six come back, white-faced. Something followed them out of the ruins, and it is still out there.',
    who: 'leader',
    meanDays: 0,
    when: { chainOnly: true },
    options: [
      { label: 'Warn the crown', result: 'The {ruler} sends word to raise the levies if it comes.', effects: { char: { favour: 4 }, lair: { spawn: 'undead' } }, ai: 1 },
      { label: 'Keep quiet and bar the doors', result: 'You tell no one. The nights grow loud.', effects: { char: { prestige: -4 }, lair: { spawn: 'undead' } }, ai: 1 },
    ],
  }),

  // ---- Chain: the tinkerer's engine (realm) ----
  engine_1: E({
    title: 'The tinkerer\'s engine',
    text: 'In {province} a tinkerer has built a contraption of wheels and boilers that, she swears, will pump the mines dry and grind grain without oxen.',
    meanDays: 3000,
    when: { levels: { tech: 2 }, once: true },
    options: [
      { label: 'Fund her work', result: 'The workshop fills with smoke and argument.', cost: { gold: 60 }, effects: { followUp: { event: 'engine_works', days: 240, or: { event: 'engine_bursts', chance: 0.35 } } }, ai: 2 },
      { label: 'Let the guilds judge it', result: 'The guild masters take the plans "for study".', effects: { estate: { guilds: { loyalty: 8, influence: 4 } }, research: { tech: 20 } }, ai: 1 },
      { label: 'Witchcraft by another name', result: 'The engine is broken up for scrap.', effects: { policy: { tradition: -3 }, estate: { clergy: { loyalty: 5 } } }, safe: true, ai: 1 },
    ],
  }),
  engine_works: E({
    title: 'The engine runs',
    text: 'Crowds gather in {province} to watch the engine thump and hiss. The mine is dry; the mill grinds day and night.',
    meanDays: 0,
    when: { chainOnly: true },
    options: [
      { label: 'Build more of them', result: 'Workshops spring up along the river.', effects: { dev: { prod: 2 }, research: { tech: 60 }, policy: { arcana: -4, tradition: 3 } }, ai: 2 },
      { label: 'Keep it a royal secret', result: 'One engine, one royal mine, a great deal of silver.', effects: { gold: 120, research: { tech: 25 } }, ai: 1 },
    ],
  }),
  engine_bursts: E({
    title: 'The boiler bursts',
    text: 'A roar, a cloud of steam, and half the workshop in {province} is gone. The tinkerer survived; her neighbours are less forgiving.',
    meanDays: 0,
    when: { chainOnly: true },
    options: [
      { label: 'Pay for the damage', result: 'The crown rebuilds what the engine broke.', cost: { gold: 40 }, effects: { research: { tech: 25 } }, ai: 2 },
      { label: 'Exile the tinkerer', result: 'She leaves for a kinder realm, taking her plans with her.', effects: { unrest: 2, devastation: 10 }, safe: true, ai: 1 },
    ],
  }),

  // ---- Chain: the pretender ----
  pretender_1: E({
    title: 'A lost heir?',
    text: 'A young man in {province} claims to be the true heir, smuggled away as a child. Some believe him; more want to.',
    meanDays: 4000,
    when: { maxStability: 1 },
    options: [
      { label: 'Arrest him quietly', result: 'He vanishes into a cell. Whispers follow.', cost: { authority: 20 }, effects: { unrest: 1, legitimacy: -3 }, ai: 2 },
      { label: 'Laugh it off', result: 'Let him rant in the market.', effects: { followUp: { event: 'pretender_rises', days: 300, or: { event: 'pretender_fades', chance: 0.5 } } }, safe: true, ai: 1 },
      { label: 'Invite him to court', result: 'Before the whole court you question him, and his story falls apart.', cost: { gold: 20 }, effects: { prestige: 4, legitimacy: 5 }, ai: 1, needs: { statecraft: 2 } },
    ],
  }),
  pretender_rises: E({
    title: 'The pretender\'s banner',
    text: 'The so-called heir has a banner now, and three hundred men under it. {province} is in uproar.',
    meanDays: 0,
    when: { chainOnly: true },
    options: [
      { label: 'Crush them', result: 'The rising is broken in a day of hard fighting.', effects: { manpower: -1500, stability: 1, prestige: 3 }, ai: 2 },
      { label: 'Buy off his captains', result: 'Gold does what swords would have done.', cost: { gold: 70 }, effects: { unrest: -2 }, ai: 1 },
      { label: 'Let the nobles handle it', result: 'They do, and they will want paying for it.', effects: { estate: { nobles: { influence: 8 } }, unrest: 2 }, safe: true, ai: 1 },
    ],
  }),
  pretender_fades: E({
    title: 'The pretender gives up',
    text: 'The would-be heir has left {province} for a tavern somewhere else. People have new gossip.',
    meanDays: 0,
    when: { chainOnly: true },
    options: [{ label: 'Good riddance', result: 'Nobody remembers his name.', effects: { stability: 1 }, safe: true, ai: 1 }],
  }),

  // ---- Chain: the caravan from beyond the map ----
  caravan_1: E({
    title: 'A caravan from beyond the map',
    text: 'Strange merchants reach {province} with silks, spices and a language nobody speaks. They want a partner for a longer journey.',
    meanDays: 3500,
    when: { minStability: 0 },
    options: [
      { label: 'Invest in the return journey', result: 'Your factors join the caravan with a chest of silver.', cost: { gold: 50 }, effects: { followUp: { event: 'caravan_back', days: 540, or: { event: 'caravan_lost', chance: 0.3 } } }, ai: 2 },
      { label: 'Buy their wares and wave them off', result: 'The court dresses in silk for a season.', cost: { gold: 20 }, effects: { prestige: 4, estate: { burghers: { loyalty: 4 } } }, safe: true, ai: 1 },
    ],
  }),
  caravan_back: E({
    title: 'The caravan returns',
    text: 'Eighteen months later the caravan rolls back into {province}, heavier than it left, with tales of cities made of glass.',
    meanDays: 0,
    when: { chainOnly: true },
    options: [
      { label: 'Count the profit', result: 'The investment paid three times over.', effects: { gold: 150, estate: { burghers: { loyalty: 6, influence: 4 } } }, ai: 2 },
      { label: 'Ask the scholars to write it down', result: 'The travellers\' tales fill a library shelf.', effects: { gold: 60, research: { statecraft: 40, tech: 20 } }, ai: 1 },
    ],
  }),
  caravan_lost: E({
    title: 'The caravan is lost',
    text: 'One rider comes back, alone. Sandstorm, raiders or worse: the silver is gone.',
    meanDays: 0,
    when: { chainOnly: true },
    options: [{ label: 'Such is trade', result: 'The burghers grumble about royal ventures.', effects: { estate: { burghers: { loyalty: -4 } } }, safe: true, ai: 1 }],
  }),

  // ---- Village leader: bandits in the woods ----
  bandits_1: E({
    title: 'Outlaws in the woods',
    text: 'Travellers to {village} are being robbed in the woods. The outlaws are runaway serfs, hungry more than cruel.',
    who: 'leader',
    meanDays: 1300,
    when: {},
    options: [
      { label: 'Hunt them down', result: 'Your men catch two; the rest scatter. The roads are safe again.', effects: { char: { prestige: 5, favour: 3 } }, ai: 1 },
      { label: 'Offer them work', result: 'A dozen sullen men come in from the woods to dig your fields.', effects: { char: { prestige: 2 }, followUp: { event: 'bandits_loyal', days: 200, or: { event: 'bandits_betray', chance: 0.3 } } }, ai: 1 },
      { label: 'Pay them to leave', result: 'They take the silver and move to the next valley.', cost: { charGold: 10 }, effects: {}, safe: true, ai: 1 },
    ],
  }),
  bandits_loyal: E({
    title: 'Hard workers',
    text: 'The former outlaws have become the most loyal hands in {village}. Their leader asks to swear himself to you.',
    who: 'leader',
    meanDays: 0,
    when: { chainOnly: true },
    options: [
      { label: 'Take his oath', result: 'You have a sworn man who knows every path in the woods.', effects: { char: { prestige: 8 } }, ai: 1 },
      { label: 'Send him to the crown\'s army', result: 'The sergeant is pleased with your recruit.', effects: { char: { favour: 6 } }, ai: 1 },
    ],
  }),
  bandits_betray: E({
    title: 'Old habits',
    text: 'One morning the former outlaws are gone, and so is the village strongbox.',
    who: 'leader',
    meanDays: 0,
    when: { chainOnly: true },
    options: [{ label: 'Curse your kindness', result: 'Lesson learned, at a price.', effects: { char: { gold: -15, prestige: -3 } }, safe: true, ai: 1 }],
  }),

  // ---- Village leader: a slanderous neighbour ----
  slander: E({
    title: 'Poison in the crown\'s ear',
    text: 'The leader of a neighbouring village has been telling the {ruler}\'s steward that {village} hides its harvest from the tax.',
    who: 'leader',
    meanDays: 1500,
    when: { minRank: 'reeve' },
    options: [
      { label: 'Open your books to the steward', result: 'Every sack is counted. The steward apologises.', effects: { char: { favour: 6 } }, safe: true, ai: 1 },
      { label: 'Challenge him at the moot', result: 'Before everyone, you make him eat his words.', effects: { char: { prestige: 8, favour: -2 } }, ai: 1 },
      { label: 'Spread a better rumour about him', result: 'Two can play. The steward now distrusts you both.', effects: { char: { prestige: 3, favour: -4 } }, ai: 1 },
    ],
  }),
  village_wedding: E({
    title: 'A wedding in {village}',
    text: 'Your eldest is to marry into a good family from down the valley. The whole village expects a feast.',
    who: 'leader',
    meanDays: 2000,
    when: {},
    options: [
      { label: 'A feast to remember', result: 'Three days of music, roast meat and dancing.', cost: { charGold: 20 }, effects: { char: { prestige: 12 } }, ai: 1 },
      { label: 'A modest table', result: 'Bread, ale and a good speech.', effects: { char: { prestige: 3 } }, safe: true, ai: 1 },
      { label: 'Invite the crown\'s steward', result: 'The steward drinks your wine and praises your house to the {ruler}.', cost: { charGold: 12 }, effects: { char: { favour: 8, prestige: 4 } }, ai: 1 },
    ],
  }),

  // ---- Omens ----
  comet: E({
    title: 'A star with a tail',
    text: 'For nine nights a comet hangs over {nation}. Everyone has an opinion on what it means.',
    meanDays: 5000,
    when: {},
    options: [
      { label: 'The priests read it as a blessing', result: 'Temples fill. The people take heart.', effects: { stability: 1, estate: { clergy: { loyalty: 5, influence: 3 } } }, ai: 1 },
      { label: 'The scholars measure it', result: 'Its path is charted; the calendar is corrected.', effects: { research: { statecraft: 30, tech: 15 }, policy: { tradition: 2 } }, ai: 1 },
      { label: 'The mages drink its light', result: 'Strange power falls from the sky, for those who know how to catch it.', effects: { research: { storm: 30, faith: 15 }, policy: { arcana: 3 }, estate: { mages: { loyalty: 6 } } }, ai: 1 },
    ],
  }),
  flood: E({
    title: 'The river breaks its banks',
    text: 'Weeks of rain, and now {province} is a lake with rooftops in it.',
    meanDays: 3000,
    when: { terrain: ['plains', 'farmland', 'marsh'] },
    options: [
      { label: 'Send grain and boats', result: 'The crown\'s help is remembered.', cost: { gold: 35 }, effects: { devastation: 5 }, ai: 2 },
      { label: 'Build dykes this time', result: 'It is expensive, but the next flood will find a wall.', cost: { gold: 70 }, effects: { dev: { prod: 1 } }, ai: 1 },
      { label: 'The waters will go down', result: 'They do, eventually. Many farms do not come back.', effects: { devastation: 20, unrest: 2 }, safe: true, ai: 1 },
    ],
  }),

  // ---- Flavour for each people ----
  dwarf_deep_hall: E({
    title: 'A hall beneath the hall',
    text: 'Miners under {province} have broken into a sealed hall, carved by dwarves so long ago that no clan claims it.',
    meanDays: 3500,
    when: { races: ['dwarves'], terrain: ['mountains', 'hills'] },
    options: [
      { label: 'Claim it for the crown', result: 'Forges are relit in the old halls.', effects: { dev: { prod: 1, man: 1 }, prestige: 3 }, ai: 2 },
      { label: 'Honour the ancestors and reseal it', result: 'The clans approve. The dead keep their peace.', effects: { stability: 1, estate: { clans: { loyalty: 6 } }, policy: { tradition: -2 } }, ai: 1 },
      { label: 'Let the runesmiths study it', result: 'The old runes speak of fire under stone.', effects: { research: { earth: 40, artifice: 20 } }, ai: 1 },
    ],
  }),
  elf_long_moot: E({
    title: 'The long moot',
    text: 'The elders of {nation} meet under the old trees for a moot that will last a season. Every decision of the last century is up for review.',
    meanDays: 4000,
    when: { races: ['elves'] },
    options: [
      { label: 'Sit through it all', result: 'Months of debate; at the end, agreement.', effects: { stability: 1, legitimacy: 5, authority: -20 }, ai: 1 },
      { label: 'Steer it toward the new', result: 'The young speak, and for once the old listen.', effects: { policy: { tradition: 4 }, research: { statecraft: 25 } }, ai: 1 },
      { label: 'Cut it short', result: 'The elders are offended, but the realm gets on with things.', effects: { authority: 20, estate: { clergy: { loyalty: -5 } } }, safe: true, ai: 1 },
    ],
  }),
  orc_great_hunt: E({
    title: 'The great hunt',
    text: 'The war-bands of {nation} gather for the great hunt. Whoever brings down the biggest beast will be talked about for a generation.',
    meanDays: 2500,
    when: { races: ['orcs'] },
    options: [
      { label: 'Lead the hunt yourself', result: 'The ruler brings home a monstrous head. Nobody doubts their strength.', effects: { prestige: 6, legitimacy: 5, lair: { threat: -3 } }, ai: 2 },
      { label: 'Turn it into a raid', result: 'Why hunt beasts when the neighbours have cattle?', effects: { gold: 30, manpower: 500, policy: { martial: 3 } }, ai: 1 },
      { label: 'Let the clans hunt alone', result: 'The clans boast; the crown stays home.', effects: { estate: { clans: { loyalty: 6, influence: 4 } } }, safe: true, ai: 1 },
    ],
  }),
  halfling_harvest: E({
    title: 'The great pie contest',
    text: 'Every village in {nation} has entered the harvest pie contest, and the judging has become a matter of state.',
    meanDays: 2000,
    when: { races: ['halflings'] },
    options: [
      { label: 'Judge it yourself', result: 'You eat forty pies and pick a winner. Half the realm loves you.', effects: { stability: 1, prestige: 2 }, ai: 1 },
      { label: 'Tax the pies', result: 'Unwise. Very unwise.', effects: { gold: 25, unrest: 3 }, ai: 0 },
      { label: 'Make it a fair', result: 'Merchants come from all over for the pies.', effects: { gold: 15, estate: { burghers: { loyalty: 5 } }, policy: { martial: -2 } }, safe: true, ai: 2 },
    ],
  }),
  human_tourney: E({
    title: 'A grand tourney',
    text: 'Knights from every corner of {nation} ask the crown to hold a tourney in {province}.',
    meanDays: 2500,
    when: { races: ['humans'] },
    options: [
      { label: 'Hold it in style', result: 'Lances splinter, banners fly, the nobles are in heaven.', cost: { gold: 40 }, effects: { prestige: 6, estate: { nobles: { loyalty: 8 } } }, ai: 2 },
      { label: 'Make it a contest of archers', result: 'Commoners win prizes; the knights sulk.', cost: { gold: 20 }, effects: { manpower: 800, estate: { nobles: { loyalty: -3 } } }, ai: 1 },
      { label: 'No money for games', result: 'The knights go home grumbling.', effects: { estate: { nobles: { loyalty: -4 } } }, safe: true, ai: 1 },
    ],
  }),

  // ---- Rebels at your door (fired when a rising starts in your province) ----
  revolt_home: E({
    title: 'Rising in {province}',
    text: 'Angry crowds with pitchforks and old swords have taken the roads around {village}. They ask you to join them against the {ruler}.',
    who: 'leader',
    meanDays: 0,
    when: { chainOnly: true },
    options: [
      { label: 'Stand with the crown', result: 'You bar the gates and send word to the capital. The rebels will remember.', effects: { char: { favour: 10, prestige: -2 } }, ai: 1 },
      { label: 'Keep your head down', result: 'You feed whoever comes to the door and take no side.', effects: {}, safe: true, ai: 1 },
      { label: 'Lead the rising', result: 'Your banner flies at the head of theirs. If the crown cannot crush you within a year and a half, you win: separatists make you ruler of a free realm, peasants make you a hero. If it does, you pay.', effects: { char: { favour: -20, prestige: 12 }, unrest: 2, joinRevolt: true }, ai: 0 },
    ],
  }),

  // ---- Magic gone wrong ----
  tower_mishap: E({
    title: 'Lights over the mage tower',
    text: 'Something went wrong in the mages\' tower in {province}. The sky is green, the cows give sour milk and the apprentices are missing.',
    meanDays: 3000,
    when: { minPolicy: { arcana: 10 } },
    options: [
      { label: 'Fine the circle', result: 'The mages pay up, and pay attention.', effects: { gold: 30, estate: { mages: { loyalty: -6 } } }, ai: 1 },
      { label: 'Fund a proper ward', result: 'Next time, the green stays inside.', cost: { gold: 40 }, effects: { estate: { mages: { loyalty: 6 } }, research: { artifice: 20 } }, ai: 2 },
      { label: 'Blame the apprentices', result: 'They turn up a week later, slightly see-through.', effects: { unrest: 2 }, safe: true, ai: 1 },
    ],
  }),
};
