// Drawing the world on a canvas with placeholder pixel art.
import { drawMonsterArt } from './monsterArt';
import { type Building, type Den, type Hamlet, type Snapshot, type Squad, type Tile, type VillagerView } from '@game/shared';
import { drawBuildingArt, setBuildingEra } from './sprites';
import { drawBuildingPicture, hasBuildingArt } from './buildingArt';
import { drawFoeIntent } from './foeIntent';
import { drawOrderFx } from './orderFx';
import { drawBattleFx, drawFacingDrag, formationSlot, lungeOf } from './battlefx';
import { aimOf, relaxBodies, drawBlowFx, drawCorpses, endBodies, fallAngle, flashOf, lungeOf as brawlLunge, noteBody, phaseOf, readBlows, shoveOf } from './brawlfx';
import { diamond, diamondEdge, diamondOutline, footIso, groundRing, iso, isoVec, lifted, pixelLine, type Pt } from './iso';
import { drawIsoFog } from './isoFog';
import { drawWallPiece } from './wallArt';
import { laneRoute } from './laneRoute';
import { wallTiles } from '@game/sim';
import { terrainOrigin } from './terrain';
import { lookAhead, motionOf, walkPoseAt, wanderOf } from './peopleMotion';
import { type Act, fightActAt, idleActAt, restActAt, workActAt } from './peopleRoutines';
import { carryTool, drawActExtras, toolOf, walkActOf } from './peopleTools';
import { drawWindowGlow, isLit, nightDark } from './village/sky';
import { baseSheet, drawPerson, facingOf, PERSON_H, personFrames, personKindOf, sheetOf, villageLeaders } from './peopleArt';
import { banditOutfit, bodyOf, dressedOutfit, type LookDef, merchantOutfit, soldierOutfit, workerOutfit } from './peopleLooks';
export type { LookDef } from './peopleLooks';

export const TILE = 16;

/** The square a building covers (same rule as the game: x, y is the door, the bottom-middle tile). */
export function footprint(b: { x: number; y: number; size?: number }): { x0: number; y0: number; s: number } {
  const s = b.size ?? 1;
  return { x0: b.x - Math.floor((s - 1) / 2), y0: b.y - (s - 1), s };
}
/** Realm colours. No red: red is kept for danger only (monsters, dens, raids). */
export const REALM_COLORS = ['#4a8fe0', '#e0c04a', '#a55ae0', '#4ac48a', '#e0884a', '#4ad0d0', '#e04aa8', '#8ae04a'];
/** Colours for carried goods (filled in from the game config on join). */
export const RESOURCE_COLORS: Record<string, string> = {};
export { paintTerrain, terrainOrigin, tintTerrain } from './terrain';

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function drawBuildingSprite(ctx: CanvasRenderingContext2D, b: Building, ox: number, oy: number, color: string, hall = 1) {
  drawBuildingArt(ctx, b.type, ox, oy, color, hall);
}

export interface Camera {
  x: number; // world pixel at the left edge
  y: number;
  zoom: number;
}

export interface Ghost {
  x: number;
  y: number;
  ok: boolean;
  /** Footprint side in tiles. */
  size?: number;
  /** Extra tiles (a road being dragged out). */
  tiles?: { x: number; y: number; ok: boolean }[];
}

export interface DrawOptions {
  /** Drawn on the ground, under buildings and people (e.g. the map-edge border lines). */
  underThings?: (ctx: CanvasRenderingContext2D) => void;
  colorOf: (realmId: number) => string;
  /** Game ticks since the snapshot arrived (for smooth movement). */
  sinceTicks: number;
  villagerTicksPerTile: number;
  squadTicksPerTile: number;
  /** Visitors' carts: ticks per tile. */
  visitorTicksPerTile?: number;
  ticksPerDay: number;
  ghost: Ghost | null;
  myRealmId: number;
  selectedSquad: number | null;
  /** More squads picked with shift-click (they take orders together). */
  selectedGroup?: number[];
  /** Right-drag in progress: where the squads will stand and which way they will face. */
  facingDrag?: { from: { x: number; y: number }; to: { x: number; y: number }; spots: { x: number; y: number }[] } | null;
  selectedDen: number | null;
  /** A den's living camp: where each occupant is now (sim campSpot), for drawing. */
  camps?: (d: Den, tick: number) => { id: number; role: string; x: number; y: number; state: string; facing?: number }[];
  /** The den creature picked (den id * 10000 + its camp id), marked with a pixel arrow. */
  selectedBeast?: number | null;
  selectedHamlet: number | null;
  selectedBuilding: number | null;
  /** A selected person: an arrow over their head. */
  selectedVillager?: number | null;
  /** Spotlight: dim everything except this building (tile) and point out these people (its workers). */
  focus?: { x: number; y: number; w: number; h: number; people: number[] } | null;
  /** A "look here" marker after Locate, until this time (performance.now()). */
  flash: { x: number; y: number; until: number } | null;
  /** The picked raid danger: where it sits and what it goes for (highlighted with a dotted line). */
  danger?: { x: number; y: number; tx: number; ty: number } | null;
  /** Land you can stand on (walls are not drawn over water). */
  walkable?: (tx: number, ty: number) => boolean;
  /** Cost of crossing a tile for painted lanes: 1 grass, more for woods and rocks, Infinity for water. */
  laneCost?: (tx: number, ty: number) => number;
  /** Fog of war: is this map spot in your sight now? Missing = you see everything (creative mode, old callers). */
  sees?: (x: number, y: number) => boolean;
  /** How another village's building shows: seen exactly, known (faded, under the fog), or hidden. */
  shows?: (b: Building) => 'seen' | 'known' | 'hidden';
  /** The fog itself: one pixel per tile, dark where you cannot see (drawn stretched, so its edges are soft). */
  fog?: HTMLCanvasElement | null;
}

/** Where something walking along a path is between tiles right now. */
export function along(x: number, y: number, path: Tile[] | number[], moveTicks: number, sinceTicks: number, ticksPerTile: number): { x: number; y: number } {
  const flat: number[] = path.length && typeof path[0] === 'number' ? (path as number[]) : (path as Tile[]).flatMap((t) => [t.x, t.y]);
  if (flat.length === 0) return { x, y };
  let progress = Math.max(0, (moveTicks + sinceTicks) / ticksPerTile);
  let cx = x;
  let cy = y;
  for (let i = 0; i < flat.length; i += 2) {
    const nx = flat[i]!;
    const ny = flat[i + 1]!;
    if (progress >= 1) {
      cx = nx;
      cy = ny;
      progress -= 1;
      continue;
    }
    return { x: cx + (nx - cx) * progress, y: cy + (ny - cy) * progress };
  }
  return { x: cx, y: cy };
}

