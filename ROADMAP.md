# ROADMAP: Milestones 5 to 9

(Copied from the owner's message of 2026-12-06. Extends PROJECT_BRIEF.md.)

This extends PROJECT_BRIEF.md. Milestones 0 to 4 are done (map, villagers, buildings, server, multiplayer, single-player HTML). This plan covers what comes next.

## Status (updated after Feedback Round 1)

- **M5, M6 and M7: done.** See PROGRESS.md.
- **Feedback Round 1: done** (FEEDBACK-1.md): people as headcounts, side-panel tabs, soldier squads, visible dens and raids.
- **Note for later milestones:** the economy no longer uses priority sliders. Villagers have **headcounts per job in four groups** (Resources, Crafting, Building, Security), with skill per group, a 30-day lock and switching costs. Anything below that says "sliders", "priorities" or "guards" means headcounts and Security squads now. Soldiers are commanded as squads of 5.
- Art step A1 (ART_DIRECTION.md) and M8 wait for the owner's go-ahead.

## How to use this file

1. Read PROJECT_BRIEF.md, PROGRESS.md and the balance config first. Then inspect the actual code.
2. This roadmap was written without seeing the code. Names of files, modules and config keys below are suggestions. Adapt them to what exists. If something here contradicts PROJECT_BRIEF.md, the brief wins; note the conflict in PROGRESS.md.
3. Run **M5, M6 and M7 straight through**, without waiting for "go" between them. Stop after M7 with a playable build and a short summary (what changed, what to try, balance decisions made). Do not start M8 or later until told.
4. Do not ask design questions that have a default in this file. Make the call, record it in PROGRESS.md. Only stop for something that cannot be undone.
5. The owner does not code. Summaries must be plain language, no jargon.

## Rules that apply to every milestone

- **Determinism.** All game rules stay in `sim`. No true randomness and no real clock in `sim`; use the seeded RNG. The code-style check that enforces this must keep passing. Same seed + same inputs = identical world, byte for byte.
- **Balance numbers live in the one config file.** No magic numbers in rules code. Recipes, events and monsters are data-driven (config or data files), so adding content never needs rule changes.
- **Server authoritative.** All new state lives in the sim and is sent to clients. The client only displays and sends commands.
- **Saves.** Add a save-format version number. Old saves must load through a migration, or the README must say clearly that this milestone resets saves. Prefer migration.
- **Both builds keep working.** The single-player HTML (`PLAY-NOW-single-player.html`) must be rebuilt and working after every milestone, and multiplayer (`PLAY.bat`) must still run.
- **Every new mechanic must be visible.** Each mechanic needs (a) its state shown in the UI, and (b) a line in the event log saying *why* things happen ("Bakery idle: no flour"). A mechanic the player cannot see is not finished.
- **Performance.** Measure the time of one sim tick on a 64x64 map with about 200 villagers and record it in PROGRESS.md at the end of each milestone. Flag any milestone that makes it more than twice as slow.
- **Tests.** Every milestone adds tests for its new rules plus the acceptance checks listed. `npm test` must pass before a milestone is called done.
- **End of each milestone:** run all checks, update PROGRESS.md (what was built, balance decisions, known issues), commit, rebuild the single-player HTML, copy the game into the settlersgame folder on the Desktop.

## Design principles (from the owner's design notes)

- **Sliding balances, not right/wrong choices.** Where possible, give sliders and trade-offs rather than a single correct answer.
- **No hard specialisation.** Nothing forces a settlement into one fixed role; players specialise through what they build and how they allocate people.
- **Scale is population.** No artificial caps where avoidable.
- **No hard timers or freezes** on the economy. Pressure comes from costs and consequences, not locked clocks.
- **The player directs, not micromanages.** Villagers are not individually controlled. The player sets priorities, builds and decides.
- **Offline-safe.** Nothing may be able to destroy a realm while its owner is away without any chance to respond. Events must have safe default outcomes (see M7). Full offline handling comes later, but do not make it harder.
- **Fun beyond the food bar.** Today the only risk is running out of food. The goal of M6 and M7 is that several things can go wrong or be optimised at once.

---

## M5: Speed fix and readability layer (small, do first)

### Goals
Fix the broken speed buttons and give the player the information needed to understand what is happening.

### Tasks
1. **Speed buttons.** Currently they do not react instantly. Find the root cause (likely waiting for a server round trip or tick before updating the UI). Fix so that:
   - the button's highlighted state changes immediately on click (optimistic UI),
   - the command is sent to the server and the UI reconciles with the server's confirmed speed,
   - if the server rejects it (not the host), the UI reverts and shows a message.
2. **Resource bar.** Always visible; shows each resource's stock and its net change per game day (green/red).
3. **Event log panel.** Scrollable, newest first, with timestamps in game days. Sim emits structured log entries (type, message, related tile/building) for: building idle and why, starvation, births, deaths, resource shortages, completions.
4. **Building status.** Each building shows a small status marker: working, idle (no workers), blocked (no input), blocked (output full). Hover or click shows a tooltip with details.
5. **Tooltips** on sliders and buttons explaining what they do.
6. Keep visuals minimal; no art pass.

### Acceptance checks
- Speed button highlight changes within one rendered frame; server speed matches within one tick (test the command path in an automated test).
- Log entries are produced by the sim deterministically (same seed gives identical log).
- Tests cover idle-reason detection for each existing building.

---

## M6: Economy with real choices

### Goals
Turn "gather more of everything" into a production puzzle with planning, trade-offs and seasons.

### 6.1 Production chains (data-driven)
Add recipes as data. A building has a list of recipes, inputs, outputs, workers needed, and time. Starting set (names and numbers are config, defaults below):

| Building | Input | Output |
|---|---|---|
| Farm (existing) | none | grain (seasonal) |
| Fishing hut (new, needs water-adjacent tile) | none | fish |
| Mill | grain | flour |
| Bakery | flour (+ wood as fuel) | bread |
| Sawmill | wood | planks |
| Mine (needs rock tile) | none | ore |
| Smelter | ore + wood (fuel) | metal |
| Smithy | metal + wood | tools |
| Storehouse / Granary | none | raises storage cap |

- Grain, fish and bread are all edible. Bread gives more nourishment per unit than raw grain. Fish adds food variety (used in M7).
- Planks become required for some buildings (Bakery, Smithy, Market, Granary).
- Existing buildings and the existing job-split sliders must keep working. Extend the job priority system to the new jobs (group sliders by category in the UI so it stays readable).

### 6.2 Tools
- Gathering and production workers are more productive with tools. A tool gives a configurable bonus and wears out after a configurable number of work days.
- Tools are produced by the Smithy and distributed automatically to workers by job priority.
- A metal or tool shortage should visibly slow the village (and the log should say so).

### 6.3 Coin and market
- Add **coin** as a resource and a treasury.
- **Market** building: trade any resource with an abstract outside trader. Buy and sell prices move with supply and demand, with a spread and a limited trade volume per day. Base prices and drift are config and driven by the seeded RNG.
- Some buildings have a coin upkeep. A negative treasury applies a penalty that scales with the size of the deficit (no hard stop). The penalty feeds into unrest in M7.
- UI: market panel with buy/sell buttons, current prices, and a small price trend.

### 6.4 Seasons and weather
- A year is 120 game days (config), four seasons of 30 days.
- Farm and fishing yield vary by season. Winter: farming near zero, food and fuel (wood) consumption up. The UI shows the current season and days until the next.
- Each year has a harvest quality modifier (seeded RNG, small range). Show a hint a few days before harvest so the player can plan.

### 6.5 Storage and spoilage
- Storage has a cap per resource that grows with Storehouses and Granaries.
- Food spoils at a configurable daily rate, grain and fish faster than flour and bread. Hoarding is not free.

### Acceptance checks
- Each recipe has a test (inputs consumed, output produced, blocked when missing input, blocked when output full).
- Run a 120-day sim with a stand-in "good" player: village grows and survives winter.
- Run a 120-day sim with a stand-in "naive" player (only farms and woodcutters, no storage): the village stagnates or shrinks in winter. This proves the choices matter.
- Same seed twice gives identical results. Ten seeds give sane results (no seed collapses by day 120 under the good player).
- Save migration works from an M4 save, or the reset is documented.

---

## M7: Pressure and risk

### Goals
Make the village something that can go wrong in several ways, and give the player several levers.

### 7.1 Unrest (the main new system)
- A per-village unrest value 0 to 100, recalculated daily from weighted, configurable inputs:
  - food sufficiency and food variety (how many different foods are eaten),
  - housing (huts capacity vs population),
  - workload (share of villagers working vs resting),
  - tax rate,
  - treasury deficit,
  - recent bad events.
- Effects are continuous, not on/off: productivity multiplier falls smoothly as unrest rises; above a high threshold, **strikes** (a share of workers refuse to work for some days); above a very high threshold, **desertion** (villagers leave).
- Three sliders that trade things off (config ranges and effects):
  - **Tax rate**: more coin, more unrest.
  - **Rations**: more food use, less unrest and sickness.
  - **Work hours**: more output, more unrest and sickness.
- Show unrest in the resource bar with a breakdown tooltip listing the biggest contributors.

### 7.2 Sickness
- Sickness risk rises with crowding, low food variety, winter and high work hours. Sick villagers do not work and may die.
- **Healer** building (uses herbs gathered from forest tiles, or a simple coin cost, whichever fits the existing gathering system) reduces sickness.

### 7.3 Events with choices
- A data-driven event system. Each event definition has: id, trigger conditions (season, population range, buildings present, unrest range, flags set by earlier events), a weight, text, and 2 to 3 options. Each option has costs and effects (resources, unrest, flags, scheduled follow-up events).
- Triggers use the seeded RNG so events are reproducible.
- **Safe default.** If nobody picks an option within a configurable number of game days (default 3), the mildest option is applied automatically. No event's default may be catastrophic. Events must also pause while the game is paused.
- **Multiplayer.** Any connected player of the realm can choose; first response wins. The host's choice is not privileged.
- **Chains.** An event can set a flag or schedule a follow-up, so stories can unfold over several events.
- Write at least **12 starter events**, with fantasy flavour, for example: wandering merchant; plague rumour; bumper harvest; blight; strange humming stone found in the quarry (starts a chain that seeds magic content in M8); bandits demand tribute; travelling healer; storehouse fire; festival request; pilgrim preaches a new belief; deserter asks for shelter; lost child found in the forest.
- Events appear as a clear card with options and their visible costs.

### 7.4 Monsters
- Dens spawn in forest, rock and water-edge zones based on the map seed. A den's threat grows with the days since it was cleared. Dens are visible once discovered (a villager gets near).
- **Raids.** Monsters periodically attack the nearest exposed buildings and gatherers. Villagers flee and return afterwards. Raid strength scales with den threat and village age (config).
- **Defence.** Add a **Guard** job (a slider like the others; guards leave the economy) and a **Watchtower** building (early warning and a defence bonus). Combat is a deterministic sim resolution; no player micromanagement yet.
- **Reward.** Defeated monsters drop resources: hide, bone, and **essence** (a magic resource, only stockpiled for now; it gets a use in M8). Clearing a den stops its raids for a while.
- **Consequences stay survivable.** A failed defence loses goods, damages buildings (repairable), and kills some villagers. It must not be able to wipe out a village in a single raid at any default setting.
- Log lines for everything: "Raid from the east den: 2 guards fell, 40 wood lost."

### 7.5 Smaller hits
- Fire (more likely with many wood-heavy buildings; a Well lowers the chance) and storms (damage buildings, reduce fishing). These can be implemented as events.

### Acceptance checks
- Unrest tests: each input moves unrest in the right direction; strikes and desertion trigger at the thresholds.
- Event tests: trigger conditions, option effects, safe default after the timeout, chain follow-ups, pause behaviour.
- Raid test: deterministic result for a fixed seed; a village with guards and a tower takes less damage than one without.
- 120-day sim with the "good" stand-in player thrives. A "neglect" stand-in (ignores unrest and defence) declines for reasons other than starvation, and the log explains why. A "greedy" stand-in (max tax, max hours) hits strikes. Record the three outcomes in PROGRESS.md.
- All previous checks still pass.

### Stop here
After M7: stop, give the owner a plain-language summary of what changed, what to try in the browser, and every balance decision made. Wait for feedback before M8.

---

## M8: Progress and identity (plan only, do not start without approval)

- **Research is knowledge held by people.** A Study or Library building and worker time generate knowledge points. Each technology has a "known by X% of workers" value that spreads slowly through work and training. Losing workers loses some knowledge.
- **Two research families, tech and magic.** Magic is learned like technology, split into several systems. Essence (from M7) is the first magic input. Surroundings give affinities: forest tiles nearby push towards nature magic and potions, rock tiles towards earth magic, built-up areas towards artifice.
- **Magic/tech slider.** A single value for the controlled area, derived from buildings, research and surroundings. Different benefits at each end; a middle position is valid. It is a balance, not a score.
- **Gear.** Tool and weapon/armour tiers made from recipes (data-driven). Gear changes outcomes against monsters and raids.
- **Taming.** Some monsters can be tamed and put to work, using essence and the right buildings.

## M9: Other players on the shared map (plan only)

- **Visibility.** Other realms are invisible until contact (a caravan, a diplomat or a spy reaches them).
- **Caravans.** Send goods to another realm; trade with a visible journey and travel time; can be raided by monsters (and later by players).
- **Diplomats and spies.** Agents sent across the map: visible while travelling, can be attacked or captured. Better diplomacy or more spies reveal more of a neighbour.
- **Claims and borders.** Territory claims with costs. Prepares for war.

## Later (not yet scheduled)

War (armies as crown agents, soldiers leave the economy, unrest and trade costs, EU4-style claims, alliances), offline and friend helpers (realm accumulates, goes to AI, or goes to a friend), multiple settlements per realm, faction play after collapse, event chains at larger scale.

---

## Open questions with defaults (do not ask, just apply and record)

| Question | Default |
|---|---|
| Year length | 120 days, 30 per season |
| Event auto-resolve delay | 3 game days, mildest option |
| Starting coin | 50 |
| Starting unrest | 20 |
| Monster raid first appears | around day 25, weak |
| Tool wear | about 30 work days |
| Starting food | keep the current 80 |
