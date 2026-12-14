// Settings for the village layer: control, leadership standing, directives and local events.
// All numbers live here (never in the rules) and every setting is commented (it feeds creative mode).

/** Stats a local event's chance can lean on, each scaled 0..1 (opinion, trust, respect are mapped from -100..100). */
export type VillageStat =
  | 'leadership' // how much the leadership backs the holder
  | 'physical' // garrisons, forts and hard power
  | 'opinion'
  | 'trust'
  | 'respect'
  | 'fear'
  | 'defiance'
  | 'unrest' // province unrest, 0 at 0 and 1 at 10 or more
  | 'hunger' // 1 minus how well the village feeds itself
  | 'presence' // hard power over an unfriendly village: physical x (1 - leadership)
  | 'support' // how firmly the villagers accept their leader
  | 'wealth'; // the village's coin per villager, 1 at one coin each or more (a stockpile gauge)

/** What a local event does when it happens (all optional). */
export interface VillageEventEffects {
  /** Changes to the leadership's attitude to the holder (-100..100 scale). */
  opinion?: number;
  trust?: number;
  respect?: number;
  /** Province unrest, village fear and defiance. */
  unrest?: number;
  fear?: number;
  defiance?: number;
  /** Share of the people gained (+) or lost (-). */
  pop?: number;
  wealth?: number;
  /** Food (0..100 scale). */
  food?: number;
  /** Share of the garrison lost. */
  garrisonLoss?: number;
  /** One development point in this area. */
  dev?: 'tax' | 'prod' | 'man';
  /** The holder's villagers raise a building for free in this province, if it is free to build. */
  build?: boolean;
  /** Knowledge points for the holder. */
  knowledge?: number;
  /** The village leader dies (assassins, plague or a fall). */
  killLeader?: boolean;
  /** Authority for (+) or taken from (-) the holder. */
  authority?: number;
  /** Other villages of the holder hear of it: defiance there. */
  spread?: number;
}

/** One village faction: a loose camp of villagers who want the same things (the People tab shows them; laws build on this). */
export interface FolkFactionDef {
  name: string;
  desc: string;
  /** Grand-map estates (GrandConfig.estates keys) this faction speaks for: a village leaning this way sways those estates. */
  estates: string[];
  /** How much one proficient villager leans this way per job group (skill 0..100 scaled by this). */
  jobs: Record<string, number>;
}

/** One villager trait: how common it is and how it bends a person's lean to each faction. */
export interface FolkTraitDef {
  name: string;
  desc: string;
  /** Relative chance of being rolled. */
  weight: number;
  /** Added to the lean (0..100 scale) for each faction. */
  lean: Record<string, number>;
  /** Traits it cannot be rolled together with. */
  clash: string[];
}

/** Villager traits and faction leaning (rolled once per person from the world seed, never from the world's random stream). */
export interface FolkConfig {
  factions: Record<string, FolkFactionDef>;
  traits: Record<string, FolkTraitDef>;
  /** Fewest and most traits a person gets. */
  traitsMin: number;
  traitsMax: number;
  /** Starting lean to every faction before anything else (0..100). */
  baseLean: number;
  /** Random spread added to each lean, plus or minus this much. */
  spread: number;
  /** Lean added per race (config.peoples.kinds key) and faction. */
  peopleLean: Record<string, Record<string, number>>;
  /** A person counts as a member of the faction they lean to most only if that lean is at least this high. */
  memberAt: number;
}

