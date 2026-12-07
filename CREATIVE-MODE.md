# Creative mode (private)

Your private testing tools. Regular players never see any of it: there is no
button, no menu entry and no mention in the in-game patch notes. The server
checks a secret key on every single request, so hiding the buttons is not the
only lock.

It works on the game server (PLAY.bat), not in the single-file version.

## Getting in

1. Start the server once. It makes your key and writes it to
   `saves/CREATIVE-KEY.txt`, together with a ready-made link like
   `http://localhost:8080/?admin=<your key>`.
2. Open that link once in your browser. The browser remembers the key and
   removes it from the address bar.
3. The launcher now has a purple **Creative** section, and every game has a
   **Creative** button at the top (or press **F9**).

On another device, use the PC's address instead of `localhost`
(e.g. `http://192.168.1.35:8080/?admin=<your key>`).

## Creative worlds

In the launcher's Creative section: **New creative world**. A creative world:
- is hidden from everyone without a key (not listed, cannot be found or joined);
- can run at up to **128x** speed;
- pauses while nobody is in it;
- can be deleted from the launcher.

The tools also work in normal games, but there they affect everyone playing,
and the panel warns you.

## The panel

- **Stats**: every number behind your village and where it comes from: food
  eaten (people x setting x season x rations x appetite), output per worker for
  every job (base x season x village x events x research/level/age x worker
  skill), coin in and out, defence (soldiers, buildings, walls, allies), each den's
  next raid, every cause of unrest, storage, sickness chance and its causes,
  hall, research, magic and age. Refreshes every 2 seconds.
- **Cheats**: speed (pause to 128x), skip 1/7/30/90 days, give or take goods,
  fill every store, add villagers or soldiers (with a skill level), set everyone's
  skill, heal, set unrest, set the town hall level, learn one or all studies,
  finish all construction, unlock everything, send a raid from any den (at any
  threat), set every den's threat, remove monsters, open any event card, set or
  remove story flags.
- **World map**: set gold, prestige and favour, rank up one step (the last step
  makes you ruler), set your realm's treasury, end its wars, change the age of the
  world, fire any world event, run the world map 1/5/10/25 years ahead. Plus your
  character's and realm's numbers, and every realm modifier with its sources.
- **Settings**: every number the game runs on (village and world map), in groups,
  with a search box. Each shows what it does (taken from the notes in the game's
  settings file), which parts of the game use it, and its normal value. Changes
  apply at once and are kept in that game's save; changed ones are purple, with
  a Reset button, and "Reset all" puts everything back.
- **Keys** (owner only): make a key for a friend (you get a link to send them,
  shown once) and take keys back. A taken-back key stops working at once,
  including inside creative worlds.

Every creative action is written to the server window and to the village log
(marked `[Creative]`), so you can see what was changed.

## Safety

- Keys are 24 random characters. Eight wrong keys from one address block it
  for 10 minutes.
- Without a key the creative pages answer exactly like pages that do not exist.
- Keys are stored in `saves/admin.json`. To get a new owner key: stop the server,
  delete `admin.json`, start the server again (friends' keys are lost too).

## For developers

- Server: `packages/server/src/server.ts` (keys, `/api/admin/*`, the `dev` message),
  `GameHost.dev()` in `packages/server/src/host.ts`.
- Game logic: `packages/sim/src/dev.ts` (village stats and cheats, `setConfigValue`),
  `packages/sim/src/grand/dev.ts` (world map).
- Panel: `packages/client/src/creative.ts`.
- Setting help: `packages/sim/src/configDocs.ts` is generated from the comments in
  the config files. After changing the config, run
  `npx tsx packages/sim/harness/configdocs.ts`.
