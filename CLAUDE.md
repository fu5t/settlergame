# CLAUDE.md: map of the repo for coding sessions

A multiplayer fantasy strategy game in the browser: a village sim (village view) inside a grand-strategy
world map (provinces, nations, wars, player rank climb). The owner is non-technical: explain plainly.

## Save tokens first
- Read only what the task needs; search (`grep`) before opening. Don't re-read unchanged files.
- Files over ~25 KB: outline with the `headroom` skill and read only the parts you need.
  Never open `packages/sim/src/configDocs.ts` (generated).
- Big docs (PROGRESS.md, PATCHNOTES.md, ROADMAP*.md, FEEDBACK-*.md): read only the section you need.
- Keep command/test output short. Re-run only failing tests while fixing (full suite ~100 s).

## Packages (npm workspaces, TypeScript strict; packages export TS source, no build step between them)
| Folder | What it is |
| --- | --- |
| `packages/shared/src` | Types + network protocol. `index.ts` village/world state and messages, `grand.ts` world-map types. |
| `packages/sim/src` | Village rules. Pure and deterministic: no network, drawing, clock or `Math.random`. |
| `packages/sim/src/grand` | World-map rules (map, nations, economy, diplomacy, war, ranks, events, AI). |
| `packages/sim/harness` | Headless scripts (balance, QA, config docs). Run with `npx tsx`. |
| `packages/server/src` | `host.ts` owns a game (players, commands, speed, saves); `server.ts` HTTP + WebSocket, rooms, creative keys; `main.ts` CLI/env (PORT, save path). |
| `packages/client/src` | Browser page (Vite): village view, world map, launcher. |

## Which file handles what
- **Numbers and content (data, not code):** village `sim/src/config.ts` (types `configTypes.ts`; events in
  `content/villageEvents.ts`; peoples `content/peoples.ts` + `peopleEvents.ts`); world `sim/src/grand/config.ts`
  (events `grand/content/events*.ts`, units, knowledge).
- **Village sim:** workforce/assign (jobs), villager (walking/working), economy, market, growth (hall, research,
  magic), unrest, sickness, events, goals, unlocks, monsters + battle (dens, fights), camps + roam (den occupants; out-goers really walk out and back, hunted in the open as field fights), caves (tiers, expeditions,
  clearing dens for good, sites, relics), engage (combat engine: each soldier a unit in a formation slot; every fight uses it), brawl (blow by blow: swings, misses/crits/blocks, shoves, stagger; harness `brawl.ts` variant arena + `brawlReal.ts`), squads + troops (soldiers,
  gear), gear (items, quality tiers, Smithy orders, selling), gearwear (wear, repairs, loot, trader cart), tactics (facing, flanks, formations, morale), villagewar, villagepeace (two-sided peace deals, counters), counter (counter-offer search, shared with the world map), hamlets/alliance/intel/schemes (neighbours),
  fog (fog of war), forest (living woods: wood per tile, felling, regrowth, clearing marks, sight in thick woods), roads/path/map, visitors, world (create, save/restore), tick (one tick), commands
  (validated player commands), bot (computer players), dev (creative mode), rng (seeded random).
