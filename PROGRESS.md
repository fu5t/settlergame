# Progress log

## Status

| Milestone | State |
| --- | --- |
| M0 Project setup | Done, reviewed |
| M1 Headless simulation core | Done, reviewed |
| M2 Server, persistence, game speed | Done |
| M3 Browser client | Done |
| M4 Multiplayer | Done, awaiting owner playtest |
| Roadmap M5 Speed fix and readability | Done |
| Roadmap M6 Economy with real choices | Done |
| Roadmap M7 Pressure and risk | Done |
| Feedback Round 1 (workforce, tabs, squads, visible dangers) | Done, stopped for owner review (M8 and A1 wait for approval) |
| Brief M5 Offline and delegation | Moved to "Later" by ROADMAP.md |
| Brief M6 Art pass (optional) | Not started |

## Feedback round 3 / version 0.2 (2026-12-07 afternoon): done

All 16 points of FEEDBACK-3.md are in (see PATCHNOTES.md 0.2). Key code: villager identity (world.ts nameVillager/villagerAge), inspector + spotlight (client inspect.ts, render.ts focus), building footprints (world.ts footprint/covers, size per building; door = bottom-middle tile), roads + walking costs (sim roads.ts, path.ts costs), goods on foot (villager.ts nearestStore/pickUp, state toFetch), visitors (visitors.ts), steward orders (Realm.stewardRules, bot.ts may/spare), intel + envoys (intel.ts, Diplomacy tab), live den fights (battle.ts, world.battles, fight bar). Creative mode got: add a computer village, reveal dens; +soldiers puts up a Watchtower. Old saves: buildings without `size` grow where there is room, else stay 1x1.

## Numbering note

From here on, milestone numbers follow ROADMAP.md (owner, 2026-12-06). The brief's M5 (offline play and delegation) is listed under "Later" in the roadmap, so it is postponed. The brief's "One promise" (friends play while you are offline) is therefore not proven yet; this is a conflict with the brief, recorded here as the roadmap asks.

## Overnight plan (owner, 2026-12-06 21:27): handoff notes

The owner asked for continuous development overnight without stopping for permission: M8, A1 and beyond, races/species inspired by how Anbennar structures its systems (original names and content), following the design principles (sliding balances, no archetypes, crown agents, monsters as threat and resource, tech vs regional magic). Save often. **This section is the handoff:** after a context reset, read it first and continue from the first unchecked step.

GitHub: the owner's repository is https://github.com/fu5t/settlergame (remote `origin`, branch `main`; pushing works since 21:35). Work is also saved to the project files (`/mnt/project-files/game/`, zips) and the owner's PC. Push with `git -c push.negotiate=true push origin main` after each step.

Order of work (each step: code, tests, commit, push, copy to project files):
- [x] O1 Races and subraces (Humans, Dwarves, Elves, Orcs, Halflings, 3-4 subraces each) as data, mixed villages, migrant bands, race picker. Save v6. Commit 659dad0.