/** How a province's tile village is built when someone looks inside it. */
export interface VisitConfig {
  /** Side of the tile map, in tiles (the home village map is 96). */
  mapSize: number;
  /** Village people per villager shown (a village of 140 people with 7 shows 20 villagers). */
  popPerVillager: number;
  /** Fewest and most villagers shown. */
  minVillagers: number;
  maxVillagers: number;
  /** Buildings raised per villager shown, and extra per point of village wealth (workshops, stores). */
  buildsPerVillager: number;
  buildsPerWealth: number;
  /** Most buildings raised while building the picture (keeps it quick). */
  maxBuilds: number;
  /** Knowledge (0..1) needed to see the people walking about; below it you only see the buildings, hazed. */
  seeAt: number;
  /** Knowledge (0..1) below which the whole view is hazed; at or above it the view is clear. */
  clearAt: number;
  /** Most provinces open at once in one game (each costs a little server time while someone looks). */
  maxOpen: number;
  /** How many visited places remember their people, buildings and stores; past this the longest-unvisited forget and are rebuilt from the numbers next time. */
  keep: number;
  /** Provinces within this many steps of a place someone is in are simulated in more detail ("near"); the rest are "far". */
  nearHops: number;
  /** Tiles of land along each side of a province map that it shares with the province next door (the same strip on both maps, so the land runs on across the border). 0 turns it off. */
  border?: number;
  /** Land by world-map terrain: share of water, forest and rock on the tile map. */
  land: Record<string, { water: number; forest: number; rock: number }>;
}

export const FOLK_DEFAULTS: FolkConfig = {
  factions: {
    hearth: { name: 'Hearth', desc: 'Families who want peace, full stores and a quiet life.', estates: [], jobs: { resources: 0.15 } },
    warband: { name: 'Warband', desc: 'The bold, who want strength, raids and glory.', estates: ['nobles', 'clans'], jobs: { security: 0.4 } },
    crafthall: { name: 'Crafthall', desc: 'Makers and traders who want workshops, coin and fair prices.', estates: ['guilds', 'burghers'], jobs: { crafting: 0.3, building: 0.2 } },
    oldways: { name: 'Old Ways', desc: 'Keepers of faith, lore and custom.', estates: ['clergy', 'shamans', 'mages'], jobs: {} },
  },
  traits: {
    brave: { name: 'Brave', desc: 'Runs towards trouble.', weight: 10, lean: { warband: 18, hearth: -6 }, clash: ['craven'] },
    craven: { name: 'Craven', desc: 'Keeps well away from a fight.', weight: 8, lean: { warband: -18, hearth: 10 }, clash: ['brave'] },
    greedy: { name: 'Greedy', desc: 'Counts every coin twice.', weight: 8, lean: { crafthall: 14, oldways: -8 }, clash: ['just'] },
    just: { name: 'Just', desc: 'Wants fair dealing for all.', weight: 8, lean: { hearth: 10, oldways: 8, crafthall: -4 }, clash: ['greedy', 'cruel'] },
    cruel: { name: 'Cruel', desc: 'Has little pity.', weight: 5, lean: { warband: 14, hearth: -12 }, clash: ['just'] },
    pious: { name: 'Pious', desc: 'Faithful to the old gods.', weight: 8, lean: { oldways: 20, warband: -4 }, clash: [] },
    builder: { name: 'Builder', desc: 'Happiest with a hammer in hand.', weight: 8, lean: { crafthall: 14 }, clash: [] },
    stubborn: { name: 'Stubborn', desc: 'Holds to custom and dislikes change.', weight: 7, lean: { oldways: 12, crafthall: -6 }, clash: ['curious'] },
    curious: { name: 'Curious', desc: 'Always asking how things work.', weight: 7, lean: { crafthall: 10, oldways: -6 }, clash: ['stubborn'] },
    kind: { name: 'Kind', desc: 'Looks after neighbours.', weight: 8, lean: { hearth: 16 }, clash: ['cruel'] },
  },
  traitsMin: 1,
  traitsMax: 2,
  baseLean: 25,
  spread: 12,
  peopleLean: {
    humans: {},
    dwarves: { crafthall: 12, oldways: 6, hearth: -4 },
    elves: { oldways: 14, warband: -6 },
    orcs: { warband: 16, oldways: 4, crafthall: -8 },
    halflings: { hearth: 16, warband: -8 },
  },
  memberAt: 40,
};

