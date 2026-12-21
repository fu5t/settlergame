# Patch notes

Newest first. Each entry says what changed, why, and how to try it. Numbers are the defaults in `packages/sim/src/config.ts` (village) and `packages/sim/src/grand/config.ts` (world map); all of them can be tuned.

---

## People animated from your own drawing (Dec 21)

The earlier animation passes rebuilt arms and legs in code, and people stopped looking like the character you drew. This pass starts again from one rule: every frame is your drawing, moved only in whole pixels.

- **Your base character, exactly.** Villagers, soldiers, bandits and merchants are your 32x64 base art pixel for pixel, at full size and whole-pixel scales on screen. Nothing is rotated, stretched, redrawn or borrowed from another direction, and no new colours are added. Clothes keep their light and shade, and hair stays hair.
- **Walk (redone).** A real 8-frame stride like the reference packs (contact, down, pass, up, twice): one leg reaches forward while the other pushes back, knees bend as the leg passes, and the body bobs 1-3 pixels. Legs are redrawn every frame from your own leg pixels, with your own feet, the far leg in shadow. Arms stay exactly as you drew them in every direction (no cut-out or redrawn arms). Left-facing directions are the right-facing ones flipped whole, so body, head and limbs always match. Under skirts and robes the feet shuffle under the hem. Every frame is checked for extra feet, holes, loose bits and missing clothes.
- **Idle.** A slow breath: the head settles onto the neck, then the chest settles, then back. Feet stay planted on the ground the whole time.
- **Jobs.** Upper-body lean and dip with the tool swinging in the hand, and multi-stage loops: fishers cast, wait, strike and land the fish; miners swing, pick up the ore and drop it in the basket; woodcutters chop with the axe drawn as pixel art.
- **Sharper on screen.** The village view now draws at your screen's real pixel size (no blur with Windows display scaling), zoom goes in even steps so people match the buildings, and window light at night no longer washes over people standing in front of houses.

---
## Fights blow by blow (Dec 20)

Fights used to be a steady drip of damage: every soldier took a tiny bite every tick, nobody fell until the very end, and a squad looked like one block sliding back and forth. Now every soldier and every monster fights on his own, in the spirit of Totally Accurate Battle Simulator and Bannerlord.

- **Real swings.** Each fighter raises his blow (0.6 s), brings it down, and needs a second to recover (`squads.brawl.windup`, `recover`). Everyone has his own rhythm, so a line does not swing as one. Soldiers lean back as they wind up and lunge in as the blow lands; a charge sends them in hard.
- **Blows differ.** About 1 in 6 blows misses (*miss*), about 1 in 8 lands heavy (*CRUNCH!*, double), the rest vary a little. Shield bearers catch some blows from the front (*BLOCK*, a quarter of the damage). Over a whole fight the damage is the same as before: these only change how it comes.
- **Blows shove.** Whoever is hit is pushed back (big monsters send men flying further, a charging squad bowls monsters over), then steps back to his place in the formation. A heavy enough blow while someone has his own blow raised breaks his swing (*STAGGER*).
- **Men fall during the fight, not all at the end.** A blow lands on the soldier nearest the striker. If he is badly hurt and a fresher mate stands right beside him, the mate steps in and takes it (*COVER*), so a squad still shields its wounded.
- **You see every blow.** Each soldier turns to the enemy he is fighting, flashes white when hit, and blood (or yellow sparks off a shield) flies away from the blow. The fallen are thrown back and tumble over, lie a few seconds, then fade.
- **Everyone keeps their own space.** Soldiers stand about two thirds of a tile apart (bigger squads fold into a second rank), and in the press of a fight bodies push each other apart instead of standing on top of one another. Two squads on the same spot, or several monsters on one tile, are spread out on screen too (`squads.brawl.room`).
- Same rules in fights against monsters (dens, hunts, raids, caves) and in fights between villages.
- **How it was picked:** a test arena with no village around it ran 21 different rule sets (steady drip, swings, swings + knockback, stagger, charges, free movement, fast jabs, heavy blows and mixes) 80 times each over 4 match-ups and scored how each one feels. The winner is this mix. Checked in the real game: hunts are won and lost as often as before, with the same losses. Try it: `npx tsx packages/sim/harness/brawl.ts` and `npx tsx packages/sim/harness/brawlReal.ts`.

---

## People move like people (Dec 20)

- **Clean pixels.** Walking and working people no longer "melt": every pose now moves whole parts of the small figure (head, chest, hips, each leg) by whole pixels, and one clean outline exactly one pixel wide goes round the result. Body pixels keep their colour from frame to frame, and the outline no longer smears 2-3 pixels wide. Side-on walkers show two real legs (the far one a shade darker) instead of a split blob.
- **Real idle animation.** People with nothing to do breathe (the head sinks a pixel on the out-breath), look one way and the other, shift their weight onto one foot, tap a foot, stretch, scuff the ground, or wander a few steps and come back.
- **Work in stages.** Every job is now a loop of stages with its own tools and props:
  - *Fishers* bait the hook, wind back and cast, wait while the float bobs, strike when it dips, reel the fish in on the line, take it off the hook and drop it in the basket at their feet; when the basket is full they carry it off and come back.
  - *Miners and quarry workers* swing the pick overhead three times (chips fly), crouch for the loose chunk, toss it in the basket, straighten up and wipe the brow; a full basket gets carried away.
  - *Field workers* hoe a row with low strokes, stepping back as they go, kneel and sow seed, then stand and rub their back (nothing like mining any more).
  - *Woodcutters* chop sideways into the trunk, lean on the axe to catch their breath, and stack each log on a growing pile.
  - *Herb gatherers* kneel and cut with small strokes, lay the bundle in the basket and look about for the next patch. *Builders* kneel and hammer, fetch a plank and lay it. *Smiths* strike with sparks and quench the piece (steam). *Sawyers* saw back and forth, *millers and bakers* knead, *herders* lean on the staff, look over the herd and wave it, *hunters* crouch, draw and loose, *scholars* read and turn pages, *mystics* raise a glowing staff, *healers* grind in a bowl.
- **Less straight walking.** People weave a little to one side and the other as they walk instead of moving along ruler-straight lines (only how it looks: they still arrive exactly where they are going).
- For the curious: `npx tsx packages/client/harness/animPreview.ts` renders every walk, idle and work loop to PNG sheets and GIFs without starting the game.

## Living woods (Dec 20)

- **Trees are used up.** Each forest tile holds 40 wood (`forest.woodPerTile`). Woodcutter camp workers now walk out to the nearest tree, chop there and carry the wood home, so you see them working in the woods. When a tile runs out it becomes grass with a small stump.
- **Walking further.** As the near woods are cut down, camp workers walk further for wood (up to 10 tiles from the camp, `forest.campReach`). If nothing is left in reach, the camp says *Stopped: no forest left in reach*: build a new camp by the woods. Hand gatherers walk out to 22 tiles from the hall when the near woods are gone (`forest.gatherFarRadius`).
- **Trees grow back slowly.** After 40 days a stump next to at least 2 living trees can grow back into forest, a little chance each day, never in winter (`forest.regrowDays`, `regrowChance`, `regrowNeighbours`). A stump you build on is gone for good.
- **Clear forest (Woodcutter camp level 2).** Click a level-2 Woodcutter camp and press **Clear forest**, then click or drag over trees to mark them (orange marks; up to 60 at once). Your woodcutters cut marked trees first, clearing is quick (only 8 wood comes out, the brush is burnt) and the ground **stays open for building**: it never grows back. Click a marked tree again to take the mark off; Esc stops the tool.
- **Thick woods hide things.** You see less far into forest: thin woods at 85% of your normal sight, medium woods at 60%, thick woods only 35% (`forest.sight`). Enemy squads, raiders and creatures standing deep in the woods stay hidden in the fog until you get close. Your own squads in thick woods are noticed by den monsters only that much closer, until the fighting starts, so you can sneak up on a den through the trees.
- **Balance:** Woodcutter camps make 2.5 wood per worker a day (was 2), because the walk to the trees and back takes time.

## Zoom buttons (Dec 20)
The village view and the world map each have a small + and - button in the bottom-right corner. They zoom the same way the mouse wheel does, so a touchpad or a click is enough. Try it: open any village or the map and click + / -.

## Den monsters are real creatures now (Dec 15)

- Wolves, trolls, drowners and bandits no longer walk a painted loop. At their hours the hunters (or a bandit patrol) **really leave the den** one after another, head out to a spot, linger there hunting or foraging, move on, and **walk home** when their hours end. They are only back at the den once they have arrived.
- **Click one** out in the open to see who it is, which den it comes from and what it is doing (out hunting, heading back, asleep).
- **Hunt them down:** select a squad and right-click a creature out in the open. The squad follows it and fights it, and the others near it, where it catches them. Each one killed takes threat off its den and the den is weaker (fewer, and no stronger each) until it grows back; you get some of the den's drops. If it gets home first, the squad stops.
- **Hit the den while they are away:** those far out (more than 5 tiles, `monsters.camps.hearRange`) miss the fight at the den. If everyone is out, the den is empty and your soldiers wreck it without a fight.
- **Wait for the patrol to leave** now waits until the out-goers have really walked off past earshot.
- Walls stop them: they path around your palisade and through the gates only.
- They roam further than the old loop (wolves 10 tiles, trolls 8, drowners 7, bandits 10: `kinds.*.camp.radius`). Timings: `monsters.camps.roam`, hunting: `monsters.camps.field`.

## Trade: buy requests (Dec 15)

- New **Buy requests** tab in the Trade window: your shopping list. Pick a good, how much, the most you will pay each, how many days you give it, and who finds it.
- **Visiting traders** (free to post): when a trader at your Market carries the good at or under your price, it is bought for you into the Market store. Commission 8% (at least 5 coin), paid as goods arrive. If nothing turns up in time the request fails (costs a little trade name).
- **Caravan to a far market or neighbour village**: you see the price, commission, days and road risk first; coin is paid up front, it uses one caravan slot, and it can be robbed on the way home (you get only part). Safe delivery raises your trade name.
- Each request shows its status (searching, partly found, on the road, delivered, failed) and the log tells you when goods arrive. Numbers: `caravan.trade.buy`.

## Crown orders wait until your village is ready (Dec 15)

- The crown no longer asks anything of you until your village hall is level 2 (`tasks.minHall`).
- Asks are sized to your village: a muster never asks for more than 60% of your fit soldiers (`menShare`), and a levy never more than half of your coin (`goldShare`). If you have too few soldiers, you get a coin or lair ask instead, or none.
- If an ask can't be met when it runs out, the crown gives one extra 90 days (`graceDays`) before any favour is lost.

## Trade: pacts, embargoes and trade terms (Dec 15)
- Villages can now sign a **trade pact** (Diplomacy tab, or the buttons on a village in the Trade pop-up). Both sides must agree; computer villages answer within a few days. A pact makes caravans there pay 12% more, makes the road 30% safer, and about a third of your new orders come from your pact partners and pay 12% extra. You can hold up to 3.
- An **embargo** bars caravans and visiting traders both ways for 40 days. It ends any pact, angers the village you embargo, and each embargo on you makes new orders and visiting traders rarer. The Trade pop-up marks embargoed villages and explains why a caravan cannot go. Computer villages embargo whoever they are at war with and lift it later.
- **Peace deals** between villages have two new terms, Trade embargo and Trade pact, on either side of the deal. On the world map, peace deals get Trade embargo and Open markets terms, and realms can embargo each other (Diplomacy buttons): an embargo ends their trade pact income and cuts the target's income. The AI embargoes rivals it hates.
- Numbers: `caravan.trade.terms` and `villageWar.embargoScore/pactScore` (village), `diplomacy.embargo*` and `peace.embargoScore/openScore` (world map).

## Trade: trade name and ranks (Dec 15)
- Your trade name (reputation) now has ranks: Unknown, Peddler, Merchant, Trade hub. A new Name tab in the Trade pop-up shows your score, what is needed for the next rank and what each rank gives. The Economy tab also shows your rank next to the caravan count.
- Perks: more open orders, orders that pay more, one more visiting trader, fairer prices from visitors, extra caravan slots (up to +2) and cheaper escorts (up to 40% off).
- Earning: fill orders (as before) and bring caravans home safely (+2). Losing: let an order lapse, or lose a caravan to bandits (-1).
- Numbers: `caravan.trade.hub` in config.

## Trade: road risk and road cards (Dec 15)
- The Trade pop-up now shows why a road is risky: war with the village you sail to (much worse), live monster camps near the road, unrest at home, and the season (winter is worst). Each destination lists the reasons under its Safe / Some risk / Dangerous label.
- Caravans meet more kinds of road cards: bandits, beasts (only near a camp), a toll (only on the way to a neighbour village), and storms. Escorted caravans meet no bandits or beasts. Options: pay, hire guards, take the long way, shelter, or press on.
- Numbers: `caravan.trade.road` in config.



## Trade orders, demand and visiting traders
- The Trade pop-up has two new tabs next to Caravans: **Orders** and **Traders**.
- **Orders:** every few days a village, a far market or the crown asks for a pile of goods by a day and offers more than the market price. Fill it from the Market store (move goods in first) for coin and trade name, or refuse for free. Letting one lapse costs trade name. A good name raises what new orders pay and lowers what traders charge.
- **Demand:** each far market's price for each good now drifts up and down week by week; the Caravans tab shows "demand high / normal / low" so you can pick where to send what.
- **Visiting traders:** with a Market, a trader of one of the peoples stops by every few days for a few days: dwarves sell metal and tools, elves herbs and essence, orcs hides and bone, halflings flour and bread, humans grain. You can buy from their cart and sell them goods they want, all through the Market store.
- **Neighbour villages** are now caravan destinations too (nearer, safer, a little better pay for allies).
- Settings (creative mode): `caravan.trade.demand`, `orders`, `visiting`, `hamlet`.

## Trade pop-up, Market store and caravan routes
- Click your Market (or the button in the Economy tab) to open the new Trade pop-up.
- The Market now has its own store, separate from the village stores. Move goods in and out by hand ("+50", "All in", "All out").
- Caravans carry goods from the Market store. Pick what to carry, how much, and where to: five destinations, each with its own days, pay, goods it wants (pays extra) and a plain road risk label (Safe / Some risk / Dangerous). An escort costs coin and makes the road much safer.
- You start with 1 caravan when you build your first Market. Buy up to 4 (each costs more). Caravans come home into the Market store.

## Choices down the cave (2026-12-15)
- **A cave expedition is now a journey with decisions, not just a row of fights.** After you win a stage, the party often stops and a card appears ("Down in the cave"): a fork in the tunnel, a collapsed passage, a sleeping nest, captives, a trapped chest, foul air, rival bandits, a flooded gallery, webs, an ambush in the narrows, a sealed rune door and more. Fighting stays paused until you choose (or the safe choice is taken for you after a few days). The fight bar says the party is waiting and has a "Show the choice" button.
- **Right before the boss** there is always a special card (scout it, poison its meat, bring the roof down, draw it off its hoard, feed it).
- **Your choice matters.** Options can make the next fight weaker or stronger, weaken the boss, skip a fight through a hidden passage, hurt some of the party, give coin/ore/people, or raise the loot at the bottom. Many are a gamble: the chance depends on your party's power against the next fight, how many archers you have, and spare soldiers. Others cost wood, herbs, grain or coin and are sure. Each card has one free safe choice.
- 22 events: Lair (2 stages) gets one card, Cave two, Deep warren three. Luring monsters out to the surface works as before.
- Numbers: `monsters.caveEventChance` (chance of a card between ordinary stages; the boss card always comes; 0 turns them all off). Cards live in `content/caveEvents.ts`.

## Prowling monsters meet your people (2026-12-15)
- **Beasts walking out from a den no longer ignore your villagers.** When a pack on its night loop comes within 5 tiles of your people (walls block sight), the workers it sees drop their tools and run home, and now and then one is caught and hurt (falls sick). You get a log line and a "Beasts!" marker where it happened.
- **Soldiers answer.** If a soldier stands within sight, the pack is driven back to its den (marker "Driven off!"), stays home for about a day and the den loses a little threat. Station a squad at the village edge to keep fields safe.
- Numbers: `monsters.camps.meet` (sight, gap between meetings, hurt chance, calm time). Set sight to 0 to turn it off.

## Village walls redrawn (2026-12-15)
- **Walls are solid isometric pieces now**, in the same warm-outlined pixel style as the buildings: a log palisade with pointed logs (level 1), a stone wall with courses (level 2) and stone with battlemented towers (level 3).
- Segments join along the ring, corners get a thicker post, and the gate gaps have tall gate posts with a crossbeam. Buildings draw over them correctly.

