// Choice events down a cave: between two stages of a cave expedition the party meets something and the
// player decides how to handle it. They never come up at random (chainOnly): caves.ts books one when a
// stage is won (see caveEvents.ts for how the choice is worked out). Part of `events.list` in ../config.ts.
// `cave.tiers`: 1 Lair, 2 Cave, 3 Deep warren. `cave.boss`: only right before the boss's chamber.
// Each choice has a "hint" (what it is good for) and a "check": the chance it works grows with the party's
// strength against the next fight (edge), with archers (ranged) and with spare soldiers (spare).
// Exactly one choice per event is the safe one (free, taken by itself if nobody decides).
// Numbers: next/boss are strength multipliers, wounds is the share of the party's health lost, loot a multiplier.
import type { CaveOutcome, EventDef, EventOption } from '../configTypes';

const chain = { chainOnly: true } as const;
const T123 = [1, 2, 3];
const T23 = [2, 3];

type Opt = {
  label: string;
  hint: string;
  cost?: Record<string, number>;
  safe?: boolean;
  check?: { base: number; edge?: number; ranged?: number; spare?: number };
  ok: CaveOutcome;
  bad?: CaveOutcome;
};

function option(o: Opt): EventOption {
  return {
    label: o.label,
    result: 'The party acts.',
    ...(o.cost ? { cost: o.cost } : {}),
    ...(o.safe ? { safe: true } : {}),
    effects: { cave: { hint: o.hint, ...(o.check ? { check: o.check } : {}), ok: o.ok, ...(o.bad ? { bad: o.bad } : {}) } },
  };
}

function cave(title: string, text: string, tiers: number[], weight: number, options: Opt[], boss = false): EventDef {
  return { title, text, weight, trigger: chain, cave: { tiers, ...(boss ? { boss: true } : {}) }, options: options.map(option) };
}

