# Every sprite in the game

Everything is **drawn in code** (no image files in the repo). To rework one, edit the file named; to swap in real image files later, replace the draw function. Sizes are in pixels. Village tile = 16 px (`TILE` in `render.ts`). Live preview of many of these: `npm run docs:dev` (Sprites & icons section).

Paths are under `packages/client/src/`.

## 1. Village buildings (44x44 each, `sprites.ts`, function `draw()`, cached + auto-outlined)
Entry point `drawBuildingArt()`; shared helpers `gable, wall, timbers, win, door, flag, smoke, logs`. Colours change with era (`setBuildingEra`) and realm colour. Town hall (`hut`) has extra versions for hall level 2+ (`drawHall`).

| Name | Notes |
| --- | --- |
| hut (town hall, levels 1 and 2+) | thatch roof, flag; `drawHall` for higher levels |
| house | tiled roof, plaster |
| farm | field |
| chickenfarm, cowfarm, horsefarm | one shared drawing with variants |
| hunterlodge, woodcutter, fishinghut | |
| mine, quarry | |
| mill, bakery, sawmill | |
| smelter, smithy | |
| storehouse, granary, pantry | |
| market, tavern, healer, well | |
| watchtower, barracks, warpit | |
| school, shrine, monument, guildhall | |
| runeforge, moongrove | magic buildings |

(Also `drawBuildingSprite` in `render.ts` line ~233 places them, adds construction/damage states.)

## 2. Terrain and trees (`render.ts`)
| Name | Size | Where |
| --- | --- | --- |
| Terrain: grass, rock, water (painted per 2x2 block with noise) | 16x16 per tile | `paintTerrain()` line 58, pass 1 |
| Forest trees, 2-3 per forest tile, with shadow | ~16x16 per tile | `paintTerrain()` pass 2, line 144 |
| Autumn / winter tint of terrain | whole map | `tintTerrain()` line 182 |
| Roads (built and planned, joins neighbours) | 16x16 | `drawRoad()` line 742 |
| Sky daylight overlay, weather (rain/snow) | full screen | `village/sky.ts` `drawDaylight`, `drawWeather` |

## 3. People (`render.ts`)
| Name | Size | Where |
| --- | --- | --- |
| Villager (walk/idle, job tools, sick tint, tall/short/wide variants, realm colour, per-people skin/hair/beard) | ~8x12 | `drawVillager()` line 790; looks from `lookOf()` line 779 |
| Soldier (weapon/shield/armour shown, formation slot) | ~8x12 | `drawSoldier()` line 1138 |
| Merchant cart, trader cart | ~16x12 | `drawCart()` line 973 |
| Soldier figure in Armoury pop-up | 40x48 | `village/gearArt.ts` `soldierFigure()` line 152 |

Peoples (skin/hair/dress colours only, no separate art): Humans (Lowlanders, Highlanders ...), Dwarves, Elves, Orcs, Halflings in `sim/src/content/peoples.ts`.

## 4. Monsters, dens, neighbours (`render.ts`)
| Name | Size | Where |
| --- | --- | --- |
| Troll | ~9x10 | `drawMonster()` line 1243 |
| Drowner | ~7x8 | `drawMonster()` (second branch) |
| Wolf (default branch) | ~8x6 | `drawMonster()` (else branch) |
| Den / cave entrance (per den kind: trolls, drowners, wolves...) | ~16x16 | `drawDen()` line 1041 |
| Cleared den (grey ruin) | ~16x16 | `drawClearedDen()` line 1061 |
| Danger sign (red triangle "!") | ~10x9 | `drawDanger()` line 908 |
| Neighbour hamlet (3 cottages + flag) | ~24x20 | `drawHamlet()` line 1019 |

No separate art yet for: deer, rabbits, chickens, cows, horses, fish (they only exist as buildings and numbers). Boss/cave-tier monsters reuse the three above.

## 5. Effects and markers (`render.ts`, `battlefx.ts`)
Selection ring (`selectionRing` 956), health bar (967), selection corners (930), point-at marker (945), squad base/banner (`drawSquadBase` 1080), orders: attack/guard circle (`drawOrder` 1100), fight clash + bars (`drawFight` 1279), battle effects, facing-drag arrow, formation slots (`battlefx.ts` `drawBattleFx`, `drawFacingDrag`), raid/fire/loot incidents (render.ts ~481-660).

## 6. Gear icons (16x16, `village/gearArt.ts`, `drawGear()` line 54, cached by `gearIcon()`)
Weapons: club, spear, axe, sword, bow, crossbow. Armour: padded, mail, plate. Shields: buckler, kite. (Recoloured by team.)

## 7. HUD icons (12x12 text-grid, `pixelui/icons.ts`, `ICONS`; use `pxIcon(name)`)
people, food, wood, stone, coin, unrest, day, build, town, research, diplo, security, economy, events, log, crown, place, learn, world, army, menu, map (22 icons). Panel/button frames are CSS: `pixelui/pixel.css`.

## 8. World-map sprites (text grids, `grand/sprites.ts`, `GRIDS`; drawn with `sprite()` / `drawSprite()`, tinted by nation colour, scaled 2x)
| Name | Grid | Name | Grid |
| --- | --- | --- | --- |
| castle | 11x10 | rebels | 10x7 |
| skull | 9x9 | wagon | 11x7 |
| wolf | 9x8 | house | 7x7 |
| troll | 9x9 | soldier (age 1) | 7x11 |
| spider | 9x7 | musketeer (later age) | 7x11 |
| drake | 9x8 | rifleman (latest age) | 7x11 |
| crystal | 7x9 | swords (battle marker) | 9x9 |

`LAIR_SPRITE` maps lair kinds to these; `soldierSprite(age)` picks the soldier by era. World-map terrain/provinces are painted by `grand/map.ts` (map modes), armies by `grand/draw.ts`.

## 9. Other art-like things
Fonts: Pixelify Sans, Jacquard 12 (`pixelui/fonts`). Sounds are code-made (`sound.ts`). Launcher/hub art is CSS in `client/index.html` and `hub.ts`.

## Suggested rework order
Characters (new 32x64 base sheet) > buildings > terrain/trees > monsters/animals > gear icons > HUD icons > world-map grids.