export const VISIT_DEFAULTS: VisitConfig = {
  mapSize: 56,
  popPerVillager: 7,
  minVillagers: 6,
  maxVillagers: 60,
  buildsPerVillager: 0.6,
  buildsPerWealth: 0.05,
  maxBuilds: 50,
  seeAt: 0.5,
  clearAt: 0.9,
  maxOpen: 12,
  keep: 24,
  nearHops: 1,
  border: 6,
  land: {
    plains: { water: 0.08, forest: 0.15, rock: 0.05 },
    farmland: { water: 0.08, forest: 0.08, rock: 0.03 },
    forest: { water: 0.08, forest: 0.42, rock: 0.05 },
    hills: { water: 0.06, forest: 0.2, rock: 0.16 },
    mountains: { water: 0.05, forest: 0.12, rock: 0.3 },
    marsh: { water: 0.28, forest: 0.22, rock: 0.02 },
    desert: { water: 0.03, forest: 0.02, rock: 0.14 },
    steppe: { water: 0.05, forest: 0.05, rock: 0.07 },
    tundra: { water: 0.12, forest: 0.12, rock: 0.12 },
  },
};

/** One possible next step of an event chain. Its weight is `base` plus the stat weights (like an event's odds), plus bonuses from the season, earlier steps and the leader's traits. */
export interface ChainBranch {
  /** The follow-up event id (a `chainOnly` event). An empty id means "the story ends here". */
  event: string;
  base: number;
  weights: Partial<Record<VillageStat, number>>;
  /** Added in each season (0 spring, 1 summer, 2 autumn, 3 winter). */
  seasons?: [number, number, number, number];
  /** Added when this earlier step already happened in the same chain (earlier choices shape later odds). */
  after?: Record<string, number>;
  /** Added when the village leader has this trait. */
  traits?: Record<string, number>;
}

/** What may follow an event: after `months` the pool is weighed against the village as it is THEN, and one branch is picked. */
export interface ChainNext {
  months: number;
  pool: ChainBranch[];
}

export interface VillageEventDef {
  name: string;
  /** Log text; {village} and {leader} are filled in. */
  text: string;
  tone: 'good' | 'bad';
  /** Chance a month with every stat at zero. */
  base: number;
  /** Added to the chance per stat (stat is 0..1): the heart of "stats decide the odds". */
  weights: Partial<Record<VillageStat, number>>;
  effects: VillageEventEffects;
  /** Only in villages with at least this many people. */
  minPop?: number;
  /** Never starts by itself: only arrives as the follow-up of another event. */
  chainOnly?: boolean;
  /** The story goes on: follow-up chosen from a weighted pool when it is time (see ChainBranch). */
  next?: ChainNext;
}

