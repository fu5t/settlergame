# CLAUDE.md: map of the repo for coding sessions

A multiplayer fantasy strategy game in the browser: a village sim (the village view) inside a
grand-strategy world map (provinces, nations, wars). The owner is non-technical: explain plainly.

## Save tokens first
- Read only the files your task needs. Use this map to find them; don't read whole folders.
- Files over ~25 KB: use the `headroom` skill (or `headroom:peek`) to outline them and read only the
  parts you need. Never read `packages/sim/src/configDocs.ts` (generated).
- Big docs (PROGRESS.md, PATCHNOTES.md, ROADMAP*.md, FEEDBACK-*.md): read only the section you need.
- Re-run only failing tests while fixing; the full suite takes ~100 s.

## Packages (npm workspaces, TypeScript strict, packages export TS source)
| Folder | What it is |
| --- | --- |
| `packages/shared/src` | Types + network protocol. `index.ts` village/world state and messages, `grand.ts` world-map types. |
| `packages/sim/src` | Village game rules. Pure, deterministic: no network, drawing, clock or `Math.random`. |
| `packages/sim/src/grand` | Grand campaign rules (map, nations, economy, diplomacy, war, player ranks, events, AI). |
| `packages/sim/harness` | Headless scripts (balance runs, QA, config docs generator). Run with `npx tsx`. |
| `packages/server/src` | `host.ts` owns a game (players, commands, speed, saves); `server.ts` HTTP + WebSocket, rooms, creative keys. |
| `packages/client/src` | Browser page (Vite). Village view + world map + launcher. |

## Where things live
- **Tunable numbers and content:** village `sim/src/config.ts` (types in `configTypes.ts`, general events in
  `content/villageEvents.ts`, peoples in `content/peoples.ts` + `content/peopleEvents.ts`); world map
  `sim/src/grand/config.ts` (events in `grand/content/events*.ts`, units, knowledge). Add content as data.
- **Village systems** (sim/src): workforce/assign (jobs), villager (walking/working), economy, market,
  growth (hall, research, magic), unrest, sickness, events, monsters + battle (dens), squads + troops
  (soldiers, gear), villagewar, hamlets/alliance/intel (neighbours), roads/path, world (create, save/restore),
  tick (one tick), commands (player commands, validated), bot (computer players), dev (creative mode).
- **Grand systems** (sim/src/grand): mapgen, nations, economy, characters, player (rank climb), actions,
  diplomacy, war (armies, sieges, rebels), battle, band (player war band), events, tasks, migrations, ai, tick.
- **Client village view:** `main.ts` is only the entry (join, server messages, frame loop). Panels are in
  `client/src/village/`: `state.ts` (shared mutable state, `S.snap`, `S.config`, `S.sel`...), `core.ts`
  (connection, canvas, `$`, storage), `hud.ts` (top bar, chat, goals, toasts), `tabs.ts`, `build.ts`,
  `people.ts`, `troops.ts`, `security.ts`, `economy.ts`, `diplomacy.ts`, `events.ts`, `selection.ts`
  (selection bar, inspector, fight bar), `town.ts`, `input.ts` (camera, mouse, keys, tooltips), `sky.ts`.
  Drawing: `render.ts`, `sprites.ts`; inspector cards `inspect.ts`; panel helpers `ui.ts`; launcher `hub.ts`;
  creative tools `creative.ts`; sounds `sound.ts`.
- **HUD look (pixel-art theme):** `client/src/pixelui/pixel.css` (colours, frames, `.px-panel`, `.px-parchment`,
  `.px-slot`/`.px-grid`, `.px-btn`, `.px-bar`; reuse these for new screens), `pixelui/icons.ts` (`pxIcon('wood')`,
  12x12 text-grid icons), `pixelui/theme.ts` (loads it). Base layout CSS stays in `client/index.html`.
- **Client world map** (`client/src/grand/`): `view.ts` (GrandView class: state, frame, tabs), `paneYou.ts`,
  `paneRealm.ts` (side panel tabs), `draw.ts` (armies), `input.ts`, `map.ts` (painting, map modes), `sprites.ts`.
- **Tests:** `packages/*/test/*.test.ts` (Vitest).

## Commands (repo root)
- Install `npm install` · all checks `npm run check` (typecheck + lint + tests) · tests only `npm test`
  (one file: `npx vitest run packages/sim/test/m7.test.ts`).
- After changing types in shared or sim: `npx tsc -b packages/shared && npx tsc -b packages/sim` before
  type-checking client/server (project references read built `.d.ts`).
- Play locally `npm run play` (http://localhost:8080). Single HTML file: `npm run build:standalone`
  (`packages/client/dist-standalone/game.html`). Client dev server: `npm run dev -w @game/client`.
- Browser check: build the client, serve `packages/client/dist`, open `/?local` (single-player in the page),
  fill `#join-name`, click `#join-form button[type=submit]`. Playwright is preinstalled in cloud sessions.
- After editing config comments run `npx tsx packages/sim/harness/configdocs.ts` (regenerates configDocs.ts).
- Balance: `npx tsx packages/sim/harness/sweep.ts`, `qa.ts`, `battles.ts`, `grand.ts 7 30`.

## Conventions
- The sim is deterministic: random numbers only from `sim/src/rng.ts` (world-seeded). ESLint bans
  `Math.random` and clocks in sim. Same seed + same commands = same world.
- The server is the boss; the client only displays and sends commands. Commands are validated in sim.
- Balance numbers go in config, never hard-coded in rules. Comment every new setting (feeds creative mode).
- Saves are versioned: when state shape changes, migrate old saves in `restoreWorld` (`sim/src/world.ts`)
  and `restoreGrand` (`sim/src/grand/world.ts`, fills missing config from defaults) and test against an old save.
- Keep files small and split by feature; add new panels as new modules, not into `main.ts` or `view.ts`.
- Art only original or licence-safe (list it in LICENSES.md). Names/content original (no copied game content).
- Player-facing changes go in PATCHNOTES.md (newest first, detailed; the What's new tab reads it).
  Creative mode stays out of public patch notes (see CREATIVE-MODE.md).

## Owner's PC and workflow
- Repo: github.com/fu5t/settlergame, branch `main`. Commit and push after each step.
- The owner runs the game on a Windows PC from `C:\Users\Kasutaja\Desktop\settlersgame` with `PLAY.bat`
  (`PLAY-ONLINE.bat` for friends over the internet). Deploy = copy changed files there with the device
  file tools; the owner restarts the server (Ctrl+C, then PLAY.bat). Test the PC's `saves/` against new code
  when config or save shape changes. Never let a session on the PC develop while cloud work runs.
- PROGRESS.md is the long handoff log; ROADMAP-2.md the forward plan.
