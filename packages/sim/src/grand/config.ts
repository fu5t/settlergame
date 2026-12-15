// THE ONE PLACE FOR GRAND CAMPAIGN NUMBERS AND CONTENT.
// Terrain, goods, faiths, magic schools, governments, estates, buildings,
// units and knowledge are data here; rules code reads them. Everything named
// here is original to this game (inspired by how grand strategy games work,
// not copied from any of them).
import type { GTerrain } from '@game/shared';
import { VILLAGES, type VillageConfig } from './villageConfig';
import { PEOPLES, type PeoplesConfig } from '../content/peoples';
import { KNOWLEDGE, type KnowledgeConfig } from './content/knowledge';
import { EVENTS, type GEventDef } from './content/events';
import { UNITS, type UnitDef } from './content/units';

export interface TerrainDef {
  name: string;
  color: string;
  /** Base development (tax, production, manpower) of a province of this terrain. */
  dev: [number, number, number];
  /** Movement cost for armies (days per province is army.daysPerProvince times this). */
  move: number;
  /** Defender's bonus in battle (share of extra damage), and extra fort level. */
  defence: number;
  fort: number;
  /** Supply: how many regiments the land can feed before attrition. */
  supply: number;
  /** Map generation: cost of growing a province across it. */
  growCost: number;
  /** Magic affinity this terrain lends to schools. */
  magic: Record<string, number>;
  /** Trade goods likely here (weights). */
  goods: Record<string, number>;
}

export interface GoodDef {
  name: string;
  price: number;
  color: string;
  /** What it does for the owner beyond money (shown in tooltips). */
  note?: string;
}

export interface ReligionDef {
  name: string;
  color: string;
  desc: string;
  /** Races that usually follow it. */
  races: string[];
  /** Bonuses for nations of this faith: knowledge speed by field, and other modifiers. */
  learning: Record<string, number>;
  mods: Record<string, number>;
}

export interface SchoolDef {
  name: string;
  /** 'tech' fields and 'magic' schools both are learned like knowledge. */
  kind: 'tech' | 'magic';
  color: string;
  desc: string;
}

export interface WonderDef {
  name: string;
  desc: string;
  school: string;
  /** Extra affinity (on top of terrain) for that school, and other effects for the owner. */
  power: number;
  mods: Record<string, number>;
}

export interface GovernmentDef {
  name: string;
  desc: string;
  /** Title of the ruler. */
  ruler: string;
  /** Estates this government has. */
  estates: string[];
  mods: Record<string, number>;
  /** Name pattern: {name} is replaced. */
  title: string;
}

export interface PolicyDef {
  name: string;
  /** What -100 and +100 mean. */
  low: string;
  high: string;
  desc: string;
  /** Effects at +100 (scaled linearly; at -100 the opposite sign). */
  mods: Record<string, number>;
  /** Estates that like the high side (+) or the low side (-). */
  estates: Record<string, number>;
  /** Starting lean by race (slight), added to a small random start. */
  raceLean: Record<string, number>;
}

export interface DecisionDef {
  name: string;
  desc: string;
  /** Who may take it: the ruler, or a lord/councillor acting in their own lands. */
  by: 'ruler' | 'lord';
  cost: { gold?: number; authority?: number; prestige?: number };
  /** Nudges to government values (shown before choosing). */
  shift: Record<string, number>;
  /** Other effects. */
  effects: { stability?: number; legitimacy?: number; prestige?: number; estate?: Record<string, { loyalty?: number; influence?: number }>; unrest?: number; favour?: number };
  /** Requirements: government values in a range, knowledge levels, days between uses. */
  needs?: { minPolicy?: Record<string, number>; maxPolicy?: Record<string, number>; levels?: Record<string, number>; rank?: string };
  cooldownDays: number;
}

export interface EstateDef {
  name: string;
  desc: string;
  /** Which races' people make up this estate when present (empty = anyone). */
  races: string[];
  /** Effects scaled by loyalty and influence. */
  loyalMods: Record<string, number>;
  /** Learning bonus to these fields while loyal. */
  learning: Record<string, number>;
}

export interface PrivilegeDef {
  name: string;
  estate: string;
  desc: string;
  loyalty: number;
  influence: number;
  mods: Record<string, number>;
}

export interface GBuildingDef {
  name: string;
  desc: string;
  cost: number;
  days: number;
  /** Knowledge needed (field: level). */
  needs: Record<string, number>;
  mods: Record<string, number>;
  /** Only where the province has this terrain or this magic affinity. */
  terrain?: GTerrain[];
  magic?: string;
  coastal?: boolean;
}

export interface TraitDef {
  name: string;
  desc: string;
  mods: Record<string, number>;
}

export interface PersonalityDef {
  name: string;
  /** How much the computer likes war, building, alliances and knowledge (0..2). */
  war: number;
  build: number;
  ally: number;
  learn: number;
  /** Where this kind of ruler would like the government values to be (-100..100). */
  values?: Record<string, number>;
}

export interface LairDef {
  name: string;
  monsters: string;
  terrain: GTerrain[];
  /** Units it fields (GrandConfig.units keys) and loot when cleared. */
  unit: string;
  loot: number;
}

export interface RankDef {
  name: string;
  desc: string;
  /** Order on the ladder (0 = lowest). */
  tier: number;
  /** Needed to be granted this rank by petition: prestige and favour with the ruler. */
  prestige: number;
  favour: number;
  /** Monthly influence and the share of their province's taxes they keep. */
  taxShare: number;
  /** How many times a village's usual levy (soldiers x men per soldier) this rank can raise for the realm's war. */
  levyMult?: number;
}

export interface AmbitionDef {
  name: string;
  desc: string;
}

export interface FactionGoalDef {
  name: string;
  desc: string;
  /** What happens if the crown gives in to the ultimatum. */
  concession: string;
}