export function drawWorld(ctx: CanvasRenderingContext2D, terrainImage: HTMLCanvasElement, snap: Snapshot, cam: Camera, o: DrawOptions) {
  const { colorOf, sinceTicks: ticksSinceSnapshot, ghost, myRealmId } = o;
  const ticksPerTile = o.villagerTicksPerTile;
  const now = snap.tick + ticksSinceSnapshot;
  const { width, height } = ctx.canvas;
  const sees = o.sees ?? (() => true);
  const shows = o.shows ?? (() => 'seen' as const);
  ctx.imageSmoothingEnabled = false;
  // Beyond the edge of the map: dark earth haze in the HUD's colours, with a fixed pixel speckle.
  ctx.fillStyle = '#14120e';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#1b1812';
  const sx0 = Math.floor((cam.x * cam.zoom) / 8);
  const sy0 = Math.floor((cam.y * cam.zoom) / 8);
  for (let gy = 0; gy * 8 - ((cam.y * cam.zoom) % 8) < height + 8; gy++)
    for (let gx = 0; gx * 8 - ((cam.x * cam.zoom) % 8) < width + 8; gx++) {
      const h = Math.sin((gx + sx0) * 12.9898 + (gy + sy0) * 78.233) * 43758.5453;
      if (h - Math.floor(h) < 0.18) {
        const x = Math.round(gx * 8 - ((cam.x * cam.zoom) % 8));
        const y = Math.round(gy * 8 - ((cam.y * cam.zoom) % 8));
        ctx.fillRect(x, y, 4, 4);
      }
    }
  ctx.save();
  // Snap the camera to whole screen pixels so every art pixel is the same size.
  const zx = Math.round(cam.x * cam.zoom) / cam.zoom;
  const zy = Math.round(cam.y * cam.zoom) / cam.zoom;
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-zx, -zy);
  const origin = terrainOrigin(terrainImage);
  ctx.drawImage(terrainImage, origin.x, origin.y);

  // Territory hint: faint dotted ring around each hut.
  for (const b of snap.buildings) {
    if (b.type !== 'hut') continue;
    groundRing(ctx, b.x, b.y, 16, colorOf(b.realmId) + '55', 3);
  }

  o.underThings?.(ctx);

  // Things that stand up off the ground, drawn back to front (by how far down the screen they stand).
  const layer: { k: number; draw: () => void }[] = [];

  // Town works you can see: paved lanes from the hall to each building, and a ring of walls.
  for (const r of snap.realms) {
    const hut = snap.buildings.find((b) => b.realmId === r.id && b.type === 'hut');
    if (!hut) continue;
    const roads = r.works?.roads ?? 0;
    if (roads > 0) {
      const lane = roads >= 2 ? '#a8a294' : '#b89a6a';
      const edge = roads >= 2 ? '#7e786c' : '#8a7048';
      const spots: Pt[] = [];
      for (const b of snap.buildings) {
        if (b.realmId !== r.id || !b.built || b === hut || Math.hypot(b.x - hut.x, b.y - hut.y) > 14 || shows(b) === 'hidden') continue;
        // Round woods, rocks, water and other buildings, in half-tile steps so it reads as one strip.
        const route = laneOf(snap, o, hut, b);
        for (let i = 0; i < route.length; i++) {
          const t = route[i]!;
          spots.push(iso(t.x, t.y));
          const nx = route[i + 1];
          if (nx) spots.push(iso((t.x + nx.x) / 2, (t.y + nx.y) / 2));
        }
      }
      for (const p of spots) diamond(ctx, p.x, p.y, 10, edge);
      for (const p of spots) diamond(ctx, p.x, p.y, 8, lane);
    }
    const walls = r.works?.walls ?? 0;
    if (walls > 0) {
      // Solid wall tiles round the village (the sim blocks the same tiles); a gate gap in the middle of each side.
      const ring = wallTiles(snap.buildings, hut, r.id, walls);
      const ringSet = new Set(ring.map((t) => t.y * 10000 + t.x));
      for (let i = 0; i < ring.length; i++) {
        const tx = ring[i]!.x;
        const ty = ring[i]!.y;
        if (o.walkable && !o.walkable(tx, ty)) continue;
        const tower = walls >= 3 && i % 12 === 0;
        layer.push({ k: tx + ty, draw: () => drawWallPiece(ctx, tx, ty, walls, (dx, dy) => ringSet.has((ty + dy) * 10000 + tx + dx), tower) });
      }
    }
  }

  const halls = new Map(snap.realms.map((r) => [r.id, r.hall ?? 1]));
  const night = nightDark();
  // Roads first, flat on the ground, joined to their neighbours.
  const roadAt = new Set<number>();
  const roads = snap.buildings.filter((b) => b.type === 'road' && shows(b) !== 'hidden');
  for (const b of roads) roadAt.add(b.y * 10000 + b.x);
  for (const b of roads) {
    drawRoad(ctx, b.x, b.y, b.built, (dx, dy) => roadAt.has((b.y + dy) * 10000 + b.x + dx));
  }
  for (const b of snap.buildings) {
    if (b.type === 'road' || shows(b) === 'hidden') continue;
    const f = footprint(b);
    layer.push({ k: f.x0 + f.y0 + 2 * (f.s - 1), draw: () => drawBuilding(ctx, b, colorOf(b.realmId), halls.get(b.realmId), shows(b) === 'known' && b.realmId !== myRealmId) });
    if (b.built && night >= 0.3 && isLit(b.type)) layer.push({ k: f.x0 + f.y0 + 2 * (f.s - 1) + 0.01, draw: () => drawWindowGlow(b, night) });
  }

  // Monster dens your realm has found: a cave with a red danger sign (grey once cleared).
  const day = Math.floor(snap.tick / o.ticksPerDay);
  for (const d of snap.dens) {
    if (!d.discoveredBy.includes(myRealmId)) continue;
    layer.push({ k: d.x + d.y, draw: () => lifted(ctx, d.x, d.y, () => drawDen(ctx, d, day < d.quietUntil, d.id === o.selectedDen)) });
  }
  // Who lives at each camp: those at home show at a den you have found, those out and about only where you can see.
  if (o.camps) {
    for (const d of snap.dens) {
      if (d.cleared) continue;
      const known = d.discoveredBy.includes(myRealmId);
      for (const c of o.camps(d, now)) {
        if (c.state === 'away') continue;
        const seen = o.sees ? o.sees(Math.round(c.x), Math.round(c.y)) : true;
        if (c.state === 'out' ? !seen : !known && !seen) continue;
        const picked = o.selectedBeast === d.id * 10000 + c.id;
        layer.push({ k: c.x + c.y + 0.1, draw: () => lifted(ctx, c.x, c.y, () => {
          drawOccupant(ctx, d.kind, c, now);
          if (picked) drawPickArrow(ctx, c.x, c.y, now);
        }) });
      }
    }
  }

  // Neighbour villages around yours: a few small houses with a flag (grey free, gold trading, your colour once yours).
  const mine = snap.realms.find((r) => r.id === myRealmId);
  for (const h of mine?.hamlets ?? []) {
    const flag = h.status === 'yours' ? o.colorOf(myRealmId) : h.status === 'pact' ? '#e8c252' : '#9a9a9a';
    layer.push({ k: h.x + h.y, draw: () => lifted(ctx, h.x, h.y, () => drawHamlet(ctx, h, flag, h.id === o.selectedHamlet)) });
  }

  // Squads: where each one is right now, a ring in the realm's colour and a banner (on the ground, under people).
  const squadAt = new Map<number, { x: number; y: number }>();
  for (const realm of snap.realms) {
    for (const sq of realm.squads ?? []) {
      const at = sq.state === 'marching' ? along(sq.x, sq.y, sq.path, sq.moveTicks, ticksSinceSnapshot, o.squadTicksPerTile) : { x: sq.x, y: sq.y };
      squadAt.set(sq.id, at);
      const mine = realm.id === myRealmId;
      if (!mine && !sees(at.x, at.y)) continue;
      const picked = mine && (sq.id === o.selectedSquad || (o.selectedGroup ?? []).includes(sq.id));
      if (picked) drawOrder(ctx, sq, at);
      drawSquadBase(ctx, sq, at, colorOf(realm.id), picked);
    }
  }
  // Live fights: where each monster is now, and where each soldier stands in its squad's formation (lunging as it strikes).
  const nowTick = snap.tick + ticksSinceSnapshot;
  const foeAt = new Map<number, { x: number; y: number }>();
  readBlows(snap);
  NOW_TICK = nowTick;
  for (const b of snap.battles ?? []) {
    for (const f of b.foes) {
      // Where it walks, plus how far blows have shoved it.
      const w = along(f.x, f.y, f.path, f.moveTicks, ticksSinceSnapshot, 4);
      const sh = shoveOf(`f${f.id}`, f.fx);
      foeAt.set(f.id, { x: w.x + sh.x, y: w.y + sh.y });
    }
  }
  const slotOf = new Map<number, { x: number; y: number }>();
  SOLDIER_AT.clear();
  const posOf = (key: string) => (key[0] === 'f' ? foeAt.get(Number(key.slice(1))) : SOLDIER_AT.get(Number(key.slice(1))));
  POS_OF = posOf;
  {
    const bySquad = new Map<number, VillagerView[]>();
    for (const v of snap.villagers) if (v.squadId !== null && v.hp >= 0.3) (bySquad.get(v.squadId) ?? bySquad.set(v.squadId, []).get(v.squadId)!).push(v);
    const placed: { id: number; p: { x: number; y: number }; x: number; y: number; x0: number; y0: number; lu: { x: number; y: number }; m: number }[] = [];
    for (const realm of snap.realms) {
      for (const sq of realm.squads ?? []) {
        const members = (bySquad.get(sq.id) ?? []).sort((a, b) => a.id - b.id);
        const lunge = lungeOf(snap.battles, sq, foeAt, nowTick);
        const sqAt = squadAt.get(sq.id) ?? sq;
        if (sq.state === 'fighting') FIGHTING.add(sq.id);
        else FIGHTING.delete(sq.id);
        SQUAD_FACING.set(sq.id, sq.facing === undefined ? 0 : facingOf(Math.cos(sq.facing), Math.sin(sq.facing)));
        members.forEach((v, i) => {
          const p = formationSlot(sq.formation, sq.facing, i, members.length);
          const key = `v${v.id}`;
          // Blow by blow: each soldier on his own, shoved by blows, lunging in as his blow lands.
          const sh = v.fx ? shoveOf(key, v.fx) : { x: 0, y: 0 };
          const at = { x: sqAt.x + (p.x - 5) / TILE + sh.x, y: sqAt.y + (p.y - 2) / TILE + sh.y };
          const lu = v.fx ? brawlLunge(key, v.fx, nowTick, at, posOf) : { x: lunge.x / TILE, y: lunge.y / TILE };
          placed.push({ id: v.id, p, x: at.x, y: at.y, x0: at.x - sh.x, y0: at.y - sh.y, lu, m: 1 });
        });
      }
    }
    // Bodies take up room: nobody is drawn on top of anyone else (squads sharing a spot, monsters on one tile).
    const foeBodies = [...foeAt.entries()].map(([id, at]) => ({ id, x: at.x, y: at.y, m: 2 }));
    relaxBodies([...placed, ...foeBodies], 0.62);
    for (const e of placed) {
      SOLDIER_AT.set(e.id, { x: e.x + e.lu.x, y: e.y + e.lu.y });
      slotOf.set(e.id, { x: e.p.x + (e.x - e.x0 + e.lu.x) * TILE, y: e.p.y + (e.y - e.y0 + e.lu.y) * TILE });
    }
    for (const f of foeBodies) foeAt.set(f.id, { x: f.x, y: f.y });
  }

  // Villagers, smoothly walking along their next few tiles. Soldiers stand with their squad.
  const leaders = villageLeaders(snap.villagers);
  for (const v of snap.villagers) {
    if (v.realmId !== myRealmId && !sees(v.x, v.y)) continue;
    const sq = v.squadId !== null ? squadAt.get(v.squadId) : undefined;
    const at = v.role === 'guard' ? (sq && v.hp >= 0.3 ? sq : { x: v.x, y: v.y }) : along(v.x, v.y, v.path, v.mt, ticksSinceSnapshot, v.tpt ?? ticksPerTile);
    const color = colorOf(v.realmId);
    const sqHere = sq && v.hp >= 0.3 ? sq : undefined;
    layer.push({ k: at.x + at.y + 0.2, draw: () => lifted(ctx, at.x, at.y, () => {
      const foot = drawVillager(ctx, v, color, ticksSinceSnapshot, v.tpt ?? ticksPerTile, v.realmId === myRealmId, leaders.has(v.id), sqHere, slotOf.get(v.id));
      // A soldier in a fight: remembered, so he falls over if he is cut down.
      if (foot && v.fx && sqHere) {
        const still = { ...v, hp: 1, rank: 0, fx: undefined };
        const slot = slotOf.get(v.id);
        const me = SOLDIER_AT.get(v.id) ?? at;
        noteBody(`v${v.id}`, { tile: at, foot, away: fallAngle(`v${v.id}`, me, posOf), draw: (c) => drawVillager(c, still, color, 0, 1, false, false, sqHere, slot) });
      }
    }) });
  }

  // Visitors: a merchant with his mule cart, a trader's wagon at the market.
  for (const vis of snap.visitors ?? []) {
    const at = along(vis.x, vis.y, vis.path, vis.moveTicks, ticksSinceSnapshot, o.visitorTicksPerTile ?? 14);
    if (!sees(at.x, at.y)) continue;
    const next = vis.path[0];
    layer.push({ k: at.x + at.y + 0.2, draw: () => lifted(ctx, at.x, at.y, () => drawCart(ctx, at, vis.kind, next ? next.x < vis.x : vis.leaving, now, vis.realmId === myRealmId && !vis.leaving && vis.path.length === 0)) });
  }

  layer.sort((a, b) => a.k - b.k);
  drawCorpses(ctx, performance.now());
  for (const l of layer) l.draw();

  // Fog of war: land you cannot see now is darker. Buildings you only know of sit under it;
  // people, squads and carts out there are not drawn at all (only raiders coming for you).
  if (o.fog) drawIsoFog(ctx, o.fog);

  // Raids, fires and storms of the last day: pulsing rings. Raid warnings: a red "!" marker.
  const pulse = (performance.now() / 600) % 1;
  for (const inc of snap.incidents) {
    if (inc.realmId !== myRealmId) continue;
    const c = iso(inc.x, inc.y);
    if (inc.kind === 'warning') {
      // Blinks instead of swelling: one pixel size everywhere.
      if (pulse < 0.75) drawDanger(ctx, c.x, c.y - 14);
      ctx.globalAlpha = 0.6 * (1 - pulse);
      groundRing(ctx, inc.x, inc.y, (8 + pulse * 10) / TILE, DANGER);
      ctx.globalAlpha = 1;
      continue;
    }
    if (inc.kind === 'loot' || inc.kind === 'order') continue; // drawn later, on top
    const color = inc.kind === 'raid' ? DANGER : inc.kind === 'fire' ? '#ff9a30' : '#6ab0e8';
    ctx.globalAlpha = 1 - pulse;
    groundRing(ctx, inc.x, inc.y, (6 + pulse * 18) / TILE, color);
    ctx.globalAlpha = 1;
  }

  // A raid on the march keeps a red sign over its leader (clickable, see village/dangers.ts).
  for (const b of snap.battles ?? []) {
    const lead = b.kind === 'raid' && b.realmId === myRealmId ? b.foes[0] : undefined;
    if (lead) drawDanger(ctx, iso(lead.x, lead.y).x, iso(lead.x, lead.y).y - 22);
  }
  // The picked danger: its sign stays lit, a dotted line runs to what it goes for, and the target is ringed.
  if (o.danger) {
    const a = iso(o.danger.x, o.danger.y);
    const b = iso(o.danger.tx, o.danger.ty);
    const n = Math.max(2, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 6));
    for (let i = 1; i < n; i++) if (i % 2 === 0) px(ctx, Math.round(a.x + ((b.x - a.x) * i) / n), Math.round(a.y + ((b.y - a.y) * i) / n), 2, 2, DANGER);
    groundRing(ctx, o.danger.tx, o.danger.ty, 1.4, DANGER);
    groundRing(ctx, o.danger.x, o.danger.y, 1.0, '#ffffff');
    drawDanger(ctx, a.x, a.y - 14);
  }

  // Status dots on your own buildings.
  // Only problems are marked (working buildings show their workers instead).
  const STATUS_COLORS: Record<string, string> = { idle: '#e0b450', waiting: '#e0b450', noInput: '#e06a5a', outputFull: '#e06a5a', noForest: '#e06a5a' };
  for (const b of snap.buildings) {
    const c = b.realmId === myRealmId && b.type !== 'road' ? STATUS_COLORS[b.status] : undefined;
    if (!c) continue;
    const f = footprint(b);
    const p = footIso(f.x0, f.y0, f.s);
    px(ctx, Math.round(p.x) + 6, Math.round(p.y) - 16, 4, 4, '#000000');
    px(ctx, Math.round(p.x) + 6, Math.round(p.y) - 16, 3, 3, c);
  }

  // Wars between villages: enemy squads get a red marker, and squads close to an enemy show their health.
  const me = snap.realms.find((r) => r.id === myRealmId);
  const foes = new Set((me?.wars ?? []).map((w) => w.with));
  if (snap.realms.some((r) => r.wars?.length)) {
    const all = snap.realms.flatMap((r) => (r.squads ?? []).map((sq) => ({ r, sq, at: squadAt.get(sq.id) ?? sq })));
    for (const a of all) {
      if (a.r.id !== myRealmId && !sees(a.at.x, a.at.y)) continue;
      const p = iso(a.at.x, a.at.y);
      if (foes.has(a.r.id)) {
        px(ctx, Math.round(p.x) - 2, Math.round(p.y) - 24, 4, 4, DANGER);
        px(ctx, Math.round(p.x) - 1, Math.round(p.y) - 23, 2, 2, '#fff');
      }
      const near = all.some((b) => b.r.wars?.some((w) => w.with === a.r.id) && Math.hypot(b.at.x - a.at.x, b.at.y - a.at.y) <= 6);
      if (!near) continue;
      const hp = snap.villagers.filter((v) => v.squadId === a.sq.id);
      const avg = hp.length ? hp.reduce((s2, v) => s2 + Math.max(0, v.hp), 0) / hp.length : 0;
      healthBar(ctx, Math.round(p.x) - 10, Math.round(p.y) - 20, 20, avg, a.r.id === myRealmId ? '#7cc46a' : DANGER);
    }
  }

  // Live den fights: each defender with a health bar; your squads in reach get a health bar too.
  for (const b of snap.battles ?? []) {
    for (const f of b.foes) {
      const at0 = foeAt.get(f.id)!;
      // Lunge at the squad it just struck.
      const hit = [...(b.hits ?? [])].reverse().find((h) => h.by === 'foe' && h.from === f.id && nowTick - h.tick <= 4 && nowTick >= h.tick);
      const k = hit && !f.fx ? 0.15 * (1 - (nowTick - hit.tick) / 4) : 0;
      const lu = f.fx ? brawlLunge(`f${f.id}`, f.fx, nowTick, at0, posOf) : { x: 0, y: 0 };
      const at = { x: at0.x + Math.cos(f.facing ?? 0) * k + lu.x, y: at0.y + Math.sin(f.facing ?? 0) * k + lu.y };
      const flash = flashOf(`f${f.id}`, nowTick);
      if (!f.fleeing) {
        const fr = { id: f.id, kind: f.kind };
        noteBody(`f${f.id}`, { tile: at, foot: { x: at.x * TILE + 8, y: at.y * TILE + 12 }, away: fallAngle(`f${f.id}`, at0, posOf), draw: (c) => drawMonster(c, fr, at, 0) });
      }
      const left = Math.cos(f.facing ?? 0) - Math.sin(f.facing ?? 0) < -0.1;
      lifted(ctx, at.x, at.y, () => {
        if (f.fleeing) ctx.globalAlpha = 0.6;
        if (left) {
          // Face left: mirror the sprite around its tile's middle.
          ctx.translate((at.x * TILE + 8) * 2, 0);
          ctx.scale(-1, 1);
        }
        // The cave's boss is told apart by its wide gold health bar, not by stretching its pixels.
        if (flash) ctx.filter = 'brightness(2.6)';
        drawMonster(ctx, f, at, now);
        ctx.filter = 'none';
      });
      const p = iso(at.x, at.y);
      if (f.boss) healthBar(ctx, Math.round(p.x) - 12, Math.round(p.y) - 24, 24, f.hp / f.maxHp, '#e0a020');
      else healthBar(ctx, Math.round(p.x) - 6, Math.round(p.y) - 16, 12, f.hp / f.maxHp, DANGER);
    }
    if (b.realmId !== myRealmId) continue;
    const realm = snap.realms.find((r) => r.id === b.realmId);
    for (const sq of realm?.squads ?? []) {
      if (Math.hypot(sq.x - b.x, sq.y - b.y) > 9) continue;
      const hp = snap.villagers.filter((v) => v.squadId === sq.id);
      const avg = hp.length ? hp.reduce((a, v) => a + Math.max(0, v.hp), 0) / hp.length : 0;
      const at = squadAt.get(sq.id) ?? sq;
      const p = iso(at.x, at.y);
      healthBar(ctx, Math.round(p.x) - 10, Math.round(p.y) - 20, 20, avg, '#7cc46a');
    }
  }

  drawBattleFx(ctx, snap, squadAt, foeAt, nowTick, myRealmId, new Set([...(o.selectedSquad !== null ? [o.selectedSquad] : []), ...(o.selectedGroup ?? [])]));
  drawBlowFx(ctx, nowTick, posOf);
  {
    // Fighters gone from the game since last frame fall over where they stood.
    const ids = new Set<string>();
    for (const v of snap.villagers) ids.add(`v${v.id}`);
    for (const b of snap.battles ?? []) for (const f of b.foes) ids.add(`f${f.id}`);
    endBodies((key) => ids.has(key), performance.now());
  }
  drawFoeIntent(ctx, snap, squadAt, foeAt, nowTick, myRealmId);
  drawOrderFx(ctx, snap, squadAt, foeAt, myRealmId, new Set([...(o.selectedSquad !== null ? [o.selectedSquad] : []), ...(o.selectedGroup ?? [])]), nowTick, sees);
  if (o.facingDrag) drawFacingDrag(ctx, o.facingDrag.from, o.facingDrag.to, o.facingDrag.spots);

  // Loot floating up, order markers flashing.
  for (const inc of snap.incidents) {
    if (inc.realmId !== myRealmId) continue;
    const age = now - inc.tick;
    const c = iso(inc.x, inc.y);
    if (inc.kind === 'loot' && inc.text && age < 240) {
      ctx.globalAlpha = Math.max(0, 1 - age / 240);
      ctx.font = '6px ui-monospace, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000';
      ctx.fillText(inc.text, c.x + 0.5, c.y - 16 - age / 12 + 0.5);
      ctx.fillStyle = '#f0d060';
      ctx.fillText(inc.text, c.x, c.y - 16 - age / 12);
      ctx.globalAlpha = 1;
    }
    if (inc.kind === 'order' && age < 90) {
      ctx.globalAlpha = 1 - age / 90;
      groundRing(ctx, inc.x, inc.y, (3 + age / 10) / TILE, '#f0e8c0');
      ctx.globalAlpha = 1;
    }
  }

  if (o.flash && performance.now() < o.flash.until) {
    const t = (o.flash.until - performance.now()) / 1500;
    ctx.globalAlpha = Math.min(1, t);
    groundRing(ctx, o.flash.x, o.flash.y, (6 + (1 - (t % 0.5) * 2) * 10) / TILE, '#f0e8c0');
    ctx.globalAlpha = 1;
  }

  // Spotlight on a selected building: the rest of the village dims, its workers are pointed out.
  if (o.focus) {
    const f = o.focus;
    const c = iso(f.x + (f.w - 1) / 2, f.y + (f.h - 1) / 2);
    const hw = 8 * (f.w + f.h);
    const hx = Math.round(c.x) - hw - 3;
    const hy = Math.round(c.y) - hw / 2 - 22;
    const ww = hw * 2 + 6;
    const hh = hw + 26;
    ctx.fillStyle = 'rgba(6, 8, 12, 0.55)';
    ctx.beginPath();
    ctx.rect(zx - 50, zy - 50, width / cam.zoom + 100, height / cam.zoom + 100);
    ctx.rect(hx, hy, ww, hh);
    ctx.fill('evenodd');
    corners(ctx, hx, hy, ww, hh, '#f6e7a8');
    for (const v of snap.villagers) if (f.people.includes(v.id)) pointAt(ctx, along(v.x, v.y, v.path, v.mt, ticksSinceSnapshot, v.tpt ?? ticksPerTile), '#f6e7a8', now, false);
  }
  if (o.selectedVillager != null) {
    const v = snap.villagers.find((x) => x.id === o.selectedVillager);
    if (v) {
      const at = along(v.x, v.y, v.path, v.mt, ticksSinceSnapshot, v.tpt ?? ticksPerTile);
      const p = iso(at.x, at.y);
      // Everything else dims; the chosen person sits in a crisp square window (no circle), framed by pixel corners.
      const hx = Math.round(p.x) - 16;
      const hy = Math.round(p.y) - 24;
      ctx.fillStyle = 'rgba(6, 8, 12, 0.55)';
      ctx.beginPath();
      ctx.rect(zx - 50, zy - 50, width / cam.zoom + 100, height / cam.zoom + 100);
      ctx.rect(hx, hy, 32, 32);
      ctx.fill('evenodd');
      corners(ctx, hx, hy, 32, 32, '#f6e7a8');
      pointAt(ctx, at, '#ffffff', now, true);
    }
  }

  if (ghost) {
    const f = footprint({ x: ghost.x, y: ghost.y, size: ghost.size ?? 1 });
    const all = ghost.tiles?.length ? ghost.tiles.map((t) => ({ x0: t.x, y0: t.y, s: 1, ok: t.ok })) : [{ ...f, ok: ghost.ok }];
    for (const g of all) {
      const c = footIso(g.x0, g.y0, g.s);
      diamond(ctx, c.x, c.y, 16 * g.s, g.ok ? '#7cc46a55' : '#e06a5a55');
      diamondEdge(ctx, c.x, c.y, 16 * g.s, g.ok ? '#7cc46a' : '#e06a5a');
    }
  }
  ctx.restore();

  // Realm names above huts (drawn unscaled so text stays crisp).
  ctx.font = "11px 'Pixelify Sans', ui-monospace, Menlo, Consolas, monospace";
  ctx.textAlign = 'center';
  for (const realm of snap.realms) {
    const hut = snap.buildings.find((b) => b.id === realm.hutId);
    if (!hut) continue;
    const hf = footprint(hut);
    const p = footIso(hf.x0, hf.y0, hf.s);
    const sx = Math.round((p.x - zx) * cam.zoom);
    const sy = Math.round((p.y - 8 * hf.s - 20 - zy) * cam.zoom);
    ctx.fillStyle = '#000000aa';
    const w = ctx.measureText(realm.name).width + 8;
    ctx.fillRect(sx - w / 2, sy - 12, w, 15);
    ctx.fillStyle = colorOf(realm.id);
    ctx.fillText(realm.name, sx, sy);
  }
}