## Armies now show when you look into a province (2026-12-15)
- **Troops standing in a province are there when you look inside it.** An army from the world map (yours, an ally's or an enemy's) shows as a small camp of soldiers at the edge facing its home capital: about one soldier per 60 men, at most 30. They leave when the army marches on. Before, only your own war band showed.
- Fog still applies: you only see them where you can see the land. They are for looking at; you cannot order them. Villages on the shared map (your own and friends') do not show them yet.

## Your rank now does something in the village (2026-12-15)
- **A rank box on the left** (under Goals) shows once you are a Reeve or better: your title and province, the gold your province's taxes paid you last month, your purse, and a levy button.
- **Reeves now really collect taxes.** Before, only Lords got paid. A Reeve keeps 10% of the taxes (and half that of goods) of the province their village stands in; a Lord still keeps 35%.
- **Levy from the village.** At war, "Raise the levy" sends your village's men to the realm's army. A Lord raises twice as many as a Reeve, a Count three times (`levyMult` per rank in the world config).
- **Promotion notice.** When your rank changes you get a message pointing at the new box.

---

## Alerts and crown orders on the left (2026-12-15)
- **Warnings no longer float over the map.** "At war", raid/monster warnings and "Starving!" now sit in a stack on the left, directly under the Goals box, instead of over the top bar.
- **Crown orders in the village.** The crown's current ask (for example "Clear the Spider nest") shows under Goals with its reward, time left, and the same buttons as the world map (Show the lair, Pay, Report, Refuse). The box can be collapsed. The world map is now just a helper for overworld matters.

## Roomier villages, lanes round trees, solid walls (2026-12-15)
- **Space between big buildings.** When you place a building bigger than one tile, there must now be at least one free tile between it and any other big building (including the Hut). The pictures are a little wider than their plot, so touching buildings used to pile on each other and cut off Fields; now every building has a lane. The number is `placement.gap` in the village config (0 = may touch again). The computer's own builders keep their old layout.
- **Paved lanes go round woods.** The lanes from the hall (Town works, Paved lanes) now find a route round trees, rocks, water and other buildings instead of cutting straight across.
- **Walls are real.** Village walls used to be only a drawing. Now the ring of wall tiles blocks monsters, raiders and soldiers; the only ways through are the gap (gate) in the middle of each of the four sides. Your own villagers still walk where they like. The wall ring is a square just outside your farthest building and grows as you build outward.

## Armoury restyled (2026-12-15)
The Armoury pop-up now looks like the Peace talks and other pop-ups: wooden frame, blackletter title, parchment page, framed gear slots and item cards, chunky red/blue attack and defence pips, and the same buttons as the rest of the game. Nothing works differently.

## Orders from your king, and turning on a bad one (2026-12-15)
When you serve a king (you are not the ruler), the wars that are not yours now reach you as cards. In a war you get **The king calls the banners** (send 4 soldiers, pay 20 gold, stall or refuse), **A war tax** (pay 30, pay half, plead poverty, refuse) and **Grain for the army** (fill the wagons, send a token share, refuse). Obeying raises your Favour (the king's opinion of you) and costs men, gold or food; stalling or refusing lowers it, and a flat refusal also stirs up your village. A king you have served well sends **rewards** (gold, three soldiers or a title of honour) and **royal grain** for a hungry village.

A bad king now costs you. Favour falls by 1.5 a month while your realm is the attacker in a war with no just cause, and by 2 a month while an enemy holds your own province. Those wars also bring the cards **A war without cause** and **The king never came**.

**Defecting.** Once Favour is -20 or lower (or 10 or lower if the war has no just cause), and the realm is at war, you can **Defect** from the You tab (new "The king's favour" box) or from a card (an enemy envoy turns up when you are fed up). Your village breaks away as its own realm and joins the enemy's side of the war, so the old king becomes your enemy for good. Your new realm starts shaky (stability -1, little authority) and your village gains unrest. You cannot defect from the capital, as the ruler, or in peacetime. Numbers: `packages/sim/src/grand/defect.ts`.

## Your realm's people and an internal Diplomacy section (2026-12-15)
The People count in the top bar now adds the villages you own: "68 / 92 + 40 in realm" (vassal land and villages only led by your figure are not counted). The Diplomacy tab opens with **Your villages**: each owned village with how you hold it, people, control, food and unrest, and an "Orders and details" button that opens its card on the world map (orders, tribute, aid, leadership, release).

## Villages you own now show an ownership card (2026-12-15)
Take over a village (occupy it in a war, conquer it in a peace deal, make its nation your vassal, or install your own figure as its leader) and its province card now opens with **Yours: <village>**. It says how you hold it (occupied, conquered, realm land, vassal land, your figure leads it), your physical and leadership control, people and fighters, how many of your men are posted there, food, unrest, what it pays you each month (tax, occupation share or tribute) and its leader. Rulers get buttons right there: collect tribute, levy men, send aid, post a garrison, release a vassal. The same card (read only) shows at the left while you look inside the village.

## Research web is pixel-only (2026-12-15)
The Research pop-up no longer uses curves or smooth lines. The School hub and every topic are pixel diamonds, connections are stair-stepped pixel lines (dotted from the School), and the topic being studied shows a stepped 10-block progress bar instead of a round arc.

## People move properly: new animation system (2026-12-15)

- **Walking is a real walk cycle now.** Legs swing apart and close, the passing foot lifts, the body rises and dips by a pixel. It follows the distance walked, so feet never slide or run in place, and it works on all 8 facings. Before, people hopped one pixel up and down on a timer.
- **Turning is smooth.** People look a few tiles ahead along their path and hold a turn for a moment, so they no longer flicker between two facings on diagonal walks.
- **Jobs have their own motion.** Woodcutters and miners raise the tool overhead and drive it down (chips fly on impact), builders and smiths hammer, field workers bend over the crop and work the hoe or sickle, fishers hold a rod with a bobbing float, herders lean on a staff. The tool is held in the hand on the side they face and swings with the body.
- **Idle and rest:** people breathe slowly while standing; resting people crouch low and breathe. Soldiers march with the walk cycle and swing weapons in a fight.
- Animations run on the real clock, not on server updates, so they stay smooth at every game speed. The new poses are made from the base sprite (no extra art needed); if you draw real walk frames later they can replace them.

---

## Monsters redrawn in the new art style (2026-12-15)

- **Wolves, cave trolls and drowners now look like they belong** next to the new buildings and people: pixel shapes lit from the top-left, shaded bottom-right, with the same thin warm outline, two walking frames each and a few colour variants. Wolves are side-on, trolls and drowners face you; all mirror when they turn left. Bandits already use the people art. No circles anywhere. Code: `packages/client/src/monsterArt.ts`.

---

## Villages start further apart (2026-12-15)

- **New villages now spawn much further from each other** (at least 36 tiles apart on the 96x96 map, was 20), so neighbours no longer appear almost next door. If the map gets crowded the gap shrinks step by step instead of failing. Setting: `map.minSpawnDistance`.

---

## Drawn buildings now match the hand-drawn ones (2026-12-14)

- **Every building without a hand-drawn picture was redrawn** (watchtower, mill, bakery, smithy, tavern, storehouse, granary, school, barracks, guild hall and the rest, every level and building site, plus the Hall at levels 2-4). They now sit naturally next to the hand-drawn house, field, fishing hut, chicken farm, mine, quarry and woodcutter.
- **How:** each picture is drawn three times finer and then shrunk the same way the game shrinks the hand-drawn art, so the shading is just as soft. Colours were sampled from the hand-drawn pictures (deeper golden thatch, darker timber, creamy plaster, warm grey stone).
- **Thatch** is now thick rounded bundles in rows with shadows underneath, a ragged straw fringe at the eaves and a dark ridge roll with sticks poking out. Wood shingle and slate roofs have separate tiles with a bit of moss.
- **Walls:** bolder timber frames with grain, cloudy plaster, plank and log walls with gaps and log ends, stones of different sizes with lit tops, and a soft shadow under the eaves. Windows have sills and a glint of light.
- **Details:** the windmill has real lattice sails, the watchtower has a ladder and sturdier braces, the bakery has a stone bread oven with a glowing mouth, the barracks has a spear rack, trees and the halfling hill have rounded shading, and barrels, crates, sacks, logs and the anvil were redrawn.

---

## Peace talks always answer you (2026-12-14)

- **Fixed: sending a peace offer seemed to do nothing.** The pop-up cleared itself and the answer only went into the log. Now the answer shows at the top of the Peace talks pop-up straight away: green when they accept, gold when they counter (their offer appears below it to accept, refuse or change), red when they refuse, with the reason and roughly how much more they want.
- **When peace is signed the pop-up says so** ("peace is signed", and on what terms) instead of vanishing. Close it with the button or Esc.
- **A beaten village can always buy peace.** After being sacked a few times, no offer you could afford was ever enough, so computer villages refused everything and the war never ended. Now handing over everything you can (all your coin, reparations and humiliation, asking nothing back) is always accepted, and their counter-offer points you to it.
- **World map:** a beaten realm with no gold left is now countered with land the enemy holds, so there is always a deal. If you are not the ruler (or your realm only joined someone else's war), the talks open but say plainly who can make peace, instead of closing again or failing silently. Answers from the server show in the pop-up instead of a toast you might not see.

## Villagers look like the character art again (2026-12-14)

- People are drawn at half the size of the original art instead of a third, so faces, hair and clothes are readable. They now stand a little taller next to the houses.
- Shrinking keeps the art's own colours and shading instead of blending them into a muddy average.
- A thinner, warm dark outline replaces the heavy black one.
- Resting villagers and wounded soldiers are no longer drawn see-through (that made them look like grey ghosts over buildings). Wounds still show on the soldier's health bar.
- Work clothes, trousers and boots are a shade brighter. Tools, sacks, weapons and shields moved to fit the bigger figures.

## Monster raids no longer wreck the whole village (2026-12-14)

- **Fixed: a raid your defences beat still damaged almost every building.** When towers, walls and wards were stronger than what was left of the raid, a sign mix-up turned "nothing gets through" into "damage every building but one" (and a tiny store *gain* shown as "-2% of stores lost"). That is what made one Drowner raid seem to kill everything: every damaged building stops working until builders repair it.
- **When your defences hold, the log now says so**: the raiders reached their target but were held off, and nothing was lost.
- **When a raid does get through, the loss line is short**: stores lost as a percentage, how many buildings were damaged (at most 2, named), and how many people died.
- **Earlier warning after a quiet spell**: a den that had just been beaten used to announce its next raid only on the day it came. The usual warning about 3 days ahead now comes even while the den is still licking its wounds.

---

## War declared on you now raises an alert (2026-12-14)

- **A pop-up that stays until you dismiss it** appears when anyone declares war on you: a rival village, or a realm on the world map. It names who declared it and their reason (a grudge, a claim on a province, a holy quarrel, or no just cause).
- **A red "At war" button** stays at the top of the screen for as long as the war lasts. Click it to read the card again. The card has **Peace talks** and **Look at them** buttons.
- The village log (and the world chronicle) records the declaration with the reason.
- Works the same in the village view and on the world map.

---

## Every building in your art style, and the Farm is now the Field (2026-12-14)

- **The Farm is now called the Field** everywhere: build menu, goals, tips, events and these notes. It works exactly as before.
- **Your new pictures are in**: the Field (bare posts and seedlings while going up, then fuller wheat at levels 1-3), the Fishing hut (the run-down shack is the building site, then levels 1-3), the Chicken farm (small shelter going up, the fenced pen at level 1, the full farm at level 2) and the House (levels 1-3). Your biggest house, with the shingle roof, is now the village Hut at hall level 1.
- **Every other building is redrawn in the same style**: isometric, thatch and shingle roofs, timber frames, stone bases, warm browns, one picture per level plus a building site (low walls, scaffold poles, timber and stone piles). Mill, bakery, sawmill, smelter, smithy, storehouse, granary, market, healer, well, school, guildhall, rune forge, moon grove, war pit, great pantry, tavern, monument, shrine, watchtower, barracks, cow farm, horse farm, hunter's lodge, and the Hut at hall levels 2-4 (a bigger hall, a stone hall with a bell tower, a keep). Higher levels add chimneys, signs, barrels, banners, an extra stall or a second storey.
- Flags, banners and market awnings on these buildings show the owner's realm colour, so you can still tell whose building it is.
- All buildings use the same pixel size as your art. Try it: start a single-player game and build anything; upgrade it to see the next picture.

## No more circles, and an honest fight bar (2026-12-14)

- Every ring, oval and circle on the map is now a pixel diamond outline (selection, danger markers, target and order pulses, formation spots, village-edge marker) or a square (world-map progress markers). The village wall now runs round a diamond, not a circle.
- Fight bar: when none of your squads is near a den fight, it now lists your squads ("staying put") and says how far the nearest one is, instead of an empty "You:" with "Nobody is answering". Try it: attack a den, then look at the bar with your squad at home.

## Everyone is built from your character base (2026-12-14)

Every person in the village now uses your own 8-direction character base, dressed in the same pixel style.
- **Workers wear work clothes by job**: blue for fishers with a straw cap, green for woodcutters, flour-white for millers and bakers, a cap for builders and miners, hoods for hunters and herb gatherers, long robes for healers, scholars and mystics. People without a job wear their folk's own dress colour (Lowlanders blue, Highlanders green and so on). Women wear a skirt.
- **Farmers and the village leader keep your Farmer and VillageLeader art**, now in their people's skin and hair colours.
- **Every people looks like itself**: skin and hair from their race and folk (green orcs with tusks, pale elves with pointed ears and taller bodies, short broad dwarves with long beards, small halflings). Beards come and go per person.
- **Soldiers** are your base in armour: tunic, padded coat, mail or plate from their kit, a tabard in the realm's colour and a grey helmet with a nose guard; in later ages a leather coat with a sash and a broad steel hat, then a coat in the realm's colour with a white cross-belt and a tall shako with a plume. Weapons and shields are drawn in the hand on the side they face. Rank pips sit under their feet.
- **Bandits** are hooded figures in dark rags with a knife; **merchants** walk beside their cart in a coat in the cart's colours.
- People now face the way they walk (before, they could look the wrong way when walking left or right), and soldiers face where their squad faces.
- Small figures get a clean dark outline so they read well against grass and buildings.

---

## Peace talks: a two-sided peace deal pop-up (2026-12-14)

Making peace is now a real negotiation in its own window, for wars between villages and wars on the world map.
- **Open it** with the new **Peace talks** button: in the Diplomacy tab on the card of a village you are at war with, or in a war card on the world map (Realm tab, for the ruler leading a side). Esc or ✕ closes it.
- **Two columns: "You give" and "They give".** Every peace term the game already had now works both ways. Villages: coin now, reparations (coin a day until the truce ends), humiliation, or a whole computer-run village. World map: land the other side holds (taken, handed back to an ally with a claim, or set free), gold now, war reparations, trade and toll rights, annulling alliances, humiliation, becoming a subject. So you can pay coin to end a war you are losing, hand back one province to keep another, or grant tolls in exchange for land.
- **Their answer, live.** The war score bar sits on top, and below the columns they say "They would sign this" or "They would refuse: they want about 40 more gold, or other terms", with every term's weight in war score. A winning side gives up to its war score; a losing side wants roughly its lead paid back.
- **Counter-offers.** When they would refuse, the window shows what they would rather sign ("They would rather: ...") and a **Use their counter** button. If you send a deal they refuse anyway, a computer village or ruler answers with that counter-offer at once; it waits in the window with **Accept**, **Refuse** and **Counter** (counter loads their offer so you can change it and send it back).
- **Players answer players.** An offer to another player's village or realm waits for them in the same window. They can accept, refuse or counter; a new offer replaces the one waiting.
- Fixes: computer neighbours in single-player count as computer-run from the first moment (so they answer peace offers at once), and world-map actions show their result straight away even while the game is paused.

---

## Clear fights: see what both sides are doing (2026-12-14)

Fights now say on the map what your soldiers and the enemy are up to, so you can follow the battle instead of guessing.
- **Your soldiers really go out.** When a raid goes for your workers out in the open (not a building), the squads the warning promised ("Squad 1 will go out to meet them") now do go once the raiders close in. Before, they could stay at home while the raid plundered.
- **The enemy shows its intent in red.** Raiders on the way get a red dotted line to their target, which carries a red cross and the words RAID TARGET (it blinks PLUNDERING! once they get there). A monster going for one of your squads gets a red dotted arrow to that squad. Under each enemy group a red word says what it is doing: Raiding, Plundering, After Squad 1, Fighting Squad 1, Guarding den, Running home.
- **Your squads say what they do.** Squads heading out to a raid read "To the fight!", and squads trading blows read "Fighting" (they used to read "Holding" during a raid fight).
- **Enemy squads in village wars** you can see get a red "Enemy: Marching / Attacking / Fighting" label, with a red dotted line and flag to where they are going.
- **Fight bar:** a new "Them:" line sums up the enemy ("1 fighting Squad 1, 2 heading for the Field, 1 running home"), above the "You:" list of your squads. If raiders are plundering somewhere too far for your squads to go on their own, the bar now says so and tells you to send a squad.

---

## Clickable danger markers (2026-12-14)

Raids you can see coming are now easy to find and inspect for as long as they are active.
- A red "Raid" strip at the top of the map lists every raid that is gathering or on the march. It stays until the threat is gone.
- Click a button in the strip, or the red warning sign on the map, to highlight it: the sign stays lit, a dotted line runs to what it is going for, and the target is ringed. Click again (or Close) to let go.
- The card tells you what is coming, roughly how many (a few, a small band, a big band, a horde: never exact numbers), which way it comes from, what it goes for, and roughly when.
- Raids on the march keep a red sign over their leader.

---

## Pixel-only HUD and pop-ups (2026-12-14)

The side panels, top bar and pop-ups now follow the same hard-edged pixel look as the map. Layout and behaviour are unchanged.
- No rounded corners anywhere, no soft shadows or glows, no colour gradients (the hub, research web, soldier figure and map legend use flat colours).
- Every screen uses the pixel font (the research web, neighbour view, visit bar and creative panel used a smooth serif or monospace before).
- The research web draws with crisp edges instead of smoothed lines.

## One pixel size everywhere: no more smooth lines or stretched sprites (2026-12-14)

Everything on the village and world maps is now drawn in whole art pixels of one size, so nothing looks blurry, stretched or "vector".
- **Village:** the red danger triangle is a pixel picture now; raid warnings blink instead of swelling. The cave boss and camp chiefs/young are no longer stretched bigger or smaller (the boss keeps its wide gold health bar), and sleeping beasts are not squashed: they dim and show a little pixel "z". Rain, snow and leaves fall in whole pixels, and window glow at night is stepped pixel bands instead of a soft blur.
- **World map:** zoom moves in whole steps (each scroll notch is one pixel size bigger or smaller), and the map is never smoothed. Castles, lairs, wagons, soldiers and battle swords are drawn at the map's own pixel size, so a lair no longer grows with its threat and rebels bob instead of swelling. March paths, migration trails, siege progress rings and your village's ring are made of pixel dots instead of smooth lines. Realm names show when zoomed out; province names when zoomed in.
- **Neighbour view:** its sky is flat pixel bands instead of a smooth gradient.

## Your own art for villagers and pine forests (2026-12-14)

Villagers and forests now use your own drawings instead of the small stand-ins.
- **People:** farmers (Farming and Herding jobs) wear one of your three Farmer outfits, everyone else wears the Base look, and each village's leader (its eldest person who is not a soldier) wears one of your Village Leader outfits. Women and men use their own sheets, and each person keeps the same outfit.
- **They face where they walk:** your 8 facings are used, so someone walking toward the top of the screen shows their back, someone walking left shows their left side. Standing people face roughly toward you. Walking adds a one-pixel bob (your sheets have no walking frames yet).
- **Whose villager:** a small strip in the village's colour sits under each person's feet (green when they are sick). Your own people still have the white mark above their head, and tools and carried goods still show.
- **Pine forests:** every 2 x 2 patch of forest that is mostly forest gets one of your four pine pictures (picked at random but always the same for that spot). Thin edges of forest (one or two forest tiles in a patch) keep the small stand-in trees.
- **Same scale as the buildings:** people and pines are shrunk by the same whole number as your building art (3 x 3 art pixels become one pixel at 1x zoom), so nothing is blurred or stretched and a person stands about a quarter as tall as a woodcutter camp.
- Soldiers, monsters, visitors and other buildings still use stand-ins until their art is made. Race looks (skin, ears, height) are not shown on the new art yet.

---

## Your own art for the mine, quarry and woodcutter camp (2026-12-14)

The first real building art is in: the Mine, Quarry and Woodcutter camp now use your own drawings instead of the small stand-in sprites.
- **A picture per stage:** a building site picture while it is going up, then a bigger, busier picture for each level (1, 2 and 3), so you can see an upgrade on the map. The gold level pips are gone for these three, since the picture shows the level.
- **Pixel-sharp:** the drawings are shrunk by a whole number (every 3 x 3 block of art pixels becomes one pixel at 1x zoom) so they sit on their 2 x 2 plot; zooming in shows them in whole-pixel steps, never blurred or stretched.
- Every other building still uses its stand-in sprite until its art is made.

## The village is now isometric (2026-12-14)

The village map is now seen from an angle: every tile is a diamond, and buildings, trees and people stand up on it. This is the base for the new art; for now buildings, trees and people are the old small sprites standing upright as stand-ins (your own art comes next).
- **Pixel-sharp:** everything on the map is drawn in whole pixels of one size. Zoom goes in whole steps (1x to 6x) in your village and when looking inside other villages, so nothing gets blurry or stretched. Big buildings are no longer blown up: they stand on a plot of packed earth the size of their footprint.
- **Depth:** things nearer the bottom of the screen are drawn in front, so people walk behind and in front of buildings correctly. The map ends in an earth bank along its lower edges.
- **Fog of war** is a dithered pixel shade instead of a blur.
- **Roads** join up as diamonds; lanes, walls, the territory ring, raid and order rings, squad paths and the facing preview are drawn as pixel dots and lines on the ground.
- **Directions:** the map is turned 45 degrees, so North is now the upper-right edge, East the lower-right, South the lower-left and West the upper-left. The signposts past each edge say which is which.
- Clicking works on the diamonds: a tile, a building (also by clicking the top of it), a person or a squad.

## Soldiers answer every monster raid in your land (2026-12-14)

Soldiers could sit at home while the fight bar said a raid was on: squads at their post only went out to raiders who came within 10 tiles of them, so a raid on an outlying farm or woodcutter went unanswered.
- **Fixed:** squads at their post or on Guard now go out to any raider inside your land (up to 6 tiles past your outermost buildings), however far that is from their post. They still meet raiders within 10 tiles of them as before, and go back to their post when the raid is over.
- **Honest fight bar:** during a raid the bar says "Raid:" until one of your squads is actually fighting, and marks each squad as fighting, "on the way" or "staying put". If nobody is going it says so in red and why: no soldiers, soldiers too hurt, squads busy with other orders, or the raiders not in your land yet. When the last raiders are running home it says that instead.
- The warning when a raid sets out now names every squad that will meet it, or tells you how to get one.
- Setting: `monsters.raid.land` (6) in creative mode.

## Jobs back to the simple list; factions and laws in the People tab (2026-12-14)

Placing single people in jobs is gone again. It made the village fiddly to run, so jobs work as before: the People tab's Workforce list, with + and − per job, decides how many people do each job, and the village picks who.
- **Removed:** the Hut screen pop-up (clicking your Hut just selects it again), choosing a job for one person, and "placed by you" people the sliders could not move.
- **Kept:** villagers' traits and factions (shown on each person's card), the world-map estates, and the village laws.
- **Moved:** faction sizes and moods, and the laws with their Enact / Repeal buttons, are now in a "Factions and laws" section in the People tab, under Policies.

## Soldiers tab from day one (2026-12-14)

The Soldiers tab no longer hides until you build a Watchtower. It is there from the start and explains what you need (a Watchtower, then people on the Security job), so you can see where the village is heading and find dens early. Raising soldiers and the armoury still need a Watchtower. Talking to neighbouring villages, hamlets, spies and the world-map village actions were already open from day one.
- Hooks left for later: the automation-as-research gate is still not added (sliders work from day one so old saves keep them), and town/realm politics stay behind rank on the world map.

## Your war band on the ground (2026-12-14)

Your war band is no longer only a number on the world map once it gets somewhere: in the province it stands in, it is there as real soldiers.
- **Arrives as squads.** March your band to a province (world map, right-click) and, once it has stopped, double-click that province to look inside. The band has pitched a small war camp just inside the edge it marched in from, and its soldiers stand there in squads of 5 (at most 30 soldiers are shown). Your band also lets you see the place clearly, however little you knew of it.
- **Order them.** Click one of your band's squads to pick it, right-click the ground to walk there (Shift + right-click adds another stop) or right-click a den to attack it. Fights there are the same live fights as at home: stances, flanks, charges and morale all count.
- **Losses count.** Every soldier who falls there comes off the band on the world map (hired swords first), and comes home wounded as before. A band cut below 40% of its strength breaks and runs for home.
- **Moving on.** When you march the band on (or stop looking), the camp is struck and the band is numbers on the world map again. While you watch it, the band does not also fight a world-map lair by the numbers; that resumes the day after nobody looks.
- Settings: `band.siteMax` (30 soldiers) and `band.siteFood` (400 food carried), world map config.
- Not yet: soldiers keep their own gear and names from home, talking to the village from the camp, bands at war (they march as armies), and a smooth zoom from the world map into the province.

---

## Neighbouring provinces join up (2026-12-14)

Province villages you look inside are no longer islands: each one now sits in a land that carries on into the next province.
- **Shared borders.** The 6 tiles along each side of a province's tile map are laid from the border itself, so the forest, rocks and open crossing you see at the east edge of one province are the same ones at the west edge of the next. Every border has an open crossing (3 tiles wide) at the same spot on both sides. Only sides where the two provinces face each other line up; other sides still lead on, but the land does not match.
- **Walk on.** While looking inside a province, signposts at the edges of the screen name the province past each side (sea leads nowhere). Click one, or press Shift + an arrow key, to walk on into it: you arrive at the matching edge, at the same place along the border. The place you left is written back into its memory as before.
- Setting: `villages.visit.border` (world map config, default 6; 0 turns it off).
- Not yet: your own village and your friends' still live on the shared village map; moving them into their own province worlds and troops travelling between provinces come next.

---

## Scouting and camp options (2026-12-14)

Living camps now have more ways to deal with them than "march in".
- **Real scouting.** Send a squad to scout a camp (Camp options button on a den card in the Soldiers tab, or the Scout order near it). It reports how many live there, who leads them, when they go out and when they sleep. The report is a snapshot: after 6 days it is stale and the options that depend on it close until you scout again.
- **Wait for the patrol.** Your squads set out only once the camp's out-goers have left, so fewer defend it. Gives up after 3 days.
- **Ambush.** Catch the out-goers on their route: only they fight, hurt by the surprise (25% weaker) and shaken. If nobody is out when you arrive, the whole camp turns out.
- **Lure.** Leave bait (8 food): about 40% of the home camp comes out to it and the rest stay inside.
- **Pay them off.** Coin per camp member buys 12 days of peace: no raids and no robbed carts (they prey on others instead).
- **Trade.** Pay 20 coin for their goods and 8 days of peace. Your coin makes them stronger.
- Attacking a camp you made a deal with breaks the deal. Cave expeditions work as before, and the pop-up links to them.

---

## Living monster camps and bandits (2026-12-14)

Dens are no longer a dot with a number: real creatures live there, and you can watch what they do.
- **Occupants you can see.** Every den has its own residents, each with a name and a role. Wolves keep pups and a guard at home; trolls and drowners keep guards at the cave mouth; bandits keep sentries and a chief. The den card (Soldiers tab and the tooltip) says who lives there and who is out right now.
- **Daily routines.** Wolves hunt from dusk to dawn (7 pm to 5 am) and sleep by day. Trolls forage late at night (9 pm to 4 am). Drowners crawl the shore after midnight. Bandit patrols walk the roads by day (8 am to 6 pm). The ones going out walk a real loop that starts toward your village, so your scouts and soldiers may spot them. Sleepers lie down at the den.
- **Pick your moment.** When you attack, only those at home fight, plus out-goers within 8 tiles who hear it and run back. Hit a wolf den late at night and you meet the pups and a guard, not the whole pack. The fight message says how many were out and missed it.
- **Raiders are the camp's own.** A raid takes real occupants out of the den, so the den looks emptier while the raid is on. Raiders you kill, and defenders you kill at the den, are gone for good. A camp grows back one newcomer a day, up to the size its threat allows.
- **Pressed camps move.** Beat a camp at its den three times and it packs up and moves 5 tiles or more farther from your village. You have to find it again.
- **Bandits (new).** After the first winter (day 130), a bandit camp sets up on open grass near any village of 30 or more people. Their patrol robs trader carts it meets on the road (the cart turns back and the camp grows bolder), and in time they raid your stores like any den. Clear it and it becomes a Waystation that pays coin in tolls every day.
Settings: `monsters.camps` (walking pace, growth, hearing range, when camps move, robbing) and each kind's `camp` (roles, hours, loop size, names).

---

## Order feedback on the map (2026-12-13)

You can now see what your squads were told and what they are doing.
- **Click pulse:** a ring pulses where you right-click (white to walk, red to attack a monster).
- **Order line:** a dotted line runs from each marching squad to where it is going, with a flag at the end (red for attacks). Selected squads also show it while holding queued stops.
- **Numbered stops:** shift + right-click stops show as numbered boxes along the line.
- **Squad label:** a word over each squad: Marching, Attacking, Scouting, Guarding, Holding, Fighting (with its stance), Routed, or the special move in use. Holding squads show it only when selected.
Try it: select a squad, right-click a spot, shift + right-click two more.

---

## Combat roles, stances and special moves (2026-12-13)

- **Soldiers have roles from their gear.** Spears and halberds brace: a charge into spearmen standing still and facing it lands only 35% of its run-in. Axes, maces and swords are breakers: they hit a shield wall 1.4x as hard. Bows, crossbows and longbows are archers: they shoot only half as well when their own side stands in the line of fire, so keep a gap or put them on the flank. Slings and daggers are skirmishers. Any soldier with a shield takes 40% less from arrows and shots that come from the front. The squad's role mix shows next to its buttons when you select it.
- **Five stances** (buttons under the formation buttons, for every squad you have picked):
  - *Hold*: the plain default, no change.
  - *Press*: the squad goes after enemies up to 8 tiles away by itself, hits 1.15x, takes 1.1x.
  - *Skirmish*: when melee enemies come within 2.5 tiles the squad steps back, keeping its face to them. Hits 0.9x. Best for archers and skirmishers.
  - *Fall back*: leave the fight and walk back to your post. Every enemy in reach gets one free blow as you turn away, unless another of your squads stands within 4 tiles to cover you. The squad does not strike while it falls back.
  - *Rally*: stop and steady the soldiers. Spirit comes back fast even mid-fight, but they fight poorly (0.7x dealt, 1.15x taken). It switches back to Hold at full spirit. Rally is the one order a running squad takes: if no enemy is within 5 tiles, the rout ends at once.
  A new order ends Fall back and Rally; Press and Skirmish stay until you change them.
- **Three special moves**, each with a wait before it can be used again (the button shows the seconds left):
  - *Volley* (needs archers): their shots do 3x for 2 seconds. Wait: 40 seconds.
  - *Brace* (needs shields or spears): the squad takes 40% less for 8 seconds, and charges into it barely land. Moving the squad ends it. Wait: 36 seconds.
  - *Charge* (needs hand weapons, and a formation that can charge): the next blow the squad lands is a full charge, without the 3-tile run-in. Wait: 48 seconds.
- **Queued stops.** Shift + right-click (or shift + right-drag) while a squad is walking adds one more stop after the current one, up to 8.
- In monster fights the one change you get without touching the new buttons is the archers' line of fire: archers standing behind your own squads shoot worse there too. Everything else waits for you to pick a stance or move.
- New settings: `squads.roles`, `squads.stances`, `squads.moves`. Old saves load fine: every squad starts on Hold with no moves used.

---

## Combat engine: every soldier fights for himself (2026-12-13)

- **Soldiers are units now.** Each soldier stands on his own spot in the squad's formation (a line spreads across the way the squad faces, a wedge leads with its tip) and strikes the nearest enemy he can reach from there, with his own weapon and his own strength. Spearmen on the end of a long line may not reach a wolf the middle is fighting; archers hit from where they stand.
- **Blows land on one man.** A monster's or enemy soldier's blow hits one soldier, not a sliver off everyone. Whoever is fresh and in reach steps up to take it, so the front rank rotates and one man is not cut down while the others watch. A soldier knocked below fighting health drops out of the line.
- **One set of rules for every fight.** Den fights, wolf hunts, monster raids, taking a neighbour village and fights between villages all run through the same engine (facing, side and back blows, charges, formations and fighting spirit work as before). The old raids and den fights that were decided the moment they started are gone; everything is fought out live.
- The squad is still what you command: one order, one path, one facing. Orders, stances and special moves come next.
- New setting: `squads.engage.step` (0.75): how far a soldier may step off his place in the line to reach a foe.
- Old saves load fine: any fight that was decided up front is dropped and its squads go back to their orders.

---

## Early village laws (2026-12-13)

- **Six laws in the Hut screen:** Fair shares (a tenth less food eaten), Rest days (calmer, slightly slower), Militia duty (soldiers work harder, others a little less), Common granary (less waste) or Private plots (gatherers and farmers work harder; the two cannot both stand), and Hearth tithe (a little coin per villager each day).
- **Factions have opinions.** Each law lists how Hearth, Warband, Crafthall and Old Ways feel about it (-3 to +3). A faction's approval calms or angers the village in proportion to how many of your people belong to it, so a law the biggest faction hates costs more unrest. The cause shows up as "Village laws" in the unrest breakdown.
- **Enact or repeal** with one click. Each law can only change again after 8 days. Old saves simply start with no laws.

---

## The Hut screen: your people as people (2026-12-13)

- **Click your Hut** to open a big pop-up listing everyone in the village: name, age, job, best skills, traits, faction and mood. Sort by name, by mood (unhappiest first), or by who is best for a chosen job.
- **Place people by hand.** Pick a job in the list and that person goes there and stays (green edge). The headcount sliders no longer move them. Press **Free** and the sliders may move them again. Moving someone costs retraining as before. Soldiers are still managed in the Armoury.
- **Traits and factions.** Every villager now has one or two traits (Brave, Greedy, Pious...) and leans to a faction: Hearth, Warband, Crafthall or Old Ways. A strip along the top shows each faction's size and mood. The person card (click a villager) shows traits and faction too.
- Traits come from the world seed, so the same seed gives the same people. Old saves get traits on load.
- Not yet: making the sliders a research unlock (they still work from day one).

## Places that remember (2026-12-13)

- **Villages you look inside now remember.** Double-click a province on the world map to look inside, leave, and come back later: it is the same village, with the same people (same names, same skills), the same buildings where they stood, and the same stores. Before, each look built a fresh picture from the province's numbers and forgot it as soon as you left.
- **It follows the world map.** If the province's population grew or shrank since your last look, the crowd grows or shrinks by the same share. Coin always matches the province's wealth.
- **How many are remembered.** The 24 most recently visited places are kept (setting `villages.visit.keep`). Past that, the one you visited longest ago forgets and is built fresh next time.
- **Saved with the game.** Villages still open when the game saves are written down too, so a server restart keeps them.
- **Groundwork for what comes next.** Every village, monster lair and ruin on the map is now one kind of record, a *site*. A lair that is cleared becomes a ruin. Each site also knows how closely it would be simulated: *live* while someone is there, *near* next to a live place (setting `villages.visit.nearHops`), *far* elsewhere. This update only works these levels out; later updates (villager traits and factions, living camps, one world per province) build on them.
- **Old saves** load as before: their villages and lairs become sites on load.

---

## Subjects, pressure and plots (2026-12-12)

- **Make a beaten realm your subject.** The peace deal box has a new term, **Make them your subject** (war score 20, plus up to 50 more the closer they are to your size; a realm over 80% of your size can't be made one). The live preview shows the cost like any other term. Computer winners sometimes do this too, once they hold the loser's capital.
- **What a subject does.** It sends you 15% of its income each month (*Subject tribute* in the ledger), joins your wars, opens its roads to your armies, and makes no alliances of its own. If someone attacks your subject, you're called in to defend it.
- **Loyalty.** Each subject has a loyalty score (0 to 100) that settles toward a target. High tribute, being big next to you, or being integrated pulls it down. Your prestige pulls it up. Hover the number to see why. A disloyal subject at least half your size may break free, and a subject that wins a war against you is free.
- **Running your subjects** (World map, click their province, *... and you*): **Raise / Lower tribute** (in 5% steps, 0 to 40%; each step costs or gives 5 loyalty), **Call their levies** (40% of their manpower joins yours, once a year, costs 10 loyalty), **Integrate** (needs loyalty 50; about 2 years per 10 development, costs 2 authority a month; at the end their land becomes yours), **Release**.
- **Pressure without war.** **Offer vassalage**: a realm a third of your size or smaller takes it if it likes you (opinion 60) or fears a big neighbour (costs 40 authority). **Demand tribute**: a realm half your size or smaller pays 30% of its treasury. If it refuses, it hates you more and you get a claim on a border province (costs 25 authority, once a year per realm).
- **Plots with your spies.** Once your spy network in a realm is big enough, you can **Sow discord** (unrest in their 3 richest provinces, maybe a stability hit), **Forge a claim** (a just cause for war on a border province) or **Stir them against their overlord** (if they're someone's subject). Each one uses part of your network and gold from your purse, and 25% of the time it's discovered.
- **Occupation pays.** Enemy provinces your side holds in a war pay you half their usual taxes each month (*Occupation* in the ledger).
- New settings: `subjects.*`, `pressure.*`, `schemes.*`, `occupation.taxShare`. Old saves load as they are, with no subjects.

## Peace deals with real terms (2026-12-12)

- **More than land and gold.** The peace deal box in a war card (World map, Realm, your war) now has a row of extra terms, each priced in war score: **War reparations** (they pay you 15% of their income every month until the truce ends, 15 war score), **Trade and toll rights** (a free trade pact plus 30% of their goods and trade income each month until the truce ends, 10), **Annul alliances, end rivalry** (they break every alliance and drop any rivalry with you, 5 plus 5 per tie broken), and **Humiliate** (you gain 15 prestige and they lose it, plus war weariness and unrest for them, 10). Hover a term to see what it does.
- **Take, return or free land.** Click a province you hold once to take it, again to hand it back to an ally on your side with a core there (60% of the price), again to set it free so its people rule themselves (50% of the price), once more to drop it. Their capital cannot be set free, nor a province with a player's village.
- **Live preview.** The war score cost of every line, their weariness, and "They would sign / refuse" update as you click, all through the war, before you send anything. A war-weary loser now gives a little more than the war score alone allows (1 point per point of weariness).
- **Village wars too.** Village peace terms (Diplomacy tab) add **Reparations** (3 coin a day for the 20-day truce, 15 war score) and **Humiliate** (their people grow angry, 10 war score).
- Running treaties show in the ledger as *War reparations* and *Tolls*; they end early if the two realms go to war again. Old saves load unchanged.

---

## House upgrades (2026-12-12)

- **Houses can be upgraded** to level 2 and 3, like workplaces: select a house and press *Upgrade*. A house holds 6 people, then 10, then 15 on the same tile. Cost is a share of the house cost plus coin, stone and planks, and the hall must be big enough. The trade-off: upkeep of 0.5 then 1.5 coin a day, so a new house is cheaper but needs more land.
- Tuning: `housingLevels` on the House in `config.ts`.

---

## Look inside any province: real tile villages everywhere (2026-12-12)

- **Every province has a real village now.** Double-click any land province on the world map (or press *Look inside the village* in its card) and you see its village on the tile map, live: the same ground, buildings and villagers as your own village, at the game's speed. Its size follows the world map's numbers: more people means more villagers, houses and workshops; a forest province is wooded, hills are rocky, marsh is wet.
- **Watch your friends.** If a friend (or a computer neighbour) has their village in a province, looking inside shows *their* real village on the shared map, with what they are doing right now, through their eyes when you know the land well.
- **Fog of war still counts.** How well you know a province decides what you see: well known shows everything clearly; partly known is hazed; *rumours only* shows the buildings by report, without its people.
- **Getting back.** *Back to the world map*, *Your village*, Esc or M. From your village's map edge, a neighbour's pop-up now has *Walk over and look*, which brings you back to your village afterwards.
- Looking is read-only for now (acting inside other villages comes later). Nothing is added to saves: a province's village is rebuilt the same way each time you look. Settings: `villages.visit` in the world map config (map size, people per villager, knowledge needed to see people or a clear view, most villages open at once).

---

## Monster raids are real fights (2026-12-12)

- **Raids play out live.** Raiders now walk out of their den as a real fight on the map, like a den fight or a wolf hunt, instead of being settled by a sum the moment the first one arrived. Facing, flanks, charges and morale all work against them. The fight bar shows where they are heading and when they start plundering.
- **Your squads go out to meet them.** Squads at their **post** or on **Guard** now go for any raider within 10 tiles (before, only squads on Guard near the target counted, and squads at their post did nothing). Squads you moved by hand hold where you put them but fight anything in reach. Right-click a raider to send a squad after it.
- **Raiders chase and fight.** Raiders turn on any squad within 5 tiles of them (and keep after it up to 10) instead of walking past. If their target is gone (the building removed, the workers gone home), they pick a new one.
- **Plunder.** Raiders who reach their target plunder for 60 ticks, then go home with the spoils. What still stands of them, less towers near the target, walls, wards and riders from allies, decides the losses (stores, damaged buildings, deaths), with the same caps as before. Cut them all down or put them to flight and they are driven off, with drops.
- **Den monsters stay near home.** Den defenders let go of a squad more than 10 tiles from their den and walk back. Broken den monsters and raiders run home to their den instead of off across the map.
- **Smoother chasing.** Monsters re-route as soon as their target moves a couple of tiles, instead of following a stale path for up to 12 ticks.
- New settings: `monsters.raid` (live, sight, respond, retargetTicks, plunderTicks, maxTicks) and `squads.battle.leash`. Set `monsters.raid.live` to false for the old numbers-only raids.
- Old saves load as they are. A raid already on its way in an old save finishes the old way.

---

## Worn gear, repairs, loot and the trader's cart (2026-12-09)

- **Gear wears.** Soldiers' weapons, armour and shields lose condition as they take blows (armour and shields most, weapons about half as much; better tiers last longer). Worn gear works worse, down to 60% of its stat when broken. Quality tools wear out in use and go back to the armoury worn, ready for repair.
- **Repairs.** In the Smithy part of the Armoury pop-up: *Repair spare* or *Repair all* (also soldiers' kit). Each repair costs a share of the item's materials and coin in proportion to its wear. Needs a Smithy or Rune forge. **Auto** mends badly worn gear (under 50%) every day; untick it to keep the stock.
- **Looting.** Fallen soldiers drop their real items. In a village war the victor takes most of them (a bit worn); after a monster fight your own survivors carry about half home. Sacks and raids on a smithy or barracks also carry off a share of the armoury, the best items first.
- **Gear from outside.** The trader's cart at your market brings 2 pieces of gear (Buy in the Smithy panel, about 1.5x value). New events: a wandering smith (a two-step chain that leaves fine and masterwork pieces), an old battlefield find (worn, needs repair), and the wandering merchant sells a fine sword.
- Old saves load as they are: all gear counts as new.

---

## Soldier training and soldiers' keep (2026-12-09)

- **Seven trainable stats.** Strength (harder blows), Health (fewer wounds), Initiative (harder charges), Morale (squad loses heart slower, rallies sooner), Movement speed (squad marches faster), Viewing range (squad sees further through the fog) and Weapon skill (gear works better, and fine gear needs less rank). Five levels each.
- **How to train.** In the Armoury pop-up every squad has a Training row. Pick a daily **drill focus**: soldiers resting at their post train that stat a little each day (a Barracks is needed; higher Barracks levels train faster). Or press **+1** next to a stat to pay coin for a whole level at once. Hover a soldier to see their levels and keep.
- **Soldiers cost more as they grow.** Each soldier now costs coin and extra food a day. It rises with rank, with heavier or higher-tier gear, and with training levels. The Armoury shows each squad's daily keep; the coin shows in the treasury flow as "Soldiers' keep".
- Old saves load as they are: nobody starts trained.

---

## Gear items, quality tiers and Smithy orders (2026-12-09)

- **Real gear.** Every weapon, armour piece, shield and quality tool is now an item with a **quality tier** (Crude, Standard, Fine, Masterwork, Relic) and wear. The armoury lists spare items by tier. Old saves turn their spare gear into Standard items.
- **Smithy orders.** In the Armoury pop-up (Smithy section) order, say, 10 Fine swords. The smiths make them into the armoury; when the order is done, or the materials run short, they go back to plain tools. Better tiers cost more materials, need a better forge (upgrade the Smithy; a Rune forge counts +1) and a skilled smith, otherwise the smith makes a lower tier. Soldiers below the tier's rank use it with a penalty. Loadouts have a "lowest quality" setting; above Standard comes only from orders.
- **Weapon reach.** Each weapon has its own reach: dagger shortest, then sword, spear, halberd (longest melee); sling, bow, crossbow, longbow for ranged. Squads fight at their soldiers' average reach. New gear: dagger, mace, halberd, sling, longbow, tower shield.
- **Tiered tools.** Tools have tiers too: better tools speed work more and last longer. Quality tools go to the biggest jobs first.
- **Dwarves.** Dwarf smiths count as more skilled and sometimes forge a tier above the order. Fine-or-better dwarven tools sell for 50% more.
- **Selling.** Spare gear can be sold at a Market (value by tier, wear and maker).

---

## Stories that unfold: dynamic event chains (2026-12-09)

Events now often continue as multi-step stories, and what comes next depends on how the village looks *at that moment*, not on a flat dice roll.

- **Village view.** A choice can queue a follow-up picked from a weighted pool. Each candidate's weight reads lingering unrest, soldiers on guard, stores, the season, your people, and flags that remember earlier choices. Examples: the pilgrim (quarrel, season of devotion, or zealots), the deserter (hunters, his family, or he defends the gate), and new chains: **Hungry strangers** (settle or steal, shaped by your stores and unrest) and **Riders on the ridge** (demand, raid or turn back, shaped by your guards and whether you paid them). A chain can end quietly. Setting: `followUp.pool` on an option (`ChainPick`).
- **World-map villages.** Grain riots, tax strikes, blood in the square and plague now have a second act a month or two later, weighed by control, opinion, trust, fear, defiance, unrest, hunger, wealth, season, the leader's traits and the earlier steps of the story (a strike after a riot is likelier to turn into revolt). New stories: wanderers (settle or steal) and strangers on the ridge (raid, protection money or driven off). Settings: `next` pool on an event, `chains.maxPending`; old saves load unchanged.

## Look into neighbours, send caravans, background villages (2026-12-09)

- **Look in / send (edge of the village map).** Click the land past any edge, then **Look in / send**. A pop-up draws the neighbouring village (houses by its people, fields by its food, soldiers if you can tell, hazier the less you know it) with what you know of it. From there: **Send envoy** (a 30 gold gift that wins its leaders), **Send caravan** (25 gold: food +12, wealth, goodwill; 45-day wait per village), **Send spies**, and **Muster / March war band** there. Buttons grey out with the reason when you cannot. Esc closes.
- **Background villages.** Every village in the world now lives every day by a light step (food, people, fighters, wealth), not once a month, and nothing is frozen when you look away. Tile-level pictures are only drawn while you look. Monthly rules (raids, control, events) are unchanged. Settings (`villages` in the world config): `abstract.every` (days per step, 1 = daily) and `dispatch` (caravan cost, food, wealth, goodwill, cooldown). Old saves just get the new keys filled in.

---

## Winter pop-up, baskets, neighbour lands fix (2026-12-09)

- **Survived the winter.** When spring arrives a pop-up congratulates the village with the winter's figures: people at the start and end, deaths, food and firewood left, and the change in unrest. One button closes it. (`realm.winterReport`; old saves simply get their first report at the next spring.)
- **Woven baskets (new study, Hall 1, cost 12).** Discovered by building a Field or a Fishing hut. Farmers, fishers and gatherers then carry **twice as much per trip**, so they walk to storage half as often and spend more time producing. Output per day is unchanged except for the saved walking. Setting: `effects.carryFood` on the study (1 = double). Batches that fetch ingredients (bakery, chicken farm) are unaffected.
- **Neighbouring lands fix.** The lands past the village edges were cached for the whole session, so their owner, army and lair details never updated; they now read the latest world. Neighbours that no edge showed (diagonal ones) are now listed in the card of the side they lean towards, and a side with no neighbour of its own shows the leaning one, so every adjacent province can be inspected.

---

## Villages first: control, leaders and orders (2026-12-09)

Every province now holds a real **village** with the same state and the same monthly life, whoever owns it. Nations sit on top as strategic control; the world map sits on top of that. This changes how the climb works: you no longer just "own" a province, you hold its villagers in two different ways.

- **Two kinds of control, per owner.** *Physical control* is hard power: garrisons, armies standing in the village, forts, and how far the capital's writ reaches. *Leadership control* is how much the village's leaders like, trust and respect you, plus who the leader is (same people, your sponsor). Orders pass through the leaders, so a hostile leader resists even under a big garrison. Both are shown (0-100) on the province panel under **The village**. Rivals, and your own person's war band, have their own scores in the same village.
- **Leadership diplomacy** (province panel): **Gift** gold to win the leaders, **Back a local figure**, **Install your figure** as leader (may fail and anger the village), or **Push the leader out** (needs hard power). Costs gold and authority; each village has a cooldown.
- **Orders to villages** (rulers): **Tribute**, **Levy men**, **Send aid**, **Post garrison** (build orders too). Obedience depends on both controls, fear, defiance, your authority and the leader's traits (a greedy leader balks at tribute, a builder likes building orders). A refusal waits for your answer: **Enforce** it (unrest, ill will, lost legitimacy, men lost, and you need real hard power) or **Let it pass** (you lose standing there and authority, and defiance spreads to nearby villages, more when a small village gets away with it). Unanswered refusals count as let pass. Computer realms send orders too.
- **Local events by the numbers.** Each month a village may have one event, and the odds come from its stats, not a coin flip: warm, fed villages are likelier to raise a building for you, bring scholars (knowledge), have a fat harvest, hold a festival or send volunteers; hungry, fearful, hostile villages under heavy garrisons are likelier to riot, clash with the garrison, strike over taxes, make a defiant stand, or murder their leader. Plague is likelier where people go hungry. The province panel shows the likeliest events.
- **Things erode.** A leader who dies (age, plague, assassins) leaves a gap: a backed notable steps up, goodwill to every owner is half forgotten. A village that changes hands remembers being taken. Unrest in a hostile village feeds the province's unrest.
- **Fixes that came with it:** dens around a conquered village are now the winner's problem (they no longer raid a village that no longer plays); a faction leader who walks away hands the faction to the strongest member instead of stranding the rest; the world state sent to every player no longer includes other realms' village secrets (each player gets their own village, and a ruler gets their realm's).
- Old saves get villages on load. All numbers are in `packages/sim/src/grand/villageConfig.ts` (creative mode can tune them).

---

## The research web (2026-12-09)

Research now has its own big screen instead of a list in the side panel. This is the first step toward pop-up screens in place of side tabs.

- **Click your School** on the map, or press **Open the research web** in the Research tab. A window covering most of the screen shows every study as a node on a web around the School.
- Lines join each study to the ones it needs first. **Gold** nodes are learned, the **green** one is being studied (its ring fills as study points come in), **pale** ones can be started now, **dark** ones need something first, and **?** nodes are not discovered yet. Grow and upgrade your buildings to find those.
- Click a node to see what it does, what it costs, what it needs and which buildings it unlocks, and press **Study** there. Close it with **Esc**, the Close button, or by clicking outside it.
- The old list in the Research tab still works for now.

---

## Stability: stress-tested and hardened (2026-12-09)

The game was pushed hard by a new stress harness (thousands of random and broken orders, 600-day games, 150-year world maps, 1,500 villagers, 4 villages at war with 480 soldiers, save and load every day). Everything below was found that way and fixed.

### Fixes
- **Broken orders could crash a command or corrupt a village.** An order naming a resource like "constructor" or "__proto__" (or with text where a number belongs) got halfway through the rules before failing, and could leave a "not a number" amount in the stockpile that then spread into every save. Every order (village and world map) is now checked field by field before any rule reads it: wrong types, fractions where a whole number belongs, amounts over a billion and built-in names are refused with a short error.
- **The market's daily limit could be dodged** by selling and buying back the same good: sales counted against purchases. The limit now counts every unit traded either way (40 a day per good).
- **One bug could stop every game on the server.** An error while running a tick crashed the whole server process. Now it is written to the server log (at most once a minute per game) and the other games carry on. A failing autosave no longer stops the other games' saves either.
- **A broken save file stopped the server from starting.** Each save now keeps the one before it as `world.json.bak`. If the save can't be read, the server loads the backup and says so in the log, and keeps the broken file as `world.json.broken-<time>` (nothing is deleted).
- **Order floods:** one player can have at most 300 orders waiting for the next tick (a long road drag sends one per tile). Extra orders get "Too many orders at once". Messages over 256 KB are refused before they are read.

### Faster
- **Online play uses about 10x less bandwidth.** The village picture sent 5 times a second is now compressed: ~300 KB became ~30 KB with 800 villagers. Browsers handle this on their own; nothing to set up.
- **Battles between villages run about 4x faster** with many squads (96 squads: 1.9 ms per tick before, 0.5 ms now).
- **Big villages run faster:** finding a villager's workplace no longer scans every building (long games with 400+ villagers: about a third faster).

### How far it goes (one PC core)
- Village: 200 villagers 0.16 ms per tick; 1,000 villagers 0.8 ms; 1,500 villagers 1.2 ms. At 16x speed the budget is 6 ms, so roughly 5,000+ villagers before the game slows down.
- War: 4 villages with 120 soldiers each, plus 16 monster dens at full threat: 0.5 ms per tick.
- World map: 1-2 ms per day, save size steady at ~650 KB over 150 years (no runaway growth).
- Saves: a 1 MB save writes in ~12 ms and loads in ~17 ms. Saving and loading every day plays out exactly the same as never saving.
- For developers: `npm run stress` (modes: fuzz, long, save, scale, grand, war, edge).

---

## Monster caves you can clear for good (2026-12-09)

Monster dens used to be a timer: beat the monsters back, wait 30 days, do it again. Once you had three or four soldiers they stopped mattering. Now every den is a cave with a tier, and you can mount an **expedition** to go all the way down, kill its boss and end it for good.

### Cave tiers
- Every den now has a tier, shown on its card in the Security tab: **Lair** (tier 1), **Cave** (tier 2) and **Deep warren** (tier 3).
- Your nearer starting den is a Lair, the other a Cave. Around day 70 of your village a **Deep warren** wakes further out than the first dens (you get a warning in the log). Its monsters first come up about 40 days later, and its raids are 15% stronger.
- Beating the surface monsters back ("Attack" or right-click the den) works as before for every tier, so the early game is no harder than it was.

### Expeditions
- Click **⚔ Expedition** on a den card to open the expedition window. It shows each stage of the cave and how strong it is, the boss at the bottom, what you need and what you win.
- **What it takes:** a minimum number of fit soldiers in free squads (Lair 3, Cave 6, Deep warren 10) and supplies paid when they set out (Lair 12 food; Cave 25 food and 20 coin; Deep warren 40 food, 40 coin and 8 herbs). "Food" means any food you have. If the expedition fails, the supplies are lost.
- **Launch** sends every free squad. They fight their way down one stage at a time in a normal live fight, so flanks, charges, formations and morale all count. Each stage is 30% stronger than the one above, and wounds carry over from stage to stage.
- The last stage holds the cave's **boss** (the Grey Matriarch, the Stone-Gut Troll King or the Drowned Mother) with a few of its monsters. The boss is half again as big on the map, has its own gold health bar, **never loses heart**, and goes for your most wounded soldier. **A soldier the boss knocks out of the fight is killed.** The fight bar shows the stage you are on and the boss's health.
- Deeper caves count as having at least some threat even after you beat them back (Lair 2, Cave 4, Deep warren 8). It is still cheapest to go down soon after beating the surface monsters back.
- **Pulling back:** call your squads back (Return to post) and the expedition ends. You keep the stages you took, but the monsters take one back every 8 / 10 / 12 days (Lair / Cave / Warren) unless you go down again. The window shows how many stages you still hold.
- Rough guide with fully trained, unarmoured soldiers and no clever tactics: a Lair takes about 5 soldiers (3 can win the first stage but not the boss), a Cave about 12, and a Deep warren about 24. Good gear, a shield wall and flank attacks need fewer.

### The reward
- **Loot** on clearing: Lair 25 coin; Cave 60 coin and 6 metal; Deep warren 120 coin, 12 metal and 8 essence. On top of that come the monsters' usual drops for every stage you fought. Your soldiers gain double battle experience and the village's grievance drops (3 per tier).
- **No more raids** from that den, ever. It cannot be attacked or raided from again.
- **The den becomes a site** that yields every day, more the deeper the tier (x1 / x1.6 / x2.5):
  - Wolf den: **Hunting grounds**, 0.6 hide and 0.3 bone a day.
  - Troll cave: **Troll mine**, 0.8 stone and 0.5 ore a day.
  - Drowner nest: **Spirit spring**, 0.6 herbs and 0.12 essence a day.
- A **Deep warren** also gives a **relic**: every soldier in your village fights 8% harder from then on, for good.
- On the map a cleared cave gets a timber-framed entrance, your green banner (one gold pip per tier) and a pile of what it yields.

### Computer players
- Careful computer villages now also send expeditions, but only when their whole force is at least 1.3 times the strength of every stage left. In long test games they clear their Lair somewhere between day 85 and day 210.

### Settings
- All of it is in `monsters` in the village config: `tiers` (per tier: `strength`, `raidMult`, `minThreat`, `stages`, `stageGrowth`, `bossShare`, `minSoldiers`, `supplies`, `loot`, `siteMult`, `relics`, `regrowDays`), `startTiers`, `awaken`, `relicPower`, `bossFocus`, `clearCalm`, and per den kind `boss` and `site`.
- Old saves load fine: their dens become Lairs, and a village older than 70 days gets its Deep warren on the next day.

---

## Peace deals: ask for land, coin, or a whole village (2026-12-09)

Ending a war used to be a single take-it-or-leave-it button. Now you write the terms yourself and see, before sending, whether the other side would sign.

### World map: build your own peace deal
- In the Realm tab's war card, **Peace terms** lists every enemy province you or your allies have taken by siege, plus a gold amount. Tick provinces, add or remove gold, and a line by line breakdown shows what each demand costs in war score and whether they would accept.
- Each province costs war score by its development; gold costs 1 war score per 3 gold (`war.peaceGoldPerScore`). A white peace (asking nothing) is accepted while they lead by 15 or less (`war.peaceWhiteMax`).
- You can check a deal at any time in the war, not just at the end, so you know what you are fighting for. The old quick buttons are still there as "Quick: ...".

### Villages: coin, or take the village over
- At war with another village, its Diplomacy card (D) now has **Peace terms**: ask for coin with the +/- buttons, or tick **Take over their village** (computer-run villages only). The card says right away whether they would sign, and why.
- Coin costs 1 war score per 2 coin (`villageWar.peaceCoinPerScore`) and they must have the coin. A white peace is taken while they lead by 15 or less (`villageWar.peaceWhiteMax`).
- **Taking over** needs a war score of 60 (`villageWar.takeoverScore`, about two sacks). Their buildings, people and stores become yours, their soldiers stand down, and the village is gone from the list of rivals. Then march on the next one.
- Players answer your terms in their own Diplomacy tab ("They offer peace: you pay 40 coin"). Player villages cannot be taken over yet.
- Every peace brings a **truce of 20 days** (`villageWar.truceDays`): neither side can declare war again until it ends.

---

## Village wars: raids, holding ground and a war score (2026-12-09)

A war between villages used to mean one thing: march on their town hall and sack it. Now you can hurt them where it counts, block their way, and see who is winning.

### Raid single buildings
- At war, select a squad and **right-click any building of theirs** (not the town hall) to raid it. Right-clicking the town hall still marches on it to sack the village.
- The raiders walk to the building. If they stand next to it for 90 ticks with no enemy squad within 4 tiles, they carry off **20%** of what it holds (up to 15 per soldier) and set it alight.
  - A **granary** or a food workplace: food. A **storehouse**: materials and tools. The **market**: coin. A workshop: what it makes.
- The burnt building has to be rebuilt, the same as after a monster raid.
- If the building is already gone when they arrive, they come home.
- Computer villages at war now send a squad to raid one of your buildings from time to time (20% a day, if they are not much weaker than you).

### Hold your ground
- A squad **standing still** blocks the way. An enemy squad that walks within **3 tiles** of it turns to fight it before it can go on. Use it on bridges, in gaps between buildings and at the edge of the woods (where Phase 1's ground bonuses help too).
- When the fight is over, the attackers carry on with their orders (to the town hall, the building they were raiding, or where you sent them).

### War score
- The Diplomacy tab now shows a **war score** from -100 to +100 for every war: +3 for each enemy soldier killed (and -3 for each of yours lost), ±30 for each sack and ±10 for each raid.
- It also counts raids each way. Peace deals will use the war score soon.

### Settings
`villageWar.raidTicks`, `raidRange`, `raidGuard`, `raidShare`, `holdRadius`, `scorePerKill`, `scorePerSack`, `scorePerRaid`, `botRaidChance`, `botRaidRatio`.

---

## Spies, and a fix for the Study buttons (2026-12-09)

### Fix: the Study and spell buttons work again
The **Study** buttons in the Research tab (and the spell buttons under Magic) did nothing when clicked. They now pick the study or cast the spell as they should.

### Your own spy network
What you know about other villages and realms used to depend only on distance and friendship. Now you can work at it.

**Villages (Diplomacy tab):**
- **Send a spy** (15 coin) to any village. Base chance 75%, 8% less for each squad they keep. If it works, your **spy network** there grows by 30%. If your spy is caught, they like you 15 less.
- **Squads watch:** every squad of yours within 10 tiles of their town hall adds 4% a day to your network there. Park a squad near an enemy to keep an eye on them.
- A full network adds **+40%** to what you know of that village, however far away it is. That means sharper numbers, and you see what they are building.
- Networks fade by 1% a day, so keep spies going.
- New study, **Spycraft** (30 study points, needs a Village hall): +15% to what you know of every other village.
- The village's card shows "spy network N%" next to "What you know".

**World map (realm tab, under "... and you"):**
- **Send spies** (20 gold from your own purse) into any other realm. +25% network, with a 20% chance they are caught and that realm likes yours 20 less.
- A full network adds **+45%** to what you know of every province that realm owns, so you see its armies, buildings and wealth even during a war. Networks fade by 5% a month.
- The **Embassies** knowledge level now also gives +10% knowledge of all foreign lands.

---

## 0.3.3 Building upgrades and discovered research (2026-12-08)

### Build more, or upgrade?
- Every workplace shows its **level** (for example level 1/3). Upgrading costs more than a new building: half as much again as its own cost plus **10 coin and 10 stone** (level 2), then 2.5 times its cost plus **30 coin, 15 planks and 20 stone** (level 3).
- Each level gives **+40% per worker** (level 2 +40%, level 3 +80%) with the same number of workers, so you get more from fewer people and less land.
- Upgraded buildings cost **coin every day**: **0.5 a day at level 2, 1.5 a day at level 3**, on top of any normal upkeep. It shows in the building card and in the coin breakdown under building upkeep.
- A second level-1 building stays cheaper and free to run, but needs more workers and space. The upgrade button says what the next level gives and what it costs per day.
- Level 2 still needs a Village hall, level 3 a Town hall. Saves: buildings you had already upgraded now pay their daily upkeep.

### Research is discovered by playing
- A study only appears in the School once you **discover** it. You discover studies by growing your village: build or upgrade the right buildings. Discovered studies stay known even if that building burns down or is pulled down.
- Discovering a study does not grant it. You still **study it at the School** (you need a School to research at all). When it is done, the log says what it unlocks and the new buildings appear in the Build tab.
- The Town tab lists only discovered studies, with what each one unlocks, and says how many are still undiscovered.
- The old studies are discovered by owning the matching building: Crop rotation (Field), Better nets (Fishing hut), Felling saws (Woodcutter camp), Ledgers (Market or School), Masonry (Quarry), Herb lore (Healer), Lesser mysteries (Shrine or Moon grove), Cellars (Storehouse or Granary), Bellows (Smelter), Brick ovens (Bakery), Village academy (School at level 2), Greater mysteries (Shrine at level 2). Saves: anything you had learned or were studying stays known.

### Livestock and hunting
- **Animal husbandry**: discovered by a level-2 Field. Unlocks the **Chicken farm** (2 herders, 2 meat per worker a day from 0.4 grain each, up to level 2).
- **Cattle herding**: discovered by a level-2 Chicken farm. Unlocks the **Cow farm** (3 herders, 2 meat per worker a day from 0.6 grain each, plus 0.3 hide per meat, up to level 2).
- **Horse husbandry**: discovered by a level-2 Cow farm. Unlocks the **Horse farm** (2 herders, 0.3 horses per worker a day from 3 grain each, upkeep 0.5 coin; horses sell for about 25 coin).
- **Hunter's craft**: discovered by a level-3 Field **or** a level-2 Woodcutter camp. Unlocks the **Hunter's lodge** near forest (2 hunters, 1.5 meat per worker a day, best in autumn, plus hides and bone).
- New goods: **Meat** (food, 1.5 nourishment, spoils fast) and **Horses** (trade good). New jobs in the Resources group: **Herding** and **Hunting**.

### Try it
Build a School and a Field, upgrade the Field to level 2 (needs a Village hall), then open the Town tab: Animal husbandry is now there to study.

---

## Solid buildings, and woods and rocks that matter in a fight (2026-12-09)

Buildings are now solid and the ground under your soldiers changes how they march and fight. Before, soldiers, wolves and raiders walked straight through houses, and a fight in the woods was the same as a fight on open grass.

### Solid buildings
- Soldiers, monsters, raiders and visitors no longer walk through walls. They go round buildings and only step onto a building's **door** (the middle of the bottom row for the hut, the bottom-left tile for 2x2 buildings). Houses and workshops are now real obstacles in a fight: they make lanes and chokepoints.
- Your own villagers going about their work still cut across yards as before, so the village economy is unchanged. Setting: `roads.villagersCutThrough` (on). Turn it off and villagers walk round walls too, but work in a packed village gets slower; computer villages then leave a lane round every building.
- If you send a squad to a spot inside a building, it goes to the nearest open tile next to it.
- **You can't wall in a door.** A new building is refused ("That would wall in a door: leave a way through") if its door would open onto nothing or if it would cut off a patch of ground from the rest of the village.
- Setting: `roads.solidBuildings` (on). Turn it off to go back to walls costing 3 tiles to cross (`roads.throughBuildingCost`).

### Woods and rocky ground
Where a squad stands now matters. Select a squad standing on woods or rocks and the bar at the bottom shows what the ground does, for example "On woods: arrows taken -40%, charges -60%, marching x1.5".
- **Woods:** marching takes 1.5x as long. Arrows do 40% less to anyone in the trees. Charges into or out of woods hit only 40% as hard. Use the trees to shelter archers and break up a wedge charge.
- **Rocky ground:** marching takes 1.3x as long. Anyone standing on it takes 15% less from blows and arrows. Charges hit 70% as hard. Hold the rocks and make the enemy come to you.
- This works the same against monsters: wolves in a forest are harder to shoot, and charging them in the trees does less.
- Soldiers, monsters and visitors prefer to go round woods and rocks when there is a clear way. Roads don't speed up soldiers.
- Settings: `squads.tactics.terrain.forest` and `.rock` (`move`, `taken`, `rangedTaken`, `charge`).

---

## 0.3.2 People auto-fill and top-bar breakdowns (2026-12-08)

### Auto-fill empty workplaces
- The People tab's **New villagers join** list has a new choice: **empty workplaces anywhere (auto-fill)**. With it on, newborns and newcomers go to whichever built workplace has the most free slots, in any group. Every morning, idle people are also moved into free workplaces, and anyone left over farms.
- A **Fill empty workplaces** button next to the idle pool does the same once, right now.

### Top bar
- Wood and Stone now show **current/maximum** (for example 30/100). Click any of **People, Food, Wood, Stone, Coin or Unrest** to see a breakdown.
- **Resources:** what came in (made by which job, bought, taxes) and what went out (eaten, used by a workshop, firewood, spoilage, upkeep, sold) over the last full day, with the net change. Anything else (events, loot, gifts) shows as "Other". Minimum (0, or debt for coin) is explained.
- **Unrest:** every cause that makes it worse or calms people, biggest first, with a hint on how to lower it.
- Saves from before this change simply start with an empty ledger and fill in after the first full day.

---

## Schemes between villages, and caravans that send news (2026-12-08)

Neighbours are no longer just "ally or enemy": you can now scheme against them (or court them), and every scheme starts a little story that both villages play out with event cards. Caravans stop being "send and forget": riders bring news, and you decide at the far market.

### New in the Diplomacy tab: schemes and courtesies
Every other village's card now shows **how they feel about you** (warm, friendly, neutral, wary, hostile, from +100 to -100) and five new buttons. Hover a button to see the chance it works and what it costs. You can do one scheme against the same village every **5 days**. Allies cannot be schemed against (break the alliance first).
- **Hold a feast for them** (30 grain, 10 coin): they like you +10 at once. Two days later the guests arrive and you choose: **toast to friendship** (+10 more), **arrange a marriage** (20 coin: +25, and one of theirs comes to live with you), or **loosen their tongues with wine** (you know them as well as with an envoy for 10 days, but they notice: -5).
- **Steal food** (free, needs a few people to spare): two of your people go by night. Base chance 65%, minus 7% for each guard on duty there, minus 30% while they keep a night watch, plus 15% if your envoy is there (always between 15% and 85%). They take 20% of the other village's grain (at most 80).
  - It works: a card brings the grain home. **Share it out**, **share it and go back for more** (in 4 days, but half the time the thieves are caught), or **hand it out to the poor** (calms your people, you keep none). Either way the robbed village gets a card: footprints lead to you.
  - The robbed village chooses: **keep a night watch** for 20 days (thieves much less likely to get in), **steal it back** from you, or **demand it back** (you then get a card: deny it, pay 20 coin, or laugh at them).
  - It fails: your thieves don't come back. **Wait for news** or **send 20 coin** to buy them free. If you wait, the other village decides: **ask a ransom** (you get a card: pay 25 coin, or lose the two thieves), **hang them** (you lose two people and grieve), or **send them home with a warning**.
- **Spread rumours** (15 coin, 60%): their people grow restless. They get a card: let it blow over (+10 unrest), feed everyone (30 grain), or hunt down the stranger. If your man is caught instead, they know it was you: they can throw him out, demand an apology (you choose: pay 20 coin, or deny it), or spread rumours about you in return.
- **Lure their people** (25 coin, 55%, better when they like you): a family of 2 comes to your village's edge. **Welcome them** (they leave the other village, which gets a card: let them go, raise pay for those who stay, or demand them back) or send them home.
- **Demand tribute** (needs more fighting soldiers than they have): they get a card: **pay** 30 coin and 40 grain, or **refuse**. If they refuse, you choose: **let it go**, **burn their fields** (they lose a quarter of their food and hate you), or **declare war**. Computer villages pay only when you are at least 1.5 times stronger.
- Whatever the other village decides about you shows up in your log ("News from ...").
- **Grudges matter:** what villages think of you fades back toward 0 by 0.3 a day. A computer village that hates you (-60 or worse) may declare war on you by itself.
- The Story tab shows "News about (village)" for stories still on their way, without spoiling how they end.

### Caravans: riders bring news, and you decide at the far market
- A caravan now takes **6 days out** and **6 days back** (12 days in all, as before).
- **On the road**, once each way, a rider may come back (50% chance): **bandits seen ahead**. **Press on** (twice the usual bandit risk), **hire guards** (12 coin: no bandit will attack), or **take the long way round** (2 days later, half the risk).
- **At the far market** a card pops up: the traders there offer between 85% and 120% of the expected price. You choose:
  - **Sell everything** for the offer (the safe choice, taken by itself if you don't answer).
  - **Sell, and buy their cheap good**: each far market has one good that is cheap there. Half the coin buys it at 70% of its usual price, and the caravan brings both home.
  - **Wait a few days for a better price**: a new offer 2 days later, but the road gets a little more dangerous each time you wait.
  - **Bring the goods home unsold**.
- The rider also tells you when the caravan is **two days from home**.
- **The Market and Caravans sections** (Economy tab) now show every caravan with a **progress bar** for the whole trip, where it is (on the way, at the market waiting for you, coming home), what it carries, and how safe its road is (guarded, quiet, usual, dangerous).
- If your stores are full when a caravan brings goods home, some are left by the road (the log says so).

---

## Tactical fights: positioning, flanks, charges and formations (2026-12-08)

Fights used to feel like tab-targeting: send a squad, watch the numbers. Now **where you put your squads and which way they face decides the fight**, like a small real-time battle you steer.

### Facing, flanks and the back
- Every squad and every monster **faces a way**. A small pale arrow on the ground shows your squad's facing; a red notch shows a monster's.
- Blows from the **side do x1.5**, from **behind x2**. Monsters face the squad they are fighting, so **pin a monster with one squad and hit it from the side or back with another**.
- The same holds against you: if a pack gets behind your squad you take double. Red **BEHIND!** call-outs warn you; yellow **FLANK** and orange **BEHIND!** show your own good hits.
- Squads turn toward the enemy they fight at about a quarter turn a second, so a squad busy with one enemy is open to a second one.

### Charges
- A squad that **runs at least 3 tiles** into the enemy **charges**: 60 ticks' worth of blows land at once, and the monster is **knocked down** for 25 ticks (stars over its head) and cannot strike back. **CHARGE!** shows on the map.
- So: pull a squad back a few tiles, then send it in again.

### Formations (F1 to F4, or the buttons on the fight bar and the bottom bar)
- **F1 Line**: the plain battle line. Turns to face enemies by itself.
- **F2 Shield wall**: **half damage from the front** and from arrows, but hits softer (x0.75), walks at half speed, cannot charge, and **holds the way you face it** (weak from the side and back).
- **F3 Loose**: spread out: arrows mostly miss (x0.45), but melee hurts more (x1.2).
- **F4 Wedge**: the hardest charge (x1.7) and harder blows (x1.15), but more exposed.
- Soldiers on the map stand in their squad's formation, facing the squad's way, and lunge when they strike. Archers' arrows fly in an arc.

### Fighting spirit (morale)
- Each squad has **spirit** (the yellow bar under its health bar). It drops when the squad is hurt (more when hit from the side or back) and when soldiers fall.
- At 20% the squad **breaks and runs home** (BROKEN on the map). It takes no orders for 240 ticks, then rallies at half spirit. Spirit comes back slowly away from the fighting.
- Monsters lose heart too: when hurt and when their pack mates fall. A broken monster runs (it shows faded) and is gone after a while; that still counts as clearing them.

### New controls
- **Right-click a monster**: the squad goes for **that one** (and follows it).
- **Right-drag**: drag from where the squad should stand toward where it should face. You see rings where it will stand and an arrow.
- **Shift-click** squads (on the map or on the fight bar) to command **several at once**. Moving several squads puts them **side by side in a line**, across the way they face.
- Double-click a squad on the fight bar to look at it.
- Squads sent to **attack** go for the nearest enemy by themselves; squads you **move** hold where you put them.

### Hunting the wolves
- The **Wolves in the snow** event has a new choice: **Track them with your soldiers**. A pack of 3 dire wolves turns up 9 to 15 tiles from your hall and your nearest free squad goes after it. You steer the fight.
- Packs fight differently: the wolves **circle round to your squad's side and back**. Two squads back to back, or a quick kill on one wolf, work better than one squad alone.
- Win: hides and bone, calmer people, and every den's threat drops by 1. Leave them alone for a day and they slip away, and the dens grow bolder.
- The choice is greyed out if you have no free squad with fit soldiers.

### Attacking other villages
- With a squad selected, **right-click another village's building**. If you are at peace, a message asks you to right-click again: the **second right-click declares war and marches** on them. Allies cannot be attacked this way (break the alliance in Diplomacy first).
- Fights between villages use the same rules: facing, flanks, formations, charges and spirit.

---

## Fog of war and the lands next door (2026-12-08)

You no longer see everything. What you see depends on where your people are and how well you know your neighbours.

### Fog of war on the village map
- Land you cannot see right now is **darker**. You see clearly:
  - around your **town hall** (10 tiles), your other **buildings** (5), your **people** (3) and your **squads** (6, or 9 when scouting)
  - around **watchtowers**: 14 tiles. Build one facing a neighbour to watch them.
  - around neighbour villages that **trade with you** or are **yours**, and around a village where your **envoy** lives
  - everything your **allies** see
- Out in the fog, **other villages' people, squads and carts are not shown**. Monsters raiding **you** still are, so danger stays visible.
- **Other villages' buildings** in the fog:
  - their **town hall** is always shown (everyone knows where their neighbours live)
  - their finished buildings show **faded** only if you know them well enough (50% or more)
  - **what they are building now** is hidden unless you know them very well (85%: an envoy or an alliance) or can see it
- Hidden buildings cannot be clicked. Clicking any building of another village now opens **what you know of that village**: people and soldiers as a range, the buildings you know of, and what they are building now (if you can tell).

### The lands past the edges of your map
- Past each edge of the village map you now see **the neighbouring land of the world map** in that direction, in its colours, with a **signpost**: its name and how its realm stands with you (your realm, ally, at war, neutral, wild land...).
- **Click past an edge** to look at that land: terrain, who rules it, its people, wealth, buildings, what is being built, armies, lairs and rebels. **You see only as much as you know**: numbers are a range and some lines say "not known".
- **Show on the world map** opens the map on that land.

### Fog of war on the world map
- Every province has a **"What you know"** level. Your own realm is known exactly. Next door starts at 80% and each province further away is 12% less. Alliances (+30%), trade, marriage, military access and good opinion raise it; rivalry and war lower it.
- Lands you know little of are **darker** on the map (World view).
- The province panel and the hover tip hide what you do not know: who holds it (under 30%), its buildings (under 45%), what is being built (under 70%), armies there (under 35%; their sprites are hidden too). Wealth, army sizes and lair threat are shown as ranges until you know 90%.

---

## New look: pixel-art screens (2026-12-08)

The whole interface has been redrawn in a chunky pixel-art style, to match the pixel world instead of looking like a flat web page.

- **Pixel fonts.** All text uses a pixel font (Pixelify Sans). Event titles use a pixel blackletter font (Jacquard 12).
- **Framed panels.** The side panel, goals, the inspector, the launcher cards and the join screen sit in dark wood panels with a brass pixel frame and corner studs. Tooltips, alerts and map boxes get a thinner frame; danger messages get a red one.
- **Event popups are parchment pages** with dark ink and a framed header, so a decision stands out from the rest of the screen.
- **Top bar:** every resource now has its own little pixel icon (people, bread, log, stone, coin, flame for unrest, sun for the date) in a sunken slot. The words were dropped to make room; hover any number to see what it is.
- **Side tabs** (village and world map) are square icon slots with hand-drawn pixel icons. The open tab has a gold frame.
- **Buttons** are bevelled wooden blocks that press down when clicked; the chosen one is gold. Sliders, scroll bars, progress bars and text boxes are pixel-styled too.
- World map names and army counts use the pixel font as well.

---

## Armoury screen (2026-12-08)

Kitting out soldiers now happens on its own screen instead of in the side bar.

- **Click your Watchtower or Barracks** on the map to open the **Armoury**. The Soldiers tab (S) also has an "Open the armoury" button, and a "Gear and ranks" button on a selected squad. Esc or ✕ closes it.
- **The soldier in the middle** wears the loadout you are looking at: helmet, armour, the weapon in his hand and the shield on his arm all change as you pick gear. His tabard is your village's colour.
- **Three gear slots** (Weapon, Armour, Shield) on the left. Click one to list every item for that slot.
- **No more drop-downs**: every item is a row with its own pixel icon, a red attack bar and a blue defence bar, what it costs, how many spares sit in the armoury, and its forge level. Each row says how it compares with what is equipped now (for example "Sword +25% atk"). Locked items are greyed out with the reason (e.g. needs a Smithy). Click a row to put it in the loadout.
- **Loadouts** (the old "designs") are tabs along the top: Spearmen, Archers, Swordsmen, + New, Rename, Delete. A summary under the soldier shows the loadout's total attack, defence, whether it fights up close or from a distance, and what one soldier's kit costs.
- **Squads** sit at the bottom: give a squad the loadout you are looking at, press **Equip** to hand out the gear (spares from the armoury first), and **Promote** soldiers who are ready. Each soldier shows rank stars, the gear they actually carry as icons, and an experience bar.
- **Forge**: the Improve button now sits on each item's row.
- The art is drawn by the game itself (original pixel art, no image files).

---

## 0.3.1 Quick village fixes (2026-12-08)

- **Games start paused.** A new or loaded game waits at 0x until you press play (host only in shared games).
- **Selecting a person** no longer draws a circle: everything else dims and they sit in a crisp square window with pixel corners, like selecting a building.
- **Events last longer:** an undecided event now waits 8 days (was 3) before the mild default is taken.
- **Roads cost 1 wood a tile**, and villagers now strongly prefer roads when picking a route (setting `roads.preference`, default 4).
- **Idle workers fix:** pressing + on a job when nobody is idle now moves people who have a job but nowhere to work first, instead of refusing.
- **Wandering trader** now appears close to the market and its stay starts when it arrives, so it actually reaches the stall.

---

## 0.3 "Steel and Banners" (2026-12-07, evening)

Your soldiers grow, carry real gear, and fight real wars that you lead yourself. There are no war "decisions": every fight is troops you move.

### Troops grow: ranks and experience
- Every soldier has **experience** and a **rank**: ☆ **Recruit**, ★ **Soldier** (30 xp), ★★ **Veteran** (100 xp), ★★★ **Elite** (250 xp). Each rank makes them stronger: x1.15, x1.35, x1.6.
- **How they earn it:**
  - every moment in a fight: 0.1 xp a tick
  - a fight won: +15
  - a settled fight: +9
  - **drilling at their post** when you have a **Barracks**: +2 a day, but only up to Soldier. Veterans are made in battle.
- **Promotion costs coin**: 5, 15 and 35 per soldier. Press **Promote** on a squad in the Soldiers tab (S) when soldiers are ready.
- Ranks show on the map as small gold pips at a soldier's feet.

### Gear: weapons, armour, shields
- Every soldier carries a **weapon**, **armour** and a **shield**, and you can see it on them on the map.
- **Weapons:**
  - **Club**: free
  - **Spear**: +20%, wood and metal
  - **Axe**: +30%, needs a Smithy
  - **Sword**: +45%, 3 metal, needs a Smithy
  - **Bow**: +15%, **strikes from 4 tiles**
  - **Crossbow**: +35%, from 4 tiles, needs a Smithy
- **Armour:**
  - **Padded coat**: 12% fewer wounds, 2 hide
  - **Mail shirt**: 25% fewer wounds, 3 metal, needs a Smithy
  - **Plate**: 40% fewer wounds, 6 metal and 10 coin, needs a Barracks
- **Shields:**
  - **Wooden shield**: 8% fewer wounds
  - **Iron-rimmed shield**: 15% fewer wounds, needs a Smithy
- **Archers really shoot first**: a squad that is mostly bows or crossbows hits monsters and enemy soldiers from 4 tiles away, before they can close in.

### Design your own troops
- Each squad follows a **troop design**: a name plus the weapon, armour and shield its soldiers should carry.
- You start with **Spearmen**, **Archers** and **Swordsmen**. You can **make your own**, up to 6 (for example "Shield wall": spear, padded coat, iron-rimmed shield), and edit or delete them.
- Pick a design for a squad in the Soldiers tab, then press **Equip**. You pay for the gear once; the cost is shown on the button.
- Old gear goes to the **armoury** and is used first next time. Soldiers who leave the squads hand their gear back.
- **The forge**: with a Smithy, improve one kind of gear up to 3 times. Each time adds +15% for every soldier carrying it, and costs 4 metal and 15 coin, more each time.

### Village wars, fought by hand
- In the **Diplomacy tab (D)**, **Declare war** on another village. To declare war on an ally, break the alliance first.
- From then on, **your squads and theirs fight wherever they meet**. Every moment, each squad strikes the nearest enemy squad in reach. Both sides strike at once. Health bars show over squads that are close to an enemy, and enemy squads get a red marker.
- **Squads at their post or on guard go for raiders** who come near your village.
- **March on them**: select a squad and **right-click any building of the enemy village**, or press **March … on …** in the Diplomacy tab. If your soldiers reach their town hall and nobody defends it, they **sack it**:
  - they take a quarter of the enemy's coin and some of their goods, up to 15 per soldier
  - they set a building alight
  - they come home
  - a village can be sacked again only after 5 days
- **Soldiers struck down** in a fight between villages die 35% of the time. The rest are wounded and go back to rest.
- **Peace**: press **Offer peace**. The other side answers in their Diplomacy tab. Computer villages say yes when the war is going badly for them, or after about 12 days.

### Wars of the realm: lead your own war band
- **The old "Send your men to the war" button is gone.** When your realm is at war, **muster your war band** (world map, You tab). It takes the field as **an army that only you move**:
  - each of your village's soldiers brings about **60 men** of the district
  - their **rank and gear** make the band more experienced
  - if most of them carry bows, it fights as **archers**
- **Select it and right-click a province**. March into an enemy army to **fight a battle**: it lasts days, until one side breaks. March onto an enemy town to **besiege it**. March away to pull out.
- **Rewards**:
  - a battle won: renown and the crown's favour (+6 prestige, +4 favour)
  - a town taken: +5 prestige, +3 favour
  - a lost battle costs a little renown
- Losses come home as wounded soldiers in your village. At peace, the band is a band again (for hunting lairs).

### Computer villages play by the same rules
- Computer villages **equip their squads** when they can spare the goods, and **promote** soldiers who earned it.
- They **go to war**: rarely, and only after day 40, against a much weaker village that is not their ally. They raise more soldiers when at war, **march on their enemy** when they are clearly stronger, and **make peace** when losing.
- On the world map, computer village leaders **muster war bands** when their realm is at war, march on enemy towns, and come home when beaten.
- In the Diplomacy tab they are now marked "computer", not "online".

## 0.2 "Faces and Footpaths" (2026-12-07, afternoon)

Feedback round 3. Older notes were renumbered: what was "0.9" is now 0.1.9, and so on. This is the first version called 0.2.

### Your people have faces now
- **Every villager has a name, an age, a gender and a people** (e.g. *Liese Northam, woman, 49, Lowlanders (Humans)*). Children are born at 14 and age with the seasons (a year is 4 seasons).
- **Click a person** on the map to get their card: name, age, people, job and skill, what they are doing right now, health, work speed, what they are carrying, and **how they feel about the village** (a score out of 100 with the reasons, e.g. *-6 crowded homes, -4 tired*). A soft spotlight follows them as they walk.
- **The leader** is shown as a portrait at the top of the People tab. Click it for their skills, their values (ambition and traits) and **their children**.

### Click a building: spotlight and full information
- Clicking a building **dims everything else** and frames it with corner brackets; arrows point at the people who work there. The card shows what it does, its level, workers with their skill, what it is doing, any damage, and upgrade and *Pull down* buttons. (The old circle is gone.)
- **The hut is the heart of the village**: it is now 3x3 tiles and grows into a hall and keep. **Click it for the village ledger**: everyone by name, age, job and what they are doing (sort by name, job, age or doing; click a name to fly to them), plus jobs, who is working, buildings with problems and unrest.

### Bigger buildings and roads
- **Buildings are bigger: 2x2 tiles** (hut 3x3; Well and Watchtower stay 1x1). They can stand right next to each other. A green or red square shows the whole footprint before you place.
- **Roads** (Build tab, Civic, free): **click and drag** to lay a line of road. **People walk twice as fast on roads.** They also walk round buildings rather than through them (each building tile counts as 3 tiles of walking), so roads between your buildings pay off.
- **Pull down** any of your buildings (not the hut) from its card. Roads are removed in one click; other buildings ask you to click twice. Nothing is paid back.
- New villages get a **bigger map (96x96)** and can build up to **22 tiles** from the hut (was 16). Older villages keep their map; their buildings grow to the new size where there is room and stay small where they are packed.

### Goods are carried, not teleported
- Workers **carry what they make to the nearest store** (a Storehouse for goods, a Granary or Pantry for food, else the hut), not always to the hut.
- **Workshops fetch their ingredients on foot**: a baker walks to the store, picks up flour and firewood, carries them back, and only then bakes. If the trip is cut short (tiredness, sickness) the ingredients go back into the store.
- **Sacks are bigger and easier to see**, coloured by what is inside. A person's card says what they carry.
- Building your stores near your workshops now matters.

### Visitors you can see
- **The wandering merchant comes with his mule cart** and waits next to your hut while his offer is open (a gold coin bubble over the cart). **Click the cart** to bring his offer back up. When you answer, he drives off.
- **With a Market, a trader's wagon calls every 4 days** and stays a day.

### Events pop up
- Events now appear **in the middle of the screen, above everything**, with a sound. *Decide later* puts one aside: it waits in the Story tab (and still decides itself at its deadline, as before).
- **Story tab (V)** (was Events): decisions waiting for you, **stories in progress** (event chains that will continue), **all goals** with progress, and recent events.

### Research has its own tab (R)
Your scholars' studies and the magic of the land moved out of the Town tab into **Research**.

### Only real villages now (0.2 hotfix)
- **The small made-up neighbour villages are gone.** Every village around you is a real one: another player, or a **computer-run village that plays by exactly the same rules as you** (people, buildings, soldiers, research).
- **Every game gets at least two computer neighbours**, also games with friends. They show up in the Diplomacy tab and on the map. New ones: Northmarch (dwarves), Eastvale (orcs), Silverbrook (elves), Wheatfold (halflings).
- Old saves: the made-up villages are cleared when the game loads.
- **New goals**: send an envoy or a gift, make an alliance, then have two and three allies.

### Diplomacy tab (D)
- **Every village around you, nearest first**: other player and computer villages. **Click one to fly there.**
- **What you know is a guess.** People and soldiers are shown as a range ("about 9-16 people"). Close by you know about **80%**; it gets vaguer by about 1.2% a tile, down to 25%. **Friendship** (up to +10%), **a trade pact** (+10%), **an alliance** (+25%) and **an envoy** (+20%) sharpen it. The guesses change only every 10 days, so they do not jump about.
- **Send an envoy** (8 coin): they stay 20 days; you see much more clearly, and a small village likes you a little more (+3).
- All the old actions are here: gifts, trade pacts, asking for food, invitations to join, alliances, sending goods. (Neighbour villages moved here from the Town tab; *Villages in this game* moved here from Economy.)
- **Click another village's town hall** on the map for the same card: alliance, envoy and gifts right there.

### The steward takes orders (Town tab)
With the steward on, you now choose **what it may do**, each with a Yes/No switch: place new buildings, move people between jobs, buy and sell, answer events, command soldiers, set tax/rations/work hours, grow the village (hall, research, upgrades, spells, town works), and deal with neighbour villages.
- **Which buildings it may place** (tick the kinds).
- **Coin it must always keep** (0, 50, 100, 200 or 500): it will not spend below this on buildings, food, gifts or upgrades.
- **Highest tax it may set** (Very low to Very high).

### Den fights you control
- When your squads reach a den, **its monsters come out and fight where you can see them**: 2 to 8 of them (one per 4 points of den strength), each with a red health bar. Your squads get a green health bar.
- Squads hit the weakest monster within reach (1.5 tiles); monsters go for the nearest squad within 6 tiles of their den. **You can give orders during the fight**: select a squad (on the map or in the fight bar at the top) and right-click to move it. Pull back a hurt squad, bring in a fresh one, gang up on one monster at a time.
- An even fight (your power = den strength) takes about **36 seconds at normal speed** and costs a squad about half its health. Soldiers below 30% health stop fighting; a squad with nobody fit left falls back by itself.
- Win: the den is cleared as before (loot, 30 quiet days). Walk away for a day: the monsters still standing go back in and the den gets angrier (threat +1).
- Raids on your village still play out as before.

### The world map: village, kingdom, world
The **Map button (M) now cycles**: your village → **your kingdom** (zoomed in on your realm, everything outside dimmed, each province labelled with its lord, development, unrest and any occupation) → the whole world → back to the village. There are Village / Kingdom / World buttons on the map too.

### Plain words for every stat
- The peoples' traits are explained in plain words in the lobby and the People tab, e.g. *"Burn 20% less firewood in the cold"* instead of *"cold 0.8"*, each with a hover explanation, and *compared with an ordinary village*.

### Smaller things
- The village name label sits above the bigger hut.
- Status dots sit at the top-right corner of a building's footprint.
- Fishing huts need water next to any of their tiles.
- Construction sites show their full footprint and a progress bar across it.

### Numbers you can tune (config.ts)
- `buildings.*.size` (2; hut 3; well, watchtower, road 1), `placement.maxDistanceFromHut` 22, `map.width/height` 96.
- `roads.speed` 2, `roads.throughBuildingCost` 3.
- `visitors.traderEveryDays` 4, `visitors.traderStayDays` 1.
- `intel.base` 0.8, `intel.lossPerTile` 0.012, `intel.min` 0.25, `intel.envoy` 0.2, `intel.pact` 0.1, `intel.ally` 0.25, `intel.envoyCost` 8 coin, `intel.envoyDays` 20.
- `squads.battle`: `foePower` 4, `maxFoes` 8, `reach` 1.5, `aggro` 6, `evenFightTicks` 360, `woundShare` 0.55, `giveUpTicks` 600.

---

## 0.1.9 "Walls and Lanes" (2026-12-07, morning)

Everything built after 0.8 while you were out: the QA report's open items, the roadmap's first steps and a large visual upgrade.

### New: goals (top-left of the village map)
- 21 goals in order, three shown at a time: Woodcutter → 3 Fields → Fishing hut → House → Watchtower → 5 soldiers → 25 people → clear a den → 150 food stored → Village hall → gift to a neighbour → survive the first winter → finish a study → trade pact → cast a spell → upgrade a workplace → 40 people → a hamlet joins → Town hall → all three hamlets → Keep.
- Each has a hint and a reward (e.g. Woodcutter: 10 stone; survive winter: 40 coin; Keep: 150 coin). Progress bars for counted goals.
- **The tab you need glows** (gold pulse) and **clicking a goal opens that tab**. Click the GOALS header to fold the box away.
- Old saves: goals you already met are ticked off without paying the reward again.

### New: town works (Town tab)
Big village projects that soak up the stone, wood and coin that piled up late in QA games. Each has levels; costs rise per level.
- **Paved lanes** (Village hall; 80 stone + 30 wood, then 160 stone + 30 planks, then 260 stone + 60 planks + 60 coin): **+5% to all work per level**. You can see them: dirt lanes, then stone lanes from the hall to your buildings.
- **Village walls** (Village hall; 150 wood, then 220 stone + 40 planks, then 320 stone + 15 metal + 80 coin): **+6 defence against raids per level**. Drawn on the map: a palisade, then a stone wall, then a wall with towers.
- **Green and gardens** (Village hall; 60 wood + 40 coin, then 100 stone + 80 coin, then 160 stone + 140 coin + 20 herbs): **-3 unrest per level**.
- **Store vaults** (Town hall; 150 stone + 40 planks, then 250 stone + 60 planks + 60 coin): **+100 storage per level**.
- **Statues of the founders** (Village hall; 200 stone + 100 coin, up to 400 stone + 350 coin + 25 metal): **+1 prestige a month on the world map per level**.

### New: a steward for your village (Town tab)
- **Steward: Off / When I am away / Always.** A steward places buildings, sets jobs and rations, trades at the market, answers event cards and guards with your squads, using the same planner as the computer villages.
- *When I am away* (good for games with friends on a server): the steward only works while you are not in the game. *Always*: autopilot, even while you watch; your own orders still work but may be changed back.
- The log says what the steward started building. Off by default.
- The steward (and the computer villages) got smarter: when the village is big enough for the next hall but a few goods short, it buys them at the market (if it has 150+ coin), and it sends caravans of 200 wood or stone when more than 320 pile up. QA: the stand-in player now reaches the **Town hall in 6 of 6 test games** within 240 days (was 1 of 6) and the **Keep in 3 of 6** (was 0).

### New: the yearly chronicle
At the end of every year (120 days) the log looks back: people at the start and end (born, died), goods made, coin, studies finished, goals reached, neighbour villages that joined, and your hall. For example: *"Year 2 in the chronicle of Ashford: people 39 → 62 (23 born, 2 died), 20,598 goods made, coin 406 → 1462, 7 studies finished..."*

### New: festivals, Tavern and Monument
- **Hold a festival** (Town tab): 40 coin and 40 food (bread first, then fish, then grain); unrest -15; once every 30 days.
- **Tavern** (Village hall): unrest -5 while built, upkeep 1 coin a day.
- **Monument** (Town hall): unrest -6 and +2 prestige a month on the world map.

### New: the village and the world are connected
- **Your purse** (world map → You tab): turn village coin into gold for petitions, gifts to the crown and war bands, and back. 4 coin = 1 gold.
- **Tribute**: every month the crown takes about 6% of your population in coin (a line in the village log says how much).
- **War news**: when your realm goes to war or makes peace, the village log tells you.

### New: playing together
- **Chat**: press Enter, type, Enter to send. Last lines fade after a while; the chat is kept in the save (80 lines).
- **Alliances between villages** (Economy tab → Villages in this game): *Offer alliance*, and the other village answers *Accept* or *Decline* (computer villages always accept). Allies **send riders when raiders come** (35% of each ally's soldier strength, at most +12 defence per ally; the log says who came) and **each ally makes your study 10% faster**. Up to 3 allies; either side can *Break alliance* at any time. **Caravans travel your allies' roads**: +10% coin per ally (up to +20%), half the risk of bandits, and the ally takes a 5% toll when the caravan comes home.
- **War bands fight together**: when two or more players' war bands stand at the same monster lair, they fight it as one: their strength adds up (so each loses fewer men), and the loot is split by how many men each brought. Everyone who helped gets the renown and crown favour.
- **Send goods** to another player's village (Economy tab → Villages in this game): wood, stone, grain, bread, planks, tools, metal or coin.
- **Playing over the internet**: new **PLAY-ONLINE.bat** in the game folder. Install Cloudflare's free *cloudflared* once (`winget install Cloudflare.cloudflared`), start the game with PLAY.bat, then double-click PLAY-ONLINE.bat. It shows an address ending in *trycloudflare.com*: open it in your own browser, enter your game and copy the invite link from the ☰ Menu; friends anywhere can use that link. The address changes each time. The launcher's "Playing with friends" guide explains this and a second way (Tailscale).

### New: caravans and hired swords
- **Caravans** (Economy tab, needs a Market): pick a good and send 50, 100, 200 or all of it (40-400) to a far market. It pays **40% more** than selling at home (the price is fixed when it leaves), comes back after **12 days**, and has a **12% chance** that bandits take half on the way back. At most 2 caravans on the road. A good use for piles of wood and stone.
- **Hired swords** (world map → You tab → Your war band): with the band at your village, hire 5 swords for 30 gold (6 each), up to twice your own soldiers. They fight like your men, **fall first**, and leave when the band stands down, so your village loses fewer soldiers.

### New: a special building for each people
Each people has one building only its villages can build (the launcher's race picker shows it):
- **Humans: Guildhall** (Village hall; 40 wood, 40 stone, 40 coin): unrest -3, +2 prestige a month.
- **Dwarves: Rune forge** (Village hall, after a Smelter; 40 stone, 10 planks, 5 metal): makes tools twice as fast as a Smithy, defence +2.
- **Elves: Moon grove** (Village hall; 30 wood, 10 herbs): Mystics gather twice a Shrine's mana; unrest -2.
- **Orcs: War pit** (from the start; 25 wood, 15 stone): defence +8 near it, unrest -2.
- **Halflings: Great pantry** (from the start; 25 wood, 20 stone): +400 storage for every food, unrest -3.

### New: a spell for each kind of magic
Land with one strong kind of magic now teaches one extra spell (Town tab, Magic; only that land's spell is listed):
- **Greenwake** (Verdant, 45 mana): farms, herbs and woodcutters +50% for 15 days.
- **Runes of the deep** (Rune, 45): quarries and mines +60% for 15 days.
- **Tireless gears** (Artifice, 45): every workshop +50% for 12 days.
- **Day of grace** (Divine, 45): heals the sick and unrest -12 at once.
- **Fair winds** (Elemental, 40): fishing +80%, mills +40% for 15 days.
- **Veil of night** (Shadow, 50): +20 defence against raids for 15 days.

### New: 14 more village events (32 in all)
Events now come a bit more often (daily chance 0.2 → 0.28). New ones tie into what you have built:
- A brawl at the **tavern**, a **wandering bard**, an **old map** found at the school (dig for treasure: 45 coin + 6 metal), a **vision at the shrine** (+30 mana), a **travelling fair** at the market (+50 coin for 20 bread), a **wedding** feast, **wolves in the snow** (winter; thin them for hides and bones, or they make dens stronger), a **mine collapse**, a **rich vein** of ore, a smith's **masterwork** (8 metal → 8 tools), a **dry summer**, a **rival family** wanting a voice (40+ people, once), and **twins**.
- **The crown's quartermaster** comes while your realm is at war (and you are not its ruler): give 40 grain or 30 coin for crown favour +6 and prestige +1, or refuse for favour -6.
- QA: the median longest stretch with nothing new fell from 11 to 9 days.

### New: events for each people (11)
Some events now only happen to villages founded by one people:
- **Humans**: a **harvest fair** in autumn (20 grain: unrest -6, +15 coin) and **merchants asking for a charter** (60 coin now, unrest +4; once).
- **Dwarves**: the elders want an **ancestor carving** (30 stone: unrest -8) and an **echo in the deep** under the mine; dig towards it for 20 ore and, 4 days later, a **sealed door** (open it: 15 metal + 3 essence, but the dens grow bolder).
- **Elves**: **the long council** (let them talk: +15 lore, unrest -3) and **a white stag** (hunt it for hides and anger the village, or let it go for +20 mana).
- **Orcs**: a **challenge for the war drum** (let them fight: unrest -7, one hurt) and **the great hunt** in autumn (hides, bones, 30 berries).
- **Halflings**: **a quarrel about mealtimes** (20 bread: unrest -8) and **an old uncle comes home** with coin (once).

### New: the ages reach your village
When the world moves into a new age (world map), your village log says so, and:
- **Soldiers change their kit and get stronger**: spear, helmet and shield in the Age of Swords and Banners; a broad steel hat, buff coat and musket in the Ages of Powder and Clockwork (**+15% soldier strength**); a shako, a coat in your colour and a rifle with bayonet in the Ages of Steam and Industry (**+30%**). Soldiers keep their grey headgear so they still stand out.
- **Workshops** (mill, bakery, sawmill, smelter, smithy) work 5% / 5% / 10% / 15% / 20% faster from the Age of Banners on.
- **Magic fades a little**: mana -5% in the Age of Clockwork, -10% in Steam, -15% in Industry.
- Armies on the world map wear the same kit: musketeers from the Age of Powder, riflemen from the Age of Steam.
- **The village changes too**: thatched roofs give way to red clay tiles in the Age of Powder; from the Age of Steam houses get slate roofs and plank walls turn to brick.

### New: "The realm needs you" (world map, Realm tab, when you rule)
Once you sit on the throne, the Realm tab opens with a short to-do list, most urgent first: events waiting for an answer, debt, rebels or a horde in your provinces (with links), wars you are winning (offer terms) or losing (score past 25), disloyal estates, no heir, no knowledge focus, unspent authority, and being at war with no army in the field.

### New: tasks from the crown (world map, You tab)
While you are not the ruler, the crown now asks things of you, about one month in three when you have no task:
- **Clear a lair** near your village (your war band, or anyone else, as long as it is gone): favour +8, prestige +8, 15 gold. 300 days to do it.
- **Pay a war levy** of 20 gold (+15 per rank above elder): favour +7, prestige +3. 150 days.
- **Show soldiers at the royal muster** (5, +3 per rank): favour +5, prestige +5. 150 days.
- A rider brings the word to your village log. Let a task lapse and favour falls by 4; refuse it outright and it falls by 2. A steady way to earn the favour and prestige for your next petition.

### New: peoples on the move (world map)
- About once every two years (45% a year, at most 3 at a time) a band of 800-2,600 people leaves a province that is **war-torn** (devastation 35+) or **crowded** (wealth 16+). The land they leave loses 1 manpower.
- They walk one province a month toward a new home, shown as a **covered wagon** with a dotted trail in their people's colour (hover the province for who and where).
- **Empty wild land** (no lair, or a weak one, which they clear): 1,400+ of them **found a new small realm** of their own, run by the computer; fewer just settle the land.
- **A thinly settled province of another realm** (wealth 7 or less): a realm of the same people always takes them in, others 55% of the time. Taken in: +1 tax and +1 manpower there, and in a very small province they become its people. Turned away: they try somewhere else, and scatter after the third refusal.
- Fixed: a rare crash when one peace treaty ended two wars in the same month.

### New: events for each faith (6)
The village now knows the faith of the land it stands on (from the world map), and each faith brings its own event:
- **Radiant Choir**: a **dawn procession** in spring (15 bread: unrest -6).
- **Ancestor Halls**: **the day of the ancestors** in autumn or winter (20 grain: unrest -5, +8 lore).
- **Green Covenant**: **the grove asks for a tree** (10 wood: +15 mana, unrest -3; or cut harder: +30 wood, unrest +5).
- **Spirit Drums**: **the storm drums** (drum all night: dens' threat -2, unrest -3).
- **Lantern Society**: **a lantern lecture** (20 coin: +20 lore).
- **Hollow Crown**: **whispers in the graveyard** (leave them be: +25 mana, unrest +5).

### New: events of the later ages (5)
Some village events only come once the world has moved on (world map ages):
- **Age of Powder on**: **a printing press for sale** at the school (60 coin: +40 lore; once) and **a drill-master with a musket** (30 coin: dens' threat -3).
- **Age of Clockwork on**: **the clockmaker's offer** (20 metal + 40 coin: a clock in the hall tower, workshops +10% for good; once).
- **Age of Steam on**: **surveyors for the iron road** (40 stone + 20 planks: +120 coin, unrest +4; once).
- **Age of Industry**: **a mill-owner from the city** wants a steam workshop by your river (+80 coin, +10 tools, unrest +6).

### Changed: a living world map
- Realms can now **fall**. If a winner occupies every province of the loser, capital included, with a war score of 60+, the whole realm is annexed. With a score of 70+ and the capital held, the capital can be taken while the realm lives on (it moves its capital).
- Computer winners take **land more often** than gold (base chance 40% → 60%).
- **Ambitious rulers turn on weaker allies** they have claims on (a log line says so), and alliances break once opinion drops below 0 (was -10).
- **Truces last 3 years** (were 5), and computer rulers plan wars a little more often.
- 30-year test runs: 2-6 realms fall (was 0-1); about 120 wars end per 30 years.
- **Monster hordes**: a lair with threat 8+ may pour out a horde (monthly chance 15%) into a neighbouring realm's province: 450 monsters per point of threat, and the lair's threat halves. A horde burns its province (devastation +8 a month), then after 3 months moves to a neighbouring province (losing a quarter of its strength) or scatters into the wilds. It shows on the map with its lair's icon. Computer armies attack only when they stand a chance (monsters count 2.5x a peasant rebel); beating a horde gives about 60 gold of loot and +6 prestige. A horde in your village's province makes the dens around your village bolder (threat +3 a month) and the village log warns you.
- **Ages of the world**: the world map now names the age in the top bar (hover for what it means): Age of Swords → Age of Banners (any realm reaches engineering 3) → Age of Powder (5) → Age of Clockwork (6) → Age of Steam (8) → Age of Industry (10). A log line announces each new age. In test runs the Age of Banners arrives after about 15-20 years and the Age of Powder after about 40.
- **Succession wars**: when a ruler dies with no heir and a lord seizes the throne, the next strongest lord may refuse (50%, realms of 5+ provinces): they break away with their lands as a pretender realm, claim the capital, raise 3 levies and declare war for the throne. Rare, because most rulers have an heir.
- **Your hall counts on the world map**: a Town hall gives +1 prestige a month, a Keep +3.
- **Fixed**: battles reported with "0 men" on one side (the other side had already melted away); they now end quietly.
- **Fixed**: the same event card could appear twice in "Waiting for your answer".

### New: sound
- Small sounds, made on the fly by the browser (no sound files, nothing to license): a knock when a site is placed, a chime when it is finished, a bell for an event card, a horn when raiders come, a fanfare for a goal, a soft note for a birth, a low one for a death, a little tune for a new season, and a clink when goods are sold or a caravan returns.
- **Music**: a quiet, endless tune made on the fly: a soft pad under a plucked melody that wanders over a five-note scale. Each season has its own key and pace (bright spring, warm summer, wistful autumn, slow winter). Never the same twice, nothing recorded.
- Turn sound and music off or on separately in the **☰ Menu**. They start after your first click, as browsers require.

### Looks: day and night
- The village now has days and nights: an orange dusk, a dark-blue night in which homes, workshops and the hall glow warm (with a little flicker), and a short dawn. One full day is a minute at 1x speed.
- Turned off at 8x and 16x, where days would flash by.

### Looks: a large visual upgrade
- **Terrain**: grass patches, tufts and flowers, shaded rocks, shallows, sand and foam on the coasts, broadleaf and pine trees with shadows; open sea beyond the map edge. **Seasons** change the land: autumn colours the trees, winter brings snow (trees stay dark green so you can still read the map).
- **Villagers** are bigger, outlined, and carry the tools of their job and a sack when hauling. **Soldiers** wear armour with shield and spear.
- **Every building redrawn** as outlined pixel art: gable roofs lit on one side and shaded on the other, windows, doors, chimneys with smoke, a windmill with sails, a fishing hut on stilts, a mine with a cart of ore, a stone smelter with a glowing mouth, and new sprites for the School, Shrine, Tavern, Monument and Barracks. Flags only on the hall and landmarks (towers, barracks, monuments), so the village is less busy.
- **Your hall grows**: a thatched hut, a timber village hall, a stone town hall with a bell tower, then a keep with battlements. Upgraded workplaces show gold pips.
- **Weather** on the village map: snow falls in winter, leaves drift in autumn, rain pours during a storm.
- **World map**: shallows and surf along the coasts, deeper blue out at sea, a soft dark band inside each realm's border, snow on mountain peaks.
- Alerts moved to the bottom-left (at most 3), smaller speed buttons, "Map (M)" button.

### New: What's new in the launcher
- A **What's new** tab under How to play shows these patch notes (the newest version) right in the launcher.

### Under the hood
- Tests: 220, all passing. New tests for annexation, duplicate event cards, monster hordes, ages, caravans, hired swords and town works.
- Village saves stay at version 7 (town works are optional data, so old saves load as they are).

---

## 0.1.8 "Hub and Hamlets" (2026-12-07)

The owner's Feedback Round 2 and the launcher request.

### New: the launcher (hub)
Opening the game link now shows a launcher instead of dropping you straight into a world.
- **Single-player**: makes a world of your own with two computer neighbours (Northmarch, dwarves, and Eastvale, orcs). It **pauses while you are away**.
- **Host a game for friends**: give it a name; "Invite only" is on by default. You get an invite link (Menu ☰ in the game: "Copy invite link"). When the server runs on your PC, the link uses your PC's home-network address (e.g. 192.168.1.35) rather than "localhost", so it works for friends on the same network.
- **Join with an invite**: paste a friend's link.
- **Open games on this server**: public games (including the old "Main world", so your existing save is still there).
- **Continue**: games you have played on this computer, newest first.
- **Your people**: pick Humans, Dwarves, Elves, Orcs or Halflings and a subrace, with a pixel portrait and a list of what they are good and bad at (e.g. Deep dwarves: children -30%, stone +38%, mining +49%, farming -19%). The choice is remembered.
- **How to play**: six short guides: Getting started, Jobs/skill/tools, Soldiers and monsters, Growing your village, The world and your rank, Playing with friends.
- In a game, the new **☰ Menu** button goes back to the launcher or shows the invite link.
- The server can now run **many games at once** (up to 60). Each is saved in `saves/games/<id>.json`; the main world stays in `saves/world.json`.
- The single-file version (PLAY-NOW html) shows the same launcher with single-player only, plus Continue / New world.

### New: Town tab (T): grow beyond farming
- **Town hall levels**: Village hut → Village hall (25 people; 70 wood, 40 stone, 20 coin) → Town hall (40 people; 60 planks, 120 stone, 60 coin, 5 tools) → Keep (60 people; 100 planks, 200 stone, 20 metal, 150 coin). Each level unlocks buildings and studies and adds storage (+60/+120/+200).
- **Building upgrades**: click a workplace (farm, woodcutter, mill, smithy...) and press **Upgrade**. Level 2 costs 1.5x the building's price, level 3 costs 2.5x. Each level works **+40%** faster. A building can't be a higher level than your hall.
- **Village research**: build a **School** (needs a Village hall), put **Scholars** in it (People tab, Crafting). Each scholar makes about 1 study point a day. 12 studies: Crop rotation (farms +20%), Better nets (fishing +25%), Felling saws (wood and sawmills +20%), Ledgers (tax +25%), Masonry (quarry and mines +25%), Herb lore (+30%), Lesser mysteries (mana +30%), Cellars (+80 storage), and with a Town hall: Bellows, Brick ovens, Village academy, Greater mysteries.
- **Village magic**: build a **Shrine**, put **Mystics** in it. They gather mana from the land. The land's magic comes from your province on the world map: none 0.5x, weak 1x, steady 1.6x, strong 2.4x. Mana caps at 150. Five spells: Bless the fields (30 mana, farms/fishing/herbs +40% for 15 days), Ward the village (40, +12 defence for 20 days), Healing light (25, heals everyone), Curse the den (50, halves the nearest den's threat), Quickening (35, builders and crafters +30% for 10 days).

### New: neighbour villages
Every village now has **three small hamlets** around it (8-18 people each), drawn on the map with a flag: grey (independent), gold (trading with you), your colour (yours). Click one, or use the Town tab.
- **Send a gift** (5 coin, 15 grain): opinion +12, once every 4 days. Opinion slowly drifts back to 0.
- **Offer a trade pact** (opinion 25+): both villages earn coin every day (0.06 coin per hamlet person).
- **Ask for food** (opinion 0+, every 20 days): they send about 2.5 grain per person. Costs 20 opinion. This is the famine lifeline: QA showed one seed in six used to starve to death after its first winter; with it, no seed collapsed.
- **Ask them to join you** (opinion 60+, a Village hall, and 1.5x their population): they become yours. A hamlet that is yours sends 0.15 grain and 0.1 coin per person every day, and its people count toward your village's size on the world map (prestige, income).
- **Take it by force**: select a squad and right-click the hamlet (or "Take by force with Squad N"). Each defender is worth 2 power (a trained soldier is about 3). Win: it is yours, but it resents you, the other hamlets lose 30 opinion and your unrest rises. Lose: your soldiers come home badly wounded.

### Changed: monster lairs on the world map are fought by hand
The old "Send your soldiers" button is gone.
- World map → You tab → **Muster war band**: your village's fit soldiers form a band (a gold banner on the map).
- Select it, **right-click** a province to march (about 3 days per province, slower in rough land). It can go up to 60 map cells from home.
- Stopping on a lair starts a fight that lasts several days. Each day your band damages the lair and loses men, both a little random. March away to pull out. Below 40% of its starting men the band breaks and runs home.
- Victory: loot (gold), +8 prestige, +4 favour. Men lost come home as badly wounded soldiers in your village.
- **Lairs no longer run out**: when fewer than 10 are left in the world, new ones appear in rough countryside (forests, hills, marsh...), also inside realms.

### Changed: soldiers have their own tab
- The **Soldiers** tab (S) only appears once you build a Watchtower, and soldiers are raised there (+/−), not in the People tab.
- Monster dens: "Deal with it" is replaced by "Attack with Squad N" (select a squad, then right-click the den).

### Changed: clearer jobs, skill and tools
- A red pill under the top bar warns about **idle people**, **people with no workplace** (e.g. 5 millers but one mill for 2), and **workers without tools**. Click it to open People; press **Put everyone to work** to fix it.
- Skill reads "x/100 (+N% speed)". A "How jobs, skill and tools work" box explains retraining, groups and tools.
- The rank button in the top bar (e.g. "Village elder") shows your next rank and what it needs; Reeve is explained as "the crown's officer for your province".

### QA and balance
- The stand-in "good" player now uses the hall, research, spells and neighbours. Over 6 seeds and 240 days: Village hall around day 52, first trade pact day 90, first study day 98, first building upgrade day 135, first hamlet joining day 175; deaths per year 0-5 (was up to 50).
- New QA tool: `npx tsx packages/sim/harness/qa.ts [days] [seeds]`.
- Tests: 207, all passing.

---

## 0.1.7 Night shift 2 (2026-12-06 night)
Count rank, village levies in the realm's wars, smarter computer realms (personality goals, sensible peace terms), event chains (old map, engines, a pretender, caravans, bandits), own pixel sprites on the world map, rebels (you can lead a rising and found your own realm), trade pacts between realms, soldier upgrade tree and retraining. Crash fix for old saves.

## 0.1.6 Grand campaign (2026-12-06 evening)
The world map (M): ~230 provinces, ~34 computer realms of five peoples, estates, knowledge and magic schools, diplomacy, armies and battles with formations and morale, events. You start as a village elder inside a realm and climb the ranks.

## 0.1.5 Feedback Round 1 (2026-12-06)
Workforce by headcount in four groups with skill and retraining, side-panel tabs that appear as you unlock things, soldier squads you command, visible dens and raids with warnings.

## 0.1.4 and earlier
Village simulation, server and saves, browser client, multiplayer on one server, economy chains, seasons, market, unrest, sickness, events and monsters.