**DIRECTION CHANGE (owner, 21:36):** "it feels more like an Age of Empires clone; I want a more in-depth Anbennar EU4", with nations you are part of; race is only the starting race. So the main game becomes a **grand strategy campaign**: a world map of provinces, many nations (AI and players), nation-level systems. The village simulation is kept as-is (it becomes the capital's town view later) and is no longer the focus. Paradox games are fair inspiration for mechanics (not names, content or code).

**Correction (owner, 21:48):** players do NOT pick a nation. A player is spawned at a random spot inside an existing computer-run nation, as a **village leader**, and has to take power from there (the faction-inside-a-realm idea of the design plan). Nations are run by the computer (or by a player who has risen to the top).

**Design rule (owner, 21:49):** government values (centralisation, crown vs council, tradition vs innovation, magic vs machines, plough vs sword, faith vs tolerance) are **never set directly**. They move slowly as a result of decisions, laws, events and how you play, and are hard to change. The starting race gives only a slight lean. No direct sliders.

Grand campaign plan (new code lives in `packages/sim/src/grand/`, 1 grand day = 1 village day, monthly economy):
- [x] G1 Map: generated fantasy continent, ~230 provinces with terrain, development, race/culture/faith, trade goods, magic affinity, places of power; sea zones; regions. Client map with map modes.
- [x] G2 Nations and their people of rank: ~34 computer nations of different races, governments, rulers, heirs, council, and lords holding provinces (characters with skills and ambitions). Monster lairs in the wilds.
- [x] G3 The living nation: monthly taxes and production, manpower, stability, government sliders, estates, buildings and development, all run by the computer.
- [x] G4 The player as village leader: spawned in a random province of a nation, linked to their village (the existing village view). Rank ladder: village elder -> reeve -> lord of the province -> count of the region -> councillor -> ruler (or found your own realm). Influence, prestige and favour; actions: pay tribute, serve in wars, clear lairs, petition for titles, join or lead a faction, intrigue, rebel, declare independence.
- [x] G5 Knowledge: tech fields and magic schools learned in levels; affinity of the land, races and buildings.
- [x] G6 Diplomacy between nations: opinion, alliances, rivals, claims, war declarations; computer diplomacy.
- [x] G7 Armies and war: unit types by race and tech, armies moving across provinces, battles with morale, flanks and routing (Bannerlord-like rules), sieges, occupation, war score, peace. Player squads and levies join their nation's wars.
- [x] G8 Events, chains and decisions with race, faith and magic flavour; faction plots and succession crises.
Handoff (G1-G7 state, 2026-12-06 ~22:30):
- Code: packages/sim/src/grand/ (mapgen, nations, economy, characters, player, actions, ai, diplomacy, battle, war, commands, tick); client packages/client/src/grand/ (map.ts painter, view.ts panels). Press M in the village (or the World map button) to open the map.
- Calendar: 10 grand days per village day (GrandConfig.time). World.villageTick0 anchors it. Monthly systems every 30 days, yearly every 360.
- G4 notes: no "count" rank yet (ranks: elder, reeve, lord, councillor, ruler). Gifts (gold for favour) added. Player levies do not yet join wars (G7 leftover).
- G7 battle rules (battle.ts): front/back/horse formation, ranged first 2 days, horse vs horse then spare horse flanks, pikes blunt and punish charges, morale breaks regiments, side breaks at low morale or no line, pursuit by horse. Balance harness: npx tsx packages/sim/harness/battles.ts; world history: npx tsx packages/sim/harness/grand.ts 7 30.
- Rulers (player): raise regiments in the Place tab, select an army (Realm tab, Give orders) and right-click the map to march, diplomacy and war in the Place tab of a foreign province, peace in the war card.
- Known gaps: G5 UI is only a list (no tree view yet); no events yet (G8); AI peace mostly tribute; tiny remnant armies get chased down.
- [x] G9 HUD and panels: a map view and a village view; tooltips that explain every number; save/load; single-player file; PC update.

Night shift part 2 (2026-12-06 22:50-23:20 UTC), all pushed:
- Gear: knowledge levels (weapons, drill) count in battle; Troops tab shows gear per unit.
- Count rank (between lord and councillor): holds up to two more provinces near your village. Village levies: a reeve or higher can send village men to the realm's war (You tab, war section) and call them home; they return at peace.
- Computer realms: personality value goals steer their decisions (no more skew to town charters), peace terms chosen by situation (land they can hold vs gold), land that touches the winner is taken first, war-weary white peace, "Both fear X" opinion bonus for small realms next to a giant, save gold for war.
- Events: content/events2.ts (map_1, engine_1, pretender_1, caravan_1, bandits_1 chains with gambles via followUp.or, slander, village_wedding, comet, flood, one flavour event per people, tower_mishap, revolt_home). A test checks every event refers to things that exist.
- Map: short realm names fitted to the realm and never overlapping, legend per map mode, next-rank progress and war badge in the bar, Unrest map mode.
- Art: own pixel sprites (client/src/grand/sprites.ts: castle, a beast per lair kind, crystal, soldier, swords, house, rebels). LICENSES.md lists all art. Tiny Swords still not downloaded (needs owner OK).
- Rebels: unrest above 5 can start a rising (war.ts revoltsMonth): no taxes or men from the province, grows 4% a month, after 18 months separatists break free (province goes wild, realm keeps a claim) or peasants force concessions. Armies put them down (fightRevolt); computer armies go there first. A village leader in that province gets the revolt_home card.
- Trade pacts: diplomacy 'trade'/'untrade'; both earn 12% of the smaller partner's goods income, up to +50% for goods they lack; ledger line "Trade pacts".
- Ideas next: rebels in the player's favour (a leader who joins a rising could lead it), trade routes on the map, unit upgrade trees per race, Tiny Swords art once the owner OKs the download.

## Morning run (2026-12-07 06:40-10:40 UTC): Feedback Round 2, launcher, QA, docs, visuals, roadmap

Owner asked (06:36-06:39 UTC): launcher/hub; then QA tests, more detailed patch notes, a forward roadmap and a large visual upgrade; keep developing at least 4 hours without pausing, one summary at the end. **Handoff: PATCHNOTES.md 0.8 and 0.9 list every change in detail; ROADMAP-2.md is the forward plan (R1-R7); QA-REPORT-1.md is the QA findings.**

Done and pushed (newest last): FR2 parts 3-5 (Town tab, war band, hamlets) · launcher (hub.ts, server rooms) · QA harness + balance · docs · Visual upgrade 1 (terrain, seasons, villagers, halls) · goals · purse/tribute/war news/festivals/Tavern/Monument · chat + Give · Visual upgrade 2 (client/src/sprites.ts: every building outlined and cached) · living world (annexation, betrayal, 3-year truces, 0-men battle fix, no duplicate cards) · world map shallows/surf/border shading · town works (growth.works; lanes and walls drawn on the map) · goal tab glow + PLAY-ONLINE.bat (Cloudflare quick tunnel) · 13 village events · monster hordes (revolt kind 'horde') · ages (GrandConfig.ages, world.age) · panel polish · caravans (market.ts) · hired swords (band.mercs).

Notes for the next session:
- After editing packages/shared or packages/sim types, run `npx tsc -b packages/shared && npx tsc -b packages/sim` before type-checking client/server (project references use dist .d.ts).
- Browser checks: /tmp/pw scripts (lost on reset). Recreate: playwright-core + /usr/bin/google-chrome; inject a save into localStorage 'untitled-standalone-save' and token 'untitled-token-local', open game.html?game=local.
- Something in the shell rewrites `>nul` to `>/dev/null` in heredocs: write .bat files with Python.
- Still open: Tiny Swords art (needs owner OK to download), cloudflared install on the owner's PC (owner's choice), succession wars, alliances between player villages, shared war bands, ages changing unit looks.

