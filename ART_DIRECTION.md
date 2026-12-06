# ART AND UI DIRECTION (v2)

Companion to PROJECT_BRIEF.md, ROADMAP.md and FEEDBACK_ROUND_1.md. This file defines how the game should look and how its screens are laid out, and adds one milestone (**A1**) for Claude Code to build the art pipeline and UI shell.

**v2 changes from v1:** tile size and palette now come from the chosen asset pack instead of being fixed at 16px and 32 colours; the screen layout is rebuilt around tabs and the new workforce, squad and den systems from FEEDBACK_ROUND_1.md; A1 is scheduled after that round; the sprite list is extended.

The owner has no programming skills and minimal design skills. Decisions below are made for them; apply the defaults and record changes in PROGRESS.md.

---

## 1. Visual direction

**One-line brief:** a warm, slightly worn medieval-fantasy village seen from above, readable at a glance, with a quiet hint of magic on one side and copper-and-gears on the other.

### Technical style
- **Top-down 2D pixel art.**
- **Tile size is a single config value (`TILE_SIZE`)**, set from the chosen asset pack. At the start of A1, inspect the pack's files and set it. Every building footprint, sprite size and layout number in the game must derive from this value, not from hard-coded 16.
- **Integer zoom only.** Nearest-neighbour scaling, never smoothing. No sub-pixel camera positions when drawing sprites. Pick the default zoom so a tile is about 32 to 64 screen pixels wide at 1920x1080.
- **Palette:** extract the palette from the chosen pack and store it in `assets/palette.json`. New or custom sprites must stay within it (a small allowance of extra colours for UI and magic/tech accents). Style consistency matters more than a fixed colour count.
- **Light:** soft, from the top-left, matching the pack.
- **Seasons by code, not by art.** Do not draw four versions of everything. Spring/summer/autumn/winter are done with palette or hue remapping of terrain and tree sprites plus a light snow overlay. If the pack's colours make remapping look poor for a given sprite, flag it in `assets/MISSING.md` rather than redrawing.
- **Day/night** optional and later: a colour overlay only.

### Mood and colour roles
- Ground and nature: muted greens, earthy browns, grey stone.
- Buildings: timber, thatch, plaster, slate. Roof colour varies by building type so it is identifiable from a distance.
- **Magic accent:** teal / violet. **Tech accent:** amber / copper. Reserved for the M8 magic-tech slider; do not use them for ordinary UI decoration.
- Danger (monsters, raids, unrest, den markers): a single red, used only for danger.

### Readability rules (the owner's main complaint so far)
1. Every object must be identifiable by **silhouette** before colour.
2. **Never use colour alone.** Pair colour with an icon or shape.
3. **Status over the building**, not buried in a panel: a small icon shows working / idle / blocked.
4. Villagers carry what they are hauling (a small item sprite), so economy flow is visible.
5. Squads, monsters and dens must be instantly distinguishable from ordinary villagers: different silhouette, a coloured ring or banner for squads, a red danger icon for dens and monsters.
6. Anything the player can click needs a hover highlight and a selection ring.
7. At default zoom nothing important is smaller than 3 pixels wide.

---

## 2. Sprite inventory (through Feedback Round 1)

Checklist for sourcing art and for the asset manifest. Sizes are in tiles, never pixels.

### Terrain
- Grass (3 variants), trees (3 variants + bush), rock (2 variants + ore vein), water (animated 4 frames + shoreline autotile set), dirt path/road (autotile set), farmland (fallow, growing, ripe).

### Buildings (2x2 to 4x4 tiles)
Existing buildings plus: Fishing hut, Mill, Bakery, Sawmill, Mine, Smelter, Smithy, Storehouse, Granary, Market, Healer, Watchtower, Well, **Barracks** (Security group; unlocks squads). For each: finished sprite; generic construction site and generic damaged/burned sprite per size.

### Villagers
- One modular body; directions down, up, side (flip for the other side); walk 4 frames, idle 2 frames. **Clothing colour by group** (Resources, Crafting, Building, Security) via palette swap.
- Carry overlays: wood, stone, grain, fish, bread, ore, metal, tools, planks.
- State overlays: sick, striking, fleeing.

### Soldiers and squads (new)
- Soldier body in 4 directions: walk, idle, attack (3 frames), hurt, defeat. Same body for all soldiers at first.
- **Squad banner** and **selection ring** (a team-coloured ring under selected squads).
- Order markers: move destination flag, attack target crosshair, guard-area ring, patrol path nodes, dotted **path line** segment.
- Floating text style for damage and loot.

### Monsters and dens (new details)
- 3 monster types (forest beast, rock crawler, water lurker): walk 4, attack 3, death 3 frames.
- 3 den sprites in 2 states (active, cleared), plus a **danger marker** icon and an **undiscovered-den question marker**.
- **Raid warning marker** (an exclamation on the map edge nearest the den) and a **threat meter** UI piece (4-step bar).