/**
 * A building: a packed-earth plot the size of its footprint, with the building standing on it.
 * Every type has a picture per stage (buildingArt.ts): the owner's own art or one drawn in its style; the small
 * stand-in sprite only shows while a picture is loading or for a type with no picture.
 */
function drawBuilding(ctx: CanvasRenderingContext2D, b: Building, color: string, hall: number | undefined, knownOnly: boolean): void {
  const f = footprint(b);
  const s = f.s;
  const c = footIso(f.x0, f.y0, s);
  const cx = Math.round(c.x);
  const cy = Math.round(c.y);
  // The sprite is 16 px; its foot (8, 15) stands a little in front of the plot's middle.
  const ox = cx - 8;
  const oy = cy - 12;
  // The owner's picture for this stage (0 = going up, else the level), or the stand-in while there is none.
  const stage = b.built ? (b.level ?? 1) : 0;
  const art = (alpha: number) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    if (!drawBuildingPicture(ctx, b.type, stage, cx, cy, color, hall)) drawBuildingSprite(ctx, b, ox, oy, color, hall);
    ctx.restore();
  };
  const picture = hasBuildingArt(b.type);
  if (knownOnly) {
    // Known by report only: a faded outline of it, no detail of how it is doing.
    art(b.built ? 0.75 : 0.35);
    return;
  }
  if (b.built) {
    if (s > 1) {
      diamond(ctx, cx, cy, 16 * s - 2, '#6e5c3e');
      diamond(ctx, cx, cy, 16 * s - 4, '#8a7650');
    }
    if (!picture) {
      // A soft shadow to the lower right gives buildings some depth.
      ctx.fillStyle = 'rgba(10,16,6,0.28)';
      ctx.fillRect(ox + 3, oy + 13, 14, 4);
    }
    art(1);
    // Upgraded workplaces: one gold pip per level above 1 (the owner's pictures show the level themselves).
    for (let l = 1; !picture && l < (b.level ?? 1); l++) {
      px(ctx, ox + 1 + (l - 1) * 4, oy + 17, 3, 3, '#1a1406');
      px(ctx, ox + 1 + (l - 1) * 4, oy + 17, 2, 2, '#f0c850');
    }
  } else {
    diamond(ctx, cx, cy, 16 * s, 'rgba(110,92,62,0.45)');
    diamondEdge(ctx, cx, cy, 16 * s, color, 2);
    // The owner's "going up" picture is a building site already, so it shows solid; stand-ins show faded.
    art(picture ? 1 : 0.45);
    const p = b.workNeeded > 0 ? b.workDone / b.workNeeded : 0;
    const w = 16;
    const barY = picture ? cy + 4 * s + 2 : oy + 17;
    px(ctx, cx - 8, barY, w, 2, '#000000aa');
    px(ctx, cx - 8, barY, Math.round(w * p), 2, '#7cc46a');
    if (b.damaged) {
      // Scorch marks and a red cross: needs repair.
      px(ctx, ox + 3, oy + 4, 3, 2, '#1a1a1a');
      px(ctx, ox + 9, oy + 7, 4, 2, '#1a1a1a');
      for (let i = 0; i < 5; i++) {
        px(ctx, ox + 1 + i, oy + 1 + i, 1, 1, '#e06a5a');
        px(ctx, ox + 5 - i, oy + 1 + i, 1, 1, '#e06a5a');
      }
    }
  }
}

