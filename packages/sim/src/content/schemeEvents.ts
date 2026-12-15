// Event chains started by schemes and courtesies between villages (Diplomacy tab:
// steal food, spread rumours, lure their people, demand tribute, hold a feast), and
// the cards a caravan sends home from the road. Part of `events.list` in ../config.ts.
// These never come up at random: a scheme, a caravan or another card books them.
// In texts, {realm} is the other village, {n} a number (grain stolen, people...),
// {goods} the caravan's load, {place} where it goes, {offer} what that market pays,
// {cheap} what is cheap there, {buy} how much of it the caravan could bring home.
import type { EventDef } from '../config';

const chain = { chainOnly: true } as const;

export const SCHEME_EVENTS: Record<string, EventDef> = {
  // ---- Stealing food ----
  sch_steal_ok: {
    title: 'The thieves are back',
    text: 'Your thieves slip back before dawn with sacks from the granary of {realm}: about {n} grain. Nobody saw their faces, or so they say.',
    weight: 0,
    trigger: chain,
    options: [
      { label: 'Share it out quietly', result: 'The stolen grain goes into your stores.', effects: { takeN: 'grain', theirEvent: { event: 'sch_robbed', inDays: 0 } }, safe: true },
      {
        label: 'Share it, and go back for more',
        result: 'The grain goes into your stores, and the thieves will try again in a few nights.',
        effects: { takeN: 'grain', theirEvent: { event: 'sch_robbed', inDays: 0 }, followUp: { event: 'sch_steal_ok', inDays: 4, or: { event: 'sch_thieves_missing', chance: 0.5 } } },
      },
      { label: 'Hand it out to the poor', result: 'The stolen grain is handed out to the poorest families at once. They bless your name.', effects: { theirLossN: 'grain', unrest: -6, theirEvent: { event: 'sch_robbed', inDays: 0 } } },
    ],
  },
  sch_thieves_missing: {
    title: 'The thieves did not come back',
    text: 'Your thieves went back to {realm} for more and have not returned. Word on the road is that they were caught.',
    weight: 0,
    trigger: chain,
    options: [
      { label: 'Wait for news', result: 'You wait. What happens to them is up to {realm} now.', effects: { theirEvent: { event: 'sch_caught_thieves', inDays: 0 } }, safe: true },
      { label: 'Send coin to buy them free', result: 'A purse changes hands at night. Your thieves come home, ashamed.', cost: { coin: 20 }, effects: { giveThem: { coin: 20 }, myRegard: -5 } },
    ],
  },
  sch_robbed: {
    title: 'The granary was robbed',
    text: 'Sacks are missing from the granary: about {n} grain. Footprints in the mud lead toward {realm}.',
    weight: 0,
    trigger: chain,
    options: [
      { label: 'Keep a night watch (20 days)', result: 'Men take turns watching the stores at night. Thieves will find it much harder.', effects: { setFlags: { night_watch: 20 }, myRegard: -10 }, safe: true },
      { label: 'Steal it back from them', result: 'Your own thieves set out for {realm}.', effects: { scheme: 'steal', myRegard: -20 } },
      { label: 'Demand they give it back', result: 'A rider goes to {realm} to demand the grain back.', effects: { myRegard: -15, theirEvent: { event: 'sch_return_demand', inDays: 1 } } },
    ],
  },
  sch_return_demand: {
    title: 'They want their grain back',
    text: 'A rider from {realm} stands at your hall. They say your people stole about {n} grain from them and want it back.',
    weight: 0,
    trigger: chain,
    options: [
      { label: 'Deny everything', result: 'You deny it. The rider leaves angry.', effects: { regard: -10 }, safe: true },
      { label: 'Pay them 20 coin for their trouble', result: 'You pay without admitting anything. They take it.', cost: { coin: 20 }, effects: { giveThem: { coin: 20 }, regard: 15 } },
      { label: 'Laugh at them', result: 'The rider is laughed out of your village. {realm} will not forget it.', effects: { regard: -30, unrest: -3 } },
    ],
  },
  sch_caught_thieves: {
    title: 'Thieves caught in the granary',
    text: 'Your guards caught two thieves filling sacks at night. They confess they came from {realm}.',
    weight: 0,
    trigger: chain,
    options: [
      { label: 'Ask a ransom of 25 coin', result: 'A rider takes your demand to {realm}.', effects: { myRegard: -10, theirEvent: { event: 'sch_ransom', inDays: 1 } } },
      { label: 'Hang them as a warning', result: 'The thieves hang by the road to {realm}. Nobody there will forget it.', effects: { theirVillagers: 2, theirUnrest: 8, regard: -30, myRegard: -10, setFlags: { night_watch: 20 } } },
      { label: 'Send them home with a warning', result: 'You send the thieves home with empty sacks and a stern word. {realm} is shamed, and a little grateful.', effects: { regard: 5, myRegard: -5, setFlags: { night_watch: 20 } }, safe: true },
    ],
  },
  sch_ransom: {
    title: 'A ransom for your thieves',
    text: '{realm} holds two of your people, caught stealing. They will let them go for 25 coin.',
    weight: 0,
    trigger: chain,
    options: [
      { label: 'Pay the ransom', result: 'You pay, and your two come home.', cost: { coin: 25 }, effects: { giveThem: { coin: 25 }, regard: 5 } },
      { label: 'Leave them to their fate', result: 'You do not pay. Your two thieves never come home, and their families blame you.', effects: { villagers: -2, unrest: 6, regard: -5 }, safe: true },
    ],
  },
  // ---- Rumours ----
  sch_rumours: {
    title: 'Ugly rumours',
    text: 'People whisper in the square: the hall hoards grain, the elders cheat at the scales. A stranger who came from the direction of {realm} was buying the ale.',
    weight: 0,
    trigger: chain,
    options: [
      { label: 'Let it blow over', result: 'The rumours spread and sour the mood for a while.', effects: { unrest: 10 }, safe: true },
      { label: 'Open the stores for a feast (30 grain)', result: 'A free meal for everyone. Hard to believe the hall hoards grain now.', cost: { grain: 30 }, effects: { unrest: 2 } },
      { label: 'Hunt down the stranger', result: 'The stranger is found and thrown out. People grumble, but less.', effects: { unrest: 5, myRegard: -15 } },
    ],
  },
  sch_agent_caught: {
    title: 'An agent from {realm}',
    text: 'Your watch caught a man from {realm} making trouble: whispering lies and slipping coin to your people.',
    weight: 0,
    trigger: chain,
    options: [
      { label: 'Throw him out', result: 'The man is sent back to {realm} with bruises.', effects: { myRegard: -15 }, safe: true },
      { label: 'Demand an apology', result: 'A rider takes your complaint to {realm}.', effects: { myRegard: -10, theirEvent: { event: 'sch_apology', inDays: 1 } } },
      { label: 'Pay them back in kind', result: 'Your own people set out to spread tales in {realm}.', effects: { myRegard: -20, scheme: 'rumours' } },
    ],
  },
  sch_apology: {
    title: '{realm} wants an apology',
    text: '{realm} caught one of your agents and wants an apology, in coin.',
    weight: 0,
    trigger: chain,
    options: [
      { label: 'Apologise with 20 coin', result: 'You pay and say sorry. They take the coin, and mostly believe you.', cost: { coin: 20 }, effects: { giveThem: { coin: 20 }, regard: 20 } },
      { label: 'Deny it', result: 'You deny it all. They do not believe you.', effects: { regard: -10 }, safe: true },
    ],
  },
  // ---- Luring people ----
  sch_lure_family: {
    title: 'A family from {realm}',
    text: 'A family from {realm}, tempted by your coin and tales of good land, stands at the edge of your village with their cart: {n} of them.',
    weight: 0,
    trigger: chain,
    options: [
      { label: 'Welcome them', result: 'The family settles in. {realm} will notice they are gone.', effects: { villagers: 2, theirVillagers: 2, theirEvent: { event: 'sch_lost_family', inDays: 0 } } },
      { label: 'Send them back', result: 'You send them home. Your coin is spent, but {realm} hears of your honesty.', effects: { regard: 5 }, safe: true },
    ],
  },
  sch_lost_family: {
    title: 'A family left',
    text: 'A whole family packed their cart and left for {realm}. People say they were paid to go.',
    weight: 0,
    trigger: chain,
    options: [
      { label: 'Let them go', result: 'They are gone. Life goes on.', effects: { myRegard: -10 }, safe: true },
      { label: 'Raise pay for those who stay (20 coin)', result: 'A bonus for everyone who stays. Nobody else wants to leave.', cost: { coin: 20 }, effects: { unrest: -5, myRegard: -10 } },
      { label: 'Demand them back', result: 'A rider goes to {realm} to demand your people back.', effects: { myRegard: -15, theirEvent: { event: 'sch_family_demand', inDays: 1 } } },
    ],
  },
  sch_family_demand: {
    title: '{realm} wants its people back',
    text: '{realm} says you stole a family of theirs with coin, and wants them back.',
    weight: 0,
    trigger: chain,
    options: [
      { label: 'Refuse', result: 'They chose to come. You refuse.', effects: { regard: -20 }, safe: true },
      { label: 'Send them back', result: 'The family goes back to {realm}, unhappy.', effects: { villagers: -2, theirVillagers: -2, regard: 10, unrest: 2 } },
    ],
  },
  // ---- Tribute ----
  sch_tribute_demand: {
    title: '{realm} demands tribute',
    text: 'Riders from {realm} come armed. Their leader wants 30 coin and 40 grain "for protection", or else.',
    weight: 0,
    trigger: chain,
    options: [
      { label: 'Refuse', result: 'You send them away with nothing.', effects: { myRegard: -10, theirEvent: { event: 'sch_tribute_refused', inDays: 1 } }, safe: true },
      { label: 'Pay them', result: 'You pay. They ride off pleased, and your people are ashamed.', cost: { coin: 30, grain: 40 }, effects: { giveThem: { coin: 30, grain: 40 }, regard: 10, myRegard: -20, unrest: 4, yields: true } },
    ],
  },
  sch_tribute_refused: {
    title: '{realm} will not pay',
    text: '{realm} refused your demand for tribute. Your soldiers look to you.',
    weight: 0,
    trigger: chain,
    options: [
      { label: 'Let it go', result: 'You let it go. Some of your people think you weak.', effects: { unrest: 3 }, safe: true },
      { label: 'Burn their fields', result: 'Your riders burn fields and barns in {realm}. They lose much of their food, and they will hate you for it.', effects: { theirLoseShare: { '*food': 0.25 }, theirUnrest: 8, regard: -40, myRegard: -10 } },
      { label: 'Declare war on them', result: 'You declare war on {realm}.', effects: { war: true } },
    ],
  },
  // ---- Feast ----
  sch_feast: {
    title: 'Guests from {realm}',
    text: 'Your guests from {realm} have arrived for the feast. Tables groan, ale flows, and their elders look pleased.',
    weight: 0,
    trigger: chain,
    options: [
      { label: 'Toast to friendship', result: 'Toasts and songs late into the night. {realm} thinks better of you.', effects: { regard: 10 }, safe: true },
      { label: 'Arrange a marriage (20 coin)', result: 'A young pair from both villages is wed. One of theirs comes to live with you, and the villages are bound closer.', cost: { coin: 20 }, effects: { regard: 25, villagers: 1, theirVillagers: 1 } },
      { label: 'Loosen their tongues with wine', result: 'Drunk guests talk freely. You learn much about {realm}, though some notice your questions.', effects: { regard: -5, envoyDays: 10 } },
    ],
  },
};

