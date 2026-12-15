// Orders and gifts from the king, and the choice to turn on a bad one. Cards for a
// village leader who serves a king. Favour (-100..100) is how the king sees you; bad
// kings (unjust wars, leaving your land to the enemy) wear it down until you may defect.
import type { GEventDef } from './events';

const E = (d: GEventDef): GEventDef => d;
const DEFECT = { label: 'Turn on the king and join the other side', result: 'You send the king\'s envoy home with his own banner. {village} now stands on the other side of the war.', effects: { defect: true }, ai: 0 } as const;

export const KING_EVENTS: Record<string, GEventDef> = {
  king_muster: E({
    title: 'The king calls the banners',
    text: 'A rider in royal colours reaches {village}: the {ruler} is at war and orders you to send four of your fighting men to the muster.',
    who: 'leader',
    meanDays: 420,
    when: { underKing: true, atWar: true },
    options: [
      { label: 'Send four soldiers', result: 'Four of your men march out under the royal banner. The {ruler} notes your loyalty.', cost: { charMen: 4 }, effects: { char: { favour: 8, prestige: 3 } }, ai: 2 },
      { label: 'Pay 20 gold instead', result: 'The royal clerk counts the coin and shrugs. It will do.', cost: { charGold: 20 }, effects: { char: { favour: 4 } }, ai: 1 },
      { label: 'Stall: "the men are in the fields"', result: 'The rider leaves unhappy. Excuses only work for so long.', effects: { char: { favour: -3 } }, safe: true, ai: 1 },
      { label: 'Refuse outright', result: 'The rider spits in your yard. The village is uneasy: royal anger is not a small thing.', effects: { char: { favour: -12 }, unrest: 8 }, ai: 0 },
    ],
  }),
  king_tax: E({
    title: 'A war tax',
    text: 'The {ruler}\'s collectors arrive in {village} with a ledger: the war must be paid for, and you are asked for 30 gold.',
    who: 'leader',
    meanDays: 480,
    when: { underKing: true, atWar: true },
    options: [
      { label: 'Pay in full (30 gold)', result: 'The collectors leave smiling. Your name is spoken well at court.', cost: { charGold: 30 }, effects: { char: { favour: 7, prestige: 1 } }, ai: 2 },
      { label: 'Pay half (15 gold)', result: 'They accept it, grudgingly.', cost: { charGold: 15 }, effects: { char: { favour: 2 } }, ai: 1 },
      { label: 'Plead poverty', result: 'The collectors note it down. It will be remembered.', effects: { char: { favour: -4 } }, safe: true, ai: 1 },
      { label: 'Send them away empty-handed', result: 'The collectors leave in a fury and the villagers cheer. For now.', effects: { char: { favour: -12, prestige: 2 }, unrest: -5 }, ai: 0 },
    ],
  }),
  king_grain: E({
    title: 'Grain for the army',
    text: 'The king\'s quartermaster demands a share of {village}\'s stores to feed the soldiers in the field.',
    who: 'leader',
    meanDays: 520,
    when: { underKing: true, atWar: true },
    options: [
      { label: 'Fill the wagons', result: 'The wagons roll out heavy. The village tightens its belts; the king remembers who fed his army.', effects: { char: { favour: 6, prestige: 2, food: -15 } }, ai: 2 },
      { label: 'Send a token share', result: 'A few sacks go. It is not much, but it is not nothing.', effects: { char: { favour: 0, food: -5 } }, safe: true, ai: 1 },
      { label: 'Refuse: your people come first', result: 'The quartermaster rides off swearing. The villagers eat well this winter.', effects: { char: { favour: -8, prestige: 1 } }, ai: 0 },
    ],
  }),
  king_unjust: E({
    title: 'A war without cause',
    text: 'The {ruler} has gone to war with no just cause, only greed, and expects {village} to bleed for it. Your people mutter in the market.',
    who: 'leader',
    meanDays: 300,
    when: { underKing: true, atWar: true, unjustWar: true },
    options: [
      { label: 'Back the king, take the spoils', result: 'You wave the banner and promise your people a share of the plunder.', effects: { char: { favour: 3, prestige: -2, gold: 10 } }, ai: 2 },
      { label: 'Grumble and do nothing', result: 'You keep your head down. The war goes on without your blessing.', effects: { char: { favour: -2 } }, safe: true, ai: 1 },
      { label: 'Denounce the war openly', result: 'Word reaches the court. The villagers love you for it; the king does not.', effects: { char: { favour: -12, prestige: 4 }, unrest: -5 }, ai: 0 },
      DEFECT,
    ],
  }),
  king_envoy: E({
    title: 'An envoy from the other side',
    text: 'A cloaked envoy of the enemy slips into {village} at night. He knows how the {ruler} treats you. His masters would give you a crown of your own if you changed sides.',
    who: 'leader',
    meanDays: 220,
    when: { underKing: true, atWar: true, maxFavour: -20 },
    options: [
      { ...DEFECT, label: 'Accept: take their side' },
      { label: 'Report him to the king', result: 'The envoy is caught. The {ruler} is moved by your loyalty.', effects: { char: { favour: 12, prestige: 2 } }, ai: 2 },
      { label: 'Take their gold, give no answer', result: 'You pocket the purse and promise nothing. The envoy slips away.', effects: { char: { gold: 25, favour: -4 } }, safe: true, ai: 1 },
    ],
  }),
  king_abandoned: E({
    title: 'The king never came',
    text: 'Enemy soldiers hold {province}. Your pleas for royal help went unanswered, and the {ruler}\'s banners are nowhere to be seen.',
    who: 'leader',
    meanDays: 250,
    when: { underKing: true, atWar: true, occupied: true },
    options: [
      { label: 'Send another plea', result: 'The messenger rides again. You hear nothing back.', effects: { char: { favour: -2 } }, safe: true, ai: 2 },
      { label: 'Curse the king in the square', result: 'The crowd roars. The news will travel.', effects: { char: { favour: -10, prestige: 3 }, unrest: -8 }, ai: 1 },
      { ...DEFECT, label: 'A king who cannot protect you is no king: defect' },
    ],
  }),
  king_reward: E({
    title: 'The king rewards you',
    text: 'The {ruler} has not forgotten the service of {village}. A royal steward arrives with gifts and asks what you would most like.',
    who: 'leader',
    meanDays: 700,
    when: { underKing: true, minFavour: 30 },
    options: [
      { label: 'A chest of gold', result: 'The steward counts out thirty gold coins onto your table.', effects: { char: { gold: 30 } }, ai: 2 },
      { label: 'Three royal soldiers for your village', result: 'Three seasoned men take up posts in {village}.', effects: { char: { men: 3 } }, ai: 1 },
      { label: 'A title of honour', result: 'A herald reads your name in the royal hall. People repeat it for months.', effects: { char: { prestige: 10, favour: 3 } }, ai: 1 },
    ],
  }),
  king_aid: E({
    title: 'Royal grain for a hungry village',
    text: 'The {ruler} hears that {village} is short of food and sends wagons of grain, asking only for your loyalty.',
    who: 'leader',
    meanDays: 800,
    when: { underKing: true, minFavour: 10 },
    options: [
      { label: 'Accept with thanks', result: 'Full granaries and grateful faces. You owe the crown one.', effects: { char: { food: 20, favour: 3 } }, ai: 2 },
      { label: 'Decline: you will manage', result: 'The wagons turn back. Pride is hard to eat.', effects: { char: { prestige: 2, favour: -1 } }, ai: 0 },
    ],
  }),
};