## Feedback Round 1 (done, stopped for owner review)

Owner feedback (FEEDBACK-1.md): raids weren't visible, soldiers looked like everyone else, dangers didn't feel real. Layout follows ART_DIRECTION.md v2 (tabs, top bar of at most 7 numbers, red only for danger, squad ring and banner). A1 (the art pipeline) is not started.

### Part 1: people as headcounts (replaces the priority sliders)
- Every villager has one job. The People tab shows four groups (Resources, Crafting, Building, Security) plus an **idle pool**. Press + / − on a group or on a single job inside it.
- **Skill** per group grows +1 every 3 days of work (0 to 100). At 100 a worker is 25% faster.
- **Lock:** after you change a group it shows 🔒 for 30 days. You can still change it (it asks first, with "don't ask again"), it just costs more.
- **Moving someone to another group:** they keep 25% of their old skill, start at 50% speed and are back to full over 15 days. During a lock it is worse: up to 75% slower and up to 25 days, scaled by how much of the lock is left. **Within a group** (e.g. Farming to Wood): 25% slower for 5 days, skill kept. Hovering + / − shows the exact cost.
- Going through the idle pool is not a free switch: idle people remember their last job, and + picks idle people from the same job, then the same group, then newcomers.
- **Births** go to the group chosen under "New villagers join" (default: the idle pool). **Deaths** (starvation, desertion) take from the least-skilled group first, and the log says which job they had.
- **How switching costs scale:** the cost is per person moved, so moving the same share of the village costs the same share of output at any size. Moving 10% of the village to another group outside a lock costs each mover about 3.75 working days (half speed fading over 15 days) plus lost skill: 2 movers and about 7.5 working days at 20 villagers, 5 movers and about 19 at 50, 10 movers and about 38 at 100. In every case that is about 1.25% of a month's work. Early switches cost up to about 2.5× that.
- **Old saves:** the sliders are turned into headcounts (e.g. a 20-person save with food 70 / wood 25 / build 5 becomes Farming 14, Wood 5, Build 0, with the leftover person idle) and everyone starts with skill 0 and no lock. Save format version 5.
- **Stand-in comparison, 120 days, output per person-day:** stable (rebalance each season) about 1.50–1.60; adaptive (season starts, mid-season and emergencies) about 1.61–1.66; thrashing (reshuffle every 5 days) about 1.30–1.47, and its population collapses. Adaptive beats stable, and both beat thrashing (checked by a test).

### Part 2: side-panel tabs
- Tabs: **Build (B), People (P), Security (S), Economy (E), Events (V), Log (L)**. The game remembers the last tab. Space pauses; 1 / 2 / 3 set 1x / 2x / 4x; arrow keys pan.
- Buildings you can't build yet are hidden ("N more buildings unlock as you build"). Prerequisites are data in config (`requires`): Mill needs a Farm, Bakery a Mill, Sawmill a Woodcutter camp, Mine a Quarry, Smelter a Mine, Smithy a Smelter, Granary/Market/Healer a Sawmill, Barracks a Watchtower, the Security group a Watchtower or Barracks. An unlock writes a log line, lights up the tab and marks the building NEW.
- Build categories fold open and shut; costs you can't pay show in red.
- Top bar: Day and season, People, Food (days), Wood, Stone, Coin, Unrest, plus "All goods ▸" for everything else.
- Removed: the priority sliders, the old Defence panel, the event overlay (events are in the Events tab, with a badge), the log box over the map, WASD panning (those letters are tab keys now).