export interface GrandConfig {
  peoples: PeoplesConfig;
  ranks: Record<string, RankDef>;
  ambitions: Record<string, AmbitionDef>;
  factionGoals: Record<string, FactionGoalDef>;
  /** The player's start and climb. */
  player: {
    /** Village coin for one gold in your purse (both ways). */
    coinPerGold: number;
    /** Starting gold, prestige and favour of a new village leader, and the size of their village. */
    gold: number;
    prestige: number;
    favour: number;
    villagePop: number;
    /** Share of village income paid to the nation as tribute when paying. */
    tribute: number;
    /** Favour gained per month while paying tribute, lost while withholding. */
    tributeFavour: number;
    withholdFavour: number;
    /** Favour per gold given to the crown as a gift. */
    giftFavour: number;
  };
  map: {
    w: number;
    h: number;
    seaLevel: number;
    /** Cells between province seeds (land) and sea-zone seeds. */
    provinceSpacing: number;
    seaSpacing: number;
    minProvinceCells: number;
    regionSize: number;
  };
  terrainOrder: GTerrain[];
  terrains: Record<GTerrain, TerrainDef>;
  goods: Record<string, GoodDef>;
  religions: Record<string, ReligionDef>;
  schools: Record<string, SchoolDef>;
  wonders: Record<string, WonderDef>;
  /** How races spread over the map: share of land and favoured terrain (weights). */
  homelands: Record<string, { share: number; terrain: Partial<Record<GTerrain, number>>; subByTerrain: Partial<Record<GTerrain, string>> }>;
  nations: {
    /** Target number of nations, their size range in provinces, and share of land left wild. */
    count: number;
    size: [number, number];
    wildShare: number;
    startYear: number;
    startTreasury: number;
  };
  governments: Record<string, GovernmentDef>;
  /** Default government by race. */
  raceGovernment: Record<string, string[]>;
  policies: Record<string, PolicyDef>;
  /** How government values move on their own: share of the gap to the nation's lean closed per year. */
  policyDrift: number;
  decisions: Record<string, DecisionDef>;
  estates: Record<string, EstateDef>;
  privileges: Record<string, PrivilegeDef>;
  buildings: Record<string, GBuildingDef>;
  traits: Record<string, TraitDef>;
  personalities: Record<string, PersonalityDef>;
  lairs: Record<string, LairDef>;
  /** Ages of the world: entered when any realm reaches this engineering (tech) level. */
  ages: { name: string; tech: number; desc: string }[];
  /** The village layer: control, leadership standing, directives and local events (see villageConfig.ts). */
  villages?: VillageConfig;
  /** Tasks from the crown for village leaders: chance a month, days to do them, favour lost for failing or refusing. minHall = village hall level needed before the crown asks anything; graceDays = extra time when an ask can't be met yet (once); menShare/goldShare = largest share of the village's fit soldiers / coin an ask may take. */
  tasks?: { monthlyChance: number; lairDays: number; otherDays: number; failFavour: number; refuseFavour: number; minHall?: number; graceDays?: number; menShare?: number; goldShare?: number };
  /** Peoples on the move: chance per year, how war-torn or crowded a land must be, how far they walk, how many go. */
  migration?: { yearlyChance: number; devastation: number; crowded: number; maxSteps: number; people: [number, number]; foundRealm: number; welcome: number };
  /** Players' war bands: how far from home they may go (map cells), days per province, fighting. */
  band: { range: number; daysPerProvince: number; powerPerMan: number; dailyLoss: number; dailyDamage: number; breakAt: number; /** Hired swords: gold per man, men per hire, at most this many times your own soldiers. */ mercCost?: number; mercBatch?: number; mercRatio?: number; /** At war the band marches as an army: men in it per village soldier, and how much further it may go. */ menPerSoldier?: number; warRange?: number; /** Standing in a province someone looks inside, the band is there as real squads: at most this many soldiers, carrying this much food. */ siteMax?: number; siteFood?: number };
  knowledge: KnowledgeConfig;
  units: Record<string, UnitDef>;
  events: Record<string, GEventDef>;
  economy: {
    /** Gold per point of tax development per month, and per point of production times good price. */
    taxPerDev: number;
    prodPerDev: number;
    /** Men per point of manpower development (yearly regrowth is a share of the max). */
    menPerDev: number;
    manpowerRegrowYears: number;
    /** Monthly upkeep per regiment (gold), per fort level, and the cost of developing a province. */
    regimentUpkeep: number;
    fortUpkeep: number;
    developCost: number;
    developCostGrowth: number;
    /** Provinces of a different race or faith pay less and are more restless. */
    foreignRaceTax: number;
    foreignFaithTax: number;
    /** Monthly authority from the ruler's skills and legitimacy. */
    authorityBase: number;
    authorityCap: number;
    /** Monthly loan interest when the treasury is negative. */
    debtInterest: number;
    /** Province distance from the capital beyond which tax and control fall (messenger delay). */
    controlRange: number;
    controlFalloff: number;
  };
  army: {
    regimentSize: number;
    /** Days to cross a plain province; terrain multiplies. */
    daysPerProvince: number;
    /** Men lost per month per regiment over supply. */
    attrition: number;
    /** Days to siege a level-1 fort; each level adds this many. */
    siegeDays: number;
    siegePerFort: number;
    /** Morale lost per day of battle and recovered per day out of battle. */
    moraleRecover: number;
    battleWidth: number;
    /** Recruiting takes this many days. */
    recruitDays: number;
    recruitCost: number;
    /** Regiments a nation can keep without extra cost: base plus per point of development. */
    forceLimitBase: number;
    forceLimitPerDev: number;
    /** Battle: men killed per point of damage, morale lost per share of men lost, pursuit losses, longest battle. */
    battleKill: number;
    moraleLoss: number;
    pursuit: number;
    maxRounds: number;
    /** Gold to settle a cleared wild province. */
    settleCost: number;
  };
  revolt: {
    /** Unrest at which rebels may rise, and the monthly chance per point above it. */
    threshold: number;
    chancePerUnrest: number;
    /** Rebels at the start: a base plus men per point of development; monthly growth. */
    startMen: number;
    menPerDev: number;
    growth: number;
    /** Months until unchecked rebels get what they want. */
    winMonths: number;
    /** Days of calm after a rising is crushed. */
    calmDays: number;
  };
  war: {
    /** Monthly war score for occupying the war goal, and per battle won. */
    goalScore: number;
    battleScore: number;
    occupyScorePerDev: number;
    /** Days of truce after peace. */
    truceDays: number;
    /** Weariness per month at war, and the stability/unrest it causes. */
    wearinessPerMonth: number;
    /** War declarations without a claim cost stability and prestige. */
    noClaimStability: number;
    /** Armies gathering at a border are visible: AI warns its allies this many days ahead. */
    mobiliseWarnDays: number;
    /** A war with little happening ends in a white peace after this many days. */
    whitePeaceDays: number;
    /** Monthly chance per point of lair threat that monsters raid a neighbouring province. */
    lairRaid: number;
    /** Lairs that always exist somewhere in the world (new ones appear each year below this). */
    minLairs: number;
    /** War score needed to take the loser's capital as well, or the whole realm when all of it is occupied. */
    capitalScore: number;
    annexScore: number;
    /** Peace deals: gold you can demand per point of war score, and how far behind the other side may be and still take a white peace. */
    peaceGoldPerScore: number;
    peaceWhiteMax: number;
    /** Lairs this strong may pour out a horde (monthly chance); hordes ravage a province, then move on after some months. */
    hordeThreat: number;
    hordeChance: number;
    hordeMenPerThreat: number;
    hordeMonths: number;
    hordeLoot: number;
  };
  /** Peace deal terms beyond land and gold: what each costs in war score and what it does. */
  peace: {
    /** Handing a province back to an ally with a core there, or setting it free, costs this share of what taking it yourself would. */
    returnCost: number;
    liberateCost: number;
    /** Reparations: share of all the loser's monthly income paid to the winner until the truce ends, and its war score cost. */
    reparationsShare: number;
    reparationsScore: number;
    /** Trade and toll rights: share of the loser's goods and trade income paid each month until the truce ends, plus a forced trade pact; war score cost. */
    tollsShare: number;
    tollsScore: number;
    /** Embargo: war score cost, and how long it lasts when taken as a peace term. Open markets: war score cost (forces a trade pact and lifts embargoes). */
    embargoScore: number;
    openScore: number;
    /** Annul alliances and end rivalries: base war score cost, plus this much per alliance and rivalry broken. */
    annulScore: number;
    annulPerTie: number;
    /** Humiliate: war score cost; prestige the winner gains and the loser loses; war weariness and unrest added to the loser. */
    humiliateScore: number;
    humiliatePrestige: number;
    humiliateWeariness: number;
    humiliateUnrest: number;
    /** A war-weary loser gives way: each point of their weariness (0..20) lets you ask this much more than your war score. */
    wearinessGive: number;
  };
  diplomacy: {
    /** Trade pacts: opinion needed, share of the smaller partner's goods income each earns, bonus for goods you lack, most pacts. */
    tradeOpinion: number;
    tradeShare: number;
    tradeNewGood: number;
    maxTrade: number;
    /** Embargo: days it lasts, opinion the target loses, and the share of its trade-pact income it loses for each embargo on it (up to two). The AI embargoes rivals it dislikes below embargoBelow and lifts it above liftAbove. */
    embargoDays: number;
    embargoOpinion: number;
    embargoCut: number;
    embargoBelow: number;
    liftAbove: number;
    /** Monthly share by which opinion moves toward what race, faith, borders and treaties make it. */
    drift: number;
    /** Opinion a computer ruler needs to accept an alliance or a marriage. */
    allyOpinion: number;
    marryOpinion: number;
    maxAllies: number;
    /** Improving relations: authority cost and opinion gained. Insults: opinion lost, prestige gained. */
    improveAuthority: number;
    improveOpinion: number;
    insultOpinion: number;
    insultPrestige: number;
  };
  ai: {
    /** Days between computer decisions per nation. */
    thinkEvery: number;
  };
  /** How fast the world map's calendar runs against the village: grand days per village day. */
  time: { daysPerVillageDay: number };
  /**
   * What you know of other provinces (0..1). Your own realm's land is known exactly. Elsewhere knowledge
   * starts at base next to your land and falls per province further away; alliances, trade, marriages,
   * military access and good opinion raise it, rivalry and war lower it. Below the show* levels a part
   * of the province panel is hidden; numbers are shown as a range that narrows as knowledge grows.
   */
  intel: {
    base: number;
    lossPerHop: number;
    min: number;
    ally: number;
    trade: number;
    marriage: number;
    access: number;
    /** Knowledge per point of their opinion of your realm (200 opinion = +0.2). */
    perOpinion: number;
    rival: number;
    war: number;
    /** Knowledge needed to see: who holds it, its buildings, what it is building now, armies in it, exact wealth. */
    showLord: number;
    showBuildings: number;
    showProject: number;
    showArmies: number;
    exactAt: number;
    /** Your own spies: a full network in a realm adds `weight` to what you know of each of its provinces. Each payment of `gold` grows it by `gain` (if not caught: `caught` chance, and they like your realm `caughtOpinion` less); it fades `decayPerMonth`. */
    network: { weight: number; gold: number; gain: number; caught: number; caughtOpinion: number; decayPerMonth: number };
  };
  /** Subject realms (vassals): won by a peace term or offered in peace, then managed by the overlord. */
  subjects: {
    /** Subjugate peace term: base war score cost, plus this much times their size as a share of yours (a realm half your size adds half of it). */
    score: number;
    scorePerSize: number;
    /** A realm bigger than this share of yours cannot be made a subject. */
    maxSize: number;
    /** Tribute share of the subject's monthly income it starts at, the lowest and highest you may set, and the step of each change. */
    tribute: number;
    tributeMin: number;
    tributeMax: number;
    tributeStep: number;
    /** Loyalty 0..100: where a new subject starts, what it settles toward, and how fast (share per month). */
    loyaltyStart: number;
    loyaltyBase: number;
    loyaltyDrift: number;
    /** What pulls the settling point down: per point of tribute share (0.1 = 10%), per share of the overlord's size the subject has, while being integrated. Prestige of the overlord (0..100) adds this much per point. */
    loyaltyPerTribute: number;
    loyaltyPerSize: number;
    loyaltyIntegrating: number;
    loyaltyPrestige: number;
    /** Below this loyalty a subject at least `breakSize` of its overlord's size may break free each month with `breakChance`. */
    breakLoyalty: number;
    breakSize: number;
    breakChance: number;
    /** Integration: loyalty needed to start, years it takes per 10 development of the subject, authority it costs each month. */
    integrateLoyalty: number;
    integrateYearsPer10Dev: number;
    integrateAuthority: number;
    /** Calling levies: share of the subject's manpower sent to the overlord, loyalty it costs, days before it can be done again. */
    levyShare: number;
    levyLoyalty: number;
    levyDays: number;
    /** Changing tribute costs or gives this much loyalty per step (raising costs, lowering gives). */
    tributeLoyalty: number;
    /** Releasing a subject: opinion it gains of you. */
    releaseOpinion: number;
    /** Offer vassalage in peace: they accept if your realm is at least `offerSize` times theirs and they like you at least `offerOpinion`, or fear a bigger neighbour. Costs `offerAuthority`. */
    offerSize: number;
    offerOpinion: number;
    offerAuthority: number;
    /** Computer winners take a subject instead of land with this chance when they could. */
    aiChance: number;
  };
  /** Pressure on other realms without war. */
  pressure: {
    /** Demand tribute: authority it costs; they pay `share` of their treasury if your realm is at least `size` times theirs and their opinion of you is above `minOpinion`. Refused: their opinion falls `refuseOpinion` and you gain a claim on a border province. Once per `days`. */
    authority: number;
    share: number;
    size: number;
    minOpinion: number;
    refuseOpinion: number;
    days: number;
  };
  /** Schemes: spend part of your spy network in a realm. Each needs `need` network, uses `use` of it and costs `gold` from your purse; `caught` chance they find out (opinion `caughtOpinion`). */
  schemes: {
    caught: number;
    caughtOpinion: number;
    /** Sow discord: unrest added to up to `provinces` of their provinces, and a chance of losing 1 stability. */
    discord: { need: number; use: number; gold: number; unrest: number; provinces: number; stabilityChance: number };
    /** Forge a claim: your realm gains a claim on one of their provinces next to yours. */
    claim: { need: number; use: number; gold: number };
    /** Stir a subject: the loyalty of their subject (the target) to its overlord falls. */
    stir: { need: number; use: number; gold: number; loyalty: number };
  };
  /** Occupation: provinces your side holds in a war pay you a share of their usual taxes each month. */
  occupation: {
    taxShare: number;
  };
}