### Icons (one consistent small icon size)
- Resources (16): food, grain, fish, flour, bread, wood, planks, stone, ore, metal, tools, coin, hide, bone, essence, herbs.
- Status markers (6): working, idle, blocked-input, blocked-output, on-fire, under-attack.
- Workforce (new, 8): lock, unlocked, proficiency star, retraining arrow, the four group icons (Resources, Crafting, Building, Security).
- Tab icons (new, 5): Build, People, Security, Economy, Events/Log.
- Stats (~14): unrest, health, population, season x4, speed (pause, 1x, 2x, 3x), idle-pool.
- Event categories (8): merchant, disease, weather, monster, religion, found-item, bandit, festival.
- "New: unlocked" sparkle for newly available buildings and jobs.

### UI pieces
- Panel frame (9-slice), tab (selected/unselected), button (normal/hover/pressed/disabled), +/- stepper buttons, slider track and handle (still used for tax, rations, work hours), scrollbar, tooltip frame, event card frame, progress bar, checkbox.

**Rough total: 300 individual pieces and animation frames.** Plan for that when pricing art.

---

## 3. Screen layout (UI shell)

Desktop browser first, 1280x720 minimum. The map is the hero. The side panel shows **one tab at a time**, and only unlocked things are listed (see FEEDBACK_ROUND_1.md, Part 2).

```
+---------------------------------------------------------------------------------+
| [Food 120 +3][Wood 80 -1][Stone 40][Coin 50][more v] | Day 34 Spring | Unrest 22 | [II][1x][2x][3x] |
+-------------------------------------------------------------+----+--------------+
|                                                             |TAB |  TAB CONTENT |
|                                                             |ICON|              |
|                                                             |Bld |  (one tab    |
|                         MAP                                 |Ppl |   at a time) |
|        squads, villagers, dens, raid warnings               |Sec |              |
|                                                             |Eco |              |
|                                                             |Log |              |
+-------------------------------------------------------------+----+--------------+
| SELECTED: Bakery  status: idle (no flour)  workers 2/3   [details v]           |
+---------------------------------------------------------------------------------+
```

### Tab contents
- **Build:** collapsible categories (Food, Materials, Industry, Civic, Defence); only unlocked buildings; icon, name, cost, unmet requirements in red.
- **People:**
  ```
  PEOPLE            Idle pool: 3
  Resources   [-] 12 [+]   avg prof 34   lock 18d   [v]
     Farming [-] 6 [+]   Fishing [-] 2 [+]   Wood [-] 3 [+] ...
  Crafting    [-]  4 [+]   avg prof 20   lock 30d   [v]
  Building    [-]  2 [+]   ...
  Security    [-]  3 [+]   ...
  Auto-assign new villagers to: [Resources v]
  Tax [slider]  Rations [slider]  Work hours [slider]
  ```
  Four group rows on top, expandable for per-job fine tuning. Hover on any change shows its retraining cost; early switches ask for confirmation.
- **Security:** list of squads (size, condition, order, location); selecting one highlights it on the map. Buttons: Scout, Guard, Return to post. Right-click the map for Move/Attack. Den panel when a den is selected (threat level, monsters, recommended squad size, expected reward).
- **Economy:** full stock list with net per day, market buy/sell with price trend, spoilage and storage.
- **Events and Log:** event cards (with safe-default countdown) at the top, scrolling log below. Every log line about a place has a **Locate** button that centres the camera and flashes a marker.

### Rules
- The top bar shows at most 7 headline numbers by default; other resources in a "more" dropdown. Each number has a tooltip with its net change and what drives it.
- **Events never block play.** They appear as a card in the Events tab with a notification badge on the tab.
- **Tooltips everywhere**, plus a dismissible first-use hint for each mechanic.
- **Font:** one clean pixel font at integer sizes only, with a licence that permits commercial use. Body text no smaller than 12px equivalent.
- **Accessibility basics:** keyboard shortcuts (space pause, 1/2/3 speeds, B/P/S/E/L to switch tabs), UI scale option (100/125/150 percent), colour never the only carrier of meaning.

---

## 4. Milestone A1: Art pipeline and UI shell

**When:** after FEEDBACK_ROUND_1.md is complete (so the tabs, workforce and squads exist and A1 skins and polishes them rather than rebuilding them). Do not mix it into other work.

### Goals
1. Replace flat-colour placeholders with real sprites through a swappable asset system.
2. Finish the UI shell to section 3 and apply the art.
3. Make it trivial to change or replace art later without touching game code.