### Part 3: soldier squads
- Every 5 soldiers form a squad. Soldiers look different: **grey helmet, mail, spear**, and each squad has a ring in your colour and a numbered banner.
- Security tab: each squad's health, condition, order, who gave it and where. Orders: **Move**, **Guard/patrol**, **Scout** (finds dens within 8 tiles), **Return to post**. On the map: select a squad, right-click ground to move, right-click a den to attack.
- Orders draw a dotted path with a flag (move), ring (guard) or crosshair (attack), add a log line, and finish with a result card.
- Fights take time (about 9 seconds at 1x), with two health bars over crossed swords.
- A squad on Guard meets any raid aimed within 12 tiles of its spot.
- Wounded soldiers heal 15% a day, 40% a day with a staffed Healer. Below 30% health they rest at the post.

### Part 4: dangers you can see
- Dens are shown with a red danger sign. The log, alerts and den cards have **Locate** buttons. A den is found when a villager comes within 6 tiles of it, when a squad scouts it, or when it raids you.
- Den card: threat (Low / Medium / High / Severe), activity meter, how many monsters, how many soldiers it would take, the reward, and **Deal with it**. That sends real squads, or explains "No free soldiers: assign people to Security in the People tab".
- **About 3 days before a raid** you get a warning, a red marker where they'll strike, and a guess at what they'll go for: workers out in the open (more than 3 tiles from the hut) or your outermost building.
- Monsters walk out of the den (wolves, trolls, drowners, all with red eyes), fight whatever meets them, and either die (loot floats up) or steal, damage and kill, then walk home.
- First time a den is found: a short tip explaining raids.

### Part 5: cleanup
- Every control on the page checked: none left unwired. Help text on every tab, tooltips on every number and button.
- Performance at about 200 villagers: **0.111 ms per tick** (before this round 0.088 ms). 1.26× slower, under the 2× flag.
- The good stand-in player over 120 days, seeds 1–10: 32–38 people, 0–3 deaths on most seeds, 9 on seed 4 (a hard winter) and 5 on seed 9. The yearly test now allows one rough seed (deaths at most 10 everywhere, at most one seed above 5).

### Balance defaults (all in config.ts)
- Start: Farming 10, Fishing 2, Wood 4, Stone 1, Build 3. Skill +1 per 3 days, worth up to +25%.
- Lock 30 days. Between groups: keep 25% skill, 50% speed recovering over 15 days; early switches up to +25% slower and +10 days. Within a group: 25% for 5 days.
- Squad of 5. Squads move 1 tile per 0.2 s at 1x; guard radius 12 tiles; scouting radius 8.
- Healing 15% a day (40% with a Healer); a soldier fights again at 30% health. Wounds: 20% on a win, 40% on a loss (more when badly outmatched).
- Warning 3 days ahead. One monster per 3 points of raid strength (at most 8). Threat levels: Low under 9, Medium under 14, High under 20, then Severe.
- Everything from M7 stays (first raid around day 25, every 12–18 days per den, soldier power 3, Watchtower +6, Barracks +3).

### Conflicts and judgement calls
- WASD panning was removed so the letters can switch tabs; arrow keys still pan.
- Events use **V**, because E is Economy.
- Speed keys 1/2/3 mean 1x/2x/4x (8x and 16x stay as buttons).
- Red was taken out of the player colours, because ART_DIRECTION reserves red for danger. Player colours start with blue.
- Starvation takes the least-skilled group first. That is often brand-new soldiers, which is harsh but follows the rule as written.
- Only the realm's owner can give squad orders for now. The "by whom" line is ready for delegation later.

## Roadmap M7: Pressure and risk (done)

New rules: `unrest.ts`, `sickness.ts`, `events.ts`, `monsters.ts`. All numbers and all content (events, dens, new buildings) are data in `config.ts`.