export const CARAVAN_EVENTS: Record<string, EventDef> = {
  car_road: {
    title: 'Bandits on the road',
    text: 'A rider from your caravan of {goods} (bound for {place}): bandits have been seen on the road ahead. The drivers ask what to do.',
    weight: 0,
    trigger: chain,
    options: [
      { label: 'Press on', result: 'The caravan presses on, watching the woods.', effects: { caravan: 'press' }, safe: true },
      { label: 'Hire guards (12 coin)', result: 'Hired swords ride with the caravan. No bandit will try it now.', cost: { coin: 12 }, effects: { caravan: 'guards' } },
      { label: 'Take the long way round', result: 'The caravan turns off onto a longer, quieter road. It will be late, but safer.', effects: { caravan: 'detour' } },
    ],
  },
  car_beasts: {
    title: 'Beasts near the road',
    text: 'Drivers of your caravan of {goods} (bound for {place}) saw fresh tracks and heard howling from a monster camp near the road.',
    weight: 0,
    trigger: chain,
    options: [
      { label: 'Press on, keep close', result: 'The wagons hurry on, drivers gripping their spears.', effects: { caravan: 'press' }, safe: true },
      { label: 'Hire guards (12 coin)', result: 'Hired spears walk beside the wagons. The beasts keep their distance.', cost: { coin: 12 }, effects: { caravan: 'guards' } },
      { label: 'Go round the hills', result: 'The caravan swings wide of the camp. It will be late, but safer.', effects: { caravan: 'detour' } },
    ],
  },
  car_toll: {
    title: 'A toll on the road',
    text: 'Riders from {place} block the road in front of your caravan of {goods} and ask for a toll.',
    weight: 0,
    trigger: chain,
    options: [
      { label: 'Pay the toll (12 coin)', result: 'The toll is paid. Their riders let you pass and even keep the road clear.', cost: { coin: 12 }, effects: { caravan: 'toll' } },
      { label: 'Refuse and push through', result: 'The drivers push past, and the riders do not forget it.', effects: { caravan: 'press' }, safe: true },
      { label: 'Take the long way round', result: 'The caravan turns off onto a longer, quieter road.', effects: { caravan: 'detour' } },
    ],
  },
  car_storm: {
    title: 'A storm on the road',
    text: 'Dark clouds roll over your caravan of {goods} (bound for {place}). The drivers ask whether to shelter.',
    weight: 0,
    trigger: chain,
    options: [
      { label: 'Push through the storm', result: 'The wagons struggle on through mud and rain. Stragglers are easy prey.', effects: { caravan: 'press' }, safe: true },
      { label: 'Shelter and wait it out', result: 'The caravan camps under the trees until the storm passes. It will be a little late.', effects: { caravan: 'shelter' } },
    ],
  },
  car_market: {
    title: 'The caravan reached {place}',
    text: 'Your caravan of {goods} reached {place}. The traders there offer {offer} coin for the lot. {cheap} is cheap here: half the coin would buy about {buy} to bring home.',
    weight: 0,
    trigger: chain,
    options: [
      { label: 'Sell everything ({offer} coin)', result: 'The goods are sold. The caravan heads home with the coin.', effects: { caravan: 'sell' }, safe: true },
      { label: 'Sell, and buy {buy} {cheap}', result: 'The goods are sold and the wagons are loaded with cheap {cheap} for home.', effects: { caravan: 'trade' } },
      { label: 'Wait a few days for a better price', result: 'The caravan waits in {place}. The price may rise, or fall, and the road gets no safer.', effects: { caravan: 'wait' } },
      { label: 'Bring the goods home unsold', result: 'The caravan turns round with its goods.', effects: { caravan: 'turnBack' } },
    ],
  },
};
