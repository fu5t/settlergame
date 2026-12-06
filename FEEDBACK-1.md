# Feedback round 1: Workforce, tabs, soldiers, monsters

(Owner's playtest feedback, 2026-12-06, saved verbatim. Owner's note on top: "maybe i missed the raid as it wasn't visual; it's difficult to see the difference in the soldiers, workers and so on, so make them a bit separate from here on, e.g. soldiers have grey heads, so it's visually different; make dangers into actual dangers.")

Playtest feedback on the build after M5 to M7. Read together with PROJECT_BRIEF.md, ROADMAP.md and PROGRESS.md. This round replaces the job-slider system and restructures the UI. Where it conflicts with ROADMAP.md (M5 job sliders, M7 Guard slider) or ART_DIRECTION.md section 3 (single-sidebar layout), this file wins; record the change in PROGRESS.md.
Same rules as before: determinism in `sim`, balance numbers in the one config file, server authoritative, save-version migration, both builds working, tests pass, update PROGRESS.md, commit, rebuild single-player HTML, copy to the settlersgame folder. Do not ask design questions that have a default here; apply it and record it.
Work through the five parts in order, then stop with a plain-language summary and what to try.

## Part 1: Workforce system (replaces the push/pull sliders)

Problem: Dragging per-job sliders gives constant push/pull and no commitment. The owner wants assignments to feel like HoI4 factory allocation: fixed headcounts, locked in, with a cost to switching.

1. Headcounts, not percentages. The player assigns a number of people to each job. The UI shows the number plus the people available. Unassigned people sit in an idle pool (they eat and consume, produce nothing).
2. Groups. Jobs are organised into four top-level groups, each with its own total headcount:
   - Resources: farming, fishing, woodcutting, quarrying, mining, herb gathering.
   - Crafting: milling, baking, sawmill, smelting, smithing, healing.
   - Building: construction and repair.
   - Security: guards and later soldiers. The top layer of the People tab shows only these four group totals (adjustable by number). Under each group, an expandable "fine-tuning" section splits that group's people among its jobs.
3. Proficiency. Each worker has a proficiency per group (0 to 100). It rises slowly for every day they stay in the same group (config default: +1 per 3 days) and caps at 100. Proficiency gives a productivity bonus (default: up to +25% at 100). Newly assigned or newborn villagers start at 0.
4. Locking. An assignment is "locked" for 30 game days (config) after being set. While locked, nothing forces the assignment; the player may change it, but:
   - Switching groups early: the moved workers lose most of their old proficiency (default keep 25%) and work at reduced efficiency for a retraining period (default: 50% efficiency, climbing back to 100% over 15 days). The cost is bigger the earlier in the lock period they are moved.
   - After 30 days the lock expires and switching groups still has the retraining penalty but not the early-switch extra.
   - Fine-tuning within a group (e.g. farming to fishing) has a much smaller penalty (default: 25% efficiency loss, recovering in 5 days, proficiency kept) because the skills are related. All penalty numbers are config.
5. Visibility. Next to each group and job show: headcount, average proficiency, and the days left on the lock. Hovering a worker group explains the cost of changing it ("Moving 5 people out of Resources now: -50% output for 15 days"). Show a confirmation with the cost before an early switch, with a "don't ask again this session" tick.
6. New villagers. Births and arrivals go to the idle pool. Add an optional "auto-assign new villagers to: [group]" setting per group so the owner can stay hands-off.
7. Starvation and deaths remove workers from the end of the least-proficient group first, not randomly; log it.
8. Tall vs wide. Because proficiency is per worker and churn costs scale with headcount, larger operations should cost more to reshuffle. Do not add any extra rule for this; just make sure it emerges and note in PROGRESS.md how switching costs scale at 20, 50 and 100 villagers.
9. Migrate saves from the percentage system: convert current percentages to headcounts at load.

Acceptance checks:
- Tests: proficiency growth; locked-assignment penalties; fine-tuning penalty is smaller; early switch costs more than a late one; new villagers go to idle pool; auto-assign works; save migration from the percentage format.
- 120-day sim with three stand-in players: "stable" (never switches) outperforms "thrashing" (switches every 5 days) on output; "adaptive" (switches once at winter) loses less than thrashing. Record the three results in PROGRESS.md.
- Determinism and previous checks pass.

## Part 2: Tabs and progressive disclosure

Problem: The side panel is cluttered and shows things the player cannot use yet.

1. Tabs instead of one screen. A tab bar on the side panel (or the left edge): Build, People, Security, Economy (stock details, market, prices), Events and Log. Only one tab's content is visible at a time. Remember the last tab.
2. Hide what is locked. A building, job, or setting the player cannot currently use is not shown at all. It appears once its prerequisite exists (for example, Bakery appears only after a Mill exists; Smelter only after a Mine; Guards only after a Watchtower or a Barracks). When something newly unlocks, show a brief highlight on the tab and a log line ("New: Bakery now available").
3. One screen of information at a time. Top bar keeps at most 7 headline numbers; everything else lives in the Economy tab.
4. Build tab: categories as collapsible headings (Food, Materials, Industry, Civic, Defence), with only unlocked buildings listed. Each shows icon or name, cost, and unmet requirements in red.
5. Remove all dead UI (controls for features not yet usable) and any duplicated info across panels.
6. Keep keyboard shortcuts: space = pause, 1 to 3 = speed.