/** A dirt road tile (paler while still being laid): a ground diamond with a kerb where no road joins it. */
function drawRoad(ctx: CanvasRenderingContext2D, x: number, y: number, built: boolean, has: (dx: number, dy: number) => boolean): void {
  const c = iso(x, y);
  const edge = built ? '#7a5e3a' : '#7a5e3a88';
  const fill = built ? '#b89868' : '#b8986888';
  const dots = built ? '#a08050' : '#a0805088';
  diamond(ctx, c.x, c.y, 16, fill);
  ctx.fillStyle = edge;
  // Upper rows: left edge faces x-1, right edge faces y-1. Lower rows: left faces y+1, right faces x+1.
  const nw = has(-1, 0);
  const ne = has(0, -1);
  const sw = has(0, 1);
  const se = has(1, 0);
  for (let k = -8; k < 8; k++) {
    const w = 16 - Math.abs(2 * k + 1);
    const top = k < 0;
    if (!(top ? nw : sw)) ctx.fillRect(c.x - w, c.y + k, 2, 1);
    if (!(top ? ne : se)) ctx.fillRect(c.x + w - 2, c.y + k, 2, 1);
  }
  ctx.fillStyle = dots;
  ctx.fillRect(c.x - 5, c.y - 2, 1, 1);
  ctx.fillRect(c.x + 4, c.y + 1, 1, 1);
  ctx.fillRect(c.x - 1, c.y + 3, 1, 1);
}

/** How each people looks (set from the game config on joining). */
let LOOKS: Record<string, LookDef> = {};
let ERA = 0;
/** The age of the world, for how soldiers look. */
export function setEra(age: number | undefined): void {
  ERA = age ?? 0;
  setBuildingEra(age);
}
export function setPeopleLooks(looks: Record<string, LookDef>): void {
  LOOKS = looks;
}
/** Skin, hair and features for one villager. */
export function lookOf(v: { people: string; looks: number }): { skin: string; hair: string; beard: boolean; def: LookDef | undefined } {
  const def = LOOKS[v.people];
  if (!def) return { skin: '#f0c8a0', hair: '#5a3a1e', beard: false, def };
  return {
    skin: def.skin[v.looks % def.skin.length]!,
    hair: def.hair[Math.floor(v.looks / 7) % def.hair.length]!,
    beard: (v.looks % 100) / 100 < def.beard,
    def,
  };
}

