# Progress log

## Status

| Milestone | State |
| --- | --- |
| M0 Project setup | Done, awaiting owner review |
| M1 Headless simulation core | Not started |
| M2 Server, persistence, game speed | Not started |
| M3 Browser client | Not started |
| M4 Multiplayer | Not started |
| M5 Offline and delegation | Not started |
| M6 Art pass (optional) | Not started |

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

## Next

- M1: headless simulation core (map generation, villagers, pathfinding, resources, buildings, hunger, births, priorities, CLI harness).

## Known problems

- None yet.

## Open questions for the owner

- Game name (README and window title). Asked at M0 review.
- Server hosting for always-on play. To be asked once M2 works locally.
- Art direction (palette, tile size, mood). To be asked before M6.