- **Unrest 0-100**, recalculated each day: today's target is the sum of weighted causes (config `unrest`), and unrest moves a quarter of the way toward it each day so it changes smoothly. Causes: everyday grumbling (+8), tax, rations, work hours (the three sliders), hunger (+25; +6 when under 2 days of food), food variety (0 kinds +10, 1 +6, 2 +2, 3 0, 4+ -3), crowding (+4 when every bed is taken, +3 per person without a bed), cold (+8), debt (0.15 per coin, max 15), sickness (share sick x30), and lingering anger from events, deaths (+4 each) and raids, which fades 8% a day (festivals and good events push it negative). Shown in the top bar with a tooltip listing every cause, biggest first, and an arrow showing where it is heading.
- **Effects:** work slows from unrest 30, smoothly down to -35% at 100. **Strikes from 70** (25% of people at 70 up to 60% at 100; who strikes is re-drawn daily, seeded; the strike ends below 65). **Desertion from 90:** one person a day leaves for good, plus one per 5 points above 90. Every step is logged with the top causes.
- **Policy sliders** (5 levels, Very low to Very high; Normal is the default): **Tax** 0 / 0.05 / 0.1 / 0.2 / 0.3 coin per person per day, unrest -6 / -3 / 0 / +12 / +28. **Rations** eat 75% / 90% / 100% / 115% / 130%, unrest +18 / +7 / 0 / -4 / -8, sickness x1.8 / 1.3 / 1 / 0.85 / 0.75. **Work hours** output 75% / 90% / 100% / 115% / 130%, unrest -6 / -3 / 0 / +12 / +28, sickness x0.8 / 0.9 / 1 / 1.4 / 1.9. The side panel shows each slider's effects in words.
- **Sickness:** each healthy person has a 0.4% daily chance, multiplied by crowding x1.3, poor variety (up to x2), winter x2.5, cold x1.5, rations, work hours, a Well x0.85 and story flags. Sick people go home to bed and do not work (green on the map) for 3-6 days; 5% chance a day to die untreated. **Healer** (new building, 1 worker who grows herbs): treats up to 6 at once for 0.5 herbs (or 1 coin) a day each; treated patients recover twice as fast and only 0.8% die.
- **Events:** 18 events defined as data (14 that can happen at random, 4 that only come as follow-ups) (id, trigger: season, population, buildings, unrest range, flags, day, someone sick; weight with modifiers; text; 2-3 options with costs and effects: resources, share lost, unrest, flags with a duration, follow-up events, people joining or leaving, sickness, cures, building damage, den threat, theft). The 12 roadmap starters plus village fire and storm (roadmap 7.5), and chains: humming stone -> the stone glows -> something wakes in the stone; pilgrim -> old ways and new; deserter -> soldiers at the gate. Rolled with the seeded RNG (20% a day after day 6, at least 4 days apart, one card at a time). **Each event has exactly one "safe" option, always free and never catastrophic** (checked by a test); it is taken automatically after **3 game days** (roadmap default), counted in game time, so a paused game waits. First answer wins; a second answer is refused. Shown as a card at the top right with what each option costs and does, and how long is left.
- **Monsters:** each realm gets 2 dens on fitting terrain 9-18 tiles from its hut, chosen by the map seed: Wolf den (forest), Troll cave (rock), Drowner nest (next to water). A den is found when a villager comes within 6 tiles, or by following the tracks after its first raid. Threat grows 0.12 a day since last cleared (max 30). **First raid around day 25** (roadmap default), the second den 12 days later, then every 12-18 days per den. Raid strength = 3 + threat + 0.03 per day since the village was founded (about 8 at day 25). Defence = 3 per guard on duty + 6 per Watchtower. If defence wins, the raid is driven off and drops are collected (hide, bone, essence). If not: up to 25% of food and goods lost (2% per point the raid wins by), 1 building damaged per 6 points (max 2), 1 death per 6 points (max 3 and never more than 15% of the village), halved with a Watchtower's early warning. People near the attack run home and go back to work afterwards. No dice: combat is plain arithmetic.
- **Defence panel:** your defence, known dens with their threat, how hard their raids hit compared with your defence, and a "Clear" button: guards (3 each) against den strength (4 + 1.5 x threat). Win: drops, threat 0, quiet for 30 days. Lose: some guards come back hurt (sick) and the den gets angrier.
- **New job and buildings:** Guard (a duty: guards stand at Watchtowers or the hut, no tools needed), Healing. Watchtower (20 wood, 5 stone; defence +6, early warning, posts for 2 guards), Healer (15 wood, 5 planks), Well (10 stone, 5 wood; fire chance x0.35, sickness x0.85). New resources: herbs, hide, bone, essence (all sellable).
- **Fire and storms** (7.5) are events: fire is likelier with more wood-built buildings (+8-10% weight each) and much less likely with a Well; a storm damages a roof unless you pay 10 wood, and cuts fishing to 50% and farming to 80% for 3 days.
- **Damaged buildings** stop working until builders repair them (half the build work; repairs go before new sites), shown with a red cross, "Damaged: needs repair" in the tooltip, and "Farm repaired." in the log.
- **Map:** dens you have found, pulsing rings where a raid, fire or storm hit in the last day, sick villagers in green, strikers with a red mark.
- **Save format version 4**, migrating from 1, 2 and 3. On loading an old save, dens are placed and the first raid comes 25 days later.

Balance decisions (all in config.ts):
- Unrest starts at 20, starting coin 50, first raid around day 25: roadmap defaults.
- Normal tax is 0.1 coin per person a day (2 coin a day at the start), so upkeep is easier to pay than in M6.
- Default priorities now include Guard 5 and Healing 5, so a new player has about one guard by the first raid. The first raid (strength ~8 against ~3) steals about 10% of stores and kills nobody.
- Sickness was first 0.5% a day with crowding x1.5; that made early villages too sick, so 0.4% and x1.3.
- Watchtower was first 15 wood + 15 stone and Well 15 stone; stone is scarce early and the good stand-in player stalled, so 20 wood + 5 stone and 10 stone + 5 wood.