Acceptance checks:
- On a fresh game, only the starting set is visible; building a Mill makes Bakery appear; test unlock rules from data (unlock prerequisites live in config).
- Snapshot or DOM test: no locked items rendered.
- Tabs switch without losing state; both builds load.

## Part 3: Security tab and soldier control

Problem: Soldiers cannot be moved. Clicking "go deal with it" on a den gave no feedback.

1. Soldiers as crown agents. The owner controls soldiers directly, in contrast to ordinary villagers. Security group headcount creates soldiers; soldiers are organised into squads (default squad size 5, config). The Security tab lists squads with: size, health, morale or condition, current order, and location.
2. Orders (click-based, RTS-style):
   - Select a squad (click on the map or in the list); right-click ground to Move.
   - Attack a monster or den (right-click it, or a button when it is selected).
   - Guard / Patrol an area or building (squads respond to raids there automatically).
   - Return to post (default idle position near the Watchtower or hut). Squads visibly walk across the map to their target. Show a path line and a destination marker while moving.
3. Feedback is mandatory. Every order produces immediate visible feedback: the target highlights, a path appears, a log entry ("Squad 1 marching to the east den, about 4 days"), and a marker on the map. When the order completes or fails, a log entry and a result card say what happened (casualties, loot, den status).
4. Combat. Deterministic sim resolution as already built, but now shown: when a squad reaches a monster or den, display a short fight (units clash, health bars drop) rather than an instant result. Fights run in game time and respect game speed; do not block play.
5. Defence behaviour. Squads on Guard intercept raiders. Squads not on Guard return to post.
6. Soldiers cost: they leave the economy (their group headcount), eat, and need gear when M8 gear exists. Wounded soldiers recover over days; Healer speeds this.
7. Multiplayer. Any player in the realm can order squads; last order wins; show who ordered.

Acceptance checks:
- Tests: squad creation from Security headcount; move/attack/guard orders; pathfinding to target; squad arrival triggers combat; log lines emitted for each order and result; deterministic outcomes for a fixed seed.
- Manual check: clicking a den or monster with a squad selected always produces a visible marker and log entry.

## Part 4: Monsters and dens are visible and understandable

Problem: The owner could not find the den, nothing visibly attacked, and does not know whether it is dangerous.

1. Dens on the map. A den is always drawn once discovered, with a clear danger icon. Provide a "Locate" button on every log line and event that mentions a den: it centres the camera on it and flashes the marker.
2. Discovery. Dens start undiscovered until a villager passes within a few tiles or a squad scouts (add a Scout order to the Security tab: move a squad to reveal fog). Undiscovered dens still send raids; the first raid reveals the den that sent it.
3. Threat indicator. Selecting a den shows a plain-language panel: threat level (Low / Medium / High / Severe), what it has been doing, the monsters inside (type and count), estimated squad size needed, and expected reward. Show a threat meter that grows with days since cleared.
4. Visible raids. Monsters appear as sprites that walk in from the den toward their target. Show a warning: when a raid is about to launch, show a log line and a map marker a few game days ahead ("Wolves gathering near the east den, raid likely in ~3 days"). Default warning window 3 days. Raiders target exposed gatherers and outer buildings first.
5. Answer the owner's question in the UI: a den is dangerous only through raids. Add a short first-time hint explaining this.
6. "Go deal with it" fix. Any "deal with it" or similar button must now create a real squad order (Part 3) with visible feedback. If no squad is available, the button says why ("No free soldiers: assign people to Security") rather than doing nothing.
7. Rewards: killing monsters and clearing dens drops resources (hide, bone, essence), shown as floating text and in the log.

Acceptance checks:
- Tests: discovery rules; raid warning lead time; raids reveal their den; threat meter growth; "deal with it" with and without free soldiers.
- Visible-raid check: in a 60-day seed run, at least one raid occurs with a warning log line, visible monster movement events in the sim state, and a result log line.

## Part 5: Cleanup and guard rails

1. Audit the UI for any control that does nothing, or any action with no visible feedback, and fix or remove it. List what you fixed in PROGRESS.md.
2. Update the in-game help text and tooltips for the new workforce and Security systems.
3. Check performance: record the tick time at 200 villagers before and after this round; flag if more than twice as slow.
4. Update ROADMAP.md to mark M5 to M7 and this round as done, and note the changes to the job system so later milestones (M8 research, M9 diplomacy) use headcounts and groups, not sliders.

When finished: Stop. Give the owner a plain-language summary: what changed, what to try (a short list of five things to click), and every balance default you chose. Do not start M8 or A1.