function drawVillager(ctx: CanvasRenderingContext2D, v: VillagerView, color: string, sinceTicks: number, ticksPerTile: number, mine: boolean, leader: boolean, squadAt?: { x: number; y: number }, slot?: { x: number; y: number }): { x: number; y: number } | undefined {
  if (v.role === 'guard') return drawSoldier(ctx, v, color, squadAt, squadAt ? slot : undefined);
  // Where along the path are we now, and which way are we facing?
  let fx = v.x;
  let fy = v.y;
  let facing = [0, 1, 7][v.id % 3]!;
  if (v.path.length > 0) {
    let progress = (v.mt + sinceTicks) / ticksPerTile;
    let cx = v.x;
    let cy = v.y;
    for (let i = 0; i < v.path.length; i += 2) {
      const nx = v.path[i]!;
      const ny = v.path[i + 1]!;
      if (progress >= 1) {
        cx = nx;
        cy = ny;
        progress -= 1;
        continue;
      }
      cx = cx + (nx - cx) * progress;
      cy = cy + (ny - cy) * progress;
      break;
    }
    fx = cx;
    fy = cy;
  }
  // Spread people standing on the same tile a little.
  const jx = ((v.id * 7) % 7) - 3;
  const jy = ((v.id * 5) % 5) - 2;
  const look = lookOf(v);
  const tall = look.def && look.def.height >= 1.1 ? 1 : 0;
  const short = look.def && look.def.height <= 0.8 ? 2 : 0;
  const wide = look.def && look.def.build >= 1.25 ? 1 : 0;
  const x = Math.round(fx * TILE + 5 + (v.path.length ? 0 : jx));
  const y = Math.round(fy * TILE + 2 + (v.path.length ? 0 : jy)) + short - tall;
  // Resting people used to be drawn see-through, which turned the owner's art into grey ghosts over buildings;
  // now only the old stand-in figure fades (the art is always solid).
  const resting = v.state === 'resting';
  const walking = v.path.length > 0;
  const step = walking ? Math.floor((v.mt + sinceTicks) * 2) % 2 : 0; // stand-in figure only
  const legs = 3 - (short ? 1 : 0);
  const body = v.sick ? '#7aa860' : color;
  const dark = 'rgba(14,12,10,0.85)';
  // The owner's art when loaded: feet where the stand-in's feet are, a strip in the realm's colour under them.
  const footX = x + 3;
  const footY = y - short + tall + 11;
  const female = !!v.female;
  const bd = bodyOf(look.def, v.sub, v.looks, female);
  const kind = personKindOf(v.job ?? v.role, leader);
  const outfit = kind === 'base' ? workerOutfit(bd, v.job ?? v.role, female) : dressedOutfit(bd);
  // Animation runs on the real clock and the distance walked, not on server snapshots: smooth at any speed.
  // At work each job plays its own loop of stages; idle people breathe, look about and stroll (peopleRoutines).
  const now = performance.now();
  const mo = motionOf(v.id, fx, fy, lookAhead(fx, fy, v.path), facing, now);
  facing = mo.facing;
  const job = v.job ?? v.role;
  const working = v.state === 'working' && !walking;
  const act: Act = resting
    ? restActAt(v.id, now)
    : walking || mo.walking
      ? walkActOf(facing, mo.dist, v.carrying ? null : carryTool(toolOf(job)), now)
      : working
        ? workActAt(job, v.id, facing, now)
        : idleActAt(v.id, facing, now);
  const face = act.face ?? (act.turn ? (((facing + act.turn) % 8) + 8) % 8 : facing);
  // Walkers weave a little off the straight line of their path.
  const drift = wanderOf(v.id, fx, fy, v.path, now);
  const dv = isoVec(drift.x * TILE, drift.y * TILE);
  const ax = footX + Math.round(dv.x) + (act.ox ?? 0);
  const ay = footY + Math.round(dv.y) + (act.oy ?? 0);
  const sheet = kind === 'base' ? baseSheet(female) : sheetOf(kind, female, v.id);
  if (personFrames(sheet, outfit, kind !== 'base')) {
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(ax - 4, ay + 1, 9, 1);
    px(ctx, ax - 1, ay + 1, 3, 1, body);
    drawActExtras(ctx, act, face, ax, ay, 'back', now);
    const drawn = drawPerson(ctx, sheet, outfit, face, ax, ay, act.pose, { tool: act.tool, held: act.held });
    villagerExtras(ctx, v, ax - 3, ay - 20, 3, sinceTicks, walking, false);
    if (!resting) drawActExtras(ctx, act, face, ax, ay, 'front', now, drawn?.tip);
    const top = ay - PERSON_H - 1;
    if (mine && v.state !== 'resting') px(ctx, ax - 1, top, 2, 1, v.striking ? '#e06a5a' : '#ffffffaa');
    if (v.striking) px(ctx, ax + 6, top + 4, 2, 5, '#e06a5a'); // a raised fist
    ctx.globalAlpha = 1;
    return;
  }
  ctx.globalAlpha = resting ? 0.55 : 1;
  // Shadow, then a dark outline so people read against grass and buildings.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(x, y + 8 + legs, 6 + wide, 1);
  px(ctx, x, y - 1, 6, 6, dark);
  px(ctx, x - 1 - wide, y + 3, 8 + wide * 2, 6, dark);
  // Legs (walking: they swap).
  px(ctx, x + 1, y + 8, 1, legs - step, '#3a2a1a');
  px(ctx, x + 4, y + 8, 1, legs - (1 - step) * (walking ? 1 : 0), '#3a2a1a');
  // Body in the realm's colour, a belt, and arms.
  px(ctx, x - wide, y + 4, 6 + wide * 2, 4, body);
  px(ctx, x - wide, y + 6, 6 + wide * 2, 1, 'rgba(40,24,12,0.6)');
  px(ctx, x - 1 - wide, y + 4, 1, 3, body);
  px(ctx, x + 6 + wide, y + 4, 1, 3, body);
  px(ctx, x - 1 - wide, y + 7, 1, 1, look.skin);
  px(ctx, x + 6 + wide, y + 7, 1, 1, look.skin);
  // Head: face, hair, eyes.
  px(ctx, x + 1, y, 4, 4, look.skin);
  px(ctx, x + 1, y - 1, 4, 1, look.hair);
  px(ctx, x + 1, y, 1, 2, look.hair);
  px(ctx, x + 2, y + 1, 1, 1, '#1a1410');
  px(ctx, x + 4, y + 1, 1, 1, '#1a1410');
  if (look.def?.ears === 'pointed' || look.def?.ears === 'long') {
    px(ctx, x, y, 1, 2, look.skin);
    px(ctx, x + 5, y, 1, 2, look.skin);
    if (look.def.ears === 'long') {
      px(ctx, x - 1, y - 1, 1, 1, look.skin);
      px(ctx, x + 6, y - 1, 1, 1, look.skin);
    }
  }
  if (look.def?.tusks) {
    px(ctx, x + 1, y + 3, 1, 1, '#f4efe0');
    px(ctx, x + 4, y + 3, 1, 1, '#f4efe0');
  } else if (look.beard) px(ctx, x + 1, y + 3, 4, 2, look.hair);
  villagerExtras(ctx, v, x, y, wide, sinceTicks, walking);
  if (mine && v.state !== 'resting') px(ctx, x + 2, y - 3, 2, 1, v.striking ? '#e06a5a' : '#ffffffaa');
  if (v.striking) px(ctx, x + 7, y - 2, 2, 5, '#e06a5a'); // a raised fist
  ctx.globalAlpha = 1;
}

/** What a villager carries home on their back, and the tool for their job (swinging while working). */
function villagerExtras(ctx: CanvasRenderingContext2D, v: VillagerView, x: number, y: number, wide: number, sinceTicks: number, walking: boolean, tool = true): void {
  // What they carry home, on their back.
  // A sack (or bundle) big enough to read: dark outline, the goods' colour, a light top.
  if (v.carrying) {
    const c = RESOURCE_COLORS[v.carrying] ?? '#ffffff';
    px(ctx, x - 5 - wide, y + 1, 5, 6, '#2a1e14');
    px(ctx, x - 4 - wide, y + 2, 3, 4, c);
    px(ctx, x - 4 - wide, y + 2, 3, 1, '#ffffff88');
    px(ctx, x - 4 - wide, y, 3, 1, '#2a1e14');
  }
  // A tool for the job, swinging while working.
  if (tool && (v.state === 'working' || walking)) {
    const swing = v.state === 'working' ? Math.floor(sinceTicks / 2) % 2 : 0;
    const hx = x + 7 + wide;
    const hy = y + 3 + swing;
    const job = v.job ?? v.role;
    if (job === 'wood') {
      px(ctx, hx, hy, 1, 5, '#6a4a2a');
      px(ctx, hx + 1, hy, 2, 2, '#b8bcc4');
    } else if (job === 'stone' || job === 'mining') {
      px(ctx, hx, hy, 1, 5, '#6a4a2a');
      px(ctx, hx - 1, hy, 4, 1, '#9aa0a8');
    } else if (job === 'food' || job === 'herbs') {
      px(ctx, hx, hy - 1, 1, 6, '#7a5a32');
      px(ctx, hx + 1, hy - 1, 2, 1, '#c8c8b8');
    } else if (job === 'fishing') {
      px(ctx, hx, hy - 2, 1, 2, '#7a5a32');
      px(ctx, hx + 1, hy - 4, 1, 2, '#7a5a32');
      px(ctx, hx + 2, hy - 3, 1, 6, 'rgba(230,230,230,0.5)');
    } else if (job === 'build') {
      px(ctx, hx, hy, 1, 4, '#6a4a2a');
      px(ctx, hx - 1, hy - 1, 3, 2, '#8a8a8a');
    } else if (v.state === 'working') {
      px(ctx, hx, hy + 1, 1, 3, '#e7e3d8');
    }
  }
}

/** The one colour used for danger: monsters, dens, raids and warnings. */
export const DANGER = '#e8402a';

