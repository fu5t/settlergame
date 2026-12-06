// Grand campaign events: cards with choices, as data. Filled in G7.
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
  dev?: { tax?: number; prod?: number; man?: number };
  /** Flags with days they last (0 = for good). */
  flags?: Record<string, number>;
  /** Another event after some days. */
  followUp?: { event: string; days: number };
  /** Change the province's or the nation's religion. */
  convert?: 'province' | 'nation';
  /** Rebels rise in the province (regiments). */
  rebels?: number;
  /** Policy shifts. */
  policy?: Record<string, number>;
}

export interface GEventOption {
  label: string;
  result: string;
  cost?: { gold?: number; authority?: number; manpower?: number };
  effects: GEventEffect;
  safe?: boolean;
  /** The computer's preference (higher = more likely to pick it). */
  ai?: number;
}

export interface GEventDef {
  title: string;
  text: string;
  /** Mean days between occurrences for a nation that qualifies (rolled monthly). */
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
    /** Needs a province with this magic school at affinity >= 2, or this building. */
    magic?: string;
    building?: string;
    /** Knowledge levels needed. */
    levels?: Record<string, number>;
    minPolicy?: Record<string, number>;
    maxPolicy?: Record<string, number>;
    chainOnly?: boolean;
    once?: boolean;
    /** Needs an estate with influence at least this and loyalty at most that. */
    estateAngry?: string;
  };
  options: GEventOption[];
}

export const EVENTS: Record<string, GEventDef> = {};