export const CAVE_EVENTS: Record<string, EventDef> = {
  cv_fork: cave('A fork in the tunnel', 'The passage splits in two. The wide way is trampled flat by monster feet. The narrow one is silent and dark.', T123, 10, [
    { label: 'Take the wide tunnel', hint: 'Safe, but you march into their teeth.', safe: true, ok: { text: 'The wide tunnel leads straight to the next den. They hear you coming.', next: 1.1 } },
    { label: 'Crawl the narrow way', hint: 'Better with a strong party. A miss means a bad crawl.', check: { base: 0.5, edge: 0.4 }, ok: { text: 'The narrow tunnel comes out behind the sentries. They never see it coming.', next: 0.75 }, bad: { text: 'The narrow way is a trap of loose stone. A few are hurt getting out.', wounds: 0.08, next: 1.05 } },
    { label: 'Send scouts both ways', hint: 'Archers and spare hands help.', check: { base: 0.45, ranged: 0.4, spare: 0.03 }, ok: { text: 'The scouts return with a map in the dust. You pick the quiet way.', next: 0.8 }, bad: { text: 'One scout is spotted. The monsters are waiting.', next: 1.2 } },
  ]),
  cv_collapse: cave('A collapsed passage', 'Rubble blocks the way. Beyond it you can hear dripping, and something shuffling.', T123, 9, [
    { label: 'Go around', hint: 'Safe, but the long way costs time and tempers.', safe: true, ok: { text: 'The detour is long. The monsters have time to gather.', next: 1.15 } },
    { label: 'Dig through', hint: 'A strong party digs fast. A miss means a cave-in.', check: { base: 0.55, edge: 0.3, spare: 0.03 }, ok: { text: 'The rubble gives way, and with it a pocket of old coin.', effects: { resources: { coin: 20 } } }, bad: { text: 'The roof sags and part of it falls on the diggers.', wounds: 0.1 } },
    { label: 'Prop it up with timber (6 wood)', hint: 'Costs wood. Sure and steady.', cost: { wood: 6 }, ok: { text: 'With props in place the party crosses safely and unseen.', next: 0.9 } },
  ]),
  cv_nest: cave('A sleeping nest', 'The next chamber is full of sleeping monsters, curled up on stolen bedding.', T123, 10, [
    { label: 'Wake them and fight', hint: 'Safe: a straight fight.', safe: true, ok: { text: 'Steel rings and they wake angry. A straight fight it is.' } },
    { label: 'Sneak past', hint: 'Needs numbers and calm. A miss wakes them all.', check: { base: 0.4, edge: 0.3, spare: -0.02 }, ok: { text: 'Boots wrapped in rags, the party slips by. Half the nest never wakes.', next: 0.6 }, bad: { text: 'Someone trips on a bone. The whole nest wakes at once.', next: 1.25 } },
    { label: 'Set it alight (4 wood)', hint: 'Costs wood. Smoke does the work.', cost: { wood: 4 }, check: { base: 0.6, edge: 0.2 }, ok: { text: 'The bedding goes up. The monsters stagger out coughing and weak.', next: 0.55 }, bad: { text: 'The fire jumps back on the party. Singed and angry, you fight on.', wounds: 0.08, next: 0.9 } },
    { label: 'Lure a few out and ambush them', hint: 'Archers shine here.', check: { base: 0.4, ranged: 0.5, edge: 0.2 }, ok: { text: 'A thrown stone draws some away. They are cut down in the dark before they can call out.', next: 0.65 }, bad: { text: 'The lure draws too many. They come all at once.', next: 1.3 } },
  ]),
  cv_captives: cave('Captives in a pit', 'Cages of lashed branches hold prisoners from some raid long ago, gaunt but alive. A guard dozes beside them.', T123, 7, [
    { label: 'Leave them', hint: 'Safe, but your people will hear of it.', safe: true, ok: { text: 'You leave them to their fate. It sits badly with the party.', effects: { unrest: 2 } } },
    { label: 'Cut them free', hint: 'A strong party can do it quietly. They may join you.', check: { base: 0.5, edge: 0.3, spare: 0.02 }, ok: { text: 'The prisoners are free before the guard stirs. Two of them will follow you home.', effects: { villagers: 2, unrest: -2 } }, bad: { text: 'The guard wakes. The freed run, but the party takes cuts.', wounds: 0.07, effects: { villagers: 1 } } },
    { label: 'Ask them what is ahead', hint: 'Quick and quiet. They know the next den.', ok: { text: 'The prisoners whisper where the monsters sleep and where they keep watch.', next: 0.8 } },
  ]),
  cv_trapped_chest: cave('A chest with a trap', 'A good chest sits alone in a ring of bones. Wire runs from its lid into the wall.', T123, 8, [
    { label: 'Leave it', hint: 'Safe.', safe: true, ok: { text: 'You step over the bones. Some of the party look back.' } },
    { label: 'Pick the lock slowly', hint: 'A bigger, steadier party has the hands for it.', check: { base: 0.5, spare: 0.04, edge: 0.15 }, ok: { text: 'The wire is cut and the lid lifts: coin and a few good arrowheads.', effects: { resources: { coin: 45, metal: 2 } } }, bad: { text: 'A dart trap fires. It is not deadly but it hurts.', wounds: 0.06 } },
    { label: 'Smash it open', hint: 'Fast, loud and a little costly.', ok: { text: 'The lid splinters. A cloud of dust, a little coin, and an echo that carries far.', wounds: 0.04, next: 1.1, effects: { resources: { coin: 25 } } } },
  ]),
  cv_bad_air: cave('Foul air', 'The air turns thick and sour. Torches gutter, and a soldier coughs and sinks to one knee.', T123, 8, [
    { label: 'Wait for it to clear', hint: 'Safe, but supplies are eaten waiting.', safe: true, ok: { text: 'You wait for the air to turn. Food is eaten and spirits sag.', effects: { resources: { grain: -6, bread: -3, meat: -3 } } } },
    { label: 'Push through', hint: 'Fast, and it hurts.', ok: { text: 'You hold your breath and press on. Several come out green and shaking.', wounds: 0.1, next: 0.9 } },
    { label: 'Burn herbs to clear it (3 herbs)', hint: 'Costs herbs. Clean and quick.', cost: { herbs: 3 }, ok: { text: 'Sweet smoke clears the air, and the party goes on refreshed.', next: 0.95 } },
  ]),
  cv_rivals: cave('Other raiders', 'Torchlight ahead: a gang of bandits has come to rob the same cave. They have not seen you yet.', T123, 7, [
    { label: 'Let them go first', hint: 'Safe: they soften the monsters, but take the best of it.', safe: true, ok: { text: 'You hang back. The bandits go in and the monsters are stirred up for you.', next: 1.1, loot: 0.9 } },
    { label: 'Bribe them to leave (30 coin)', hint: 'Costs coin. Nobody gets hurt.', cost: { coin: 30 }, ok: { text: 'Coin changes hands. The bandits slink out the way they came.' } },
    { label: 'Ambush the bandits', hint: 'A strong party takes their loot. A miss is a bloody scrap.', check: { base: 0.45, edge: 0.4, ranged: 0.2 }, ok: { text: 'The bandits are routed in a moment. Their purses are yours.', effects: { resources: { coin: 50 } }, loot: 1.1 }, bad: { text: 'They fight like cornered rats. You win, but dearly.', wounds: 0.12, effects: { resources: { coin: 20 } } } },
  ]),
  cv_flood: cave('A flooded gallery', 'Black water fills the gallery to the knees. Something small and pale slides away from the torchlight.', T123, 7, [
    { label: 'Turn aside', hint: 'Safe, but another way means another fight.', safe: true, ok: { text: 'You back out and find another way down. It is longer.', next: 1.12 } },
    { label: 'Wade across', hint: 'A good party manages. A miss costs gear and health.', check: { base: 0.6, edge: 0.3 }, ok: { text: 'The water is cold, but it hides your steps. The next den does not hear you.', next: 0.9 }, bad: { text: 'The bottom drops away. Soldiers flounder, and supplies get soaked.', wounds: 0.07, effects: { resources: { grain: -5, bread: -3 } } } },
    { label: 'Float a raft (5 wood)', hint: 'Costs wood. Dry and quiet.', cost: { wood: 5 }, ok: { text: 'A raft of planks carries the party across silently.', next: 0.85 } },
  ]),
  cv_echo: cave('A chamber of echoes', 'The cave opens into a vast hall where every footstep rings. The monsters ahead are bound to hear you.', T123, 8, [
    { label: 'March on', hint: 'Safe. They will be ready.', safe: true, ok: { text: 'The echoes run ahead of you. The next fight is no surprise to them.', next: 1.15 } },
    { label: 'Throw stones to lure them into the open', hint: 'Archers shine. A miss draws more than you wanted.', check: { base: 0.4, ranged: 0.5, edge: 0.2 }, ok: { text: 'The echoes send them the wrong way. You meet only the few that come, and they come one by one.', next: 0.7 }, bad: { text: 'The echoes fool no one. They pour out of every tunnel at once.', next: 1.3, wounds: 0.04 } },
    { label: 'Hug the wall in silence', hint: 'Slow, but they hear nothing.', check: { base: 0.55, edge: 0.2 }, ok: { text: 'Along the wall, step by step. The hall stays quiet.', next: 0.85 }, bad: { text: 'A loose stone clatters down. The hall roars awake.', next: 1.2 } },
  ]),
  cv_shrine: cave('An old shrine', 'A tiny shrine of the old folk: a stone bowl, a few dry petals, a feeling of being watched kindly.', T123, 5, [
    { label: 'Walk on', hint: 'Safe.', safe: true, ok: { text: 'The party passes quietly.' } },
    { label: 'Leave an offering (3 herbs)', hint: 'Costs herbs. Calms and steadies the party.', cost: { herbs: 3 }, ok: { text: 'Soldiers breathe easier. The shrine seems to hum softly.', next: 0.9, effects: { unrest: -2 } } },
    { label: 'Take what is in the bowl', hint: 'A little silver, and an uneasy feeling.', ok: { text: 'You pocket a few old silver rings. The cave grows colder around the party.', wounds: 0.03, next: 1.05, effects: { resources: { coin: 30 } } } },
  ]),
  cv_tired: cave('The party is weary', 'Hours down, the torches burn low and the soldiers trudge. A sharp-eyed sergeant asks for a rest.', T123, 8, [
    { label: 'Press on', hint: 'Safe but the party tires.', safe: true, ok: { text: 'Tired soldiers press on, and their blows land a little softer.', next: 1.1 } },
    { label: 'Rest and eat (8 grain)', hint: 'Costs food. A rested party is hard to beat.', cost: { grain: 8 }, ok: { text: 'The party rests. When they rise, their blows land true.', next: 0.9 } },
    { label: 'Drink the strong spirits (4 coin)', hint: 'Costs coin. Brave but sloppy.', cost: { coin: 4 }, ok: { text: 'A mouthful of spirits and the lads are singing. Brave, and a little sloppy.', next: 0.95, wounds: 0.04 } },
  ]),
  cv_vein: cave('A vein of ore', 'Torchlight glints in a seam of metal running along the wall. There is no time to mine it all.', T123, 6, [
    { label: 'Leave it', hint: 'Safe.', safe: true, ok: { text: 'You note the place and move on.' } },
    { label: 'Chip out what you can', hint: 'A bigger party does it faster. A miss is loud.', check: { base: 0.5, spare: 0.04 }, ok: { text: 'A bagful of good ore is chipped out and stowed.', effects: { resources: { metal: 8 } } }, bad: { text: 'The noise carries. The monsters are ready.', next: 1.15, effects: { resources: { metal: 3 } } } },
  ]),
  cv_secret: cave('A hidden passage', 'A crack in the wall breathes cold air. Behind it a smooth tunnel bends down, past the next den.', T123, 6, [
    { label: 'Ignore it', hint: 'Safe.', safe: true, ok: { text: 'You leave the crack alone.' } },
    { label: 'Squeeze through', hint: 'Skips a fight. A strong party fits; a miss means a nasty fall.', check: { base: 0.4, edge: 0.3 }, ok: { text: 'The tunnel drops past the next den, and the party comes out below it, unseen.', skip: true }, bad: { text: 'The floor gives way and the party tumbles down in a heap.', wounds: 0.1, next: 1.15 } },
  ]),
  cv_webs: cave('Webs across the gallery', 'Thick webs hang across the way, studded with husks. Something with too many legs ticks in the dark.', T23, 8, [
    { label: 'Cut through', hint: 'Safe, but you are stuck cutting when they come.', safe: true, ok: { text: 'You hack through the webs. The party is sticky and slow.', next: 1.1, wounds: 0.03 } },
    { label: 'Burn it all (3 wood)', hint: 'Costs wood. Burns the nest too.', cost: { wood: 3 }, ok: { text: 'The webs burn bright. Whatever hides in them screams and runs.', next: 0.8 } },
    { label: 'Shoot the husks down', hint: 'Archers can bring the web down on them.', check: { base: 0.35, ranged: 0.5 }, ok: { text: 'Arrows cut the cords. The web falls on whatever waits below.', next: 0.7 }, bad: { text: 'The cords hold. The arrows only wake the nest.', next: 1.2 } },
  ]),
  cv_narrows: cave('Ambush in the narrows', 'The tunnel narrows to two abreast. Shapes move on the heights above. You walk into a crossfire.', T23, 7, [
    { label: 'Fall back and regroup', hint: 'Safe, costing some blood and time.', safe: true, ok: { text: 'You fall back under a rain of stones, and charge in better ordered.', wounds: 0.04, next: 1.05 } },
    { label: 'Shields up, advance', hint: 'A strong party shrugs it off.', check: { base: 0.45, edge: 0.4 }, ok: { text: 'Shields up! The stones rattle off, and you come out the far side ready.', next: 0.9 }, bad: { text: 'Shields buckle. The party reaches the end hurt and bloodied.', wounds: 0.1 } },
    { label: 'Charge the heights', hint: 'Risky: a strong party breaks them.', check: { base: 0.35, edge: 0.5 }, ok: { text: 'You storm up the slope and smash the ambushers before they can aim.', next: 0.75 }, bad: { text: 'The slope is slick with filth. The charge falters under their blows.', wounds: 0.14 } },
  ]),
  cv_whispers: cave('Whispers in the stone', 'A thin whispering voice seems to come from the stone, promising riches to those who listen.', T23, 6, [
    { label: 'Plug your ears and go on', hint: 'Safe.', safe: true, ok: { text: 'Wax in the ears of every soldier. The whispers fade.' } },
    { label: 'Listen', hint: 'Treasure, or madness.', check: { base: 0.45, edge: 0.2 }, ok: { text: 'The voice tells of a hidden hoard. You find it.', loot: 1.3, effects: { resources: { coin: 30 } } }, bad: { text: 'The voice tells lies and turns soldier against soldier. A fight breaks out, and the village will hear of it.', wounds: 0.07, effects: { unrest: 4 } } },
  ]),
  cv_door: cave('A sealed door', 'A door of grey stone, carved with old runes, bars the way down. A faint light seeps from the cracks.', T23, 6, [
    { label: 'Turn back to the main tunnel', hint: 'Safe, but the main way is guarded.', safe: true, ok: { text: 'You leave the door alone, and take the main tunnel.', next: 1.1 } },
    { label: 'Break it open', hint: 'A strong party breaks it. A miss brings the roof down.', check: { base: 0.4, edge: 0.4, spare: 0.02 }, ok: { text: 'The door cracks, and behind it lies an old guard room, still full of good steel.', effects: { resources: { metal: 6, coin: 30 } } }, bad: { text: 'The lintel gives way, and the stones hurt the front rank.', wounds: 0.12 } },
    { label: 'Read the runes (4 herbs)', hint: 'Costs herbs. The old folk left their secrets.', cost: { herbs: 4 }, ok: { text: 'The runes yield. Inside lies a bundle of old, well-kept weapons and a safe way past.', effects: { resources: { metal: 4 } }, next: 0.85 } },
  ]),
  // ---- Before the boss's chamber ----
  cv_boss_scout: cave('The lair ahead', 'The tunnel opens on the lair of the cave\'s master. Bones, fresh blood, and heavy breathing.', T123, 10, [
    { label: 'Storm in', hint: 'Safe: a straight fight.', safe: true, ok: { text: 'No tricks. You fall on the beast with everything you have.' } },
    { label: 'Scout the chamber first', hint: 'Archers and veterans find its weakness.', check: { base: 0.45, ranged: 0.4, edge: 0.3 }, ok: { text: 'You find its weak spot, and the way to reach it.', boss: 0.8 }, bad: { text: 'The scouts are seen. The beast is up and roaring.', boss: 1.1 } },
    { label: 'Poison the meat (6 herbs)', hint: 'Costs herbs. Weakens the beast.', cost: { herbs: 6 }, ok: { text: 'You leave a poisoned haunch where it will find it. It eats, and staggers.', boss: 0.75 } },
  ], true),
  cv_boss_roof: cave('A rotten roof', 'Above the lair, long cracks run through the roof. A good strike could bring a section down on whoever lies below.', T123, 8, [
    { label: 'Ignore it', hint: 'Safe.', safe: true, ok: { text: 'You leave the roof as it is and go in.' } },
    { label: 'Bring it down on the beast', hint: 'A strong party can time it. A miss buries your own.', check: { base: 0.4, edge: 0.4, spare: 0.02 }, ok: { text: 'Rock thunders down on the beast. It rises hurt, and furious.', boss: 0.7 }, bad: { text: 'The rock falls early. The party scrambles clear, with injuries.', wounds: 0.14, boss: 0.95 } },
  ], true),
  cv_boss_hoard: cave('The hoard', 'The beast has gone to the far end of its lair. Its hoard lies between you and it, in the open.', T123, 8, [
    { label: 'Leave the hoard', hint: 'Safe.', safe: true, ok: { text: 'You leave the hoard where it lies and go for the beast.' } },
    { label: 'Draw it away from the hoard', hint: 'Archers help. Success means more loot at the end.', check: { base: 0.4, ranged: 0.4, edge: 0.3 }, ok: { text: 'The beast is drawn off. The hoard is unguarded, and you can use it as bait.', loot: 1.35, boss: 0.9 }, bad: { text: 'The beast is not fooled, and falls on you where you stand.', boss: 1.1, wounds: 0.06 } },
    { label: 'Grab what you can now', hint: 'Fast and greedy.', ok: { text: 'Fistfuls of coin, then the beast turns and roars.', effects: { resources: { coin: 45 } }, boss: 1.12 } },
  ], true),
  cv_boss_gift: cave('A gift for the master', 'A rough altar of skulls stands before the lair. Fear has made tribute of everything the monsters took.', T123, 6, [
    { label: 'Smash it', hint: 'Safe, and loud.', safe: true, ok: { text: 'The skulls scatter. The roar from the lair shakes dust from the roof.', boss: 1.08 } },
    { label: 'Leave it a feast (10 grain)', hint: 'Costs food. A feeding beast is slow.', cost: { grain: 10 }, ok: { text: 'Food is left on the altar. The beast eats and grows slow.', boss: 0.85 } },
  ], true),
};