/** Red warning triangle with "!" (dens, raiding monsters, raid warnings), drawn pixel by pixel at one art pixel. */
const DANGER_ROWS = [
  '....o....',
  '...oro...',
  '...oro...',
  '..orwro..',
  '..orwro..',
  '.orrwrro.',
  '.orrrrro.',
  'orrrwrrro',
  'ooooooooo',
];
function drawDanger(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  const x0 = Math.round(cx) - 4;
  const y0 = Math.round(cy) - 5;
  DANGER_ROWS.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      px(ctx, x0 + x, y0 + y, 1, 1, ch === 'o' ? '#000' : ch === 'w' ? '#fff' : DANGER);
    }
  });
}

/** Pixel corner brackets around a box (a crisp selection frame). */
function corners(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  const L = 4;
  ctx.fillStyle = '#000';
  for (const [cx, cy, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]] as const) {
    ctx.fillRect(cx - (dx < 0 ? L + 1 : 0) - 0.5, cy - (dy < 0 ? 2 : 0) - 0.5, L + 2, 2);
    ctx.fillRect(cx - (dx < 0 ? 2 : 0) - 0.5, cy - (dy < 0 ? L + 1 : 0) - 0.5, 2, L + 2);
  }
  ctx.fillStyle = color;
  for (const [cx, cy, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]] as const) {
    ctx.fillRect(cx - (dx < 0 ? L : 0), cy - (dy < 0 ? 1 : 0), L, 1);
    ctx.fillRect(cx - (dx < 0 ? 1 : 0), cy - (dy < 0 ? L : 0), 1, L);
  }
}

/** A little bobbing arrow over someone's head. */
function pointAt(ctx: CanvasRenderingContext2D, at: { x: number; y: number }, color: string, now: number, big: boolean) {
  const bob = Math.round(Math.sin(now / 6) * 1.5);
  const p = iso(at.x, at.y);
  const x = Math.round(p.x);
  const y = Math.round(p.y) - 22 + bob - (big ? 2 : 0);
  const s = big ? 3 : 2;
  ctx.fillStyle = '#000';
  for (let i = 0; i <= s; i++) ctx.fillRect(x - s + i - 1, y + i - 1, (s - i) * 2 + 3, 1);
  ctx.fillStyle = color;
  for (let i = 0; i < s; i++) ctx.fillRect(x - s + i + 1 - 1, y + i, (s - i) * 2 - 1, 1);
}

/** A dotted ring on the ground around tile position (x, y), r tiles across, its dots creeping round. */
function selectionRing(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  const c = iso(x, y);
  ringPx(ctx, c.x, c.y, r * 16 * Math.SQRT2);
}

/** The same dotted ring around a pixel point, rx pixels across (half as tall: it lies on the ground). */
function ringPx(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number) {
  diamondOutline(ctx, cx, cy, rx, '#f0e8c0', 2);
}

function healthBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, share: number, color: string): void {
  px(ctx, x - 1, y - 1, w + 2, 4, '#000000cc');
  px(ctx, x, y, Math.max(0, Math.round(w * Math.min(1, share))), 2, color);
}

/** A mule (or ox) pulling a covered cart, with a little coin sign when it is waiting for you. */
function drawCart(ctx: CanvasRenderingContext2D, at: { x: number; y: number }, kind: 'merchant' | 'trader', faceLeft: boolean, now: number, waiting: boolean): void {
  const x = Math.round(at.x * TILE);
  const y = Math.round(at.y * TILE);
  ctx.save();
  if (faceLeft) {
    ctx.translate(x * 2 + 16, 0);
    ctx.scale(-1, 1);
  }
  const bob = Math.floor(now / 250) % 2;
  const cover = kind === 'merchant' ? '#d8c8a0' : '#c87a4a';
  const stripe = kind === 'merchant' ? '#8a3a6a' : '#e8d070';
  // shadow
  ctx.fillStyle = 'rgba(10,16,6,0.3)';
  ctx.fillRect(x - 6, y + 13, 26, 3);
  // cart body + cover
  px(ctx, x - 7, y + 2, 15, 9, '#1c140e');
  px(ctx, x - 6, y + 6, 13, 4, '#8a5a32');
  px(ctx, x - 6, y + 2, 13, 4, cover);
  px(ctx, x - 6, y + 3, 13, 1, stripe);
  // wheels
  px(ctx, x - 5, y + 10, 4, 4, '#1c140e');
  px(ctx, x - 4, y + 11, 2, 2, '#6a4a2a');
  px(ctx, x + 3, y + 10, 4, 4, '#1c140e');
  px(ctx, x + 4, y + 11, 2, 2, '#6a4a2a');
  // shafts and mule
  px(ctx, x + 8, y + 8, 3, 1, '#5a3a1a');
  px(ctx, x + 10, y + 5 + bob, 8, 5, '#1c140e');
  px(ctx, x + 11, y + 6 + bob, 6, 3, '#7a6a5a');
  px(ctx, x + 16, y + 3 + bob, 3, 4, '#7a6a5a');
  px(ctx, x + 16, y + 2 + bob, 1, 2, '#5a4a3a');
  px(ctx, x + 11, y + 9 + bob, 1, 3, '#3a2a1a');
  px(ctx, x + 15, y + 9 + bob, 1, 3, '#3a2a1a');
  ctx.restore();
  // The merchant walks beside the cart (the owner's base body in a coat), or sits on it while the art loads.
  const walkX = faceLeft ? x + 15 : x + 1;
  if (!drawPerson(ctx, baseSheet(false), merchantOutfit(bodyOf(undefined, undefined, 0, false), stripe), faceLeft ? 6 : 2, walkX, y + 15 - bob)) {
    const dx = faceLeft ? x * 2 + 16 - x : x;
    px(ctx, dx - 2, y - 3, 4, 5, '#1c140e');
    px(ctx, dx - 1, y - 2, 2, 2, '#e0b090');
    px(ctx, dx - 1, y, 2, 2, stripe);
  }
  if (waiting) {
    // A small gold coin bubble: "I am here to trade".
    const t = Math.floor(now / 400) % 2;
    px(ctx, x + 1, y - 12 - t, 9, 8, '#1c140e');
    px(ctx, x + 2, y - 11 - t, 7, 6, '#f0d060');
    px(ctx, x + 4, y - 10 - t, 3, 4, '#c8a030');
  }
}

function drawHamlet(ctx: CanvasRenderingContext2D, h: Hamlet, flag: string, selected: boolean) {
  const ox = h.x * TILE;
  const oy = h.y * TILE;
  // Three small cottages: walls and roofs.
  for (const [dx, dy] of [[-10, 2], [2, -4], [8, 6]] as const) {
    px(ctx, ox + dx, oy + dy + 4, 9, 6, '#c8b08a');
    px(ctx, ox + dx - 1, oy + dy + 1, 11, 3, '#8a4a32');
    px(ctx, ox + dx + 3, oy + dy + 6, 2, 4, '#4a3020');
  }
  // Flag pole.
  px(ctx, ox + 1, oy - 12, 1, 12, '#3a2a1a');
  px(ctx, ox + 2, oy - 12, 6, 4, flag);
  if (selected) ringPx(ctx, ox + 4, oy + 6, 16);
  ctx.font = '6px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  const w = ctx.measureText(h.name).width + 4;
  ctx.fillRect(ox + 4 - w / 2, oy + 17, w, 8);
  ctx.fillStyle = '#f0e8d0';
  ctx.fillText(h.name, ox + 4, oy + 23);
}

function drawDen(ctx: CanvasRenderingContext2D, d: Den, quiet: boolean, selected: boolean) {
  const ox = d.x * TILE;
  const oy = d.y * TILE;
  if (d.cleared) return drawClearedDen(ctx, d, ox, oy, selected);
  px(ctx, ox + 2, oy + 5, 12, 10, '#2a2420');
  px(ctx, ox + 4, oy + 3, 8, 2, '#2a2420');
  px(ctx, ox + 5, oy + 8, 6, 7, '#0a0806');
  if (!quiet) {
    px(ctx, ox + 6, oy + 10, 1, 1, DANGER);
    px(ctx, ox + 9, oy + 10, 1, 1, DANGER);
  }
  for (let i = 0; i < 3; i++) px(ctx, ox + 3 + i * 4, oy + 14, 2, 1, '#e8e0c8');
  if (selected) ringPx(ctx, ox + 8, oy + 10, 11);
  if (quiet) {
    // Cleared: a grey marker, no danger.
    px(ctx, ox + 7, oy - 3, 3, 3, '#8a8a8a');
  } else drawDanger(ctx, ox + 8, oy - 4);
}

/** A den cleared for good: the cave mouth propped with timber, your banner over it, and what it yields piled in front. */
function drawClearedDen(ctx: CanvasRenderingContext2D, d: Den, ox: number, oy: number, selected: boolean) {
  px(ctx, ox + 2, oy + 5, 12, 10, '#4a4036');
  px(ctx, ox + 4, oy + 3, 8, 2, '#4a4036');
  px(ctx, ox + 5, oy + 8, 6, 7, '#1a1410');
  // Timber frame.
  px(ctx, ox + 4, oy + 7, 1, 8, '#8a6a3a');
  px(ctx, ox + 11, oy + 7, 1, 8, '#8a6a3a');
  px(ctx, ox + 4, oy + 7, 8, 1, '#a07a44');
  // What it yields.
  const pile = d.kind === 'trolls' ? ['#9a9a9a', '#b07a4a'] : d.kind === 'drowners' ? ['#5aa04a', '#9a6ad0'] : ['#a0784a', '#e8e0c8'];
  px(ctx, ox + 1, oy + 13, 3, 2, pile[0]!);
  px(ctx, ox + 12, oy + 13, 3, 2, pile[1]!);
  // Banner.
  px(ctx, ox + 13, oy - 4, 1, 10, '#3a2a1a');
  px(ctx, ox + 14, oy - 4, 5, 4, '#5a9a3a');
  for (let i = 0; i < (d.tier ?? 1); i++) px(ctx, ox + 15 + i, oy - 3, 1, 1, '#f0d060');
  if (selected) ringPx(ctx, ox + 8, oy + 10, 11);
}