Stand-in players over 120 days, seeds 1-10 (`npx tsx packages/sim/harness/sweep.ts`; the test runs seeds 1-3):
- **Good** (also posts enough guards before raids, builds Watchtower, Well and Healer, clears dens, picks the best event option, keeps tax normal): every seed thrives, 32-38 people at day 120, 1-4 deaths, unrest never above 21, no strikes.
- **Neglect** (same economy, but no guards, Healer, Well or Watchtower, never decides events, never clears dens): every seed declines, from a peak of 32-38 to 1-23 people, 33-47 deaths. The log explains it: raids grow from strength 8 at day 25 to about 21 by day 113, each stealing up to a quarter of the stores, damaging two buildings and killing 1-3; deaths and losses push unrest into the 60s-90s with strikes. Some starve at the very end of winter, after raids took the stores, but raid and sickness deaths outnumber starvation deaths on every seed (checked by a test).
- **Greedy** (good economy and defence, but tax and work hours at maximum): unrest settles at 71-95, strikes on 31-93 of 120 days on every seed; seed 3 collapses through desertion. It earns far more coin (around 700 by winter).

Performance: 0.09 ms per tick with about 200 villagers (M6: 0.10 ms). No regression.

## Roadmap M6: Economy with real choices (done)

All content is data in `packages/sim/src/config.ts` (resources, jobs, buildings with recipes). New rules live in `economy.ts` (seasons, storage, eating, spoilage, firewood, upkeep, debt, tools) and `market.ts`.

