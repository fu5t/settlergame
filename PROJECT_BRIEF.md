# Project Brief: Persistent 2D Settlement Prototype (Slice 1)

Working title: none yet. This brief covers the first playable slice of a much larger game (see "Long-term vision" at the end). Build only what is in scope here.

## How to use this brief (read first)

Paste this to Claude Code to start:

> Read PROJECT_BRIEF.md in full. Work through the milestones in order, one at a time. After each milestone, run the acceptance checks, update PROGRESS.md, summarise what works in plain language, and stop for my review before starting the next one. Do not build anything listed under "Out of scope". I don't code, so run commands yourself where you can, and give me exact copy-paste commands for anything I need to run.

Rules for Claude Code:
- Keep the simulation, the server and the client separate (see "Architecture").
- Put every tunable number in one config file. The numbers below are starting guesses, not final.
- Write tests as you go. The acceptance checks per milestone must be runnable by command.
- Keep a `PROGRESS.md` log: what is done, what is next, known problems, decisions made.
- When something is ambiguous, pick the simplest option, note it in `PROGRESS.md`, and flag it to the owner. Do not silently expand scope.
- Commit small and often with clear messages.

## The one promise this slice must prove

A player can leave, a friend can keep playing in their realm, and when the owner returns the realm is intact, still theirs, and a clear log says what happened while they were gone. If this works with 3 players, the rest of the design is worth building. Everything else in this slice serves that.

## What the game is (short version)

A multiplayer 4X-flavoured survival strategy game. One persistent world runs for a long session (2-4 months of real time) on an always-on server, then resets for a new campaign. You start as a hut with 20 people and grow a settlement. People are simulated and visible, walking around and working like in The Sims. You do not control individual people; you set priorities, place buildings, and (later) command the agents of the crown such as armies and diplomats.

The core design goal: friends can play and help a realm while its owner is offline, without the AI ruining the offline player's progress (which is exactly what existing 4X games fail at).

## Fixed decisions for this slice

- **Persistent authoritative server.** The server owns the world and keeps simulating all realms continuously, whether or not anyone is connected. Clients only send commands and display state. The server never trusts the client.
- **2D pixel art, top-down.** Chosen for performance and ease of development. People should be visible moving around the settlement. Use simple placeholder sprites first (coloured shapes or tiny generated sprites); real pixel art comes later.
- **Start state:** each player starts with one hut and 20 villagers. Nothing else is pre-built.
- **Players do not control individual villagers.** They place buildings and set job priorities.
- **Game speed is adjustable by the host** (a multiplier), because small friend servers will want to run faster than big ones.
- **The world only advances while the server runs.** No catch-up simulation after a server restart.
- **3 players** is the target for this slice. Design so it can scale to more, but do not optimise for it yet.

## Tech stack (recommended)

- Language: TypeScript everywhere.
- Runtime: Node.js.
- Monorepo with four packages: `shared` (types and network protocol), `sim` (pure game logic), `server`, `client`.
- Networking: WebSockets (the `ws` library). JSON messages are fine for now.
- Client: browser with HTML canvas (plain canvas first, no engine) for 2D rendering.
- Persistence: periodic JSON snapshots to disk, loaded on server start. Move to a database later if needed.
- Tests: Vitest.
- Build tooling: keep it simple (for example Vite for the client, `tsx` or `ts-node` for the server).

If Claude Code has a strong, well-argued reason to choose differently, it should explain it to the owner before switching.

## Architecture

1. **`sim` is pure logic.** No networking, no rendering, no clock. It exposes `createWorld(seed, config)`, `applyCommand(world, command)` and `tick(world)`. It must be deterministic: the same seed, config and command sequence give the same result. Use a seeded random number generator, never `Math.random()`.
2. **Fixed timestep.** The server calls `tick` at a fixed rate (default 10 ticks per real second at 1x speed). Game speed multiplies how many ticks run per real second.
3. **Commands, not state sync from clients.** The client sends commands (for example `PlaceBuilding`, `SetPriorities`). The server validates ownership and permissions, queues the command, and applies it at the next tick.
4. **Serialisable state.** The whole world must serialise to JSON and restore exactly.
5. **Headless harness.** A CLI that runs the simulation for N game days with no server and no client, and prints stats. This is how balance is tested.
6. **Server broadcasts** state updates to clients (full snapshot on join, then deltas or periodic snapshots; simple is fine for 3 players).
7. **Leave extension points** (for example a realm has an `owner`, a `faction` field and an `agents` list, even if unused) so later systems do not require rewrites. Do not build the systems themselves.