- **Village layer on the world map** (`sim/src/grand/`): `village.ts` (one Village per province, monthly life, leaders, owner keys `n<id>`/`c<id>`), `control.ts` (physical + leadership control, standing, leadership diplomacy), `directives.ts` (orders, pushback, enforce/ignore, spread), `villageEvents.ts` (stat-weighted events), numbers in `villageConfig.ts`. The layer uses a hash random (`vrand`), never the world's stream. Client: `client/src/grand/paneVillages.ts`.
- **Sites** (`sim/src/grand/sites.ts`): every village/lair/ruin as one `Site` record (`GrandWorld.sites`, `Village.siteId`) with a saved roster (`PersonRec`), building/stock summary and live/near/far detail level (worked out daily).
- **Looking inside any province:** `sim/src/grand/hydrate.ts` builds a live tile World from a province's numbers, or from its Site's memory (`dehydrateProvince` writes it back); `server/src/visits.ts` opens/ticks/drops them (or points at a friend's realm on the shared map); client overlay `client/src/village/visit.ts` (double-click on the world map). A player's war band standing in an open province is there as squads in its own camp realm (`sim/src/grand/bandsite.ts`, synced in `visits.ts`, orders via `vcmd`).
- **Grand sim:** mapgen, nations, economy, characters, player (rank climb), actions, diplomacy, peace (two-sided deal terms, counters, offers on `War.offer`),
  subjects (vassals, tribute demands, occupation income), intel (spies, schemes), war (armies,
  sieges, rebels), battle, band (player war band), events, tasks, intel, migrations (old saves), ai, mods, tick, world.
- **Client village:** `main.ts` is only the entry (join, server messages, frame loop). Panels in `client/src/village/`:
  `state.ts` (shared mutable `S.*`), `core.ts` (connection, canvas, helpers), `hud.ts`, `tabs.ts`, `build.ts`,
  `people.ts`, `armoury.ts` + `gearArt.ts` (soldier gear pop-up), `expedition.ts` (cave expedition pop-up), `beasts.ts` (pick/hunt den creatures out in the open), `security.ts`, `economy.ts`, `diplomacy.ts`,
  `events.ts`, `selection.ts`, `tactics.ts`, `fog.ts`, `woods.ts` (felled/regrown tiles, stumps, Clear forest tool), `edges.ts`, `schemes.ts`, `town.ts`, `input.ts`, `sky.ts`.
  Drawing: `render.ts` (isometric: `iso.ts` projection/picking/pixel diamonds, `terrain.ts` ground + trees, `isoFog.ts`; building pictures `buildingArt.ts`: owner art `art/buildings/*.png` from `scripts/building-art.py`, every other type drawn in its style `art/buildings/gen/*.png` by `scripts/building-gen.py` (the Farm's display name is Field, id stays `farm`); people `peopleArt.ts` + `art/people` (animation: default exact mode = the owner's pixels only, moved in whole pixels by `peopleShift.ts` (leg blobs, head/torso groups, breath; never closes gaps or moves planted feet); WALK = 8-frame stride from `peopleWalk.ts` + maps `art/people/walk/` made by `scripts/people-walk.py` (legs redrawn per frame from the owner's limb pixels, arms kept as drawn, facings 5-7 = 3-1 flipped; `scripts/people-walk-check.py` must report 0 fails; each map pixel names the dressed sheet pixel it shows, so outfits walk too; robes: arms + feet under the hem); `peopleRig.ts` poses a facing (exact branch, or the old jointed rig when `rigMode.exact` is false); every frame is checked by `frameCheck.ts` (`client/harness/checkFrames.ts`, must stay at 0 exact-mode fails); `peopleToolArt.ts` tool/prop pixel art, `peopleAnim.ts` walk cycle + pose helpers, `peopleRoutines.ts` per-job work loops + idle, `peopleMotion.ts` distance/facing tracking + path weave, `peopleTools.ts` tools/props/effects; preview with `client/harness/animPreview.ts`) from `scripts/people-art.py`, dressed on the owner's base by `peopleKit.ts` (recolour/clothes/shape) with outfits per job/soldier/bandit in `peopleLooks.ts`; pines `treeArt.ts` + `art/trees`), `sprites.ts`, `battlefx.ts`, `brawlfx.ts` (per-soldier lunges, shoves, hit flash, blow call-outs, falling bodies); inspector cards `inspect.ts`; peace talks pop-up `peaceTalks.ts` (shell, filled by `village/peaceTalks.ts` and `grand/peace.ts`); helpers `ui.ts`; launcher
  `hub.ts`; creative tools `creative.ts`; sound `sound.ts`; connection `connection.ts`; game speed `speed.ts`.
- **Client world map** (`client/src/grand/`): `view.ts` (GrandView: state, frame, tabs), `paneYou.ts`,
  `paneRealm.ts`, `knowledge.ts`, `draw.ts` (armies), `input.ts`, `map.ts` (painting, map modes), `sprites.ts`.
- **HUD look (pixel-art theme):** `client/src/pixelui/pixel.css` (colours, `.px-panel`, `.px-parchment`,
  `.px-slot`, `.px-btn`, `.px-bar`; reuse for new screens), `icons.ts` (`pxIcon('wood')`), `theme.ts`. Base layout
  CSS lives in `client/index.html`.
- **Tests:** `packages/*/test/*.test.ts` (Vitest). Sim tests use `packages/sim/test/helpers.ts`.

## Commands (repo root)
- Install `npm install` · everything `npm run check` (typecheck + lint + tests) · tests `npm test`
  (one file: `npx vitest run packages/sim/test/m7.test.ts`) · lint `npm run lint`.
- After changing types in shared or sim: `npx tsc -b packages/shared && npx tsc -b packages/sim`, then
  type-check client/server (project references read built `.d.ts`).
- Play locally `npm run play` (builds client, serves http://localhost:8080; saves in `./saves/world.json`).
  Client dev server `npm run dev -w @game/client`. Single HTML file `npm run build:standalone`
  (`packages/client/dist-standalone/game.html`). Windows: `PLAY.bat`, `PLAY-ONLINE.bat` (friends over internet).
- Browser check: build the client, serve `packages/client/dist`, open `/?local` (single-player in the page),
  fill `#join-name`, click `#join-form button[type=submit]`. Playwright is preinstalled in cloud sessions.
- After editing config comments: `npx tsx packages/sim/harness/configdocs.ts` (regenerates configDocs.ts).
- Stress/robustness: `npm run stress [fuzz|long|save|scale|grand|war|edge] [seeds] [days]` (sim/harness/stress.ts + stresslib.ts).
- Balance: `npx tsx packages/sim/harness/sweep.ts`, `qa.ts`, `battles.ts`, `caves.ts 200 5`, `grand.ts 7 30`.

## Design decisions
- Sim is deterministic: random numbers only from `sim/src/rng.ts` (world-seeded). ESLint bans `Math.random`
  and clocks in sim. Same seed + same commands = same world.
- The server is the boss: the client only displays and sends commands, and the sim validates them.
- Balance numbers live in config, never hard-coded in rules; comment every new setting (feeds creative mode).
- Saves are versioned: when state shape changes, migrate old saves in `restoreWorld` (`sim/src/world.ts`) and
  `restoreGrand` (`sim/src/grand/world.ts`, `grand/migrations.ts`), and test against an old save.
- The player starts as a village leader inside an existing nation and climbs; government values shift slowly
  through decisions, never set directly. Race only sets the start.
- Creative mode (owner/friends with a key) edits config and world live; it stays out of public patch notes
  (see CREATIVE-MODE.md).
- Keep files small and split by feature; add new panels as new modules, not into `main.ts` or `view.ts`.
- Art only original or licence-safe (list in LICENSES.md); names and content original.
- Player-facing changes go in PATCHNOTES.md (newest first, detailed; the What's new tab reads it).

## Oversized files worth splitting (not done yet)
`sim/grand/war.ts` 54K (armies / sieges / rebels), `client/render.ts` 53K (terrain / units / effects),
`sim/grand/config.ts` 44K and `sim/config.ts` 40K (by system), `shared/index.ts` 31K, `sim/configTypes.ts` 31K,
`client/creative.ts` 31K, `sim/grand/content/events.ts` 29K, `client/grand/paneRealm.ts` 28K,
`server/host.ts` 27K, `sim/monsters.ts` 24K, `client/grand/paneYou.ts` and `village/people.ts` 23K each.

## Owner's PC and workflow
- Repo: github.com/fu5t/settlergame, branch `main`. Commit and push after each step.
- The owner runs the game on Windows from `C:\Users\Kasutaja\Desktop\settlersgame`. Deploy = copy changed files
  there with the device file tools; the owner restarts the server (Ctrl+C, then PLAY.bat). Test the PC's `saves/`
  against new code when config or save shape changes. Never develop on the PC while cloud work runs.
- PROGRESS.md is the long handoff log; ROADMAP-2.md the forward plan.
