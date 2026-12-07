# Patch notes

Newest first. Each entry says what changed, why, and how to try it. Numbers are the defaults in `packages/sim/src/config.ts` (village) and `packages/sim/src/grand/config.ts` (world map); all of them can be tuned.

---

## 0.8 "Hub and Hamlets" (2026-12-07)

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

## 0.7 Night shift 2 (2026-12-06 night)
Count rank, village levies in the realm's wars, smarter computer realms (personality goals, sensible peace terms), event chains (old map, engines, a pretender, caravans, bandits), own pixel sprites on the world map, rebels (you can lead a rising and found your own realm), trade pacts between realms, soldier upgrade tree and retraining. Crash fix for old saves.

## 0.6 Grand campaign (2026-12-06 evening)
The world map (M): ~230 provinces, ~34 computer realms of five peoples, estates, knowledge and magic schools, diplomacy, armies and battles with formations and morale, events. You start as a village elder inside a realm and climb the ranks.

## 0.5 Feedback Round 1 (2026-12-06)
Workforce by headcount in four groups with skill and retraining, side-panel tabs that appear as you unlock things, soldier squads you command, visible dens and raids with warnings.

## 0.4 and earlier
Village simulation, server and saves, browser client, multiplayer on one server, economy chains, seasons, market, unrest, sickness, events and monsters.