## World and simulation spec (starting values, all configurable)

**Time.** 10 ticks per real second at 1x. One game day is 600 ticks, so one game day is one real minute at 1x.

**Map.** 64 x 64 tiles, 16 px per tile, generated from a seed. Terrain: grass, forest, rock, water (water blocks movement). Each player spawns at a distinct location at least 20 tiles from the others, with forest and rock within about 10 tiles.

**Resources.** Food, Wood, Stone. Each realm has a stockpile of each. Starting stock: 40 food, 30 wood, 10 stone. (Money, markets and trade are out of scope.)

**Villagers.**
- Simulated individually, drawn on the map, moving along paths (A* on the tile grid is fine).
- Simple state machine: idle, walk to workplace, work, carry resource to storage, walk back; eat and rest as needed.
- Each villager eats 1 food per game day. If food is at zero, one villager is lost per game day after a one-day grace period.
- Births: while food stock exceeds twice the population and there is free housing, 1 new villager appears every 2 game days.
- Hut housing: 20. A house adds 6.

**Work.** Players do not assign individuals. Each realm has a priority setting: the share of workers wanted on Food, Wood, Stone and Building. The sim assigns villagers to match, favouring nearby work.
- Without buildings, villagers can hand-gather: forage food (1 per day) near grass or forest, chop wood (1 per day) near forest, gather stone (0.5 per day) near rock, within about 12 tiles of the hut.
- Buildings improve this:

| Building | Cost | Work to build (villager-days) | Effect |
| --- | --- | --- | --- |
| Farm | 15 wood | 2 | up to 3 workers, 2 food per day each |
| Woodcutter camp | 10 wood | 1 | up to 3 workers, 2 wood per day each (must be near forest) |
| Quarry | 20 wood | 2 | up to 3 workers, 1.5 stone per day each (must be near rock) |
| House | 20 wood, 5 stone | 3 | +6 housing |

The one building chain to prove: Woodcutter camp makes wood, wood builds a Quarry, the Quarry makes stone, wood and stone build Houses, Houses allow growth.

**Player actions in this slice.** Place a building (queued, built by assigned builders), set priorities, and the offline and delegation settings below. That is all.

## Offline play, caretaker mode and delegation (the heart of this slice)

Each realm has a status: **Active** (owner connected) or **Caretaker** (owner offline). The economy and people keep running either way.

Each realm has an **offline policy**, set by its owner:
1. **Passive.** The realm keeps producing and stockpiling. No new construction starts. A starvation guard still applies (see below).
2. **Steward.** Everything in Passive, plus the realm follows **standing orders** the owner set in advance (for example: build a House whenever housing is full, up to a maximum number of houses; never spend below a stated reserve of each resource).
3. **Friend.** A delegate the owner chose can act in the realm.

**Starvation guard (all policies).** In Caretaker mode, if food stock drops below a safe threshold, the realm automatically shifts priorities toward food. This is the one thing the realm does on its own to protect itself.

**Delegation.**
- The owner grants a named friend one of three levels: **View** (can only watch), **Manage** (can set priorities and place buildings, within a daily spending limit the owner sets), **Trusted** (like Manage with a larger limit). No level can demolish buildings, change the offline policy, delegate to others, or remove the owner.
- The owner can revoke access at any time, and it takes effect immediately.
- Every action taken by anyone other than the owner is written to an **activity log** (who, what, when, cost).
- When the owner returns, they see a **"While you were away" summary**: population change, resource change, buildings completed, and the delegate activity log.

**Ownership is never lost in this slice.** A realm can be damaged by starvation, but cannot be taken. (Conquest is out of scope.)

## Multiplayer

