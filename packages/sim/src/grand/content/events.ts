// Grand campaign events: cards with choices, as data. Some happen to a realm
// (its ruler chooses), some to you as a village leader. Chains continue with
// follow-up events days or years later. Text may use {province}, {nation},
// {ruler}, {leader}, {village}, {people} and {faith}.
import type { GTerrain } from '@game/shared';
import { EVENTS_2 } from './events2';
import { KING_EVENTS } from './kingEvents';

export interface GEventEffect {
  gold?: number;
  manpower?: number;
  stability?: number;
  prestige?: number;
  legitimacy?: number;
  authority?: number;
  /** Knowledge points to a field. */
  research?: Record<string, number>;
  /** Estate loyalty and influence changes. */
  estate?: Record<string, { loyalty?: number; influence?: number }>;
  /** Province effects (the event's province). */
  unrest?: number;
  devastation?: number;
  dev?: { tax?: number; prod?: number; man?: number };
  /** Flags on the realm with days they last (0 = for good). */
  flags?: Record<string, number>;
  /** Another event after some days. */
  followUp?: { event: string; days: number; or?: { event: string; chance: number } };
  /** The province takes the realm's faith, or the realm takes the province's. */
  convert?: 'province' | 'nation';
  /** Government value shifts. */
  policy?: Record<string, number>;
  /** The village leader's own gold, renown and standing with the crown. */
  char?: { gold?: number; prestige?: number; favour?: number; /** Fit soldiers of the village (negative = sent off). */ men?: number; /** Village food, 0..100. */ food?: number };
  /** Break with the king: the village becomes its own realm on the enemy side of the realm's war. */
  defect?: boolean;
  /** Monsters: a lair wakes in wild land next to the province, or the nearest lair weakens. */
  lair?: { spawn?: string; threat?: number };
  /** The village leader takes the lead of the rising in the province. */
  joinRevolt?: boolean;
}

export interface GEventOption {
  label: string;
  result: string;
  cost?: { gold?: number; authority?: number; manpower?: number; charGold?: number; /** Village soldiers given up. */ charMen?: number };
  effects: GEventEffect;
  safe?: boolean;
  /** The computer's preference (higher = more likely to pick it). */
  ai?: number;
  /** Only offered when the realm knows this much (field: level). */
  needs?: Record<string, number>;
}

export interface GEventDef {
  title: string;
  text: string;
  /** Who it happens to: a realm (its ruler chooses) or a player's village leader. */
  who?: 'nation' | 'leader';
  /** Mean days between occurrences for a realm or leader that qualifies (rolled monthly). */
  meanDays: number;
  /** Conditions. */
  when: {
    races?: string[];
    religions?: string[];
    governments?: string[];
    minStability?: number;
    maxStability?: number;
    atWar?: boolean;
    flags?: string[];
    notFlags?: string[];
    /** Needs a province with this magic school at affinity >= 2. */
    magic?: string;
    building?: string;
    terrain?: GTerrain[];
    /** A place of power in the realm. */
    site?: boolean;
    /** A province of another faith in the realm. */
    otherFaith?: boolean;
    levels?: Record<string, number>;
    minPolicy?: Record<string, number>;
    maxPolicy?: Record<string, number>;
    chainOnly?: boolean;
    once?: boolean;
    /** Needs an estate with influence at least 50 and loyalty under 40. */
    estateAngry?: string;
    /** Village leader events: lowest and highest rank, a lair near the village, factions in the realm. */
    minRank?: string;
    maxRank?: string;
    lairNear?: boolean;
    /** Village leader events: the leader serves a king (is not the ruler), and how the king stands with them. */
    underKing?: boolean;
    minFavour?: number;
    maxFavour?: number;
    /** The realm started its war without a just cause. */
    unjustWar?: boolean;
    /** The leader's province is held by an enemy. */
    occupied?: boolean;
  };
  options: GEventOption[];
}

const E = (d: GEventDef): GEventDef => d;

