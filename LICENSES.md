# Art and asset licences

Every picture in the game must be either our own or from a pack whose licence
allows use in this game. List each one here before it goes in.

| What | Where in the code | Source | Licence |
|---|---|---|---|
| World map sprites (castle, beasts, crystal, soldier, swords, house) | packages/client/src/grand/sprites.ts | Drawn for this game as text grids | Our own |
| Map painting (terrain relief, borders, stripes) | packages/client/src/grand/map.ts | Generated in code | Our own |
| Village buildings: mine, quarry, woodcutter camp, Field, fishing hut (building site + levels 1-3), chicken farm (building site + levels 1-2), house (levels 1-3) and the Hut at hall level 1 | packages/client/src/art/buildings/*.png, drawn by packages/client/src/buildingArt.ts | Drawn by the game's owner for this game (converted from their 2048 px pictures by packages/client/scripts/building-art.py) | Our own |
| Village buildings drawn in the owner's style (all other types, building sites and levels; Hut at hall 2-4; house building site) | packages/client/src/art/buildings/gen/*.png | Drawn in code for this game by packages/client/scripts/building-gen.py | Our own |
| Village people: base, farmer (3 looks) and village leader (3 looks), women and men, 8 facings | packages/client/src/art/people/*.png, drawn by packages/client/src/peopleArt.ts | Drawn by the game's owner for this game (converted from their 4096 px sheets by packages/client/scripts/people-art.py) | Our own |
| Village pine trees (4 pictures) | packages/client/src/art/trees/*.png, drawn by packages/client/src/treeArt.ts | Drawn by the game's owner for this game (converted from their 2048 px pictures by packages/client/scripts/building-art.py) | Our own |
| Village view tiles and people | packages/client/src (canvas drawing) | Generated in code | Our own |
| HUD pixel icons (resources, tabs) and panel frames | packages/client/src/pixelui/icons.ts, pixel.css | Drawn for this game as text grids | Our own |
| Pixelify Sans font | packages/client/src/pixelui/fonts | The Pixelify Sans Project Authors, via Fontsource | SIL Open Font License 1.1 (OFL-PixelifySans.txt) |
| Jacquard 12 font | packages/client/src/pixelui/fonts | The Soft Type Project Authors, via Fontsource | SIL Open Font License 1.1 (OFL-Jacquard12.txt) |

Not yet added (needs the owner's go-ahead to download): the Tiny Swords pack
(Pixel Frog, free licence) named in ART_DIRECTION.md. When added, record its
licence text and the files used here.
