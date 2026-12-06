# Settlement prototype (slice 1)

Working title: Untitled.

A multiplayer, persistent, top-down 2D settlement game. This repository holds the
first playable slice: a hut, 20 villagers, a few buildings, and the ability for
friends to look after your realm while you are offline. See `PROJECT_BRIEF.md`
for the full spec and `PROGRESS.md` for where things stand.

## What you need

- **Node.js 20 or newer** (22 recommended). Download the "LTS" installer from
  https://nodejs.org and run it. That also installs `npm`.

To check it worked, open a terminal (Terminal on Mac, PowerShell on Windows) and run:

```
node -v
```

It should print a version starting with `v20` or higher.

## Install (one command)

In a terminal, inside this folder:

```
npm install
```

## Run all checks (one command)

```
npm test
```

This runs every automated test. To also run the type checker and the linter:

```
npm run check
```

## Run the simulation with no screen (headless)

```
npm run sim -- --days 30 --seed 42
```

Prints population and stockpiles for each game day. Extra options: `--realms 3`
(three realms), `--map` (draws the final map as text), `--no-bot` (nobody
builds anything), `--quiet` (only the last day). Running the same command twice
prints the same "World fingerprint", which shows the simulation is repeatable.

## Run the game

Not playable yet. From M2 the server starts with `npm start -w @game/server`,
and from M3 the browser client with `npm run dev -w @game/client`.

## How the code is laid out

| Folder | What it is |
| --- | --- |
| `packages/shared` | Types and the network message format shared by everything else. |
| `packages/sim` | The game rules. Pure logic: no network, no drawing, no clock. Deterministic. |
| `packages/server` | Runs the sim continuously, saves to disk, talks to browsers over WebSockets. |
| `packages/client` | The browser page: draws the map and sends the player's commands. |

All tunable balance numbers live in one file: `packages/sim/src/config.ts`.