export const EVENTS: Record<string, GEventDef> = {
  // ---- Everyday life of a realm ----
  good_harvest: E({
    title: 'A golden year',
    text: 'The granaries of {province} are full to the rafters. The farmers ask what the crown will do with the surplus.',
    meanDays: 1800,
    when: { minStability: 0 },
    options: [
      { label: 'Sell it abroad', result: 'Gold flows in from the grain merchants.', effects: { gold: 40 }, ai: 2 },
      { label: 'Feed the poor', result: 'The people bless your name.', effects: { stability: 1, estate: { clergy: { loyalty: 5 } } }, ai: 1 },
      { label: 'Store it for war', result: 'The army will not go hungry.', effects: { manpower: 1500 }, ai: 1 },
    ],
  }),
  plague: E({
    title: 'The coughing sickness',
    text: 'A sickness spreads through {province}. Healers and priests both claim they can stop it.',
    meanDays: 2400,
    when: {},
    options: [
      { label: 'Pay the healers', result: 'Herbs and quarantine slow the sickness.', cost: { gold: 30 }, effects: { unrest: 1 }, ai: 2 },
      { label: 'Trust the priests', result: 'Prayers are said. Many die anyway, but the faithful are comforted.', effects: { dev: { man: -1 }, estate: { clergy: { loyalty: 8, influence: 3 } } }, ai: 1 },
      { label: 'Close the roads', result: 'The sickness is contained, but trade suffers.', effects: { dev: { prod: -1 }, unrest: 3 }, safe: true, ai: 1 },
    ],
  }),
  bandits: E({
    title: 'Bandits on the high road',
    text: 'Outlaws have taken to robbing merchants on the roads of {province}.',
    meanDays: 1500,
    when: {},
    options: [
      { label: 'Hang them all', result: 'The roads are safe again, and everyone knows the crown\'s justice.', cost: { manpower: 300 }, effects: { unrest: -2, policy: { authority: 2 } }, ai: 2 },
      { label: 'Offer them a pardon to serve', result: 'Hard men join the levies.', effects: { manpower: 600, unrest: 2 }, ai: 1 },
      { label: 'Leave it to the local lord', result: 'The lord deals with it, his way.', effects: { estate: { nobles: { influence: 4 } } }, safe: true, ai: 1 },
    ],
  }),
  guild_strike: E({
    title: 'The guilds lay down their tools',
    text: 'The craft guilds of {province} refuse to work until their old rights are confirmed.',
    meanDays: 2000,
    when: { maxPolicy: { centralisation: 40 } },
    options: [
      { label: 'Confirm their rights', result: 'Work resumes. The guilds grow bolder.', effects: { estate: { burghers: { loyalty: 10, influence: 5 }, guilds: { loyalty: 10, influence: 5 } }, policy: { centralisation: -3 } }, ai: 2 },
      { label: 'Break the strike', result: 'Soldiers clear the workshops. Production suffers for a while.', effects: { estate: { burghers: { loyalty: -12 }, guilds: { loyalty: -12 } }, unrest: 4, policy: { authority: 3 } }, ai: 1 },
    ],
  }),
  noble_feud: E({
    title: 'Blood between two houses',
    text: 'Two noble families of {nation} have come to blows over a stolen bride. Both demand the {ruler} take their side.',
    meanDays: 2200,
    when: {},
    options: [
      { label: 'Judge between them', result: 'Your judgement is accepted, grudgingly.', cost: { authority: 20 }, effects: { legitimacy: 5, policy: { authority: 2 } }, ai: 2 },
      { label: 'Let them fight it out', result: 'A few manors burn. The nobles respect strength.', effects: { devastation: 10, estate: { nobles: { influence: 5 } } }, safe: true, ai: 1 },
      { label: 'Call the council to settle it', result: 'The council talks for a month and finds a compromise.', effects: { policy: { authority: -3 }, stability: 1 }, ai: 1 },
    ],
  }),
  scholar_arrives: E({
    title: 'A wandering scholar',
    text: 'A learned traveller with a cart of books asks leave to settle in {province}.',
    meanDays: 1800,
    when: {},
    options: [
      { label: 'Give them a tower', result: 'New ideas spread from the tower.', cost: { gold: 20 }, effects: { research: { tech: 150, statecraft: 100 }, policy: { tradition: 2 } }, ai: 2 },
      { label: 'Have the priests examine the books', result: 'Half the books are burned. The clergy approve.', effects: { estate: { clergy: { loyalty: 6 } }, research: { faith: 80 }, policy: { tradition: -2 } }, ai: 1 },
    ],
  }),
  veterans: E({
    title: 'The veterans come home',
    text: 'Soldiers back from the war crowd the taverns of {province}, scarred and restless.',
    meanDays: 1200,
    when: { flags: ['recent_war'] },
    options: [
      { label: 'Grant them land', result: 'Old soldiers become farmers and remember their king.', cost: { gold: 25 }, effects: { dev: { man: 1 }, stability: 1 }, ai: 2 },
      { label: 'Form a standing guard', result: 'The best are kept under arms.', effects: { manpower: 1000, policy: { martial: 2 } }, ai: 1 },
      { label: 'Let them be', result: 'Some turn to banditry.', effects: { unrest: 3 }, safe: true, ai: 0.5 },
    ],
  }),
  refugees: E({
    title: 'Refugees at the border',
    text: 'Families fleeing war and monsters gather at the edge of {province}, asking to be let in.',
    meanDays: 2000,
    when: {},
    options: [
      { label: 'Let them settle', result: 'New hands for the fields, new mouths at the table.', effects: { dev: { tax: 1 }, unrest: 2, policy: { tolerance: 3 } }, ai: 2 },
      { label: 'Turn them away', result: 'They move on. Some curse your name.', effects: { prestige: -2, policy: { tolerance: -2 } }, safe: true, ai: 1 },
    ],
  }),
  comet: E({
    title: 'A comet over {nation}',
    text: 'A burning star crosses the night sky. The priests call it a warning, the mages an opportunity.',
    meanDays: 5000,
    when: {},
    options: [
      { label: 'Hold days of prayer', result: 'The people are calmed.', effects: { stability: 1, estate: { clergy: { loyalty: 5 } } }, ai: 1 },
      { label: 'Let the mages study it', result: 'Strange insights into the heavens.', effects: { research: { storm: 200, artifice: 100 }, estate: { mages: { loyalty: 6 } }, unrest: 1 }, ai: 1 },
    ],
  }),
  ley_flare: E({
    title: 'The ley lines flare',
    text: 'The place of power in {province} burns with light for three nights. Animals flee; the mages are giddy.',
    meanDays: 2500,
    when: { site: true },
    options: [
      { label: 'Draw on the power', result: 'Your mages drink deep of it.', effects: { research: { nature: 150, earth: 150, storm: 150, shadow: 150, artifice: 150, faith: 150 }, unrest: 3 }, ai: 2 },
      { label: 'Seal the site until it calms', result: 'The light fades. Nobody is hurt.', effects: { stability: 1 }, safe: true, ai: 1 },
    ],
  }),
  estate_demands: E({
    title: 'The estates demand a hearing',
    text: 'The powerful and unhappy estates of {nation} send their leaders to court with a list of grievances.',
    meanDays: 900,
    when: { estateAngry: 'any' },
    options: [
      { label: 'Hear them out', result: 'Promises are made. The estates are calmer.', cost: { authority: 25 }, effects: { estate: { nobles: { loyalty: 8 }, clergy: { loyalty: 8 }, burghers: { loyalty: 8 }, mages: { loyalty: 8 }, clans: { loyalty: 8 }, guilds: { loyalty: 8 }, shamans: { loyalty: 8 } } }, ai: 2 },
      { label: 'Dismiss them', result: 'They leave in anger.', effects: { stability: -1, policy: { authority: 3 } }, safe: true, ai: 1 },
    ],
  }),

  // ---- Peoples ----
  orc_challenge: E({
    title: 'A challenge for the war chair',
    text: 'A scarred warrior of {province} bangs his axe on the hall door and challenges the {ruler} to single combat, as is the old right of the clans.',
    meanDays: 2200,
    when: { races: ['orcs'] },
    options: [
      { label: 'Fight him', result: 'The {ruler} wins, bloodied. The clans roar approval.', effects: { legitimacy: 10, prestige: 5, estate: { clans: { loyalty: 10 } } }, ai: 2 },
      { label: 'Have him quietly killed', result: 'He is found dead in a ditch. Nobody believes it was an accident.', effects: { legitimacy: -10, stability: -1, policy: { authority: 3 } }, ai: 0.5 },
      { label: 'Make him a warlord', result: 'Strong arms serve the realm now.', effects: { manpower: 1500, estate: { clans: { influence: 5 } } }, safe: true, ai: 1 },
    ],
  }),
  elf_long_council: E({
    title: 'The long council',
    text: 'The elders of {nation} have debated the matter of the eastern woods for eleven years. They now ask for one year more.',
    meanDays: 2600,
    when: { races: ['elves'] },
    options: [
      { label: 'Grant the year', result: 'Patience is a virtue of our people.', effects: { stability: 1, policy: { tradition: -2, authority: -2 } }, ai: 2 },
      { label: 'Decide it yourself', result: 'The elders are shocked, but the woods are finally settled.', cost: { authority: 30 }, effects: { dev: { prod: 1 }, policy: { authority: 4 } }, ai: 1 },
    ],
  }),
  dwarf_grudge: E({
    title: 'An old grudge remembered',
    text: 'The keepers of the Book of Grudges in {nation} have found an unpaid wrong done to your grandfather\'s grandfather. They want it avenged.',
    meanDays: 2600,
    when: { races: ['dwarves'] },
    options: [
      { label: 'Swear to avenge it', result: 'The grudge is written in red ink. Your warriors are eager.', effects: { policy: { martial: 4 }, estate: { clans: { loyalty: 8 } }, flags: { grudge_sworn: 3600 } }, ai: 2 },
      { label: 'Accept a weregild', result: 'Gold settles the old debt.', effects: { gold: 35, policy: { tradition: 2 } }, ai: 1 },
    ],
  }),
  halfling_feast: E({
    title: 'The Feast of Full Bellies',
    text: 'The folk of {province} want a feast that will last nine days. They have already started.',
    meanDays: 1500,
    when: { races: ['halflings'] },
    options: [
      { label: 'Pay for the pies', result: 'The best feast in living memory.', cost: { gold: 25 }, effects: { stability: 1, unrest: -3, prestige: 2 }, ai: 2 },
      { label: 'Ask them to make it three days', result: 'They grumble into their ale.', effects: { unrest: 2 }, safe: true, ai: 1 },
    ],
  }),
  human_fervour: E({
    title: 'Fervour in the towns',
    text: 'A wandering friar preaches in {province} that {people} are chosen to bring order to the world.',
    meanDays: 2400,
    when: { races: ['humans'] },
    options: [
      { label: 'Encourage him', result: 'Young men flock to the banners.', effects: { manpower: 1500, policy: { martial: 3, tolerance: -3 } }, ai: 1.5 },
      { label: 'Quiet him', result: 'The friar moves on.', effects: { policy: { tolerance: 2 } }, safe: true, ai: 1 },
    ],
  }),

  // ---- Chain: the Ash Prophet (faith) ----
  prophet_1: E({
    title: 'A prophet of another faith',
    text: 'In {province}, a preacher of a foreign faith draws crowds in the market. Your priests want him silenced.',
    meanDays: 2600,
    when: { otherFaith: true, notFlags: ['prophet'] },
    options: [
      { label: 'Let him preach', result: 'Tolerance has its price, and its rewards.', effects: { policy: { tolerance: 4 }, estate: { clergy: { loyalty: -8 } }, flags: { prophet: 1800 }, followUp: { event: 'prophet_2', days: 200 } }, ai: 1 },
      { label: 'Arrest him', result: 'He is dragged away in chains, and his followers seethe.', effects: { unrest: 4, estate: { clergy: { loyalty: 6 } }, flags: { prophet: 1800 }, followUp: { event: 'prophet_martyr', days: 120 } }, ai: 1.5 },
      { label: 'Invite him to debate your priests', result: 'The whole court gathers to hear.', effects: { flags: { prophet: 1800 }, followUp: { event: 'prophet_debate', days: 30 } }, ai: 1, needs: { statecraft: 2 } },
    ],
  }),
  prophet_2: E({
    title: 'The prophet\'s following grows',
    text: 'Half of {province} now follows the preacher. He asks that a temple of his faith be allowed.',
    meanDays: 0,
    when: { chainOnly: true },
    options: [
      { label: 'Allow the temple', result: 'The province is at peace, though not of your faith.', effects: { unrest: -4, policy: { tolerance: 3 }, estate: { clergy: { loyalty: -6 } } }, ai: 1 },
      { label: 'Convert the province by the sword', result: 'The old faith is restored there, at a cost.', effects: { convert: 'province', unrest: 8, devastation: 15, policy: { tolerance: -5 } }, ai: 1 },
    ],
  }),
  prophet_martyr: E({
    title: 'A martyr is made',
    text: 'The preacher died in his cell. Now his followers carry his bones through {province}, and the crowds grow every day.',
    meanDays: 0,
    when: { chainOnly: true },
    options: [
      { label: 'Crush the processions', result: 'Order is restored; hatred is not forgotten.', effects: { unrest: 6, stability: -1, policy: { authority: 2 } }, ai: 1 },
      { label: 'Declare a day of mourning', result: 'An odd gesture, but the anger fades.', effects: { prestige: -3, unrest: -3 }, ai: 1 },
    ],
  }),
  prophet_debate: E({
    title: 'The great debate',
    text: 'For three days the prophet and your high priest argue before the court of {nation}.',
    meanDays: 0,
    when: { chainOnly: true },
    options: [
      { label: 'Declare your priest the winner', result: 'The prophet leaves in disgrace, his followers scattered.', effects: { unrest: -2, estate: { clergy: { loyalty: 6 } }, prestige: 3 }, ai: 2 },
      { label: 'Admit the prophet spoke well', result: 'The realm is shaken. Some at court quietly adopt the new faith.', effects: { research: { statecraft: 200 }, policy: { tolerance: 6, tradition: 4 }, stability: -1 }, ai: 0.5 },
    ],
  }),

  // ---- Chain: The Deep Vein (mountains, hills) ----
  vein_1: E({
    title: 'A vein beneath {province}',
    text: 'Miners in {province} have struck a seam of strange blue ore, deeper than any shaft has gone before.',
    meanDays: 3000,
    when: { terrain: ['hills', 'mountains'], notFlags: ['deep_vein'] },
    options: [
      { label: 'Dig deeper', result: 'The ore pours out. The miners hear tapping from below.', effects: { dev: { prod: 2 }, gold: 30, flags: { deep_vein: 0 }, followUp: { event: 'vein_2', days: 300 } }, ai: 2 },
      { label: 'Take what is near the surface', result: 'A modest profit, and nobody goes too deep.', effects: { gold: 20, flags: { deep_vein: 0 } }, safe: true, ai: 1 },
    ],
  }),
  vein_2: E({
    title: 'Something below',
    text: 'The deepest shaft of {province} broke into a cavern. Miners came running up screaming about eyes in the dark.',
    meanDays: 0,
    when: { chainOnly: true },
    options: [
      { label: 'Seal the shaft', result: 'Tons of rock fill the shaft. The tapping stops. Mostly.', effects: { dev: { prod: -1 } }, safe: true, ai: 1 },
      { label: 'Send soldiers down', result: 'The soldiers go down with torches...', cost: { manpower: 800 }, effects: { followUp: { event: 'vein_3', days: 20 } }, ai: 1.5 },
      { label: 'Ask the earth-mages', result: 'The mages chant at the shaft-head for a week. They come back pale but pleased.', effects: { research: { earth: 400 }, estate: { mages: { loyalty: 8 } } }, ai: 2, needs: { earth: 2 } },
    ],
  }),
  vein_3: E({
    title: 'The halls below',
    text: 'The soldiers found an ancient hall beneath {province}, older than any people now living, guarded by things that should be dead.',
    meanDays: 0,
    when: { chainOnly: true },
    options: [
      { label: 'Loot it and leave', result: 'Old gold and old weapons come up the shaft.', effects: { gold: 80, prestige: 5, lair: { spawn: 'undead' } }, ai: 2 },
      { label: 'Study it', result: 'Carvings of a forgotten craft fill your scholars\' notebooks.', effects: { research: { artifice: 300, tech: 200 } }, ai: 1 },
    ],
  }),

  // ---- Chain: the Wild Child (magic) ----
  wildchild_1: E({
    title: 'A child of wild magic',
    text: 'In {province}, a farmer\'s daughter set the barn alight with a tantrum, without touching a flame.',
    meanDays: 3200,
    when: { notFlags: ['wildchild'] },
    options: [
      { label: 'Send her to the mages', result: 'She is taken to be trained.', effects: { estate: { mages: { loyalty: 6, influence: 2 } }, flags: { wildchild: 0 }, followUp: { event: 'wildchild_2', days: 1800 } }, ai: 2 },
      { label: 'Raise her at court', result: 'The court has a new ward, a dangerous one.', effects: { flags: { wildchild: 0, wildchild_court: 0 }, followUp: { event: 'wildchild_2', days: 1800 } }, ai: 1 },
      { label: 'Hand her to the priests', result: 'The priests say they will pray the gift away.', effects: { estate: { clergy: { loyalty: 6 } }, flags: { wildchild: 0 }, policy: { arcana: -2 } }, safe: true, ai: 1 },
    ],
  }),
  wildchild_2: E({
    title: 'The wild child grown',
    text: 'The girl from {province} is a woman now, and the most powerful mage anyone in {nation} has seen. She asks what the realm wants of her.',
    meanDays: 0,
    when: { chainOnly: true },
    options: [
      { label: 'Make her court mage', result: 'Her mind turns to the realm\'s problems, and its knowledge grows.', effects: { research: { storm: 500, nature: 300, artifice: 300 }, policy: { arcana: 4 } }, ai: 2 },
      { label: 'Let her travel', result: 'She leaves with your blessing and sends letters from far lands.', effects: { prestige: 8, research: { statecraft: 200 } }, ai: 1 },
      { label: 'Bind her with oaths', result: 'Bound to serve, she does, and resents it.', cost: { authority: 30 }, effects: { research: { storm: 300 }, flags: { bound_mage: 0 }, followUp: { event: 'wildchild_3', days: 1200 } }, ai: 0.5 },
    ],
  }),
  wildchild_3: E({
    title: 'Broken oaths',
    text: 'The bound mage has broken her oaths. Lightning struck the palace of {nation} last night, and she is gone.',
    meanDays: 0,
    when: { chainOnly: true },
    options: [{ label: 'We earned that', result: 'The palace is rebuilt. The lesson stays.', cost: { gold: 40 }, effects: { prestige: -5, stability: -1 }, safe: true, ai: 1 }],
  }),

  // ---- Chain: the drake (monsters) ----
  drake_1: E({
    title: 'Smoke over the peaks',
    text: 'Shepherds near {province} speak of smoke rising from a mountain cave, and of sheep vanishing by the dozen.',
    meanDays: 3600,
    when: { terrain: ['mountains', 'hills'], notFlags: ['drake'] },
    options: [
      { label: 'Hire drake-hunters', result: 'Grim men with long spears ride for the mountains.', cost: { gold: 40 }, effects: { flags: { drake: 3600 }, followUp: { event: 'drake_hunt', days: 60 } }, ai: 2 },
      { label: 'Pay the shepherds for their losses', result: 'The shepherds are content. The smoke remains.', cost: { gold: 15 }, effects: { flags: { drake: 3600 }, followUp: { event: 'drake_grows', days: 400 } }, safe: true, ai: 1 },
      { label: 'Try to tame it', result: 'Your beast-tamers set out with a wagon of mutton.', effects: { flags: { drake: 3600 }, followUp: { event: 'drake_tame', days: 90 } }, ai: 1, needs: { nature: 3 } },
    ],
  }),
  drake_hunt: E({
    title: 'The drake-hunters return',
    text: 'Only half the hunters came back, but they dragged a scaled head behind their horses.',
    meanDays: 0,
    when: { chainOnly: true },
    options: [{ label: 'Hang the head in the great hall', result: 'Visitors stare at it for years.', effects: { prestige: 10, unrest: -2 }, ai: 1 }],
  }),
  drake_grows: E({
    title: 'The drake has grown',
    text: 'The beast of the peaks is fat on mutton and bold now. It burned a village near {province} and has made the mountains its own.',
    meanDays: 0,
    when: { chainOnly: true },
    options: [{ label: 'We should have dealt with it', result: 'A drake lair now stands next to {province}.', effects: { devastation: 25, unrest: 5, lair: { spawn: 'drakes' } }, ai: 1 }],
  }),
  drake_tame: E({
    title: 'A drake on a chain',
    text: 'Against all sense, the beast-tamers have brought back a young drake, hooded and chained, to {province}.',
    meanDays: 0,
    when: { chainOnly: true },
    options: [
      { label: 'Breed them for war', result: 'In time, your armies will have wings of fire.', effects: { research: { nature: 400 }, policy: { martial: 3 }, prestige: 8 }, ai: 2 },
      { label: 'Keep it as a wonder', result: 'People travel for weeks to see it.', effects: { prestige: 12, gold: 20 }, ai: 1 },
    ],
  }),

  // ---- Chain: the ailing ruler (succession) ----
  ailing_1: E({
    title: 'The {ruler} falls ill',
    text: 'A fever has kept the {ruler} of {nation} in bed for a week. The court whispers about the succession.',
    meanDays: 4000,
    when: { notFlags: ['ailing'] },
    options: [
      { label: 'Summon the best physicians', result: 'Leeches, herbs and a great deal of gold.', cost: { gold: 30 }, effects: { flags: { ailing: 1800 }, followUp: { event: 'ailing_recover', days: 40 } }, ai: 2 },
      { label: 'Pray', result: 'The temples fill with candles.', effects: { estate: { clergy: { loyalty: 5 } }, flags: { ailing: 1800 }, followUp: { event: 'ailing_worse', days: 40 } }, ai: 1 },
      { label: 'Ask the healers of the old schools', result: 'Green-robed mages lay hands on the {ruler}.', effects: { flags: { ailing: 1800 }, followUp: { event: 'ailing_recover', days: 20 } }, ai: 2, needs: { nature: 2 } },
    ],
  }),
  ailing_recover: E({
    title: 'The {ruler} recovers',
    text: 'The fever broke in the night. The {ruler} of {nation} is weak but alive.',
    meanDays: 0,
    when: { chainOnly: true },
    options: [{ label: 'Give thanks', result: 'Relief across the realm.', effects: { legitimacy: 5, stability: 1 }, ai: 1 }],
  }),
  ailing_worse: E({
    title: 'The fever worsens',
    text: 'The {ruler} of {nation} no longer recognises the courtiers. The lords have begun counting their swords.',
    meanDays: 0,
    when: { chainOnly: true },
    options: [
      { label: 'Name a regent council', result: 'The council rules until the {ruler} is well again.', effects: { policy: { authority: -5 }, legitimacy: -5 }, ai: 1 },
      { label: 'Hide it from the court', result: 'For a month the realm is ruled by forged letters. Then the {ruler} recovers.', cost: { authority: 30 }, effects: { legitimacy: -8, policy: { authority: 2 } }, ai: 1 },
    ],
  }),

  // ---- You, a village leader ----
  tax_collector: E({
    title: 'The tax collector',
    text: 'A crown tax collector arrives in {village} with two bored guards, asking for the crown\'s due on top of the usual tribute.',
    who: 'leader',
    meanDays: 600,
    when: { maxRank: 'reeve' },
    options: [
      { label: 'Pay him', result: 'He notes your name favourably.', cost: { charGold: 10 }, effects: { char: { favour: 4 } }, ai: 1 },
      { label: 'Hide the good silver', result: 'He leaves with less than he wanted, and suspicious.', effects: { char: { gold: 5, favour: -3 } }, safe: true, ai: 1 },
      { label: 'Feast him instead', result: 'He forgets half his list after the third jug.', cost: { charGold: 4 }, effects: { char: { favour: 1, prestige: 1 } }, ai: 1 },
    ],
  }),
  beast_on_road: E({
    title: 'A beast on the road',
    text: 'Merchants refuse to come to {village}: something from the wild has been killing travellers on the road through {province}.',
    who: 'leader',
    meanDays: 700,
    when: { lairNear: true },
    options: [
      { label: 'Lead the hunt yourself', result: 'You come back with a pelt and a story everyone repeats.', effects: { char: { prestige: 6 }, lair: { threat: -1 } }, ai: 1 },
      { label: 'Ask the lord for help', result: 'The lord sends men, and remembers that you asked.', effects: { char: { favour: 2, prestige: -1 } }, safe: true, ai: 1 },
    ],
  }),
  lords_feast: E({
    title: 'An invitation to the feast',
    text: 'You are invited to a feast at the court of {nation}. Everyone who matters will be there; the gift you bring will be noticed.',
    who: 'leader',
    meanDays: 800,
    when: { minRank: 'reeve' },
    options: [
      { label: 'Bring a generous gift', result: 'The {ruler} remembers your face.', cost: { charGold: 20 }, effects: { char: { favour: 8, prestige: 3 } }, ai: 1 },
      { label: 'Go, and listen', result: 'You hear things that may be useful.', effects: { char: { prestige: 2 } }, ai: 1 },
      { label: 'Stay home', result: 'Your absence is noted.', effects: { char: { favour: -2 } }, safe: true, ai: 1 },
    ],
  }),
  wandering_wizard: E({
    title: 'A wizard at the gate',
    text: 'An old woman in a starry cloak offers to bless the fields of {village}. For a price.',
    who: 'leader',
    meanDays: 900,
    when: {},
    options: [
      { label: 'Pay for the blessing', result: 'The fields look greener already. Probably.', cost: { charGold: 8 }, effects: { char: { prestige: 2 } }, ai: 1 },
      { label: 'Send her away', result: 'She curses the well as she leaves. Nothing happens. Probably.', effects: {}, safe: true, ai: 1 },
    ],
  }),
  crown_errand: E({
    title: 'The crown\'s errand',
    text: 'A rider brings a sealed letter: the {ruler} asks you to escort a chest of tax silver from {province} to the capital.',
    who: 'leader',
    meanDays: 1000,
    when: { maxRank: 'lord' },
    options: [
      { label: 'Accept the honour', result: 'You set out with your best men...', effects: { followUp: { event: 'crown_errand_road', days: 15 } }, ai: 1 },
      { label: 'Plead illness', result: 'Someone else is sent.', effects: { char: { favour: -2 } }, safe: true, ai: 1 },
    ],
  }),
  crown_errand_road: E({
    title: 'Ambush on the road',
    text: 'Halfway to the capital, masked riders block the road and demand the chest.',
    who: 'leader',
    meanDays: 0,
    when: { chainOnly: true },
    options: [
      { label: 'Fight', result: 'Steel rings; the riders flee. The {ruler} hears of your courage.', effects: { char: { favour: 12, prestige: 8 } }, ai: 1 },
      { label: 'Give them a little and talk', result: 'You talk your way through with most of the silver.', effects: { char: { favour: 4, gold: -5 } }, ai: 1 },
      { label: 'Recognise the leader', result: 'It is a lord\'s son. You keep his secret, and he owes you now.', effects: { char: { prestige: 4, gold: 15 } }, ai: 1 },
    ],
  }),
  village_dispute: E({
    title: 'Two families, one field',
    text: 'Two families of {village} both claim the same field by the river. Fists have been raised.',
    who: 'leader',
    meanDays: 500,
    when: {},
    options: [
      { label: 'Split the field', result: 'Neither is happy; both accept.', effects: { char: { prestige: 1 } }, ai: 1 },
      { label: 'Give it to the bigger family', result: 'The smaller one sulks for a generation.', effects: { char: { prestige: 2 } }, safe: true, ai: 1 },
      { label: 'Buy it and make it common land', result: 'A wise and generous leader, they say.', cost: { charGold: 6 }, effects: { char: { prestige: 4 } }, ai: 1 },
    ],
  }),
  faction_whispers: E({
    title: 'Whispers in the hall',
    text: 'A cloaked visitor tells you that some lords of {nation} would welcome a new ruler, and that your name was mentioned.',
    who: 'leader',
    meanDays: 1200,
    when: { minRank: 'lord' },
    options: [
      { label: 'Listen', result: 'You learn who is unhappy, and why.', effects: { char: { prestige: 3, favour: -2 } }, ai: 1 },
      { label: 'Report it to the crown', result: 'The {ruler} thanks you warmly. Some lords will not.', effects: { char: { favour: 10 } }, ai: 1 },
      { label: 'Pretend you heard nothing', result: 'The visitor leaves.', effects: {}, safe: true, ai: 1 },
    ],
  }),
  ...EVENTS_2,
  ...KING_EVENTS,
};
