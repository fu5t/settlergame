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
  | 'support'; // how firmly the villagers accept their leader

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
  /** Local events, chosen by stats. */
  eventChance: { max: number };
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
    },
    garrison_clash: {
      name: 'Blood in the square',
      text: 'The garrison and the people of {village} come to blows.',
      tone: 'bad',
      base: 0,
      weights: { presence: 0.14, fear: 0.04, defiance: 0.06 },
      effects: { unrest: 2, opinion: -8, trust: -4, garrisonLoss: 0.1, pop: -0.01, defiance: 8, fear: -5 },
    },
    tax_strike: {
      name: 'A tax strike',
      text: '{village} will pay nothing more until its grievances are heard.',
      tone: 'bad',
      base: 0,
      weights: { defiance: 0.1, leadership: -0.06, unrest: 0.04 },
      effects: { unrest: 1, authority: -2, respect: -5, spread: 4, wealth: 0 },
    },
    plague: {
      name: 'Plague',
      text: 'Sickness runs through {village}; the dead are many.',
      tone: 'bad',
      base: 0.003,
      weights: { hunger: 0.03 },
      effects: { pop: -0.15, garrisonLoss: 0.2, unrest: 1, killLeader: false, food: -10 },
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