export const TERRAIN_ORDER: GTerrain[] = ['ocean', 'lake', 'plains', 'farmland', 'forest', 'hills', 'mountains', 'marsh', 'desert', 'steppe', 'tundra'];

const terrains: Record<GTerrain, TerrainDef> = {
  ocean: { name: 'Sea', color: '#1f4a6e', dev: [0, 0, 0], move: 1, defence: 0, fort: 0, supply: 0, growCost: 1, magic: {}, goods: {} },
  lake: { name: 'Lake', color: '#2f6a8e', dev: [0, 0, 0], move: 1, defence: 0, fort: 0, supply: 0, growCost: 1, magic: {}, goods: {} },
  plains: { name: 'Plains', color: '#9ab060', dev: [3, 3, 3], move: 1, defence: 0, fort: 0, supply: 8, growCost: 1, magic: {}, goods: { grain: 4, livestock: 3, cloth: 2, wine: 1, horses: 1 } },
  farmland: { name: 'Farmland', color: '#b8b868', dev: [4, 3, 3], move: 1, defence: 0, fort: 0, supply: 10, growCost: 1, magic: {}, goods: { grain: 5, wine: 2, cloth: 1 } },
  forest: { name: 'Forest', color: '#3f7a3a', dev: [2, 2, 2], move: 1.4, defence: 0.15, fort: 0, supply: 5, growCost: 1.3, magic: { nature: 2 }, goods: { timber: 5, furs: 2, glowcaps: 1, herbs: 2 } },
  hills: { name: 'Hills', color: '#8a8a52', dev: [2, 3, 3], move: 1.5, defence: 0.25, fort: 1, supply: 5, growCost: 1.6, magic: { earth: 1 }, goods: { iron: 3, livestock: 2, copper: 2, wine: 1, stone: 2 } },
  mountains: { name: 'Mountains', color: '#8a8478', dev: [1, 2, 2], move: 2.2, defence: 0.4, fort: 2, supply: 3, growCost: 3, magic: { earth: 2, storm: 1 }, goods: { iron: 3, gems: 2, copper: 2, stone: 3, leystone: 1 } },
  marsh: { name: 'Marsh', color: '#5a7a5a', dev: [1, 1, 2], move: 1.8, defence: 0.2, fort: 0, supply: 3, growCost: 1.8, magic: { nature: 1, shadow: 1 }, goods: { glowcaps: 2, fish: 2, herbs: 2, salt: 1 } },
  desert: { name: 'Desert', color: '#d8c080', dev: [1, 2, 1], move: 1.6, defence: 0.1, fort: 0, supply: 2, growCost: 1.5, magic: { storm: 1, faith: 1 }, goods: { salt: 3, gems: 1, spices: 2, leystone: 1 } },
  steppe: { name: 'Steppe', color: '#b8a868', dev: [2, 1, 3], move: 0.9, defence: 0, fort: 0, supply: 6, growCost: 1, magic: { storm: 1 }, goods: { horses: 4, livestock: 3, salt: 1 } },
  tundra: { name: 'Tundra', color: '#c8ccc0', dev: [1, 1, 1], move: 1.5, defence: 0.1, fort: 0, supply: 2, growCost: 1.4, magic: { storm: 1, shadow: 1 }, goods: { furs: 4, fish: 2, leystone: 1 } },
};

