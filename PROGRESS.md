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
| Roadmap M6 Economy with real choices | Not started |
| Roadmap M7 Pressure and risk | Not started |
| Brief M5 Offline and delegation | Moved to "Later" by ROADMAP.md |
| Brief M6 Art pass (optional) | Not started |

## Numbering note

From here on, milestone numbers follow ROADMAP.md (owner, 2026-12-06). The brief's M5 (offline play and delegation) is listed under "Later" in the roadmap, so it is postponed. The brief's "One promise" (friends play while you are offline) is therefore not proven yet; this is a conflict with the brief, recorded here as the roadmap asks.

## Roadmap M5: Speed fix and readability (done)

- **Speed buttons, root cause:** the buttons were deleted and redrawn on every state update (5 times a second). A click that landed between "mouse down" and "mouse up" on a button that was replaced in between was lost, and the highlight only moved after the next update. Fix: buttons are made once; the clicked button lights up immediately; the server answers every speed request with the speed now in force; the button settles on that, or reverts with a message if refused (non-host). Other players get an update straight away.
- **Resource bar** shows each stock and its change over the last full game day (green up, red down).
- **Event log** (bottom left, newest first, game-day timestamps, click a line to jump there). The sim writes structured entries (type, message, tile, building) for: sites placed, buildings finished, buildings idle and why, sites waiting for builders and why, low food, not enough food, starvation deaths, births.
- **Building status** dot on your buildings (green working, yellow idle/waiting, red blocked, blue being built). Hover any building for a tooltip with the status and reason. "Blocked" states exist now and get used from M6 (inputs, storage).
- **Tooltips** on the resource bar, speed buttons, build buttons and priority sliders.
- **Save format version 2** with a migration from version 1 (M1-M4 saves load fine).
- Tests: speed control (instant highlight, confirm, revert, timeout), server speed round trip incl. non-host refusal and the next tick running at the new speed, deterministic log, idle reasons for farm, woodcutter, quarry, hut, house and sites, daily change, v1 save migration. 47 tests.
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
- **Default priorities: food 60, wood 20, stone 5, build 15.** The brief does not set these; picked from harness runs.
- **Villagers carry 1 unit per trip** so walking back to the hut is visible and frequent.
- **The 30-day check uses a simple scripted test player** (`packages/sim/src/bot.ts`). Players place all buildings in this game, so without one nothing is ever built and growth is impossible (the hut is full at 20). The bot only uses normal player commands. It is not part of the game; it may later inform Steward standing orders (M5).
- **Eating is a daily deduction from the stockpile**, not a walk to the hut. Resting is a walk to the hut.
- **Births pause rather than reset** when conditions stop being met.
- **Buildings are one tile and can be walked over.** Only on grass, within 16 tiles of the realm's hut. "Near forest/rock" means within 3 tiles.
- **Starvation removes the newest villager first** (deterministic).
- **The world's config is saved inside the world**, so a save file is self-contained.

## Next

- Owner playtest. Then M5: offline policies, delegation, activity log, "While you were away" summary.

## Known problems

- Growth in 30 days is modest (20 -> 28) because births are capped at one per 2 days. That is the brief's rule; tune in `config.ts` if it feels slow.
- Wood piles up in the second half of a run with the scripted player; a real player would build more. Not a sim bug.

## Open questions for the owner

- Game name (README and window title). Asked at M0 review; using "Untitled" until named.
- Server hosting for always-on play. M2 works locally; ask now.
- Art direction (palette, tile size, mood). To be asked before M6.