function drawSquadBase(ctx: CanvasRenderingContext2D, sq: Squad, at: { x: number; y: number }, color: string, selected: boolean) {
  groundRing(ctx, at.x, at.y, 0.5, color);
  groundRing(ctx, at.x, at.y, 0.55, color);
  if (selected) selectionRing(ctx, at.x, at.y, 0.75);
  // Banner: pole and a flag with the squad number.
  const p = iso(at.x, at.y);
  const cx = Math.round(p.x);
  const cy = Math.round(p.y);
  px(ctx, cx + 10, cy - 18, 1, 14, '#3a2a1a');
  px(ctx, cx + 11, cy - 18, 6, 5, color);
  ctx.fillStyle = '#fff';
  ctx.font = '5px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(sq.name.replace(/\D/g, ''), cx + 12, cy - 14);
}

/** The selected squad's path (dotted) and destination marker: a flag (move), crosshair (attack) or ring (guard). */
function drawOrder(ctx: CanvasRenderingContext2D, sq: Squad, at: { x: number; y: number }) {
  const o = sq.order;
  let prev = iso(at.x, at.y);
  let started = false;
  for (const t of sq.path) {
    if (!started && Math.abs(t.x - at.x) + Math.abs(t.y - at.y) < 0.01) continue;
    started = true;
    const p = iso(t.x, t.y);
    pixelLine(ctx, prev.x, prev.y, p.x, p.y, '#f0e8c0', 2);
    prev = p;
  }
  const d = iso(o.x, o.y);
  const dx = Math.round(d.x);
  const dy = Math.round(d.y);
  if (o.kind === 'attack') {
    groundRing(ctx, o.x, o.y, 0.3, DANGER);
    px(ctx, dx - 9, dy, 19, 1, DANGER);
    px(ctx, dx, dy - 5, 1, 11, DANGER);
  } else if (o.kind === 'guard') {
    groundRing(ctx, o.x, o.y, 4, '#f0e8c0', 3);
  } else {
    px(ctx, dx, dy - 9, 1, 10, '#3a2a1a');
    px(ctx, dx + 1, dy - 9, 5, 4, '#f0e8c0');
  }
}

function drawSoldier(ctx: CanvasRenderingContext2D, v: VillagerView, color: string, squadAt?: { x: number; y: number }, place?: { x: number; y: number }): { x: number; y: number } | undefined {
  const base = squadAt ?? { x: v.x, y: v.y };
  // Each soldier has a place in the squad's formation (a line across the way it faces, a tight wall, a wedge...).
  const slot = v.id % 5;
  const offs = place ? [place.x - 5, place.y - 2] : [
    [0, 0],
    [-4, 2],
    [4, 2],
    [-3, -3],
    [3, -3],
  ][slot]!;
  // Formation offsets are on flat ground: turn them to the isometric view.
  const off = isoVec(offs[0]!, offs[1]!);
  const x = Math.round(base.x * TILE + 5 + off.x);
  const y = Math.round(base.y * TILE + 2 + off.y);
  const wounded = v.hp < 0.3;
  const look = lookOf(v);
  const dark = 'rgba(14,12,10,0.85)';
  const era = ERA >= 4 ? 2 : ERA >= 2 ? 1 : 0;
  const kit = v.kit ?? { weapon: 'club', armour: '', shield: '' };
  // The owner's base body in armour; weapon and shield drawn over it in the same pixel size.
  // In a fight each soldier turns to the one he is trading blows with.
  const me = v.fx ? SOLDIER_AT.get(v.id) : undefined;
  const aim = me && POS_OF ? aimOf(`v${v.id}`, me, POS_OF) : undefined;
  const facing = aim !== undefined ? facingOf(Math.cos(aim), Math.sin(aim)) : squadAt && v.squadId !== null ? (SQUAD_FACING.get(v.squadId) ?? 0) : 0;
  const footX = x + 3;
  const footY = y + 11;
  const now = performance.now();
  const mo = motionOf(v.id, base.x, base.y, -1, facing, now);
  const fighting = v.squadId !== null && FIGHTING.has(v.squadId);
  const key = `v${v.id}`;
  const pose = fighting ? fightActAt(v.id, now, v.fx ? phaseOf(key, v.fx, NOW_TICK) : undefined).pose : mo.walking ? walkPoseAt(facing, mo.dist, now) : idleActAt(v.id, facing, now).pose;
  const flash = !!v.fx && flashOf(key, NOW_TICK);
  if (flash) ctx.filter = 'brightness(2.6)';
  const drawn = drawPerson(ctx, baseSheet(!!v.female), soldierOutfit(bodyOf(look.def, v.sub, v.looks, !!v.female), era, kit.armour, color), facing, footX, footY, pose);
  ctx.filter = 'none';
  if (drawn) {
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(footX - 4, footY + 1, 9, 1);
    soldierGear(ctx, kit, era, color, facing, footX, footY);
    for (let i = 0; i < (v.rank ?? 0); i++) px(ctx, footX - 3 + i * 2, footY + 2, 1, 1, '#f0d060');
    if (v.hp < 1) {
      const top = footY - PERSON_H - 1;
      px(ctx, footX - 4, top, 8, 1, '#000');
      px(ctx, footX - 4, top, Math.max(1, Math.round(8 * v.hp)), 1, v.hp < 0.3 ? DANGER : '#7cc46a');
    }
    ctx.globalAlpha = 1;
    return { x: footX, y: footY };
  }
  ctx.globalAlpha = wounded ? 0.55 : 1; // the art stays solid; its health bar shows wounds
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(x - 1, y + 11, 8, 1);
  px(ctx, x, y - 2, 6, 7, dark);
  px(ctx, x - 1, y + 3, 8, 6, dark);
  px(ctx, x + 1, y + 8, 1, 3, '#2a2a2a'); // legs
  px(ctx, x + 4, y + 8, 1, 3, '#2a2a2a');
  // The age of the world changes the kit: spear, helmet and shield; then a broad steel hat and a musket; then a shako and a rifle.
  if (era === 0) {
    // Armour shows on the body: tunic, padded coat, mail or plate; the tabard is always the realm's colour.
    const body = kit.armour === 'plate' ? '#d0d4dc' : kit.armour === 'mail' ? '#6a6e76' : kit.armour === 'padded' ? '#8a6a48' : '#7a6a58';
    px(ctx, x, y + 4, 6, 4, body);
    px(ctx, x + 2, y + 4, 2, 4, color);
    if (kit.armour === 'plate') px(ctx, x, y + 4, 1, 1, '#f0f2f6');
  } else if (era === 1) {
    px(ctx, x, y + 4, 6, 4, '#b89868'); // buff coat
    px(ctx, x, y + 5, 6, 1, color); // sash in the realm's colour
  } else {
    px(ctx, x, y + 4, 6, 4, color); // coat in the realm's colour
    px(ctx, x + 1, y + 4, 1, 1, '#f0f0f0'); // white cross-belt
    px(ctx, x + 2, y + 5, 1, 1, '#f0f0f0');
    px(ctx, x + 3, y + 6, 1, 1, '#f0f0f0');
  }
  px(ctx, x, y + 6, 6, 1, '#3a2a1a'); // belt
  px(ctx, x + 1, y, 4, 4, look.skin); // face
  px(ctx, x + 2, y + 1, 1, 1, '#1a1410');
  px(ctx, x + 4, y + 1, 1, 1, '#1a1410');
  if (look.def?.tusks) px(ctx, x + 1, y + 3, 1, 1, '#f4efe0');
  if (era === 0) {
    px(ctx, x + 1, y - 1, 4, 2, '#a8aeb8'); // grey helmet: soldiers stand out from villagers
    px(ctx, x + 1, y - 2, 4, 1, '#c8ccd4');
    px(ctx, x + 3, y + 1, 1, 2, '#a8aeb8'); // nose guard
    // Shield on the left arm, weapon in the right hand: what the soldier actually carries.
    if (kit.shield === 'kite') {
      px(ctx, x - 3, y + 2, 4, 7, dark);
      px(ctx, x - 2, y + 3, 3, 5, color);
      px(ctx, x - 2, y + 3, 3, 1, '#a8aeb8');
      px(ctx, x - 1, y + 5, 1, 2, '#f0e8c0');
    } else if (kit.shield === 'buckler') {
      px(ctx, x - 3, y + 4, 3, 3, dark);
      px(ctx, x - 2, y + 4, 2, 3, '#9a6a3a');
    }
    const w = kit.weapon;
    if (w === 'spear') {
      px(ctx, x + 7, y - 4, 1, 14, '#c8b088');
      px(ctx, x + 7, y - 6, 1, 2, '#e8e8f0');
    } else if (w === 'sword') {
      px(ctx, x + 7, y - 1, 1, 7, '#e8e8f0');
      px(ctx, x + 6, y + 5, 3, 1, '#c8a040');
    } else if (w === 'axe') {
      px(ctx, x + 7, y - 1, 1, 9, '#8a5a30');
      px(ctx, x + 8, y - 1, 2, 3, '#c8ccd4');
    } else if (w === 'bow') {
      px(ctx, x + 7, y - 2, 1, 1, '#9a6a3a');
      px(ctx, x + 8, y - 1, 1, 8, '#9a6a3a');
      px(ctx, x + 7, y + 7, 1, 1, '#9a6a3a');
      px(ctx, x + 7, y - 1, 1, 8, 'rgba(240,240,220,0.6)');
    } else if (w === 'crossbow') {
      px(ctx, x + 6, y + 3, 4, 1, '#6a4a2a');
      px(ctx, x + 9, y + 1, 1, 5, '#a8aeb8');
    } else {
      px(ctx, x + 7, y + 1, 1, 6, '#7a5030'); // club
      px(ctx, x + 7, y, 2, 2, '#7a5030');
    }
  } else if (era === 1) {
    px(ctx, x - 1, y - 1, 8, 1, '#a8aeb8'); // broad steel hat, still grey
    px(ctx, x + 1, y - 3, 4, 2, '#c8ccd4');
    px(ctx, x + 7, y - 5, 1, 11, '#2e2e30'); // musket
    px(ctx, x + 7, y + 6, 1, 3, '#7a5030');
  } else {
    px(ctx, x + 1, y - 4, 4, 4, '#4a4e56'); // shako
    px(ctx, x + 1, y - 1, 4, 1, '#a8aeb8');
    px(ctx, x + 3, y - 6, 1, 2, color); // plume
    px(ctx, x + 7, y - 3, 1, 11, '#2a2a2c'); // rifle
    px(ctx, x + 7, y + 8, 1, 2, '#7a5030');
    px(ctx, x + 7, y - 6, 1, 3, '#e8e8f0'); // bayonet
  }
  // Rank: one gold pip per rank above recruit.
  for (let i = 0; i < (v.rank ?? 0); i++) px(ctx, x + 6 - i * 2, y + 9, 1, 1, '#f0d060');
  if (v.hp < 1) {
    px(ctx, x - 1, y - 5, 8, 1, '#000');
    px(ctx, x - 1, y - 5, Math.max(1, Math.round(8 * v.hp)), 1, v.hp < 0.3 ? DANGER : '#7cc46a');
  }
  ctx.globalAlpha = 1;
}