export interface VillageConfig {
  /** People a village holds per development point (and its growth toward that). */
  popPerDev: number;
  /** Monthly share of the gap to carrying capacity that people grow or shrink by. */
  growth: number;
  /** Monthly wealth earned per villager, and the share of wealth kept (the rest is spent and lost). */
  wealthPerPop: number;
  wealthKeep: number;
  /** Fighters at home as a share of the people. */
  menShare: number;
  /** Monthly food: how fast it moves toward what the land can feed; and how much one garrisoned soldier eats (in villagers). */
  foodSpeed: number;
  soldierEats: number;
  /** Raids from monster lairs next door: monthly chance per threat point, people lost per threat point, and the hard power that turns it away. */
  raid: { chancePerThreat: number; peoplePerThreat: number; wealthPerThreat: number };
  /** How the village's mood feeds the province's unrest each month (points): full hunger, a leadership that does not back the holder, defiance, and calm from a leadership that does. */
  pressure: { hunger: number; disloyal: number; defiance: number; loyal: number };
  control: {
    /** Physical control: what the holder's writ is worth by itself, falling with distance from the capital (messenger delay). */
    writ: number;
    /** Men per villager for full strength (garrison / people / this = 1 means full). */
    garrisonRatio: number;
    /** Village-sized fighters one soldier of a realm's army on the map counts for when it stands in a village. */
    armyScale: number;
    /** Points a full garrison gives, and points per fort level. */
    garrisonPoints: number;
    fortPoints: number;
    /** Bonus for an occupying army in the village. */
    occupation: number;
    /** Share of hard power cancelled by rival garrisons there. */
    contested: number;
    /** Leadership control: weight of opinion, trust, respect (they add up to 1) and the pull of the leader's own traits and ties. */
    wOpinion: number;
    wTrust: number;
    wRespect: number;
    sameRace: number;
    sameFaith: number;
    /** Points for a leader the owner sponsors, and for a leader that is the owner's own character. */
    sponsored: number;
    /** Share of the leader's support that counts: a shaky leader speaks for the village less. */
    supportShare: number;
  };
  standing: {
    /** Baseline attitude of a village to an owner it has just met: same people, same faith, and being conquered. */
    baseSameRace: number;
    baseOtherRace: number;
    baseSameFaith: number;
    baseOtherFaith: number;
    conqueredOpinion: number;
    conqueredTrust: number;
    /** Monthly share of the gap to baseline closed (people forgive and forget slowly). */
    drift: number;
    /** Monthly opinion lost per point of presence (an unfriendly village under a heavy garrison), and gained from a calm, fed village. */
    presenceOpinion: number;
    calmOpinion: number;
    /** Monthly trust lost per point of unrest above 3, and per legitimacy point under 50 (scaled). */
    unrestTrust: number;
    /** Monthly respect gained per point of physical strength above 50 (strength is respected), lost when the realm is at war-weary. */
    strengthRespect: number;
    /** What a new leader brings: share of the old standing kept. */
    successorKeeps: number;
  };
  leader: {
    /** Age range of a new village leader. */
    age: [number, number];
    /** Support a new leader starts with, and the monthly change toward the village's content (food, calm). */
    startSupport: number;
    supportSpeed: number;
  };
  diplomacy: {
    /** Gold per point of standing a gift buys, and the cap per gift. */
    goldPerPoint: number;
    maxGift: number;
    /** Cost (gold) to sponsor a notable and the support it gives them. */
    sponsorCost: number;
    sponsorSupport: number;
    /** Cost to install your notable; the village resists in proportion to the leader's support. */
    installCost: number;
    /** Authority needed for install and remove. */
    authority: number;
    /** Standing change when an install fails, and for the pushed-out leader's friends when it works. */
    failOpinion: number;
    failUnrest: number;
    /** Cooldown (days) per village between leadership moves. */
    cooldown: number;
    /** How far from its own lands (hops) a realm or person can work on a village's leaders. */
    reach: number;
  };
  directives: {
    /** Authority each kind costs. */
    cost: Record<string, number>;
    /** Compliance score = leadership x this + physical x this + fear x this + authority (0..100) x this - defiance x this. */
    wLeadership: number;
    wPhysical: number;
    wFear: number;
    wAuthority: number;
    wDefiance: number;
    /** Leader traits push compliance by kind (positive helps). Keys are trait ids. */
    traits: Record<string, Partial<Record<string, number>>>;
    /** What each kind asks: gold per villager for tribute, share of the men for a levy, gold a building order costs the village, gold of aid, men posted. */
    tributePerPop: number;
    levyShare: number;
    buildCost: number;
    aidGold: number;
    garrisonMen: number;
    /** Realm manpower one village fighter counts for (levies add it, garrisons use it). */
    levyManpower: number;
    /** Hard power (physical control) needed to enforce a refused order. */
    forceMinPhysical: number;
    /** Days the owner has to answer a refusal before it counts as ignored. */
    answerDays: number;
    /** A village that refuses may still give in once the holder shows real strength: score needed (0..1) to comply, with a little luck. */
    needed: number;
    luck: number;
    /** Compliance costs the village a little goodwill (tribute, levy) and aid earns some. */
    complyOpinion: number;
    aidOpinion: number;
    aidTrust: number;
    /** Letting a challenge pass: respect and opinion lost there, authority lost, and fear/defiance spread to other villages (more when the challenger is small). */
    ignoreRespect: number;
    ignoreOpinion: number;
    ignoreAuthority: number;
    spreadFear: number;
    spreadDefiance: number;
    /** Spread reaches this many hops from the village, and a small village (under this many people) spreads it half again. */
    spreadHops: number;
    smallPop: number;
    /** Forcing it: unrest, opinion and trust lost there, legitimacy lost by the holder, share of the garrison lost, fear gained, and gold the village is made to pay as a share of what was asked. */
    forceUnrest: number;
    forceOpinion: number;
    forceTrust: number;
    forceLegitimacy: number;
    forceLoss: number;
    forceFear: number;
    /** A computer ruler sends one directive to a village each month with this chance. */
    aiChance: number;
  };
  /** Villages nobody is playing in simulate in the background by a light step (people, food, wealth, fighters): how many days one step covers (1 = every day). Monthly rules (raids, control, events) still run once a month. */
  abstract: { every: number };
  /** Caravans sent to a neighbouring village: gold cost, food it adds (0..100 scale), wealth per gold, goodwill per gold (opinion and trust), days before the next one, and the biggest village (people) that still needs it. */
  dispatch: { caravanCost: number; caravanFood: number; caravanWealth: number; caravanOpinion: number; caravanTrust: number; cooldown: number };
  /** Looking inside any province (double-click it on the world map): a real tile village is built from its numbers while you look, and runs live. Missing on old saves (defaults are used). */
  visit?: VisitConfig;
  /** Villager traits and which village faction each person leans to. Missing on old saves (defaults are used). */
  folk?: FolkConfig;
  /** Local events, chosen by stats. */
  eventChance: { max: number };
  /** Event chains: most follow-ups waiting in one village at once. */
  chains: { maxPending: number };
  events: Record<string, VillageEventDef>;
}