### Tasks
1. **Inspect the chosen pack** in `assets/packs/<pack-name>/`. Determine its tile size, frame sizes and sheet layouts. Set `TILE_SIZE` and write what you found (including anything that does not fit the game, like unit sizes that differ from tile size) in `assets/PACK_NOTES.md`.
2. **Asset manifest** (`assets/manifest.json`): maps game IDs (e.g. `building.bakery.finished`, `villager.walk.down`, `icon.resource.flour`, `tile.grass.2`, `soldier.attack.side`, `den.forest.active`) to files, frame counts and frame timing. The client only references game IDs. Any ID with no art uses a visible placeholder (magenta checker) and logs a warning listing all missing IDs.
3. **Sprite atlas** loader with animation support.
4. **Renderer upgrades:** integer zoom with nearest-neighbour scaling, y-sorting, only draw visible tiles (chunked), autotiling for water and paths, palette-remap layer for seasons and group clothing colours, selection rings, path lines and order markers, floating text.
5. **Seasonal remap** driven by the sim's season; a debug key cycles seasons for testing.
6. **Apply art to the UI shell** (panel frames, tabs, buttons, icons, tooltips).
7. **Map the pack's art to IDs** from section 2. List uncovered IDs in `assets/MISSING.md` grouped by type, so it is clear what still needs sourcing (this is the shopping list for AI tools or commissions).
8. **Art checks** script: every manifest ID has a file; sprite sizes are multiples of the tile or pack frame size where required; palette adherence (warning level only). Add to `npm test` as a non-blocking check while art is incomplete.
9. **LICENSES.md**: every pack, author, licence terms, link, and which files came from it.
10. Rebuild the single-player HTML, keep multiplayer working, update PROGRESS.md.

### Acceptance checks
- Game runs with a mix of real and placeholder art; missing IDs are listed, not crashing.
- Replacing one sprite file changes it in game with no code change.
- Zoom levels are crisp with no blur or shimmer.
- Layout matches section 3 at 1280x720 and 1920x1080.
- Existing tests pass; single-player and multiplayer both load.

---

## 5. Where the art comes from

Three routes, mixed:

1. **Asset pack as the style anchor (start here, near-free).** One main pack gives a consistent style immediately. Mixing several packs by different artists tends to look inconsistent, so prefer one main pack and fill gaps in the same style.
2. **AI sprite tools for gaps.** Dedicated pixel-art tools can generate sprites and tilesets from a reference image to stay in style. The hard part is consistency across many assets, so always feed the same reference sprites and the project palette, then clean up with Claude Code (palette snap, size check). Check each tool's commercial licence.
3. **Commission a pixel artist for the final look.** Rates vary widely: a few dollars per tile or icon at the low end, around 5 to 8 USD per small character sprite, 20 to 35 USD per hour for freelancers. A full custom set at this size is likely in the low thousands of USD (my estimate from those rates). Do not spend this until the game is fun (after A1 at the earliest). Prefer commissioning the pack's own artist for extras where they offer it, so the style matches.

### Pack options (verify tile size and licence in the actual download)
- **Tiny Swords (Pixel Frog), recommended anchor.** A top-down kingdom-builder pack: structures, resource gathering, and combat, with a free pack of human units, buildings, terrain, resources and UI, plus a separate enemy pack. Commercial use and modification allowed, credit appreciated, and it forbids using the assets to train AI. The artist advertises custom commissions. Probably larger than 16px per tile, which is why tile size is now a config value. Does not cover every building we need (for example Mill, Bakery, Smithy): those become the gap list.
- **Humble Beginnings (YonoDavid).** Free/pay-what-you-want, 16x16, CC0 licence (most permissive). Contents are small: one character and one enemy, terrain (dirt, grass, water), a house and tent, furniture, trees and rocks. Good as a licence-safe fallback, thin for a village economy.
- **TinyRTS (Anders Gullmarsvik).** About 10 USD, a low-resolution tileset made for RTS and RPG games, commercial use allowed, no redistribution. Worth a look if Tiny Swords' larger tiles feel too big.

### Recommended path
- **Now:** download Tiny Swords (both packs), put them in `assets/packs/tiny-swords/`, run A1 after Feedback Round 1.
- **After A1:** use `assets/MISSING.md` to decide what to generate with AI tools and what to commission.
- **Before any public release:** review LICENSES.md line by line.

---

## 6. Rules for Claude Code on art work

- Never delete or overwrite an artist's source files; processed output goes in a separate folder.
- Keep LICENSES.md current whenever art is added.
- Do not invent sprites in a clashing style; if a needed sprite has no source, use the placeholder and list it in `assets/MISSING.md`.
- Never use copyrighted game art or characters.
- Do not feed any pack's art into AI training or fine-tuning (Tiny Swords forbids it; treat all packs as covered unless their licence says otherwise).