/** Each squad's facing as one of the 8 art facings (filled while drawing). */
const SQUAD_FACING = new Map<number, number>();
/** Squads in a fight: their soldiers swing weapons. */
const FIGHTING = new Set<number>();
/** This frame's game tick (with the part since the last snapshot), and where each fighting soldier stands (tiles). */
let NOW_TICK = 0;
let POS_OF: ((key: string) => { x: number; y: number } | undefined) | undefined;
const SOLDIER_AT = new Map<number, { x: number; y: number }>();

/**
 * A soldier's weapon in the hand on the side they face, the shield on the other arm, at the same pixel
 * size as the body. (fx, fy) is the middle of the feet.
 */
function soldierGear(ctx: CanvasRenderingContext2D, kit: { weapon: string; shield: string }, era: number, color: string, facing: number, fx: number, fy: number): void {
  // Gear was drawn for the old 24 px figure: heights grow with the bigger figure (whole pixels), and the
  // hands sit a little further out.
  const k = PERSON_H / 24;
  const gp = (x: number, y: number, w: number, h: number, c: string): void => {
    const y0 = fy + Math.round((y - fy) * k), y1 = fy + Math.round((y + h - fy) * k);
    px(ctx, x, y0, w, Math.max(1, y1 - y0), c);
  };
  const side = facing >= 5 ? -1 : 1;
  const hx = fx + side * 7;
  const hy = fy - 10;
  const away = facing >= 3 && facing <= 5;
  const shield = (): void => {
    const sx = fx - side * 7 - (side > 0 ? 2 : 1);
    if (kit.shield === 'kite') {
      gp(sx, hy - 5, 4, 8, '#16120e');
      gp(sx + 1, hy - 4, 2, 6, away ? '#7a5a3a' : color);
      if (!away) gp(sx + 1, hy - 4, 2, 1, '#c8ccd4');
    } else if (kit.shield === 'buckler') {
      gp(sx, hy - 2, 4, 4, '#16120e');
      gp(sx + 1, hy - 1, 2, 2, '#9a6a3a');
    }
  };
  if (era === 0 && !away) shield();
  if (era === 1) {
    gp(hx, hy - 14, 1, 14, '#2e2e30'); // musket
    gp(hx, hy, 1, 3, '#7a5030');
  } else if (era === 2) {
    gp(hx, hy - 12, 1, 13, '#2a2a2c'); // rifle and bayonet
    gp(hx, hy + 1, 1, 2, '#7a5030');
    gp(hx, hy - 15, 1, 3, '#e8e8f0');
  } else {
    const w = kit.weapon;
    if (w === 'spear') {
      gp(hx, hy - 13, 1, 16, '#c8b088');
      gp(hx, hy - 15, 1, 2, '#e8e8f0');
    } else if (w === 'sword') {
      gp(hx, hy - 7, 1, 7, '#e8e8f0');
      gp(hx - 1, hy, 3, 1, '#c8a040');
    } else if (w === 'axe') {
      gp(hx, hy - 8, 1, 10, '#8a5a30');
      gp(side > 0 ? hx + 1 : hx - 2, hy - 8, 2, 3, '#c8ccd4');
    } else if (w === 'bow') {
      gp(hx, hy - 9, 1, 11, '#9a6a3a');
      gp(hx + side, hy - 10, 1, 1, '#9a6a3a');
      gp(hx + side, hy + 2, 1, 1, '#9a6a3a');
      gp(hx - side, hy - 8, 1, 9, 'rgba(240,240,220,0.6)');
    } else if (w === 'crossbow') {
      gp(side > 0 ? hx - 1 : hx - 2, hy - 2, 4, 1, '#6a4a2a');
      gp(hx + side, hy - 4, 1, 5, '#a8aeb8');
    } else {
      gp(hx, hy - 6, 1, 7, '#7a5030'); // club
      gp(hx - (side < 0 ? 1 : 0), hy - 7, 2, 2, '#7a5030');
    }
  }
  if (era === 0 && away) shield();
}

/** A small red pixel arrow bobbing over a picked creature. */
const ARROW_ROWS = ['rrrrr', '.rrr.', '..r..'];
function drawPickArrow(ctx: CanvasRenderingContext2D, x: number, y: number, now: number) {
  const fx = Math.round(x * TILE + 6);
  const fy = Math.round(y * TILE - 10 + (Math.floor(now / 6) % 2));
  ARROW_ROWS.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) if (row[rx] === 'r') px(ctx, fx + rx, fy + ry, 1, 1, '#e04030');
  });
}

/** A camp occupant: the same beast as in a fight; asleep it is dimmed with a little pixel "z" over it. */
const Z_ROWS = ['www', '..w', '.w.', 'w..', 'www'];
function drawOccupant(ctx: CanvasRenderingContext2D, kind: string, c: { id: number; role: string; x: number; y: number; state: string }, now: number) {
  const sleep = c.state === 'sleep';
  const fx = Math.round(c.x * TILE + 8);
  const fy = Math.round(c.y * TILE + 15);
  ctx.save();
  if (sleep) ctx.globalAlpha = 0.8;
  drawMonster(ctx, { id: c.id, kind }, c, sleep ? 0 : now);
  ctx.restore();
  if (sleep && Math.floor(now / 40 + c.id) % 3 === 0) {
    Z_ROWS.forEach((row, y) => {
      for (let x = 0; x < 3; x++) if (row[x] === 'w') px(ctx, fx + 4 + x, fy - 17 + y, 1, 1, 'rgba(230,230,255,0.8)');
    });
  }
}

/** A bandit on the owner's base body, feet at (fx, fy). False while the art loads. */
function drawBandit(ctx: CanvasRenderingContext2D, id: number, fx: number, fy: number, _step: number): boolean {
  const facing = [0, 1, 7, 2, 6][id % 5]!;
  if (!drawPerson(ctx, baseSheet(id % 4 === 0), banditOutfit(bodyOf(LOOKS['humans'] ?? Object.values(LOOKS)[0], undefined, id * 13, id % 4 === 0)), facing, fx, fy, idleActAt(id, facing, performance.now()).pose)) return false;
  const side = facing >= 5 ? -1 : 1;
  px(ctx, fx + side * 7, fy - 18, 1, 5, '#c8ccd4'); // the knife
  px(ctx, fx + side * 7, fy - 13, 1, 2, '#5a3a1e');
  return true;
}

/** Monsters: pixel beasts in the people's style (monsterArt.ts); bandits are people on the base body. */
function drawMonster(ctx: CanvasRenderingContext2D, m: { id: number; kind: string }, at: { x: number; y: number }, now: number) {
  const slot = m.id % 6;
  const x = Math.round(at.x * TILE + 4 + ((slot * 5) % 9));
  const y = Math.round(at.y * TILE + 4 + ((slot * 3) % 7));
  const step = Math.floor(now / 3 + m.id) % 2;
  if (m.kind === 'bandits' && drawBandit(ctx, m.id, x + 3, y + 7, step)) return;
  if (m.kind === 'bandits') {
    // Bandit stand-in while the art loads: hooded, cloaked, a knife out.
    px(ctx, x + 1, y - 3, 4, 3, '#3a3228');
    px(ctx, x + 2, y - 1, 2, 1, '#c89a70');
    px(ctx, x + 2, y - 1, 1, 1, DANGER);
    px(ctx, x, y, 6, 5, '#4a3e30');
    px(ctx, x + 1, y + 1, 4, 1, '#6a4a2a');
    px(ctx, x + 6, y + 1, 1, 3, '#c8ccd4');
    px(ctx, x + 1, y + 5, 1, 2 + step, '#2a2420');
    px(ctx, x + 4, y + 5, 1, 3 - step, '#2a2420');
    return;
  }
  drawMonsterArt(ctx, m.kind, m.id, step, x + 3, y + 7);
}

const laneCache = new WeakMap<object, Map<string, Tile[]>>();
/** The lane from the hall to one building, found once per set of buildings. */
function laneOf(snap: Snapshot, o: { laneCost?: (tx: number, ty: number) => number }, hut: Tile, b: Building): Tile[] {
  let m = laneCache.get(snap.buildings);
  if (!m) {
    m = new Map();
    laneCache.set(snap.buildings, m);
  }
  const key = `${hut.x},${hut.y}>${b.x},${b.y}`;
  let route = m.get(key);
  if (!route) {
    const taken = new Set<number>();
    for (const q of snap.buildings) {
      if (q.type === 'road' || q === b) continue;
      const f = footprint(q);
      for (let y = f.y0; y < f.y0 + f.s; y++) for (let x = f.x0; x < f.x0 + f.s; x++) taken.add(y * 10000 + x);
    }
    const base = o.laneCost ?? (() => 1);
    route = laneRoute({ width: 10000, height: 10000, cost: (x, y) => (taken.has(y * 10000 + x) ? 6 : base(x, y)) }, hut, b);
    m.set(key, route);
  }
  return route;
}
