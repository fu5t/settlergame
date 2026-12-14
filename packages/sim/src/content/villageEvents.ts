// The general village events (merchants, storms, plagues, festivals...). Part of the
// village config: see `events.list` in ../config.ts, which also mixes in the
// people, faith and age events from ./peopleEvents.ts and ./peoples.ts.
import type { EventDef } from '../config';

export const VILLAGE_EVENTS: Record<string, EventDef> = {
  merchant: {
    title: 'A wandering merchant',
    text: 'A merchant with a mule cart stops at the hut. He sells good iron tools and southern spices, and is in no hurry.',
    weight: 3,
    trigger: { minDay: 5 },
    options: [
      { label: 'Buy 4 tools', result: 'You bought 4 tools from the merchant.', cost: { coin: 40 }, effects: { resources: { tools: 4 } } },
      { label: 'Buy spices for a feast', result: 'Spiced stew for everyone. Spirits lift.', cost: { coin: 15 }, effects: { unrest: -8 } },
      { label: 'Send him on his way', result: 'The merchant moved on.', effects: {}, safe: true },
      { label: 'Buy a fine sword', result: 'The merchant unwrapped a fine blade from his cart. It went into the armoury.', cost: { coin: 60 }, effects: { gear: [{ type: 'sword', tier: 2 }] } },
    ],
  },
  wandering_smith: {
    title: 'A wandering smith',
    text: 'A grey-bearded smith with a hammer at his belt asks to use your forge for a season. He promises to leave good work behind.',
    weight: 2,
    trigger: { minDay: 20, buildings: ['smithy'], notFlags: ['smith_hired'] },
    options: [
      { label: 'Hire him (30 coin)', result: 'The smith set to work: two fine tools hang on the wall already. He says he will have something more before he goes.', cost: { coin: 30 }, effects: { gear: [{ type: 'tools', tier: 2, qty: 2 }], setFlags: { smith_hired: 40 }, followUp: { event: 'smith_parting_gift', inDays: 6 } } },
      { label: 'Send him on his way', result: 'The smith shouldered his hammer and left.', effects: {}, safe: true },
    ],
  },
  smith_parting_gift: {
    title: "The smith's parting gift",
    text: 'The wandering smith has finished. Before he leaves he lays his best pieces on the anvil and says: "For a kind host."',
    weight: 0,
    trigger: { chainOnly: true },
    options: [
      { label: 'Thank him', result: 'A masterwork tool and a fine spear join the armoury.', effects: { gear: [{ type: 'tools', tier: 3 }, { type: 'spear', tier: 2 }], unrest: -3 }, safe: true },
      { label: 'Pay him a bonus (20 coin)', result: 'He grinned, and left a fine sword as well.', cost: { coin: 20 }, effects: { gear: [{ type: 'tools', tier: 3 }, { type: 'spear', tier: 2 }, { type: 'sword', tier: 2 }], unrest: -3 } },
    ],
  },
  battlefield_find: {
    title: 'Old battlefield',
    text: 'Ploughmen turned up rusted weapons and armour from some forgotten war. Some of it might be mended at the forge.',
    weight: 1.5,
    trigger: { minDay: 15, once: true },
    options: [
      { label: 'Gather it all', result: 'Crude, worn gear, but the smiths can repair it.', effects: { gear: [{ type: 'spear', tier: 0, qty: 2, dur: 25 }, { type: 'axe', tier: 1, dur: 30 }] } },
      { label: 'Leave the dead in peace', result: 'The field was left alone.', effects: { unrest: -2 }, safe: true },
    ],
  },
  plague_rumour: {
    title: 'Rumour of plague',
    text: 'Travellers say a coughing sickness is spreading in the next valley. People are frightened.',
    weight: 2,
    trigger: { minDay: 12, minPop: 15, notFlags: ['plague_near', 'quarantine'] },
    options: [
      { label: 'Close the roads (10 days)', result: 'The roads are closed. Fewer will fall sick, but people chafe at it.', effects: { setFlags: { quarantine: 10 } } },
      { label: 'Carry on as usual', result: 'Life goes on, and the sickness creeps closer.', effects: { setFlags: { plague_near: 10 }, sicken: 2 } },
      { label: 'Boil water and wait', result: 'People boil their water and keep apart a little.', effects: { setFlags: { plague_near: 5 }, unrest: 2 }, safe: true },
    ],
  },
  bumper_harvest: {
    title: 'A bumper harvest',
    text: 'The fields are heavy with grain this year. There is more than the farmers can carry in.',
    weight: 3,
    trigger: { seasons: [2], buildings: ['farm'] },
    options: [
      { label: 'Bring it all in', result: 'Extra grain brought into store.', effects: { resources: { grain: 50 } }, safe: true },
      { label: 'Hold a harvest feast', result: 'A great feast. Everyone is in good spirits.', effects: { resources: { grain: 20 }, unrest: -12 } },
      { label: 'Sell the surplus to traders', result: 'Traders paid well for the surplus.', effects: { resources: { coin: 40 } } },
    ],
  },
  blight: {
    title: 'Blight in the fields',
    text: 'Black spots are spreading across the crops. If it is not stopped, more of the harvest will rot.',
    weight: 2,
    trigger: { seasons: [1, 2], buildings: ['farm'], notFlags: ['blight'] },
    options: [
      { label: 'Burn the sick fields', result: 'The sick fields were burned. The blight is stopped.', effects: { resources: { grain: -15 } }, safe: true },
      { label: 'Hope it passes', result: 'The blight spread: Fields yield less for 15 days.', effects: { setFlags: { blight: 15 } } },
      { label: 'Hire a hedge-witch', result: 'The hedge-witch muttered over the fields, and the blight withered.', cost: { coin: 25 }, effects: {} },
    ],
  },
  humming_stone: {
    title: 'The humming stone',
    text: 'Quarry workers have broken into a hollow. A pale stone inside hums when you touch it, and nobody wants to work near it.',
    weight: 2,
    trigger: { buildings: ['quarry'], once: true, minDay: 10 },
    options: [
      { label: 'Dig it out', result: 'The stone was carried to the hut. It still hums at night.', effects: { setFlags: { stone_dug: 0 }, unrest: 3, followUp: { event: 'stone_glows', inDays: 5 } } },
      { label: 'Sell it to a scholar', result: 'A scholar from the city paid well for the stone and took it away.', effects: { resources: { coin: 30 } } },
      { label: 'Wall up the hollow', result: 'The hollow was walled up. The quarry goes quiet.', effects: { unrest: -2 }, safe: true },
    ],
  },
  stone_glows: {
    title: 'The stone glows',
    text: 'The humming stone has begun to glow. Children say it whispers. Some want it gone; others want to listen.',
    weight: 1,
    trigger: { chainOnly: true, flags: ['stone_dug'] },
    options: [
      { label: 'Study it', result: 'Your wisest people sit with the stone through the night.', cost: { coin: 10 }, effects: { followUp: { event: 'stone_awakens', inDays: 6 } } },
      { label: 'Bury it in the forest', result: 'The stone was buried deep in the forest.', effects: { clearFlags: ['stone_dug'], threat: 2 }, safe: true },
    ],
  },
  stone_awakens: {
    title: 'Something wakes in the stone',
    text: 'A calm voice speaks from the stone: it was a guardian of this land, and it offers its blessing in return for a home.',
    weight: 1,
    trigger: { chainOnly: true, flags: ['stone_dug'] },
    options: [
      { label: 'Accept the blessing', result: 'The guardian is pleased. The village feels safer, and the monsters stay back.', effects: { setFlags: { stone_blessing: 0 }, threat: -6, resources: { essence: 5 } }, safe: true },
      { label: 'Break the stone', result: 'The stone shattered. A shard of pure essence was left behind, and the forest howled.', effects: { clearFlags: ['stone_dug'], resources: { essence: 15 }, threat: 5, unrest: 6 } },
    ],
  },
  bandits: {
    title: 'Bandits demand tribute',
    text: 'A band of armed men waits at the edge of the fields. They want coin, or they will take what they like.',
    weight: 2,
    trigger: { minDay: 20, minPop: 22 },
    options: [
      { label: 'Pay 25 coin', result: 'The bandits took the coin and left.', cost: { coin: 25 }, effects: { unrest: 3 } },
      { label: 'Refuse: guards to the fields', result: 'The bandits raided the stores. Guards kept the losses down.', effects: { steal: 0.12, unrest: 2 }, safe: true },
    ],
  },
  travelling_healer: {
    title: 'A travelling healer',
    text: 'A healer with a bag of roots and bottles offers to see your sick.',
    weight: 3,
    trigger: { sick: true },
    options: [
      { label: 'Pay her to treat everyone', result: 'The healer treated everyone who was sick.', cost: { coin: 15 }, effects: { cure: 99 } },
      { label: 'Buy her herbs', result: 'You bought a bag of herbs.', cost: { coin: 10 }, effects: { resources: { herbs: 12 } } },
      { label: 'Thank her and decline', result: 'The healer went on her way.', effects: {}, safe: true },
    ],
  },
  storehouse_fire: {
    title: 'Fire!',
    text: 'Smoke is pouring from a storehouse. Wooden roofs nearby could catch.',
    weight: 1.5,
    trigger: { buildings: ['storehouse'], minDay: 15 },
    weightMods: { perFlammable: 0.08, ifBuilt: { well: 0.35 } },
    incident: 'fire',
    options: [
      { label: 'Bucket line!', result: 'A bucket line saved most of it. Some goods burned and the storehouse needs repair.', effects: { loseShare: { '*goods': 0.08 }, damage: 1, sicken: 1 }, safe: true },
      { label: 'Pull it down to stop the spread', result: 'The storehouse was pulled down before the fire spread. Much was lost.', effects: { loseShare: { '*goods': 0.2 }, damage: 1 } },
    ],
  },
  village_fire: {
    title: 'Fire in the village',
    text: 'A cooking fire got out of hand. Flames are climbing a wooden wall.',
    weight: 1,
    trigger: { minDay: 15 },
    weightMods: { perFlammable: 0.1, ifBuilt: { well: 0.35 } },
    incident: 'fire',
    options: [
      { label: 'Everyone to the buckets', result: 'The fire is out. One building needs repair.', effects: { damage: 1, unrest: 2 }, safe: true },
      { label: 'Pay neighbours to help', result: 'Neighbours helped put it out fast. Nothing was badly damaged.', cost: { coin: 15 }, effects: {} },
    ],
  },
  storm: {
    title: 'A storm is coming',
    text: 'Black clouds over the hills. Fishermen say it will be a bad one.',
    weight: 2,
    trigger: { seasons: [1, 2, 3], minDay: 8, notFlags: ['storm'] },
    incident: 'storm',
    options: [
      { label: 'Tie down the roofs', result: 'Roofs held. Fishing and fields are poor for a few days.', cost: { wood: 10 }, effects: { setFlags: { storm: 3 } } },
      { label: 'Shelter and wait', result: 'The storm tore at a roof. Fishing and fields are poor for a few days.', effects: { setFlags: { storm: 3 }, damage: 1 }, safe: true },
    ],
  },
  festival: {
    title: 'The people want a festival',
    text: 'It has been a long season. The villagers ask for a festival with music and food.',
    weight: 2,
    trigger: { seasons: [1, 2], minPop: 15, minDay: 20 },
    options: [
      { label: 'A grand festival', result: 'A grand festival! People will talk of it for weeks.', cost: { grain: 25, coin: 10 }, effects: { unrest: -18 } },
      { label: 'A small one', result: 'A modest evening of songs.', cost: { grain: 10 }, effects: { unrest: -7 } },
      { label: 'No time for that', result: 'No festival this year. People grumble.', effects: { unrest: 5 }, safe: true },
    ],
  },
  pilgrim: {
    title: 'A pilgrim with a new belief',
    text: 'A pilgrim preaches of the Lantern, a god who rewards honest work. Some villagers listen closely.',
    weight: 2,
    trigger: { minDay: 15, once: true },
    options: [
      { label: 'Let her preach', result: 'The Lantern faith spreads. People feel hopeful, for now.', effects: { unrest: -6, setFlags: { new_faith: 0 }, followUp: { event: 'faith_schism', inDays: 20, pool: [
        { event: 'faith_schism', weight: 0.3, perUnrest: 0.04, peopleMult: { dwarves: 1.4, orcs: 1.2 } },
        { event: 'faith_revival', weight: 0.3, perUnrest: -0.02, perStock: { grain: 0.3 }, peopleMult: { halflings: 1.3, elves: 1.2 } },
        { event: 'faith_zealots', weight: 0.1, perUnrest: 0.05, seasonBonus: [0, 0, 0.1, 0.3], peopleMult: { humans: 1.3 } },
      ] } } },
      { label: 'Give her bread and send her on', result: 'The pilgrim moved on.', effects: {}, safe: true },
      { label: 'Drive her out', result: 'The pilgrim was driven out. Some villagers think that was cruel.', effects: { unrest: 4 } },
    ],
  },
  faith_schism: {
    title: 'Old ways and new',
    text: 'Lantern followers and those of the old ways are quarrelling in the fields.',
    weight: 1,
    trigger: { chainOnly: true, flags: ['new_faith'] },
    options: [
      { label: 'Build a shared shrine', result: 'A shrine for both faiths. The quarrel cools.', cost: { stone: 15, coin: 10 }, effects: { setFlags: { shrine: 0 } } },
      { label: 'Let them argue it out', result: 'The quarrel drags on for a while.', effects: { setFlags: { schism: 12 } }, safe: true },
    ],
  },
  deserter: {
    title: 'A deserter asks for shelter',
    text: 'A soldier who ran from a lord\'s army begs to stay. He is strong and willing to work.',
    weight: 2,
    trigger: { minDay: 10, once: true },
    options: [
      { label: 'Take him in', result: 'The deserter joined the village.', effects: { villagers: 1, setFlags: { deserter: 0 }, followUp: { event: 'deserter_hunted', inDays: 10, pool: [
        { event: 'deserter_hunted', weight: 0.4, perUnrest: 0.01 },
        { event: 'deserter_kin', weight: 0.2, perStock: { grain: 0.4 }, seasonBonus: [0.1, 0.1, 0, -0.1] },
        { event: 'deserter_hero', weight: 0.05, perGuard: 0.1, perUnrest: 0.02, seasons: [0, 1, 2] },
        { event: '', weight: 0.1 },
      ] } } },
      { label: 'Turn him away', result: 'The deserter went on alone.', effects: {}, safe: true },
    ],
  },
  deserter_hunted: {
    title: 'Soldiers at the gate',
    text: 'Riders from the lord\'s army are looking for a deserter. They know he is here.',
    weight: 1,
    trigger: { chainOnly: true, flags: ['deserter'] },
    options: [
      { label: 'Pay them to leave', result: 'The riders took the coin and forgot what they saw.', cost: { coin: 20 }, effects: { clearFlags: ['deserter'] } },
      { label: 'Hand him over', result: 'The deserter was taken away. People are uneasy.', effects: { villagers: -1, unrest: 4, clearFlags: ['deserter'] }, safe: true },
    ],
  },
  lost_child: {
    title: 'A child lost in the forest',
    text: 'A girl went berry-picking and has not come back. It is getting dark.',
    weight: 2,
    trigger: { minDay: 8, minPop: 12 },
    options: [
      { label: 'Send a search party', result: 'The search party found her by a stream, and some herbs on the way.', effects: { unrest: -4, resources: { herbs: 4 } } },
      { label: 'Light fires and wait', result: 'She found her own way home at dawn, cold and frightened.', effects: { unrest: 3 }, safe: true },
    ],
  },
  tavern_brawl: {
    title: 'A brawl at the tavern',
    text: 'Two families came to blows over a spilled cup. Benches are broken and both sides want justice.',
    weight: 3,
    trigger: { minDay: 20, buildings: ['tavern'] },
    options: [
      { label: 'Pay for the damage yourself', result: 'You paid for new benches. Both families grumble but shake hands.', cost: { coin: 20 }, effects: { unrest: -4 } },
      { label: 'Close the tavern for a week', result: 'The tavern is shut for a week. Quiet, and sulky.', effects: { unrest: 5 } },
      { label: 'Let them sort it out', result: 'They sorted it out, loudly. A shed was damaged in the scuffle.', effects: { damage: 1, unrest: 2 }, safe: true },
    ],
  },
  wandering_bard: {
    title: 'A wandering bard',
    text: 'A bard with a battered lute offers to play in the square for a few nights, for coin and a bed.',
    weight: 2,
    trigger: { minDay: 15, minPop: 20 },
    options: [
      { label: 'Pay for three nights of songs', result: 'Three nights of songs and dancing. People hum at work.', cost: { coin: 15 }, effects: { unrest: -8 } },
      { label: 'Ask for songs about your village', result: 'The bard will sing of your village on the road. Travellers may come.', cost: { coin: 30 }, effects: { unrest: -4, villagers: 1 } },
      { label: 'No coin for songs', result: 'The bard moved on, singing about stingy villages.', effects: {}, safe: true },
    ],
  },
  old_map: {
    title: 'An old map in the school',
    text: 'A scholar found a map in a donated book. It marks a "cache of the old kings" a day\'s walk away.',
    weight: 2,
    trigger: { minDay: 30, buildings: ['school'], once: true },
    options: [
      { label: 'Send five people to dig', result: 'They came back with an old chest: coins and a little metal.', effects: { resources: { coin: 45, metal: 6 } } },
      { label: 'Sell the map to a collector', result: 'A collector paid well for the map.', effects: { resources: { coin: 25 } }, safe: true },
    ],
  },
  shrine_vision: {
    title: 'A vision at the shrine',
    text: 'A mystic woke in the night speaking of a river of light under the village. The others want to hold a vigil.',
    weight: 2,
    trigger: { minDay: 30, buildings: ['shrine'] },
    options: [
      { label: 'Hold the vigil (5 days)', result: 'The vigil drew mana up from the deep: the shrine hums.', effects: { resources: { mana: 30, herbs: 2 } } },
      { label: 'Call it a bad dream', result: 'The mystics are disappointed, but work goes on.', effects: { unrest: 1 }, safe: true },
    ],
  },
  market_fair: {
    title: 'A travelling fair',
    text: 'A fair of stalls and wagons asks to set up by your market for a few days. They will pay for the ground and buy food.',
    weight: 2,
    trigger: { minDay: 25, minPop: 25, buildings: ['market'] },
    options: [
      { label: 'Welcome them, and sell them bread', result: 'The fair bought bread and paid ground rent. Good days.', effects: { resources: { coin: 50, bread: -20 }, unrest: -3 } },
      { label: 'Charge only ground rent', result: 'The fair paid its ground rent and moved on.', effects: { resources: { coin: 20 } }, safe: true },
    ],
  },
  wedding: {
    title: 'A wedding',
    text: 'Two of your oldest families are joining by marriage. They ask whether the village will hold the feast.',
    weight: 3,
    trigger: { minDay: 20, minPop: 22 },
    options: [
      { label: 'A feast for everyone', result: 'A grand feast: the whole village danced till dawn.', cost: { grain: 25 }, effects: { unrest: -10 } },
      { label: 'A gift from the village', result: 'You sent the couple a cart of wood and a pot of coin.', cost: { coin: 10, wood: 10 }, effects: { unrest: -4 } },
      { label: 'Let the families pay', result: 'A small wedding. The families notice the village gave nothing.', effects: { unrest: 2 }, safe: true },
    ],
  },
  hard_winter_wolves: {
    title: 'Wolves in the snow',
    text: 'Hungry wolves circle the fields at night. Tracks lead toward the dens.',
    weight: 3,
    trigger: { minDay: 90, seasons: [3] },
    options: [
      { label: 'Pay hunters to thin them', result: 'The hunters brought back hides and bones. The dens are quieter.', cost: { coin: 20 }, effects: { resources: { hide: 5, bone: 3 }, threat: -2 } },
      { label: 'Keep everyone indoors at night', result: 'Indoors at night: slower work, but no one is hurt.', effects: { unrest: 3 }, safe: true },
      { label: 'Track them with your soldiers', result: 'Your soldiers follow the tracks into the snow. Find the pack and fight it: it will try to get round your sides.', effects: { hunt: { kind: 'wolves', count: 3, power: 3.5 } } },
      { label: 'Ignore them', result: 'The wolves grow bold, and the dens grow stronger.', effects: { threat: 3 } },
    ],
  },
  mine_collapse: {
    title: 'A tunnel gives way',
    text: 'Part of the mine collapsed with a roar. Two miners are hurt and the shaft is blocked.',
    weight: 2,
    trigger: { minDay: 25, buildings: ['mine'] },
    options: [
      { label: 'Shore it up with good timber', result: 'New beams in the shaft. The miners trust it again.', cost: { planks: 15 }, effects: { sicken: 1, unrest: -2 } },
      { label: 'Dig them out and carry on', result: 'The miners are out, bruised. The shaft is damaged.', effects: { sicken: 2, damage: 1 }, safe: true },
    ],
  },
  rich_vein: {
    title: 'A rich vein',
    text: 'Miners struck a seam of bright ore. Digging it out fast means long hours.',
    weight: 2,
    trigger: { minDay: 25, buildings: ['mine'] },
    options: [
      { label: 'Double shifts for a week', result: 'Long hours, a pile of ore. The miners are tired and grumbling.', effects: { resources: { ore: 30 }, unrest: 4 } },
      { label: 'Dig it out at the usual pace', result: 'The vein will keep. Some good ore already.', effects: { resources: { ore: 10 } }, safe: true },
    ],
  },
  masterwork: {
    title: 'A smith\'s masterwork',
    text: 'Your smith wants to forge a set of fine tools, the kind that last a lifetime. It would eat a lot of metal.',
    weight: 2,
    trigger: { minDay: 30, buildings: ['smithy'] },
    options: [
      { label: 'Give her the metal', result: 'Beautiful tools: the village is proud of them.', cost: { metal: 8 }, effects: { resources: { tools: 8 }, unrest: -2 } },
      { label: 'Ordinary tools will do', result: 'The smith shrugs and goes back to ordinary work.', effects: {}, safe: true },
    ],
  },
  drought: {
    title: 'A dry summer',
    text: 'No rain for weeks. The fields are cracking and the stream is low.',
    weight: 2,
    trigger: { minDay: 30, seasons: [1], notFlags: ['blight'] },
    options: [
      { label: 'Dig ditches from the river', result: 'Hard work with spades, but the fields drink again.', cost: { wood: 20, stone: 10 }, effects: { unrest: 2 } },
      { label: 'Pray for rain', result: 'The rain came late. The harvest will be thin for a while.', effects: { setFlags: { blight: 12 } }, safe: true },
    ],
  },
  rival_family: {
    title: 'A rival family',
    text: 'The richest family in the village says it should have a voice in how things are run. Others are listening.',
    weight: 2,
    trigger: { minDay: 60, minPop: 40, once: true },
    options: [
      { label: 'Give them a seat at the moot', result: 'They have a seat at the moot and pay their share gladly.', effects: { resources: { coin: 40 }, unrest: -3 } },
      { label: 'Buy them off', result: 'Coin changed hands. They are quiet, for now.', cost: { coin: 60 }, effects: { unrest: -6 } },
      { label: 'Refuse them', result: 'You refused. They are sulking, and so are their friends.', effects: { unrest: 8 }, safe: true },
    ],
  },
  crown_quartermaster: {
    title: "The crown's quartermaster",
    text: "A royal officer rides in with a wagon and a writ: the realm is at war and the army is hungry. He asks what your village will give.",
    weight: 6,
    trigger: { minDay: 10, flags: ['realm_at_war'], notFlags: ['crown_asked'] },
    options: [
      { label: 'Fill his wagon with grain', result: 'The wagon rolls away full. The crown will hear of it (favour +6).', cost: { grain: 40 }, effects: { setFlags: { crown_helped: 60, crown_asked: 40 } } },
      { label: 'Give coin instead', result: 'Coin for the war chest. The crown will hear of it (favour +6).', cost: { coin: 30 }, effects: { setFlags: { crown_helped: 60, crown_asked: 40 } } },
      { label: 'Send him away with nothing', result: 'The officer leaves with an empty wagon and a sour face (favour -6).', effects: { setFlags: { crown_refused: 60, crown_asked: 40 }, unrest: -2 }, safe: true },
    ],
  },
  twins: {
    title: 'Twins!',
    text: 'Twins were born in the village, both healthy and loud. The midwife says it is a lucky sign.',
    weight: 2,
    trigger: { minDay: 20, minPop: 15 },
    options: [
      { label: 'Give the parents a gift of grain', result: 'The parents are grateful. Two new villagers!', cost: { grain: 10 }, effects: { villagers: 2, unrest: -3 } },
      { label: 'Congratulations', result: 'Two new villagers!', effects: { villagers: 2 }, safe: true },
    ],
  },
  faith_revival: {
    title: 'A season of devotion',
    text: 'The Lantern faith has settled in. People share their bread more freely and tend each other\'s fields.',
    weight: 1,
    trigger: { chainOnly: true, flags: ['new_faith'] },
    options: [
      { label: 'Join the feast of lanterns', result: 'A night of lanterns on the water. Spirits are high.', cost: { grain: 10 }, effects: { unrest: -10 } },
      { label: 'Let them be', result: 'Quiet, steady faith. A little calmer.', effects: { unrest: -3 }, safe: true },
    ],
  },
  faith_zealots: {
    title: 'The zealots',
    text: 'A loud few say the Lantern forbids rest, and shame those who stop to eat. Neighbours are afraid to speak against them.',
    weight: 1,
    trigger: { chainOnly: true, flags: ['new_faith'] },
    options: [
      { label: 'Call the elders to calm them', result: 'The elders made peace. The loudest left in a huff.', effects: { unrest: 2, followUp: { event: 'faith_schism', inDays: 15, pool: [{ event: 'faith_schism', weight: 0.2, perUnrest: 0.05 }, { event: '', weight: 0.3 }] } } },
      { label: 'Hush them with guards', result: 'The zealots were silenced. Many are bitter.', effects: { unrest: 6, setFlags: { schism: 12 } }, safe: true },
    ],
  },
  deserter_kin: {
    title: 'The deserter\'s kin',
    text: 'The deserter\'s wife and two children walk in from the hills, thin and tired. He swears they will earn their keep.',
    weight: 1,
    trigger: { chainOnly: true, flags: ['deserter'] },
    options: [
      { label: 'Feed and house them', result: 'Three new villagers, glad to be fed.', cost: { grain: 15 }, effects: { villagers: 3, unrest: -3, clearFlags: ['deserter'] } },
      { label: 'Send them on', result: 'The family left. The deserter is quiet and sullen.', effects: { unrest: 3, villagers: -1, clearFlags: ['deserter'] }, safe: true },
    ],
  },
  deserter_hero: {
    title: 'The deserter stands firm',
    text: 'Raiders came at dusk. The deserter, who knows soldiering, rallied the villagers and held the gate.',
    weight: 1,
    trigger: { chainOnly: true, flags: ['deserter'] },
    options: [
      { label: 'Honour him before everyone', result: 'The village cheers. Never again a "deserter" here.', cost: { grain: 10 }, effects: { unrest: -10, clearFlags: ['deserter'] } },
      { label: 'Nod and carry on', result: 'He shrugged, and went back to the fields. Still, people talk of it.', effects: { unrest: -4, clearFlags: ['deserter'] }, safe: true },
    ],
  },
  hungry_strangers: {
    title: 'Hungry strangers at the edge',
    text: 'A dozen ragged strangers sit at the edge of the fields and watch your smoke. They ask for bread and a place by the fire.',
    weight: 2,
    trigger: { minDay: 12, minPop: 12, seasons: [2, 3] },
    options: [
      { label: 'Feed them', result: 'The strangers ate in silence, then thanked you.', cost: { grain: 20 }, effects: { unrest: -2, setFlags: { fed_strangers: 20 }, followUp: { event: 'strangers_settle', inDays: 8, pool: [
        { event: 'strangers_settle', weight: 0.4, perStock: { grain: 0.4 }, perUnrest: -0.03, flagBonus: { fed_strangers: 0.2 } },
        { event: 'strangers_thieves', weight: 0.1, perUnrest: 0.04, seasonBonus: [0, 0, 0, 0.15] },
        { event: '', weight: 0.15 },
      ] } } },
      { label: 'Send them away', result: 'The strangers trudged off. A few villagers look at their feet.', effects: { unrest: 2, followUp: { event: 'strangers_thieves', inDays: 8, pool: [
        { event: 'strangers_thieves', weight: 0.25, perUnrest: 0.04, perGuard: -0.08, seasonBonus: [0, 0, 0.1, 0.25] },
        { event: '', weight: 0.5 },
      ] } }, safe: true },
    ],
  },
  strangers_settle: {
    title: 'The strangers offer to stay',
    text: 'The strangers ask to build huts beyond the last field. They know how to work stone and mend nets.',
    weight: 1,
    trigger: { chainOnly: true },
    options: [
      { label: 'Welcome them', result: 'Four new villagers join the work.', effects: { villagers: 4, unrest: -2 } },
      { label: 'Thank them and say no', result: 'They shrugged, and went on.', effects: {}, safe: true },
    ],
  },
  strangers_thieves: {
    title: 'Things go missing',
    text: 'Tools and grain have gone missing, and people mutter about the strangers.',
    weight: 1,
    trigger: { chainOnly: true },
    options: [
      { label: 'Post guards at the stores', result: 'The thefts stop. People sleep lighter.', effects: { unrest: 2, steal: 0.03 } },
      { label: 'Do nothing', result: 'More goes missing before they leave.', effects: { steal: 0.08, unrest: 3 }, safe: true },
    ],
  },
  raider_scouts: {
    title: 'Riders on the ridge',
    text: 'Armed riders sit on the ridge at dawn, counting your roofs. By noon they have gone.',
    weight: 2,
    trigger: { minDay: 25, minPop: 15, seasons: [1, 2, 3], notFlags: ['scouted'] },
    options: [
      { label: 'Double the watch', result: 'The watch is doubled. Nobody sleeps well.', effects: { unrest: 2, setFlags: { scouted: 0, watch_up: 0 }, followUp: { event: 'raider_demand', inDays: 6, pool: [
        { event: 'raider_demand', weight: 0.2, perGuard: -0.05, perStock: { coin: 0.3 } },
        { event: 'raider_repelled', weight: 0.15, perGuard: 0.12, flagBonus: { watch_up: 0.15 } },
        { event: '', weight: 0.2 },
      ] } } },
      { label: 'Hide the grain', result: 'Grain is hidden in pits and hollows.', effects: { unrest: 1, setFlags: { scouted: 0 }, followUp: { event: 'raider_demand', inDays: 6, pool: [
        { event: 'raider_demand', weight: 0.2, perGuard: -0.05, perStock: { coin: 0.3 } },
        { event: 'raider_hit', weight: 0.15, perGuard: -0.05, seasonBonus: [0, 0, 0.1, 0.2] },
        { event: '', weight: 0.25 },
      ] } }, safe: true },
    ],
  },
  raider_demand: {
    title: 'The riders send word',
    text: 'A rider reads out a demand: coin and grain, or they come back with more men.',
    weight: 1,
    trigger: { chainOnly: true },
    options: [
      { label: 'Pay them', result: 'The riders took the coin and left, laughing.', cost: { coin: 25, grain: 15 }, effects: { unrest: 2, setFlags: { paid_riders: 40 }, followUp: { event: 'raider_hit', inDays: 30, pool: [
        { event: 'raider_hit', weight: 0.2, perGuard: -0.05, flagBonus: { paid_riders: 0.15 } },
        { event: '', weight: 0.4 },
      ] } } },
      { label: 'Refuse', result: 'The reply went back. Everyone waits for the answer.', effects: { unrest: 4, followUp: { event: 'raider_hit', inDays: 5, pool: [
        { event: 'raider_hit', weight: 0.3, perGuard: -0.08 },
        { event: 'raider_repelled', weight: 0.15, perGuard: 0.12 },
      ] } }, safe: true },
    ],
  },
  raider_hit: {
    title: 'Raiders at the gate',
    text: 'The riders have come back, torches in hand.',
    weight: 1,
    trigger: { chainOnly: true },
    options: [
      { label: 'Hold the line', result: 'The raiders took some stores and a roof burned, but the village stood.', effects: { steal: 0.15, damage: 1, unrest: 3 }, safe: true },
      { label: 'Pay them to go', result: 'The raiders took coin and left the roofs alone.', cost: { coin: 30 }, effects: { steal: 0.04, unrest: 2 } },
    ],
  },
  raider_repelled: {
    title: 'The riders turn back',
    text: 'Seeing a watchful village with spears at the ready, the riders turn their horses away.',
    weight: 1,
    trigger: { chainOnly: true },
    options: [
      { label: 'Hold a small thanksgiving', result: 'A small thanksgiving. People feel safer.', cost: { grain: 8 }, effects: { unrest: -7 } },
      { label: 'Stay on guard', result: 'The watch stays up a few more nights.', effects: { unrest: -2 }, safe: true },
    ],
  },
};
