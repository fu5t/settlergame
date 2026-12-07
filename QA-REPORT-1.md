# QA report 1 (2026-12-07)

How it was tested:
- **Village, automated**: the "good" stand-in player for 240 days on 6 map seeds (`npx tsx packages/sim/harness/qa.ts 240 6`), logging when things first happen, the longest stretch with nothing new, deaths, and goods that pile up.
- **World map, automated**: 30 years of the grand campaign with only computer realms (`npx tsx packages/sim/harness/grand.ts 7 30`).
- **In the browser**: the launcher, hosting and joining (private and single-player games), the Town tab, neighbour villages, the world map, with screenshots at 1500x950.

## Fixed during this pass
| Problem found | Fix |
| --- | --- |
| 1 seed in 6 starved to death after its first winter, then could never recover (food 0, nobody farming, debt growing). | Neighbour villages can send food ("Ask for food"). After the fix, 0 of 6 seeds collapsed; deaths per year 0-5. |
| The new growth paths never started: the town hall needed 60 stone, which a young village never has. Hall at day 156. | Village hall now 70 wood, 40 stone, 20 coin. Hall at day ~52. |
| Gifts to neighbours cost 15 coin, too much early on. | 5 coin and 15 grain. |
| World-map monster lairs were all gone after ~20 years (wild land gets settled), so the war band had nothing to do. | At least 10 lairs always exist; new ones appear in rough countryside, also inside realms. |
| Map launcher: "Invite only" tick box misaligned. | Fixed. |
| Invite link said "localhost" (useless to friends). | Uses the PC's home-network address. |

## Still open (feeds the roadmap)
**Engagement**
1. **Nothing to spend on late**: after a year the village has 500-650 coin, 300-500 stone and 200-500 wood piled up and no use for them. Needs sinks: monuments, caravans, mercenaries, a bridge from village coin to your purse on the world map.
2. **Quiet stretches**: a median of 9-13 days at a time with nothing new (no unlock, event, raid or news). Needs goals and more mid-game events.
3. **No goals**: a new player gets a "How to play" box but no list of objectives. An objectives panel with small rewards would guide the first hour.
4. **The village and the world feel separate**: village coin never becomes world gold; world wars and events rarely touch the village.
5. **The good player only reaches the Town hall in 2 of 6 seeds in 240 days** (tools are the bottleneck). Fine for a long game, but the Keep is out of reach.

**World map**
6. No realm died in 30 years; borders barely move. Wars end in small payments.
7. Some battles report "0 men" on one side (remnant armies).
8. The same event card can show twice in the "Waiting for your answer" list.

**Looks and layout**
9. Villagers are 4 pixels wide: hard to see what anyone is doing.
10. Buildings are simple blocks with little to tell them apart; terrain is flat.
11. The top bar overflows at 1500 px wide (the 16x speed button is cut off).
12. Red is used for danger only (good), but the panels are dense text with few icons.

**Multiplayer**
13. Friends outside your home network can't join without a tunnel or online server.
14. No chat, no player-to-player trade or alliances between villages.