- Players join with a name and a locally stored token (no accounts, passwords or email).
- Reconnecting with the same token returns the player to their own realm.
- Each player sees the full map in this slice (fog of war is out of scope), and sees other players' villagers and buildings moving around, but cannot interact with them.

## Milestones and acceptance checks

Stop for review after each milestone.

**M0 - Project setup.** Monorepo, TypeScript, Vitest, lint, a README with run instructions, and `PROGRESS.md`.
Check: a single command installs everything, and another runs all tests.

**M1 - Headless simulation core.** Map generation, villagers with pathfinding and the work state machine, resources, the four buildings, hunger, births, the priority system, and the CLI harness.
Checks: with the default config and a fixed seed, running 30 game days from the start state shows the population growing from 20 without collapsing, under default priorities. Two runs with the same seed give byte-identical results. A test confirms starvation shrinks the population as specified.

**M2 - Server, persistence and game speed.** WebSocket server running the sim at a fixed tick rate, a host-settable game speed, autosave snapshots, and restore on start.
Checks: stop and restart the server and the world continues from the saved state. Changing speed to 4x makes the sim advance four times faster.

**M3 - Browser client.** Canvas rendering of the tile map, buildings and walking villagers (placeholder sprites), a heads-up display with stockpiles and population, a build menu, and a priority control.
Check: the owner can open the page, see villagers walking and working, place a building, and watch it get built.

**M4 - Multiplayer.** Three players join from three browser tabs, each gets a separate hut and 20 villagers, all see each other's activity, and reconnection by token works.
Check: three tabs running at once, with each player affecting only their own realm.

**M5 - Offline and delegation.** Realm status, the three offline policies, standing orders, the starvation guard, delegation levels with spending limits, revocation, the activity log, and the "While you were away" summary.
Checks, all as automated tests:
- Disconnect every client, fast-forward 24 game hours, and confirm every realm is intact (population above zero, no negative stock, no spending beyond the policy).
- A delegate with Manage can place a building within their limit and is blocked beyond it.
- A player with no delegation cannot act in someone else's realm.
- A revoked delegate can no longer act.
- The returning owner's summary matches what actually happened.

**M6 - Art pass (optional).** Replace placeholders with simple pixel art: terrain tiles, four building sprites, a walking villager with a basic walk animation.

## Out of scope for this slice (do not build)

Combat, monsters, magic, technology and research, diplomacy, spies and information limits, claims and conquest, factions and internal politics, religion and culture, event chains, gear and equipment, money, markets and trade, eras, fog of war, accounts and passwords, very large populations or armies, and a polished UI. Leave extension points only where listed under "Architecture".

## Questions Claude Code should put to the owner rather than guess

- The game's name (to use in the README and window title).
- Where the server will be hosted for always-on play, once M2 works locally.
- Any art direction (palette, tile size, mood) before M6.

## Long-term vision (context only, not in scope)

This is here so early choices don't block the future. Do not build any of it now.

- Time span: early Middle Ages to late Victorian era, one long session per world, then everyone starts over. No fixed eras; technology just moves along, spreads slowly through trade, diplomacy and spies, and a realm can stay medieval at a disadvantage.
- Players lead a faction. Collapse of a realm usually leaves you leading a faction inside it, somewhat like in CK3.
- You control the agents of the crown (armies, diplomats, spies), not the general population. Messengers take time, so large realms respond slowly. Keeping your faction in control gets harder with size, religion and culture mismatch.
- Opposing systems: a sliding magic and technology balance, tied to the area you control and shaped by your surroundings. Magic is learned like technology, in several regional systems (nature magic and potions in forests, artificery in cities, religious systems, power-granting rocks in the mountains).
- Settlements are not fixed types: tall play means one deep settlement, wide play means many small ones.
- War costs money, manpower, unrest and trade, has no hard timers, and is visible ahead of time. EU4-style claims set costs; an offline target loses less. Armies are whoever you can gather, with no hard cap.
- Monsters are both a threat and a resource: they can be harnessed, and they add a layer of PvE.
- Battles happen in the same world, with friends able to join, never as a separate or auto-resolved mode.
- Late-game fatigue is the main problem to design against: decisions must stay meaningful as realms grow, big realms must face real internal and external threats, and counterplay against the leader must exist.