export const VILLAGES: VillageConfig = {
  popPerDev: 14,
  growth: 0.02,
  wealthPerPop: 0.04,
  wealthKeep: 0.92,
  menShare: 0.18,
  foodSpeed: 0.15,
  soldierEats: 1,
  raid: { chancePerThreat: 0.012, peoplePerThreat: 0.006, wealthPerThreat: 0.01 },
  pressure: { hunger: 2, disloyal: 2, defiance: 1.5, loyal: -1 },
  control: {
    writ: 38,
    garrisonRatio: 0.15,
    armyScale: 0.03,
    garrisonPoints: 45,
    fortPoints: 4,
    occupation: 15,
    contested: 0.6,
    wOpinion: 0.4,
    wTrust: 0.35,
    wRespect: 0.25,
    sameRace: 4,
    sameFaith: 3,
    sponsored: 12,
    supportShare: 0.25,
  },
  standing: {
    baseSameRace: 15,
    baseOtherRace: -8,
    baseSameFaith: 10,
    baseOtherFaith: -8,
    conqueredOpinion: -18,
    conqueredTrust: -12,
    drift: 0.05,
    presenceOpinion: 2,
    calmOpinion: 0.6,
    unrestTrust: 0.8,
    strengthRespect: 0.05,
    successorKeeps: 0.5,
  },
  leader: { age: [28, 60], startSupport: 55, supportSpeed: 0.1 },
  diplomacy: {
    goldPerPoint: 2,
    maxGift: 60,
    sponsorCost: 40,
    sponsorSupport: 25,
    installCost: 60,
    authority: 10,
    failOpinion: -14,
    failUnrest: 2,
    cooldown: 60,
    reach: 3,
  },
  abstract: { every: 1 },
  dispatch: { caravanCost: 25, caravanFood: 12, caravanWealth: 1.5, caravanOpinion: 0.5, caravanTrust: 0.3, cooldown: 45 },
  visit: VISIT_DEFAULTS,
  folk: FOLK_DEFAULTS,
  directives: {
    cost: { tribute: 2, levy: 3, build: 2, aid: 1, garrison: 2 },
    wLeadership: 0.55,
    wPhysical: 0.25,
    wFear: 0.15,
    wAuthority: 0.1,
    wDefiance: 0.25,
    traits: {
      greedy: { tribute: -0.15, aid: 0.1 },
      brave: { levy: 0.1, garrison: -0.05 },
      craven: { levy: -0.1, garrison: 0.1 },
      just: { tribute: 0.05, build: 0.05 },
      cruel: { tribute: 0.05 },
      pious: { aid: 0.05 },
      builder: { build: 0.15 },
    },
    tributePerPop: 0.15,
    levyShare: 0.3,
    buildCost: 40,
    aidGold: 30,
    garrisonMen: 6,
    levyManpower: 25,
    forceMinPhysical: 30,
    answerDays: 60,
    needed: 0.45,
    luck: 0.2,
    complyOpinion: -2,
    aidOpinion: 6,
    aidTrust: 4,
    ignoreRespect: -14,
    ignoreOpinion: -4,
    ignoreAuthority: 4,
    spreadFear: -6,
    spreadDefiance: 8,
    spreadHops: 2,
    smallPop: 120,
    forceUnrest: 3,
    forceOpinion: -12,
    forceTrust: -10,
    forceLegitimacy: 2,
    forceLoss: 0.1,
    forceFear: 20,
    aiChance: 0.15,
  },
  eventChance: { max: 0.35 },
  chains: { maxPending: 4 },
  events: {
    barn_raising: {
      name: 'A barn raising',
      text: 'The people of {village} turn out to raise a building for the realm.',
      tone: 'good',
      base: 0,
      weights: { leadership: 0.06, trust: 0.04, hunger: -0.03 },
      effects: { build: true, opinion: 2, unrest: -1 },
    },
    scholars_visit: {
      name: 'Travelling scholars',
      text: 'Scholars who like the way {village} is ruled settle for a season and share what they know.',
      tone: 'good',
      base: 0,
      weights: { leadership: 0.04, respect: 0.04, unrest: -0.03 },
      effects: { knowledge: 6, opinion: 1 },
    },
    bumper_harvest: {
      name: 'A fat year',
      text: 'The harvest in {village} is better than anyone remembers, and people give thanks.',
      tone: 'good',
      base: 0.008,
      weights: { leadership: 0.04, hunger: -0.01 },
      effects: { food: 20, pop: 0.03, wealth: 10, opinion: 2 },
    },
    festival: {
      name: 'A festival of thanks',
      text: '{leader} holds a festival in {village}; tempers cool and loyalties warm.',
      tone: 'good',
      base: 0.004,
      weights: { opinion: 0.05, trust: 0.03, unrest: 0.02 },
      effects: { unrest: -2, trust: 3, defiance: -6 },
    },
    volunteers: {
      name: 'Volunteers',
      text: 'Young men of {village} ask to serve the realm.',
      tone: 'good',
      base: 0,
      weights: { leadership: 0.05, respect: 0.04, fear: -0.02 },
      effects: { dev: 'man', respect: 2 },
      minPop: 60,
    },
    boom: {
      name: 'Good trade',
      text: 'Caravans keep stopping in {village}: the market grows.',
      tone: 'good',
      base: 0,
      weights: { leadership: 0.03, trust: 0.03, physical: 0.02, unrest: -0.03 },
      effects: { dev: 'prod', wealth: 15 },
      minPop: 60,
    },
    grain_riot: {
      name: 'A grain riot',
      text: 'Hungry crowds in {village} break open the granary.',
      tone: 'bad',
      base: 0,
      weights: { hunger: 0.12, unrest: 0.05, trust: -0.03 },
      effects: { unrest: 2, food: 6, trust: -4, defiance: 6, wealth: -8 },
      next: {
        months: 1,
        pool: [
          { event: 'riot_crushed', base: 0.1, weights: { presence: 1.2, fear: 0.5, leadership: -0.2 } },
          { event: 'riot_relief', base: 0.1, weights: { trust: 0.5, opinion: 0.4, wealth: 0.8, hunger: -0.3 } },
          { event: 'riot_spreads', base: 0.05, weights: { defiance: 1, hunger: 0.8, unrest: 0.6, leadership: -0.4 }, seasons: [0, -0.1, 0, 0.3] },
          { event: '', base: 0.15, weights: {} },
        ],
      },
    },
    garrison_clash: {
      name: 'Blood in the square',
      text: 'The garrison and the people of {village} come to blows.',
      tone: 'bad',
      base: 0,
      weights: { presence: 0.14, fear: 0.04, defiance: 0.06 },
      effects: { unrest: 2, opinion: -8, trust: -4, garrisonLoss: 0.1, pop: -0.01, defiance: 8, fear: -5 },
      next: {
        months: 1,
        pool: [
          { event: 'martyrs', base: 0.05, weights: { defiance: 0.9, fear: 0.4, respect: -0.3 } },
          { event: 'inquiry', base: 0.05, weights: { leadership: 0.6, respect: 0.6, opinion: 0.3 } },
          { event: '', base: 0.2, weights: {} },
        ],
      },
    },
    tax_strike: {
      name: 'A tax strike',
      text: '{village} will pay nothing more until its grievances are heard.',
      tone: 'bad',
      base: 0,
      weights: { defiance: 0.1, leadership: -0.06, unrest: 0.04 },
      effects: { unrest: 1, authority: -2, respect: -5, spread: 4, wealth: 0 },
      next: {
        months: 2,
        pool: [
          { event: 'strike_broken', base: 0.05, weights: { presence: 1.2, fear: 0.4 } },
          { event: 'strike_deal', base: 0.1, weights: { trust: 0.5, respect: 0.5, opinion: 0.3, defiance: -0.3 } },
          { event: 'strike_revolt', base: 0, weights: { defiance: 1, unrest: 0.7, leadership: -0.5 }, after: { grain_riot: 0.3 } },
          { event: '', base: 0.1, weights: {} },
        ],
      },
    },
    plague: {
      name: 'Plague',
      text: 'Sickness runs through {village}; the dead are many.',
      tone: 'bad',
      base: 0.003,
      weights: { hunger: 0.03 },
      effects: { pop: -0.15, garrisonLoss: 0.2, unrest: 1, killLeader: false, food: -10 },
      next: {
        months: 1,
        pool: [
          { event: 'plague_returns', base: 0.05, weights: { hunger: 0.7, unrest: 0.2 }, seasons: [0, 0, 0.1, 0.4] },
          { event: 'quarantine_thanks', base: 0.05, weights: { leadership: 0.5, trust: 0.5, respect: 0.3 } },
          { event: '', base: 0.2, weights: {} },
        ],
      },
      minPop: 60,
    },
    assassination: {
      name: 'The leader is murdered',
      text: '{leader} of {village} is found dead; many whisper whose hand it was.',
      tone: 'bad',
      base: 0.0005,
      weights: { presence: 0.02, defiance: 0.03, trust: -0.012, opinion: -0.01 },
      effects: { killLeader: true, unrest: 2, fear: 10, defiance: 6 },
    },
    wanderers: {
      name: 'Hungry wanderers',
      text: 'A ragged band camps outside {village} and begs for food.',
      tone: 'good',
      base: 0.004,
      weights: { hunger: -0.01, unrest: -0.01 },
      effects: { food: -3 },
      minPop: 30,
      next: {
        months: 1,
        pool: [
          { event: 'wanderers_settle', base: 0.05, weights: { trust: 0.4, opinion: 0.3, hunger: -0.3, wealth: 0.3 }, seasons: [0.1, 0.1, 0, -0.1] },
          { event: 'wanderers_thieves', base: 0.05, weights: { presence: -0.3, unrest: 0.6, defiance: 0.3 }, seasons: [0, 0, 0, 0.2] },
          { event: '', base: 0.2, weights: {} },
        ],
      },
    },
    wanderers_settle: {
      name: 'The wanderers stay',
      text: 'The wanderers of {village} build huts and join the work.',
      tone: 'good',
      base: 0,
      weights: {},
      chainOnly: true,
      effects: { pop: 0.04, opinion: 1, wealth: 3 },
    },
    wanderers_thieves: {
      name: 'Thieves in the night',
      text: 'The wanderers vanish from {village}, and so do tools and grain.',
      tone: 'bad',
      base: 0,
      weights: {},
      chainOnly: true,
      effects: { food: -5, wealth: -6, trust: -2, unrest: 1 },
    },
    bandit_scouts: {
      name: 'Strangers on the ridge',
      text: 'Armed strangers watch {village} from the ridge and count its doors.',
      tone: 'bad',
      base: 0.003,
      weights: { presence: -0.03, unrest: 0.02, wealth: 0.02 },
      effects: { fear: 2 },
      minPop: 30,
      next: {
        months: 1,
        pool: [
          { event: 'bandit_raid', base: 0.05, weights: { presence: -0.8, wealth: 0.5, leadership: -0.2 }, seasons: [0, 0, 0.1, 0.3] },
          { event: 'bandit_tribute', base: 0.05, weights: { presence: -0.3, fear: 0.4, wealth: 0.3 } },
          { event: 'bandits_repelled', base: 0.05, weights: { presence: 0.9, respect: 0.3, support: 0.3 } },
          { event: '', base: 0.1, weights: {} },
        ],
      },
    },
    bandit_raid: { name: 'A bandit raid', text: 'Bandits strike {village}, take what they can carry and burn a barn.', tone: 'bad', base: 0, weights: {}, chainOnly: true, effects: { wealth: -15, pop: -0.02, food: -8, unrest: 1, trust: -3, garrisonLoss: 0.1 } },
    bandit_tribute: { name: 'Protection money', text: '{village} quietly pays the strangers to leave it alone.', tone: 'bad', base: 0, weights: {}, chainOnly: true, effects: { wealth: -8, respect: -3, fear: 3 } },
    bandits_repelled: { name: 'Bandits driven off', text: 'The people of {village} see the strangers off with spears and pride.', tone: 'good', base: 0, weights: {}, chainOnly: true, effects: { respect: 3, opinion: 2, defiance: -3, fear: -2 } },
    riot_crushed: { name: 'The riot is crushed', text: 'The garrison of {village} puts the hungry crowd down; the streets go quiet.', tone: 'bad', base: 0, weights: {}, chainOnly: true, effects: { fear: 15, pop: -0.01, opinion: -4, trust: -5, defiance: -4, unrest: -1 } },
    riot_relief: { name: 'The granary is opened', text: 'The holder of {village} opens the stores and the hunger eases.', tone: 'good', base: 0, weights: {}, chainOnly: true, effects: { food: 10, wealth: -6, trust: 5, opinion: 3, defiance: -5, unrest: -1 } },
    riot_spreads: { name: 'The riot spreads', text: 'The unrest in {village} turns into open defiance, and neighbouring villages take notice.', tone: 'bad', base: 0, weights: {}, chainOnly: true, effects: { defiance: 12, unrest: 2, authority: -2, spread: 6 } },
    strike_broken: { name: 'The strike is broken', text: 'Soldiers collect the taxes in {village} at spearpoint.', tone: 'bad', base: 0, weights: {}, chainOnly: true, effects: { fear: 12, trust: -6, respect: -3, defiance: -3, wealth: -4 } },
    strike_deal: { name: 'A deal is struck', text: '{leader} and the holder agree terms in {village}; the taxes flow again.', tone: 'good', base: 0, weights: {}, chainOnly: true, effects: { trust: 5, respect: 3, defiance: -8, authority: 1 } },
    strike_revolt: { name: 'The strike turns to revolt', text: '{village} drives out the tax-collectors and bars the gates.', tone: 'bad', base: 0, weights: {}, chainOnly: true, effects: { defiance: 15, unrest: 3, authority: -3, respect: -6, spread: 8 } },
    martyrs: { name: 'Martyrs of the square', text: 'The dead of the clash are buried as heroes in {village}; songs are sung.', tone: 'bad', base: 0, weights: {}, chainOnly: true, effects: { defiance: 10, opinion: -5, spread: 3 } },
    inquiry: { name: 'An honest inquiry', text: 'The holder hears both sides in {village} and punishes the guilty.', tone: 'good', base: 0, weights: {}, chainOnly: true, effects: { trust: 6, respect: 3, defiance: -6, unrest: -1 } },
    plague_returns: { name: 'The sickness returns', text: 'Plague stalks {village} a second time, among the weakened.', tone: 'bad', base: 0, weights: {}, chainOnly: true, effects: { pop: -0.08, food: -6, unrest: 1 } },
    quarantine_thanks: { name: 'Care for the sick', text: 'The care shown to the sick of {village} is remembered.', tone: 'good', base: 0, weights: {}, chainOnly: true, effects: { trust: 4, opinion: 3, respect: 2, unrest: -1 } },
    defiant_stand: {
      name: 'A defiant stand',
      text: '{village} closes its gates to the realm\'s officials.',
      tone: 'bad',
      base: 0,
      weights: { presence: 0.06, defiance: 0.1, fear: -0.03, respect: -0.03 },
      effects: { unrest: 2, authority: -3, respect: -6, spread: 6 },
    },
  },
};