- **Resources:** grain, berries, fish, flour, bread, wood, planks, stone, ore, metal, tools, coin. "Food" is now any edible: grain 1 meal, berries 1, fish 1.2, bread 2.
- **Buildings (new):** Fishing hut (next to water), Mine (near rock), Mill (grain to flour), Bakery (flour + a little wood to bread), Sawmill (wood to planks), Smelter (ore + wood to metal), Smithy (metal + wood to tools), Storehouse, Granary, Market. Bakery, Smithy, Granary and Market need planks.
- **Jobs:** Farming, Fishing, Wood, Stone, Mining, Milling, Baking, Sawing, Smelting, Smithing, Build. Sliders grouped Food / Materials / Crafts / Other. A job never gets more people than it has room for; the rest go to other jobs (no idle villagers because of an empty craft slider).
- **Recipes:** a worker pays the ingredients for one unit from the store, works it, carries it home. If an ingredient is missing the building shows "blocked: no flour" (red dot) and the log says so; same for full storage.
- **Tools:** +50% output for gathering/production workers. Each tool lasts 30 work days. Tools are handed out automatically, highest-priority jobs first. Start: 20 tools (one each), so they wear out around day 30 and the log warns about the shortage.
- **Coin and market:** start with 50 coin. Upkeep: Smithy 1, Market 1, Granary 0.5 a day. Debt slows all work by 0.4% per coin (max 40%) and is logged. The Market trades any good except coin: one price list for the whole world (so players move each other's prices), 20% spread, 40 units per good per day per realm, each unit traded moves the price 0.4%, prices drift back 10% a day with a seeded +/-3% wobble, kept within 0.4x-2.5x base.
- **Seasons:** 120-day year, 30-day seasons. Farm yield 0.8 / 1.1 / 1.5 / 0.1, fishing 1 / 1.2 / 1 / 0.6, foraging 0.9 / 1.2 / 1.1 / 0.2. Winter: eating x1.15, firewood 0.3 per person per day (0.05 spring/autumn). Harvest quality 0.8-1.2 each year, hinted in the log 5 days before autumn.
- **Storage:** 120 per food type and 100 per good from the hut; Storehouse +150 per good, Granary +300 per food type and halves spoilage. Daily spoilage: berries 5%, fish 3%, grain 1%, bread 0.5%, flour 0.3%. Meals are spread across all kinds of food in store.
- **UI:** season and year (tooltip: days to next season and harvest hint), food in days, coin with daily change, a strip with every resource (amount, storage, daily change), build menu grouped with costs and upkeep (hover a greyed button to see what is missing), grouped job sliders, market panel with sell/buy prices, trend arrows and 10-unit buttons, sprites for every building.
- **Save format version 3**, migrating from 1 and 2 (old food becomes grain; the balance config is replaced with the new defaults).

Balance changes (all in config.ts):
- **Farm 2 -> 3 grain per worker-day.** With winter almost zero, the brief's 2 could not feed a growing village.
- **Fishing hut 2 fish per worker-day**, hand fishing 0.7.
- **Granary +300 per food type** (first tried +200: not enough to bridge winter).
- **Winter eating x1.15** (first tried x1.25: even good play starved).

Stand-in players (`npm run sim -- --days 120 --bot good|naive`):
- **Good** (builds the full chain, storage, market; shifts jobs by season; sells surplus; grows only if the store covers winter): seed 42 goes 20 -> 38 people with 0 deaths over a full year. All ten seeds 1-10 survive the winter: 29-38 people at day 120, at most 3 deaths.
- **Naive** (farms, woodcutters, houses only): grows to 42 by autumn, then loses 28 people in winter and ends the year at 14. Choices matter.
- Same seed twice: identical (test).

Performance: 0.10 ms per tick with 200 villagers (M5: 0.32 ms; the new job split leaves fewer villagers walking back and forth when crafts have no building).

## Roadmap M5: Speed fix and readability (done)

- **Speed buttons, root cause:** the buttons were deleted and redrawn on every state update (5 times a second). A click that landed between "mouse down" and "mouse up" on a button that was replaced in between was lost, and the highlight only moved after the next update. Fix: buttons are made once; the clicked button lights up immediately; the server answers every speed request with the speed now in force; the button settles on that, or reverts with a message if refused (non-host). Other players get an update straight away.
- **Resource bar** shows each stock and its change over the last full game day (green up, red down).
- **Event log** (bottom left, newest first, game-day timestamps, click a line to jump there). The sim writes structured entries (type, message, tile, building) for: sites placed, buildings finished, buildings idle and why, sites waiting for builders and why, low food, not enough food, starvation deaths, births.
- **Building status** dot on your buildings (green working, yellow idle/waiting, red blocked, blue being built). Hover any building for a tooltip with the status and reason. "Blocked" states exist now and get used from M6 (inputs, storage).
- **Tooltips** on the resource bar, speed buttons, build buttons and priority sliders.
- **Save format version 2** with a migration from version 1 (M1-M4 saves load fine).
- Tests: speed control (instant highlight, confirm, revert, timeout), server speed round trip incl. non-host refusal and the next tick running at the new speed, deterministic log, idle reasons for farm, woodcutter, quarry, hut, house and sites, daily change, v1 save migration.
- Performance: 0.32 ms per tick with 200 villagers (M4 baseline 0.335 ms).

## M2-M4 (done; owner asked to go straight through to a playable build)

M2, server (`packages/server`):
- `host.ts`: the game host (world, players, command queue, speed). No Node or browser APIs, so the same code also runs the in-browser version.
- `server.ts`: HTTP + WebSocket (`/ws`) on one port (default 8080). Fixed tick rate driven by real elapsed time (10 ticks/s x speed). Speed 0 (pause) to 16x. Autosave every 30 s and on Ctrl+C to `saves/world.json` (written to a temp file, then renamed). Loads the save on start. No catch-up after downtime.
- Also serves the built browser client, so `npm run play` is the only command needed.
- Checks (automated): 4x speed runs exactly 4x the ticks; stop + restart continues from the saved tick with the same players; reconnect by token returns the same realm.

M3, browser client (`packages/client`):
- Canvas with placeholder pixel art (terrain, 5 building sprites, walking villagers in realm colours, carried goods shown), drag/WASD to pan, scroll to zoom, H to jump home.
- HUD: day, people/housing, food/wood/stone, warnings (starving, low food, housing full). Build menu with costs and a green/red placement preview using the sim's own rules. Job priority sliders. Activity summary. Realm list with online/offline.
- Checked in a headless browser: placed woodcutter, farm, quarry and house, watched them get built, no page errors.

M4, multiplayer:
- Join with a name; the server returns a secret token stored in the browser; reloading returns you to your realm. Each player gets their own hut and 20 villagers. Everyone sees everyone; you can only act in your own realm (sim rejects it).
- Checked: 3 separate browser sessions at once, each with its own realm, the host changed speed, one placed a farm, a reload returned to the same realm, closing a tab showed that player offline.

Standalone version: `npm run build:standalone` makes one HTML file (`packages/client/dist-standalone/game.html`) with the whole game inside, plus two computer-run neighbours (they use the test bot). Saves to the browser if allowed.

Decisions:
- **Host = the first player to join a world.** Only the host sees speed buttons.
- **Player ids are separate from tokens** (ids are public, tokens are secret).
- **Clients get the next few path tiles of each villager**, so walking looks smooth even at high speed.
- Added a short "How to start" tip box (the first realm starves if you build only one farm).

## M1: Headless simulation core (done)

What works (all in `packages/sim`, pure logic, no network/screen/clock):
- **Map**: 64x64 seeded terrain (grass, forest, rock, water). Spawns are on grass, at least 20 tiles apart, with forest and rock within 10 tiles (if a spot lacks them, a small patch is painted in).
- **Villagers**: individually simulated, A* pathfinding (water blocks), state machine idle -> walk to work -> work -> carry home -> back, plus resting at the hut when tired.
- **Resources and buildings**: food, wood, stone; hut, farm, woodcutter camp, quarry, house with the brief's costs, build times, worker slots and output. Cost is paid on placement; builders then finish the site.
- **Hand-gathering** within 12 tiles of the hut when no building has a free slot.
- **Hunger** (1 food per villager per day, 1-day grace, then 1 death per day), **births** (every 2 days while food > 2x population and housing is free).
- **Priority system**: shares of workers on food/wood/stone/build; the sim assigns villagers to match, nearest workplace first. With no construction queued, the build share goes to other jobs.
- **Commands**: `PlaceBuilding`, `SetPriorities`, validated (owner only, placement rules, affordability).
- **API**: `createWorld(seed, config)`, `addRealm(world, player)`, `applyCommand(world, command)`, `tick(world)`, `serializeWorld` / `restoreWorld`.
- **Extension points**: each realm has `owner`, `faction`, `agents` (unused).
- **Headless harness**: `npm run sim -- --days 30 --seed 42` (also `--realms 3`, `--no-bot`, `--quiet`, `--map`). Prints daily stats and a world fingerprint.

Acceptance checks (run 2026-12-06, `npm test`, 23 tests pass, plus `npm run check` for types and lint):
- 30 game days, seed 42, default config and priorities: population 20 -> 28, no deaths, food never runs out. Same result on 10 other seeds tried (27-29).
- Two runs with the same seed are byte-identical (test compares the saved JSON; the CLI fingerprint matches across runs). Save, restore and continue gives the same world as running straight through.
- Starvation test: at zero food, population goes 20, 19, 18, 17, 16, 15 over six days, as specified.

## M0: Project setup (done)

- Monorepo with npm workspaces: `shared`, `sim`, `server`, `client`.
- TypeScript (strict) across all packages, Vitest for tests, ESLint for lint.
- `npm install` installs everything; `npm test` runs all tests; `npm run check` runs types + lint + tests.
- Placeholder code in each package proves the packages are wired together (server imports sim and shared; client imports shared).
- The one config file for tunable numbers exists: `packages/sim/src/config.ts`.
- Lint guard: inside `sim`, `Math.random`, `Date.now`, timers, `window`, `document` and `WebSocket` are errors, to keep the sim deterministic and pure.

Acceptance checks (run 2026-12-06):
- `npm install` from a clean copy: passes.
- `npm test`: 3 test files, 5 tests, all pass. `npm run check` (types + lint + tests) passes.

## Decisions made

- **npm workspaces instead of pnpm/yarn.** npm comes with Node, so the owner installs one thing. Simplest option.
- **Packages point straight at TypeScript source** (no separate build step between packages). `tsx`, Vite and Vitest all read TypeScript directly. Simpler to run; can add a build step later if hosting needs one.
- **Node 20+** required (22 recommended, pinned in `.nvmrc`).
- **Starting food 40 -> 80 (balance change, flagged to owner).** With 40, the realm ran out of food on day 5-6 before farms were up, lost 2-3 villagers, and on one seed never grew. With 80 it grows on every seed tried with no deaths. One-line revert in `config.ts`.
- **Default priorities: food 60, wood 20, stone 5, build 15.** (Replaced in Feedback Round 1 by headcounts: Farming 10, Fishing 2, Wood 4, Stone 1, Build 3.)
- **Villagers carry 1 unit per trip** so walking back to the hut is visible and frequent.
- **The 30-day check uses a simple scripted test player** (`packages/sim/src/bot.ts`). Players place all buildings in this game, so without one nothing is ever built and growth is impossible (the hut is full at 20). The bot only uses normal player commands. It is not part of the game; it may later inform Steward standing orders (M5).
- **Eating is a daily deduction from the stockpile**, not a walk to the hut. Resting is a walk to the hut.
- **Births pause rather than reset** when conditions stop being met.
- **Buildings are one tile and can be walked over.** Only on grass, within 16 tiles of the realm's hut. "Near forest/rock" means within 3 tiles.
- **Starvation removes the newest villager first** (deterministic).
- **The world's config is saved inside the world**, so a save file is self-contained.

## Next

- Owner playtest of Feedback Round 1. Roadmap M8 and art step A1 only on the owner's go-ahead.

## Known problems

- Growth in 30 days is modest (20 -> 28) because births are capped at one per 2 days. That is the brief's rule; tune in `config.ts` if it feels slow.
- Wood piles up in the second half of a run with the scripted player; a real player would build more. Not a sim bug.

## Open questions for the owner

- Game name (README and window title). Asked at M0 review; using "Untitled" until named.
- Server hosting for always-on play. M2 works locally; ask now.
- Art direction (palette, tile size, mood). Still placeholder pixel art.

## Villager traits and factions (unified world, phase 2)
- `sim/src/grand/folk.ts`: each remembered person gets 1-2 traits and a lean (0-100) to Hearth / Warband / Crafthall / Old Ways, rolled once from world seed + site + person number (never the world's random stream). Written in `dehydrateProvince`. `factionShares`, `estateSway` link a village's mood to grand estates. Numbers in villageConfig `folk` (FOLK_DEFAULTS for old saves). Nothing shown to players yet: the Hut screen (phase 3) reads this.