export const DEFAULT_GRAND: GrandConfig = {
  peoples: PEOPLES,
  ranks: {
    elder: { name: 'Village elder', desc: 'You lead one village. The crown barely knows your name.', tier: 0, prestige: 0, favour: -100, taxShare: 0 },
    reeve: { name: 'Reeve', desc: 'The crown\'s officer for your province (an old word for a local royal official). You collect the province\'s taxes and keep 10%, and may raise a few men for the realm.', tier: 1, prestige: 20, favour: 10, taxShare: 0.1, levyMult: 1 },
    lord: { name: 'Lord', desc: 'You hold a province for the crown: its taxes, its levies and its fort are yours to manage.', tier: 2, prestige: 60, favour: 25, taxShare: 0.35, levyMult: 2 },
    count: { name: 'Count', desc: 'You hold a whole region for the crown: up to two more provinces near your village, and their lords answer to you.', tier: 3, prestige: 90, favour: 30, taxShare: 0.4, levyMult: 3 },
    councillor: { name: 'Councillor', desc: 'A seat at the ruler\'s table. You speak on policy, war and succession.', tier: 4, prestige: 140, favour: 45, taxShare: 0.4 },
    ruler: { name: 'Ruler', desc: 'The realm is yours. Now keep it.', tier: 5, prestige: 0, favour: 0, taxShare: 1 },
  },
  ambitions: {
    loyal: { name: 'Loyal servant', desc: 'Wants to serve the crown well and be rewarded.' },
    land: { name: 'Land-hungry', desc: 'Wants more provinces.' },
    power: { name: 'Power-seeker', desc: 'Wants a council seat, or the throne.' },
    wealth: { name: 'Gold-lover', desc: 'Wants riches and low taxes.' },
    faith: { name: 'Zealot', desc: 'Wants the realm to follow the true faith.' },
    freedom: { name: 'Separatist', desc: 'Wants their lands free of the crown.' },
  },
  factionGoals: {
    throne: { name: 'A new ruler', desc: 'Put their candidate on the throne.', concession: 'The ruler steps down for the faction\'s candidate.' },
    liberty: { name: 'Lords\' liberty', desc: 'Less central power: lower centralisation and authority.', concession: 'Centralisation and crown authority fall.' },
    independence: { name: 'Independence', desc: 'Break their provinces away as a new realm.', concession: 'Their provinces become a free realm.' },
    faith: { name: 'True faith', desc: 'Make the realm convert to their faith.', concession: 'The realm converts.' },
    lowtax: { name: 'Lower taxes', desc: 'Cut the crown\'s taxes on lords.', concession: 'Lords keep more of their taxes.' },
  },
  player: { coinPerGold: 4, gold: 25, prestige: 0, favour: 0, villagePop: 20, tribute: 0.2, tributeFavour: 1, withholdFavour: 3, giftFavour: 0.25 },
  map: { w: 200, h: 130, seaLevel: 0.47, provinceSpacing: 6.5, seaSpacing: 17, minProvinceCells: 10, regionSize: 12 },
  terrainOrder: TERRAIN_ORDER,
  terrains,
  goods: {
    grain: { name: 'Grain', price: 2, color: '#e0c860' },
    livestock: { name: 'Livestock', price: 2.2, color: '#a07050' },
    fish: { name: 'Fish', price: 2, color: '#70a0c0' },
    wine: { name: 'Wine', price: 2.8, color: '#8a2a5a' },
    cloth: { name: 'Cloth', price: 3, color: '#c0a0e0' },
    timber: { name: 'Timber', price: 2, color: '#6a4a2a', note: 'Shipbuilding and siege engines.' },
    furs: { name: 'Furs', price: 2.8, color: '#8a6a4a' },
    herbs: { name: 'Herbs', price: 2.5, color: '#6ab060', note: 'Feeds nature magic and healing.' },
    glowcaps: { name: 'Glowcaps', price: 3, color: '#60e0c0', note: 'Luminous fungi prized by alchemists.' },
    iron: { name: 'Iron', price: 3, color: '#7a7a8a', note: 'Arms and armour: cheaper regiments.' },
    copper: { name: 'Copper', price: 2.8, color: '#c87a4a' },
    stone: { name: 'Stone', price: 1.8, color: '#a0a0a0', note: 'Cheaper buildings and forts.' },
    gems: { name: 'Gems', price: 4, color: '#e04a8a' },
    salt: { name: 'Salt', price: 3, color: '#f0f0f0' },
    spices: { name: 'Spices', price: 3.6, color: '#e08a2a' },
    horses: { name: 'Horses', price: 2.6, color: '#b08050', note: 'Cavalry is cheaper.' },
    leystone: { name: 'Leystone', price: 4.5, color: '#8a60e0', note: 'Crystallised magic. Feeds every magic school.' },
  },
  religions: {
    radiance: { name: 'The Radiant Choir', color: '#f0d060', desc: 'Worship of the dawn and the ordered heavens. Priests, cathedrals and a hierarchy that likes stability.', races: ['humans', 'halflings'], learning: { faith: 1.2 }, mods: { stability: 0.5 } },
    ancestors: { name: 'The Ancestor Halls', color: '#b07040', desc: 'Veneration of the honoured dead, carved in stone. Rewards tradition and craft.', races: ['dwarves'], learning: { earth: 1.15, tech: 1.05 }, mods: { buildCost: -0.1 } },
    verdance: { name: 'The Green Covenant', color: '#50b060', desc: 'Pacts with the living forest and its spirits. Strong in nature magic and patience.', races: ['elves'], learning: { nature: 1.25 }, mods: { unrest: -1 } },
    spirits: { name: 'The Spirit Drums', color: '#c05040', desc: 'Shamanic worship of storm, beast and blood. Glory in war and many children.', races: ['orcs'], learning: { storm: 1.2 }, mods: { morale: 0.1 } },
    reason: { name: 'The Lantern Society', color: '#60a0e0', desc: 'Not a god but a method: inquiry, measurement and the written word. Loved by artificers.', races: [], learning: { tech: 1.15, artifice: 1.15 }, mods: { faithLearning: -0.2 } },
    hollow: { name: 'The Hollow Crown', color: '#704a90', desc: 'A whispered cult of death and what lies under it. Feared, persecuted, and powerful.', races: [], learning: { shadow: 1.35 }, mods: { stability: -0.5 } },
  },
  schools: {
    tech: { name: 'Engineering', kind: 'tech', color: '#d09040', desc: 'Tools, mills, roads, siegecraft and, in time, powder and machines.' },
    statecraft: { name: 'Statecraft', kind: 'tech', color: '#c0c060', desc: 'Law, administration, record-keeping and diplomacy.' },
    warfare: { name: 'Warfare', kind: 'tech', color: '#c06050', desc: 'Drill, tactics, arms and armour.' },
    nature: { name: 'Verdant magic', kind: 'magic', color: '#50c070', desc: 'Growth, healing, potions and beasts. Strongest in forests and marshes.' },
    earth: { name: 'Rune magic', kind: 'magic', color: '#b08a50', desc: 'Stone, metal and runes of binding. Strongest among mountains.' },
    artifice: { name: 'Artifice', kind: 'magic', color: '#e0b030', desc: 'Magic bound into devices: golems, lenses, enchanted engines. Grows in rich, built-up provinces.' },
    faith: { name: 'Divine magic', kind: 'magic', color: '#f0e090', desc: 'Miracles through prayer: blessings, wards and healing. Strong at holy sites.' },
    storm: { name: 'Elemental magic', kind: 'magic', color: '#60b0e0', desc: 'Wind, fire and lightning. Strong in wild open lands and high peaks.' },
    shadow: { name: 'Shadow magic', kind: 'magic', color: '#9060c0', desc: 'Necromancy, curses and fear. Raises the dead to fight. Strong in marsh and cold.' },
  },
  wonders: {
    heartwood: { name: 'The Heartwood', desc: 'A tree older than any kingdom; its sap is liquid magic.', school: 'nature', power: 3, mods: { prestige: 0.5 } },
    deepforge: { name: 'The Deepforge', desc: 'A furnace that has burned since the first dwarves; runes cut here never fade.', school: 'earth', power: 3, mods: { buildCost: -0.1 } },
    skyspire: { name: 'The Skyspire', desc: 'A needle of rock where lightning never stops.', school: 'storm', power: 3, mods: { morale: 0.05 } },
    dawnaltar: { name: 'The Dawn Altar', desc: 'Where the first light of the world touched ground.', school: 'faith', power: 3, mods: { stability: 0.5 } },
    blackmere: { name: 'The Blackmere', desc: 'A still black lake that answers whispers.', school: 'shadow', power: 3, mods: {} },
    clockvault: { name: 'The Clockwork Vault', desc: 'A buried city of gears that still turns.', school: 'artifice', power: 3, mods: { prodEff: 0.1 } },
    leywell: { name: 'The Leywell', desc: 'Where three ley lines cross.', school: 'artifice', power: 2, mods: {} },
    mooncairn: { name: 'The Moon Cairn', desc: 'Standing stones that sing on dark nights.', school: 'nature', power: 2, mods: {} },
  },
  homelands: {
    humans: { share: 0.36, terrain: { plains: 3, farmland: 3, hills: 1, forest: 1, steppe: 1 }, subByTerrain: { plains: 'lowlanders', farmland: 'lowlanders', hills: 'highlanders', mountains: 'highlanders', steppe: 'steppefolk', forest: 'lowlanders', tundra: 'highlanders' } },
    dwarves: { share: 0.15, terrain: { mountains: 5, hills: 3 }, subByTerrain: { mountains: 'deep', hills: 'hill', plains: 'hill', desert: 'forge', tundra: 'forge' } },
    elves: { share: 0.14, terrain: { forest: 6, marsh: 1 }, subByTerrain: { forest: 'wood', plains: 'high', farmland: 'high', marsh: 'dusk', hills: 'dusk', tundra: 'dusk' } },
    orcs: { share: 0.2, terrain: { hills: 3, steppe: 3, desert: 2, marsh: 2, mountains: 1, tundra: 1 }, subByTerrain: { mountains: 'mountain', hills: 'mountain', marsh: 'marsh', forest: 'marsh', desert: 'ash', steppe: 'ash', tundra: 'mountain' } },
    halflings: { share: 0.1, terrain: { farmland: 4, plains: 3 }, subByTerrain: { farmland: 'meadow', plains: 'meadow', hills: 'stout', marsh: 'river', forest: 'river' } },
  },
  nations: { count: 34, size: [3, 12], wildShare: 0.15, startYear: 1000, startTreasury: 100 },
  governments: {
    monarchy: { name: 'Monarchy', desc: 'A crowned ruler and an heir. Stable when legitimacy is high.', ruler: 'King', estates: ['nobles', 'clergy', 'burghers'], mods: { stability: 0.5 }, title: 'Kingdom of {name}' },
    holds: { name: 'Clan holds', desc: 'A high thane chosen among the great clans. Loyal clans, slow change.', ruler: 'High Thane', estates: ['clans', 'clergy', 'guilds'], mods: { buildCost: -0.1 }, title: 'Holds of {name}' },
    tribe: { name: 'Warband', desc: 'The strongest leads. Cheap soldiers, fierce raids, fragile when the chief dies.', ruler: 'Warchief', estates: ['clans', 'shamans'], mods: { manpower: 0.25, morale: 0.1, stability: -0.5 }, title: '{name} Horde' },
    republic: { name: 'Merchant republic', desc: 'An elected council of merchants. Trade and gold flow; armies are a cost.', ruler: 'Mayor', estates: ['burghers', 'guilds', 'clergy'], mods: { prodEff: 0.15, manpower: -0.15 }, title: 'Republic of {name}' },
    theocracy: { name: 'Theocracy', desc: 'Ruled by the high priest. Faith is strong; reformers are not welcome.', ruler: 'High Priest', estates: ['clergy', 'nobles'], mods: { stability: 1, faithLearning: 0.2 }, title: 'Holy See of {name}' },
    magocracy: { name: 'Magocracy', desc: 'Ruled by the council of mages. Magic flourishes, commoners grumble.', ruler: 'Archmage', estates: ['mages', 'nobles', 'burghers'], mods: { magicLearning: 0.2, unrest: 1 }, title: 'Conclave of {name}' },
    court: { name: 'Elder court', desc: 'An ancient court of long-lived nobles. Wise, proud and slow.', ruler: 'Elder Queen', estates: ['nobles', 'mages', 'clergy'], mods: { prestige: 0.5, magicLearning: 0.1 }, title: 'Court of {name}' },
  },
  raceGovernment: {
    humans: ['monarchy', 'monarchy', 'monarchy', 'republic', 'theocracy'],
    dwarves: ['holds', 'holds', 'monarchy'],
    elves: ['court', 'court', 'magocracy'],
    orcs: ['tribe', 'tribe', 'tribe', 'monarchy'],
    halflings: ['republic', 'republic', 'monarchy'],
  },
  policies: {
    centralisation: { name: 'Centralisation', low: 'Local lords rule', high: 'One law from the capital', desc: 'More control and taxes from far provinces, but the nobles and clans resent it.', mods: { taxEff: 0.2, controlRange: 2, unrest: 1 }, estates: { nobles: -1, clans: -1, burghers: 0.5 }, raceLean: { humans: 5, dwarves: 10, elves: 0, orcs: -15, halflings: -10 } },
    authority: { name: 'Crown and council', low: 'The council decides', high: 'The crown decides', desc: 'A strong ruler acts fast and gathers authority; a strong council keeps the estates happy.', mods: { authority: 0.5, stability: -0.5 }, estates: { nobles: -1, burghers: -0.5, mages: -0.5, clergy: -0.5 }, raceLean: { humans: 5, dwarves: -5, elves: 5, orcs: 15, halflings: -15 } },
    tradition: { name: 'Tradition and innovation', low: 'The old ways', high: 'New ideas', desc: 'Innovation speeds knowledge and change; tradition keeps people calm and loyal.', mods: { learning: 0.15, unrest: 1 }, estates: { clergy: -1, clans: -1, guilds: 0.5, mages: 0.5 }, raceLean: { humans: 5, dwarves: -15, elves: -10, orcs: -5, halflings: 0 } },
    arcana: { name: 'Magic and machines', low: 'Machines and method', high: 'Magic and mystery', desc: 'Leans the nation toward magic schools or toward engineering. A middle course is fine: the further you lean, the stronger that side and the weaker the other.', mods: { magicLearning: 0.3, techLearning: -0.3 }, estates: { mages: 1, guilds: -1, burghers: -0.5 }, raceLean: { humans: -5, dwarves: -10, elves: 15, orcs: 5, halflings: 0 } },
    martial: { name: 'Plough and sword', low: 'Peace and trade', high: 'Arms and glory', desc: 'A martial nation drills better soldiers and raises more men; a peaceful one grows richer.', mods: { morale: 0.15, manpower: 0.2, prodEff: -0.15 }, estates: { nobles: 0.5, clans: 1, burghers: -1 }, raceLean: { humans: 0, dwarves: 5, elves: -5, orcs: 15, halflings: -15 } },
    tolerance: { name: 'Faith and tolerance', low: 'One faith, one people', high: 'Every faith and people welcome', desc: 'Tolerance calms provinces of other races and faiths, and lets them help your knowledge; zeal keeps your own faith strong.', mods: { foreignUnrest: -2, faithLearning: -0.15 }, estates: { clergy: -1, burghers: 0.5 }, raceLean: { humans: 0, dwarves: -10, elves: -5, orcs: -5, halflings: 15 } },
  },
  policyDrift: 0.1,
  decisions: {
    royal_judges: { name: 'Send royal judges to the provinces', desc: 'The crown\'s law everywhere, whatever the lords say.', by: 'ruler', cost: { authority: 40 }, shift: { centralisation: 8 }, effects: { estate: { nobles: { loyalty: -10, influence: -5 }, clans: { loyalty: -10 } } }, cooldownDays: 365 },
    town_charters: { name: 'Grant town charters', desc: 'Let the towns govern themselves for a share of their trade.', by: 'ruler', cost: { authority: 20 }, shift: { centralisation: -6, tolerance: 2 }, effects: { estate: { burghers: { loyalty: 12, influence: 5 } } }, cooldownDays: 365 },
    great_council: { name: 'Call the great council', desc: 'Every estate gets a voice. They like it; your power shrinks.', by: 'ruler', cost: { gold: 30 }, shift: { authority: -8 }, effects: { estate: { nobles: { loyalty: 6 }, clergy: { loyalty: 6 }, burghers: { loyalty: 6 }, mages: { loyalty: 6 }, clans: { loyalty: 6 }, guilds: { loyalty: 6 }, shamans: { loyalty: 6 } }, stability: 1 }, cooldownDays: 540 },
    rule_by_decree: { name: 'Rule by decree', desc: 'Skip the council. Fast, effective and resented.', by: 'ruler', cost: { prestige: 10 }, shift: { authority: 8 }, effects: { stability: -1, legitimacy: -5 }, cooldownDays: 365 },
    found_academy: { name: 'Found an academy', desc: 'Scholars from everywhere, new ideas in the air.', by: 'ruler', cost: { gold: 120 }, shift: { tradition: 7 }, effects: { estate: { clergy: { loyalty: -5 }, mages: { loyalty: 5 }, guilds: { loyalty: 5 } } }, cooldownDays: 730 },
    honour_old_ways: { name: 'Honour the old ways', desc: 'Festivals, ancestors and old law. People feel at home.', by: 'ruler', cost: { gold: 40 }, shift: { tradition: -7 }, effects: { stability: 1, estate: { clergy: { loyalty: 8 }, clans: { loyalty: 8 } } }, cooldownDays: 540 },
    license_mages: { name: 'License the mages', desc: 'Magic becomes a respectable trade, taxed and protected.', by: 'ruler', cost: { authority: 30 }, shift: { arcana: 8 }, effects: { estate: { mages: { loyalty: 12, influence: 8 }, guilds: { loyalty: -5 } } }, cooldownDays: 540 },
    engineering_patents: { name: 'Grant engineering patents', desc: 'Inventors own their inventions. Machines spread.', by: 'ruler', cost: { authority: 30 }, shift: { arcana: -8 }, effects: { estate: { guilds: { loyalty: 12, influence: 8 }, mages: { loyalty: -5 } } }, cooldownDays: 540 },
    standing_army: { name: 'Keep a standing army', desc: 'Paid soldiers all year round. Strong, costly.', by: 'ruler', cost: { gold: 80 }, shift: { martial: 8 }, effects: { estate: { nobles: { loyalty: 5 }, burghers: { loyalty: -8 } } }, cooldownDays: 730 },
    trade_fair: { name: 'Hold a great trade fair', desc: 'Merchants from every realm; swords stay sheathed.', by: 'ruler', cost: { gold: 40 }, shift: { martial: -6 }, effects: { prestige: 5, estate: { burghers: { loyalty: 10 } } }, cooldownDays: 365 },
    edict_tolerance: { name: 'Edict of tolerance', desc: 'Every faith and people may live in peace under the crown.', by: 'ruler', cost: { authority: 40 }, shift: { tolerance: 10 }, effects: { estate: { clergy: { loyalty: -15 }, burghers: { loyalty: 8 } } }, cooldownDays: 730 },
    purge_heresy: { name: 'Purge heresy', desc: 'One faith. Those who disagree are made to agree.', by: 'ruler', cost: { authority: 30 }, shift: { tolerance: -10 }, effects: { estate: { clergy: { loyalty: 15, influence: 5 } }, unrest: 3 }, cooldownDays: 730 },
    local_militia: { name: 'Drill a local militia', desc: 'Your people learn the spear. The crown notices.', by: 'lord', cost: { gold: 20 }, shift: { martial: 2 }, effects: { prestige: 3 }, needs: { rank: 'elder' }, cooldownDays: 180 },
    village_school: { name: 'Open a village school', desc: 'Letters and numbers for the children.', by: 'lord', cost: { gold: 25 }, shift: { tradition: 2 }, effects: { prestige: 3 }, needs: { rank: 'elder' }, cooldownDays: 180 },
    feast: { name: 'Hold a feast for the neighbours', desc: 'Meat, ale and goodwill. People will remember your name.', by: 'lord', cost: { gold: 15 }, shift: {}, effects: { prestige: 5, favour: 2 }, needs: { rank: 'elder' }, cooldownDays: 120 },
  },
  estates: {
    nobles: { name: 'Nobility', desc: 'Landed lords and knights. They lead armies and collect your taxes.', races: [], loyalMods: { morale: 0.1, taxEff: 0.05 }, learning: { warfare: 1.1 } },
    clergy: { name: 'Clergy', desc: 'Priests of the realm\'s faith. They keep the peace and keep records.', races: [], loyalMods: { stability: 0.5, unrest: -1 }, learning: { faith: 1.15, statecraft: 1.05 } },
    burghers: { name: 'Burghers', desc: 'Merchants and townsfolk. Gold, trade and loans.', races: [], loyalMods: { prodEff: 0.1 }, learning: { tech: 1.1 } },
    mages: { name: 'Mages\' circle', desc: 'Wizards, witches and artificers. Magic is their power and their price.', races: [], loyalMods: { magicLearning: 0.15 }, learning: { artifice: 1.1 } },
    clans: { name: 'Great clans', desc: 'The old families and warbands that the ruler leads but does not own.', races: [], loyalMods: { manpower: 0.15, morale: 0.05 }, learning: { warfare: 1.05 } },
    guilds: { name: 'Craft guilds', desc: 'Masters of stone, metal and machine.', races: [], loyalMods: { buildCost: -0.1, prodEff: 0.05 }, learning: { tech: 1.15, earth: 1.05 } },
    shamans: { name: 'Shamans', desc: 'Keepers of spirit, storm and blood.', races: [], loyalMods: { morale: 0.05, unrest: -1 }, learning: { storm: 1.15, nature: 1.05 } },
  },
  privileges: {
    nobles_army: { name: 'Officer corps', estate: 'nobles', desc: 'Only nobles lead your armies.', loyalty: 15, influence: 10, mods: { morale: 0.05 } },
    nobles_tax: { name: 'Exemption from taxes', estate: 'nobles', desc: 'Nobles pay no tax.', loyalty: 20, influence: 10, mods: { taxEff: -0.1 } },
    clergy_schools: { name: 'Church schools', estate: 'clergy', desc: 'The clergy run the schools.', loyalty: 15, influence: 10, mods: { faithLearning: 0.1, techLearning: -0.05 } },
    burghers_charter: { name: 'Town charters', estate: 'burghers', desc: 'Towns govern themselves.', loyalty: 15, influence: 10, mods: { prodEff: 0.05, taxEff: -0.05 } },
    mages_free: { name: 'Free practice', estate: 'mages', desc: 'Magic may be practised without licence.', loyalty: 20, influence: 15, mods: { magicLearning: 0.1, unrest: 1 } },
    clans_raids: { name: 'Right to raid', estate: 'clans', desc: 'The clans may raid neighbours on their own.', loyalty: 20, influence: 10, mods: { manpower: 0.1, stability: -0.5 } },
    guilds_monopoly: { name: 'Guild monopolies', estate: 'guilds', desc: 'Only guild masters may build and smith.', loyalty: 15, influence: 10, mods: { buildCost: -0.05, prodEff: -0.05 } },
    shamans_rites: { name: 'Blood rites', estate: 'shamans', desc: 'The old rites before every battle.', loyalty: 15, influence: 10, mods: { morale: 0.05, prestige: -0.2 } },
  },
  buildings: {
    marketplace: { name: 'Marketplace', desc: '+25% production income here.', cost: 50, days: 180, needs: {}, mods: { localProd: 0.25 } },
    temple: { name: 'Temple', desc: '+25% tax here, less unrest.', cost: 50, days: 180, needs: {}, mods: { localTax: 0.25, localUnrest: -1 } },
    barracks: { name: 'Barracks', desc: '+25% manpower here, recruit faster.', cost: 50, days: 180, needs: {}, mods: { localMan: 0.25 } },
    fort: { name: 'Fortress', desc: '+2 fort level: sieges take much longer. Costs upkeep.', cost: 80, days: 365, needs: { warfare: 1 }, mods: { fort: 2 } },
    workshop: { name: 'Workshop', desc: '+40% production income here.', cost: 80, days: 240, needs: { tech: 1 }, mods: { localProd: 0.4 } },
    library: { name: 'Library', desc: 'Knowledge: +1 point a month in every field, more in this province\'s magic schools.', cost: 90, days: 240, needs: { statecraft: 1 }, mods: { learnPoints: 1 } },
    harbour: { name: 'Harbour', desc: '+30% production income here and cheaper ships later.', cost: 60, days: 240, needs: {}, mods: { localProd: 0.3 }, coastal: true },
    grove: { name: 'Sacred grove', desc: 'Doubles this province\'s Verdant magic and heals nearby armies.', cost: 70, days: 240, needs: { nature: 1 }, mods: { learnSchool: 1 }, magic: 'nature' },
    runeforge: { name: 'Rune forge', desc: 'Doubles this province\'s Rune magic; regiments raised here hit harder.', cost: 90, days: 300, needs: { earth: 1 }, mods: { learnSchool: 1 }, magic: 'earth' },
    tower: { name: 'Mage tower', desc: 'Knowledge in every magic school, more where affinity is strong.', cost: 100, days: 300, needs: { artifice: 1 }, mods: { learnPoints: 1, learnSchool: 1 } },
    cathedral: { name: 'Cathedral', desc: '+50% tax, much less unrest, Divine magic.', cost: 120, days: 365, needs: { faith: 2 }, mods: { localTax: 0.5, localUnrest: -2, learnSchool: 1 } },
    ossuary: { name: 'Bone pit', desc: 'Shadow magic: the dead are kept for later. Neighbours hate it.', cost: 80, days: 240, needs: { shadow: 1 }, mods: { learnSchool: 1, localUnrest: 1 } },
    mine: { name: 'Deep mine', desc: 'Doubles income from iron, copper, gems, stone or leystone here.', cost: 70, days: 300, needs: { tech: 2 }, mods: { localProd: 0.5 }, terrain: ['hills', 'mountains', 'desert'] },
    university: { name: 'University', desc: '+3 knowledge a month in every field.', cost: 200, days: 540, needs: { statecraft: 3 }, mods: { learnPoints: 3 } },
  },
  traits: {
    just: { name: 'Just', desc: 'Fair judgement: less unrest.', mods: { unrest: -1 } },
    cruel: { name: 'Cruel', desc: 'Feared: less unrest, more grievances.', mods: { unrest: -0.5, stability: -0.25 } },
    brave: { name: 'Brave', desc: 'Leads from the front: better morale.', mods: { morale: 0.1 } },
    craven: { name: 'Craven', desc: 'Stays far behind the lines.', mods: { morale: -0.1 } },
    scholar: { name: 'Scholar', desc: 'Loves books: knowledge comes faster.', mods: { learning: 0.1 } },
    greedy: { name: 'Greedy', desc: 'Squeezes every coin.', mods: { taxEff: 0.1, stability: -0.25 } },
    pious: { name: 'Pious', desc: 'Devout: the clergy love them.', mods: { faithLearning: 0.15 } },
    arcane: { name: 'Arcane gift', desc: 'Born with magic in their blood.', mods: { magicLearning: 0.15 } },
    builder: { name: 'Builder', desc: 'Loves stone and plans: cheaper buildings.', mods: { buildCost: -0.15 } },
    charming: { name: 'Charming', desc: 'Other rulers like them.', mods: { opinion: 20 } },
    sickly: { name: 'Sickly', desc: 'Unlikely to live long.', mods: {} },
  },
  personalities: {
    conqueror: { name: 'Conqueror', war: 1.8, build: 0.7, ally: 0.8, learn: 0.7, values: { martial: 60, centralisation: 30, authority: 40 } },
    builder: { name: 'Builder', war: 0.6, build: 1.6, ally: 1, learn: 1.1, values: { centralisation: 30, tradition: 25, martial: -25 } },
    diplomat: { name: 'Diplomat', war: 0.7, build: 1, ally: 1.7, learn: 1, values: { tolerance: 45, martial: -35, authority: -15 } },
    scholar: { name: 'Scholar', war: 0.6, build: 1.1, ally: 1, learn: 1.7, values: { tradition: 55, tolerance: 25 } },
    raider: { name: 'Raider', war: 1.5, build: 0.6, ally: 0.6, learn: 0.6, values: { martial: 65, centralisation: -35, tradition: -35 } },
  },
  band: { range: 60, daysPerProvince: 3, powerPerMan: 10, dailyLoss: 0.1, dailyDamage: 0.8, breakAt: 0.4, mercCost: 6, mercBatch: 5, mercRatio: 2, menPerSoldier: 60, warRange: 140, siteMax: 30, siteFood: 400 },
  lairs: {
    wolves: { name: 'Wolf pack', monsters: 'dire wolves', terrain: ['forest', 'tundra', 'steppe'], unit: 'direwolves', loot: 40 },
    trolls: { name: 'Troll caves', monsters: 'trolls', terrain: ['hills', 'mountains'], unit: 'trolls', loot: 60 },
    undead: { name: 'Barrow of the restless dead', monsters: 'skeletons', terrain: ['marsh', 'tundra', 'desert'], unit: 'skeletons', loot: 50 },
    drakes: { name: 'Drake roost', monsters: 'drakes', terrain: ['mountains', 'desert'], unit: 'drakes', loot: 90 },
    spiders: { name: 'Spider nest', monsters: 'giant spiders', terrain: ['forest', 'marsh'], unit: 'spiders', loot: 45 },
  },
  ages: [
    { name: 'Age of Swords', tech: 0, desc: 'Shield walls, wooden halls and the old magic in the hills.' },
    { name: 'Age of Banners', tech: 3, desc: 'Stone castles, knights and crossbows; kings write laws down.' },
    { name: 'Age of Powder', tech: 5, desc: 'Handguns and printed books: old ways and old magic are challenged.' },
    { name: 'Age of Clockwork', tech: 6, desc: 'Gears and cannon; ships and mages range further than ever.' },
    { name: 'Age of Steam', tech: 8, desc: 'Engines and iron roads: the world speeds up.' },
    { name: 'Age of Industry', tech: 10, desc: 'Factories and mass armies. Magic must find its place in a new world.' },
  ],
  villages: VILLAGES,
  tasks: { monthlyChance: 0.3, lairDays: 300, otherDays: 150, failFavour: 4, refuseFavour: 2, minHall: 2, graceDays: 90, menShare: 0.6, goldShare: 0.5 },
  migration: { yearlyChance: 0.45, devastation: 35, crowded: 16, maxSteps: 9, people: [800, 2600], foundRealm: 1400, welcome: 0.55 },
  knowledge: KNOWLEDGE,
  units: UNITS,
  events: EVENTS,
  economy: {
    taxPerDev: 0.08,
    prodPerDev: 0.035,
    menPerDev: 250,
    manpowerRegrowYears: 8,
    regimentUpkeep: 0.18,
    fortUpkeep: 1,
    developCost: 50,
    developCostGrowth: 0.06,
    foreignRaceTax: 0.25,
    foreignFaithTax: 0.2,
    authorityBase: 2,
    authorityCap: 300,
    debtInterest: 0.02,
    controlRange: 6,
    controlFalloff: 0.06,
  },
  army: {
    regimentSize: 1000,
    daysPerProvince: 8,
    attrition: 0.01,
    siegeDays: 30,
    siegePerFort: 30,
    moraleRecover: 0.06,
    battleWidth: 20,
    recruitDays: 30,
    recruitCost: 10,
    forceLimitBase: 3,
    forceLimitPerDev: 0.12,
    battleKill: 70,
    moraleLoss: 2.6,
    pursuit: 0.15,
    maxRounds: 12,
    settleCost: 40,
  },
  revolt: { threshold: 5, chancePerUnrest: 0.02, startMen: 600, menPerDev: 90, growth: 0.04, winMonths: 18, calmDays: 720 },
  peace: {
    returnCost: 0.6,
    liberateCost: 0.5,
    reparationsShare: 0.15,
    reparationsScore: 15,
    tollsShare: 0.3,
    tollsScore: 10,
    embargoScore: 10,
    openScore: 8,
    annulScore: 5,
    annulPerTie: 5,
    humiliateScore: 10,
    humiliatePrestige: 15,
    humiliateWeariness: 3,
    humiliateUnrest: 4,
    wearinessGive: 1,
  },
  war: {
    goalScore: 2,
    battleScore: 5,
    occupyScorePerDev: 0.6,
    truceDays: 3 * 360,
    wearinessPerMonth: 0.25,
    noClaimStability: 1,
    mobiliseWarnDays: 30,
    whitePeaceDays: 3 * 360,
    lairRaid: 0.006,
    minLairs: 10,
    capitalScore: 70,
    annexScore: 60,
    peaceGoldPerScore: 3,
    peaceWhiteMax: 15,
    hordeThreat: 8,
    hordeChance: 0.15,
    hordeMenPerThreat: 450,
    hordeMonths: 3,
    hordeLoot: 60,
  },
  diplomacy: { tradeOpinion: 20, tradeShare: 0.12, tradeNewGood: 0.5, maxTrade: 4, embargoDays: 90, embargoOpinion: 25, embargoCut: 0.25, embargoBelow: -60, liftAbove: -10, drift: 0.08, allyOpinion: 50, marryOpinion: 15, maxAllies: 3, improveAuthority: 20, improveOpinion: 35, insultOpinion: 50, insultPrestige: 3 },
  ai: { thinkEvery: 10 },
  time: { daysPerVillageDay: 10 },
  intel: { base: 0.8, lossPerHop: 0.12, min: 0.15, ally: 0.3, trade: 0.1, marriage: 0.1, access: 0.05, perOpinion: 0.001, rival: -0.1, war: -0.15, showLord: 0.3, showBuildings: 0.45, showProject: 0.7, showArmies: 0.35, exactAt: 0.9, network: { weight: 0.45, gold: 20, gain: 0.25, caught: 0.2, caughtOpinion: -20, decayPerMonth: 0.05 } },
  subjects: {
    score: 20,
    scorePerSize: 50,
    maxSize: 0.8,
    tribute: 0.15,
    tributeMin: 0,
    tributeMax: 0.4,
    tributeStep: 0.05,
    loyaltyStart: 40,
    loyaltyBase: 70,
    loyaltyDrift: 0.08,
    loyaltyPerTribute: 6,
    loyaltyPerSize: 40,
    loyaltyIntegrating: 20,
    loyaltyPrestige: 0.2,
    breakLoyalty: 25,
    breakSize: 0.5,
    breakChance: 0.15,
    integrateLoyalty: 50,
    integrateYearsPer10Dev: 2,
    integrateAuthority: 2,
    levyShare: 0.4,
    levyLoyalty: 10,
    levyDays: 360,
    tributeLoyalty: 5,
    releaseOpinion: 60,
    offerSize: 3,
    offerOpinion: 60,
    offerAuthority: 40,
    aiChance: 0.3,
  },
  pressure: { authority: 25, share: 0.3, size: 2, minOpinion: -40, refuseOpinion: 30, days: 360 },
  schemes: {
    caught: 0.25,
    caughtOpinion: -30,
    discord: { need: 0.4, use: 0.3, gold: 30, unrest: 3, provinces: 3, stabilityChance: 0.3 },
    claim: { need: 0.5, use: 0.4, gold: 40 },
    stir: { need: 0.4, use: 0.3, gold: 30, loyalty: 20 },
  },
  occupation: { taxShare: 0.5 },
};

export function defaultGrandConfig(): GrandConfig {
  return JSON.parse(JSON.stringify(DEFAULT_GRAND)) as GrandConfig;
}
