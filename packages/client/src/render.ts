// Drawing the world on a canvas with placeholder pixel art.
import { Terrain, type Building, type Snapshot, type TerrainCode, type VillagerView } from '@game/shared';

export const TILE = 16;
export const REALM_COLORS = ['#e05a4a', '#4a8fe0', '#e0c04a', '#a55ae0', '#4ac48a', '#e0884a', '#e04aa8', '#8ae04a'];
/** Colours for carried goods (filled in from the game config on join). */
export const RESOURCE_COLORS: Record<string, string> = {};

/** Small deterministic hash for per-pixel variation. */
function hash(x: number, y: number, s = 0): number {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

/** Paint the whole terrain once into an offscreen canvas (1 tile = 16 px). */
export function paintTerrain(width: number, height: number, terrain: TerrainCode[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width * TILE;
  canvas.height = height * TILE;
  const ctx = canvas.getContext('2d')!;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height ? Terrain.Water : terrain[y * width + x]);
  for (let ty = 0; ty < height; ty++) {
    for (let tx = 0; tx < width; tx++) {
      const t = at(tx, ty);
      const ox = tx * TILE;
      const oy = ty * TILE;
      if (t === Terrain.Water) {
        px(ctx, ox, oy, TILE, TILE, '#2a5a8a');
        for (let i = 0; i < 3; i++) {
          if (hash(tx, ty, i) < 0.6) px(ctx, ox + Math.floor(hash(tx, ty, i + 9) * 12), oy + Math.floor(hash(tx, ty, i + 19) * 14), 4, 1, '#4a7eb0');
        }
        continue;
      }
      // Grass base under everything on land.
      px(ctx, ox, oy, TILE, TILE, '#4f7a3a');
      for (let i = 0; i < 10; i++) {
        const c = hash(tx, ty, i + 40) < 0.5 ? '#5a8742' : '#456c33';
        px(ctx, ox + Math.floor(hash(tx, ty, i) * 16), oy + Math.floor(hash(tx, ty, i + 70) * 16), 1, 1, c);
      }
      if (t === Terrain.Forest) {
        // Two or three little pine trees.
        const n = 2 + Math.floor(hash(tx, ty, 5) * 2);
        for (let i = 0; i < n; i++) {
          const cx = ox + 3 + Math.floor(hash(tx, ty, i + 100) * 9);
          const cy = oy + 2 + Math.floor(hash(tx, ty, i + 200) * 7);
          px(ctx, cx + 2, cy + 7, 1, 2, '#5a3a22');
          px(ctx, cx + 1, cy, 3, 2, '#2d5a2a');
          px(ctx, cx, cy + 2, 5, 2, '#27502a');
          px(ctx, cx - 1, cy + 4, 7, 3, '#21462a');
          px(ctx, cx + 1, cy + 1, 1, 1, '#3d7a3a');
        }
      } else if (t === Terrain.Rock) {
        px(ctx, ox, oy, TILE, TILE, '#6e6a62');
        for (let i = 0; i < 4; i++) {
          const rx = ox + Math.floor(hash(tx, ty, i + 300) * 11);
          const ry = oy + Math.floor(hash(tx, ty, i + 400) * 11);
          px(ctx, rx, ry, 5, 4, '#8a857b');
          px(ctx, rx, ry, 4, 1, '#a59f93');
          px(ctx, rx + 1, ry + 4, 4, 1, '#55524b');
        }
      }
      // Soft shoreline.
      if (at(tx, ty - 1) === Terrain.Water) px(ctx, ox, oy, TILE, 1, '#c8b77a');
      if (at(tx, ty + 1) === Terrain.Water) px(ctx, ox, oy + 15, TILE, 1, '#c8b77a');
      if (at(tx - 1, ty) === Terrain.Water) px(ctx, ox, oy, 1, TILE, '#c8b77a');
      if (at(tx + 1, ty) === Terrain.Water) px(ctx, ox + 15, oy, 1, TILE, '#c8b77a');
    }
  }
  return canvas;
}

function drawBuildingSprite(ctx: CanvasRenderingContext2D, b: Building, ox: number, oy: number, color: string) {
  switch (b.type) {
    default:
      px(ctx, ox + 2, oy + 2, 12, 12, '#8a7a6a');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'hut':
    case 'house': {
      const roof = b.type === 'hut' ? '#8a5a2a' : '#a8432f';
      px(ctx, ox + 3, oy + 8, 10, 7, '#c9a878');
      px(ctx, ox + 7, oy + 11, 3, 4, '#4a2f1a');
      px(ctx, ox + 2, oy + 6, 12, 2, roof);
      px(ctx, ox + 3, oy + 4, 10, 2, roof);
      px(ctx, ox + 5, oy + 2, 6, 2, roof);
      px(ctx, ox + 7, oy + 1, 2, 1, roof);
      // Realm flag
      px(ctx, ox + 12, oy, 1, 5, '#2a2a2a');
      px(ctx, ox + 13, oy, 3, 2, color);
      break;
    }
    case 'farm':
      px(ctx, ox + 1, oy + 1, 14, 14, '#7a5a32');
      for (let r = 0; r < 4; r++) px(ctx, ox + 2, oy + 2 + r * 3 + 1, 12, 2, r % 2 ? '#d8c04a' : '#9ab84a');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'woodcutter':
      px(ctx, ox + 2, oy + 4, 7, 6, '#8a6a42');
      px(ctx, ox + 1, oy + 2, 9, 2, '#5a3a22');
      for (let i = 0; i < 3; i++) px(ctx, ox + 9, oy + 9 + i * 2, 6, 2, i % 2 ? '#a87a4a' : '#7a5230');
      px(ctx, ox + 9, oy + 9, 1, 6, '#d8b080');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'fishinghut':
      px(ctx, ox + 2, oy + 5, 9, 7, '#8a6a42');
      px(ctx, ox + 1, oy + 3, 11, 2, '#5a3a22');
      px(ctx, ox + 11, oy + 9, 4, 1, '#c8b080');
      px(ctx, ox + 14, oy + 10, 1, 4, '#c8b080');
      px(ctx, ox + 4, oy + 12, 5, 2, '#7ab8d8');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'mine':
      px(ctx, ox + 1, oy + 4, 14, 11, '#6e6a62');
      px(ctx, ox + 5, oy + 7, 6, 8, '#1a1612');
      px(ctx, ox + 4, oy + 6, 8, 1, '#8a6a42');
      px(ctx, ox + 4, oy + 6, 1, 9, '#8a6a42');
      px(ctx, ox + 11, oy + 6, 1, 9, '#8a6a42');
      px(ctx, ox + 12, oy + 12, 3, 2, '#8a6a5a');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'mill':
      px(ctx, ox + 4, oy + 6, 8, 9, '#d8c8a8');
      px(ctx, ox + 3, oy + 4, 10, 2, '#8a5a2a');
      px(ctx, ox + 7, oy + 0, 2, 9, '#5a3a22');
      px(ctx, ox + 2, oy + 4, 12, 1, '#5a3a22');
      px(ctx, ox + 7, oy + 11, 2, 4, '#4a2f1a');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'bakery':
      px(ctx, ox + 2, oy + 6, 12, 9, '#c9a878');
      px(ctx, ox + 1, oy + 4, 14, 2, '#a8432f');
      px(ctx, ox + 11, oy + 1, 2, 4, '#6e6a62');
      px(ctx, ox + 5, oy + 9, 6, 4, '#2a1a10');
      px(ctx, ox + 6, oy + 10, 4, 2, '#e08a30');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'sawmill':
      px(ctx, ox + 1, oy + 5, 10, 8, '#8a6a42');
      px(ctx, ox + 0, oy + 3, 12, 2, '#5a3a22');
      for (let i = 0; i < 3; i++) px(ctx, ox + 11, oy + 7 + i * 3, 5, 2, '#d8a868');
      px(ctx, ox + 4, oy + 8, 4, 4, '#c9cbcf');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'smelter':
      px(ctx, ox + 3, oy + 5, 10, 10, '#6e6a62');
      px(ctx, ox + 5, oy + 1, 4, 4, '#55524b');
      px(ctx, ox + 6, oy + 9, 4, 4, '#e0602a');
      px(ctx, ox + 7, oy + 10, 2, 2, '#f0c040');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'smithy':
      px(ctx, ox + 2, oy + 5, 12, 10, '#7a6a5a');
      px(ctx, ox + 1, oy + 3, 14, 2, '#3d3b36');
      px(ctx, ox + 5, oy + 10, 6, 2, '#b8c8d8');
      px(ctx, ox + 7, oy + 12, 2, 3, '#3d3b36');
      px(ctx, ox + 12, oy + 1, 2, 3, '#55524b');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'storehouse':
      px(ctx, ox + 1, oy + 5, 14, 10, '#9a7a4a');
      px(ctx, ox + 0, oy + 3, 16, 2, '#6a4a2a');
      px(ctx, ox + 5, oy + 9, 6, 6, '#4a2f1a');
      px(ctx, ox + 5, oy + 11, 6, 1, '#9a7a4a');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'granary':
      px(ctx, ox + 3, oy + 4, 10, 11, '#d8c088');
      px(ctx, ox + 4, oy + 1, 8, 3, '#8a5a2a');
      px(ctx, ox + 3, oy + 8, 10, 1, '#b89858');
      px(ctx, ox + 3, oy + 12, 10, 1, '#b89858');
      px(ctx, ox + 7, oy + 12, 2, 3, '#4a2f1a');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'market':
      px(ctx, ox + 1, oy + 4, 14, 3, '#c04040');
      for (let i = 0; i < 4; i++) px(ctx, ox + 1 + i * 4, oy + 4, 2, 3, '#f0e8d0');
      px(ctx, ox + 2, oy + 7, 1, 8, '#5a3a22');
      px(ctx, ox + 13, oy + 7, 1, 8, '#5a3a22');
      px(ctx, ox + 3, oy + 10, 10, 2, '#8a6a42');
      px(ctx, ox + 4, oy + 9, 2, 1, '#e8c547');
      px(ctx, ox + 8, oy + 9, 2, 1, '#c0406a');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'healer':
      px(ctx, ox + 3, oy + 7, 10, 8, '#d8d0b8');
      px(ctx, ox + 2, oy + 5, 12, 2, '#5a7a4a');
      px(ctx, ox + 4, oy + 3, 8, 2, '#5a7a4a');
      px(ctx, ox + 7, oy + 9, 2, 5, '#c04040');
      px(ctx, ox + 5, oy + 11, 6, 2, '#c04040');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'well':
      px(ctx, ox + 4, oy + 8, 8, 6, '#8a857b');
      px(ctx, ox + 5, oy + 9, 6, 3, '#2a4a6a');
      px(ctx, ox + 4, oy + 3, 1, 5, '#5a3a22');
      px(ctx, ox + 11, oy + 3, 1, 5, '#5a3a22');
      px(ctx, ox + 3, oy + 2, 10, 2, '#8a5a2a');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'watchtower':
      px(ctx, ox + 5, oy + 5, 6, 10, '#7a5a3a');
      px(ctx, ox + 6, oy + 7, 1, 8, '#5a3a22');
      px(ctx, ox + 9, oy + 7, 1, 8, '#5a3a22');
      px(ctx, ox + 3, oy + 2, 10, 3, '#9a7a52');
      px(ctx, ox + 4, oy + 1, 2, 1, '#9a7a52');
      px(ctx, ox + 10, oy + 1, 2, 1, '#9a7a52');
      px(ctx, ox + 12, oy, 1, 4, '#2a2a2a');
      px(ctx, ox + 13, oy, 3, 2, color);
      break;
    case 'quarry':
      px(ctx, ox + 1, oy + 3, 14, 11, '#55524b');
      px(ctx, ox + 3, oy + 5, 10, 7, '#3d3b36');
      px(ctx, ox + 4, oy + 7, 4, 3, '#a59f93');
      px(ctx, ox + 9, oy + 8, 3, 2, '#8a857b');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
  }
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
}

export function drawWorld(
  ctx: CanvasRenderingContext2D,
  terrainImage: HTMLCanvasElement,
  snap: Snapshot,
  cam: Camera,
  colorOf: (realmId: number) => string,
  ticksSinceSnapshot: number,
  ticksPerTile: number,
  ghost: Ghost | null,
  myRealmId: number,
) {
  const { width, height } = ctx.canvas;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#0d0f13';
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  ctx.drawImage(terrainImage, 0, 0);

  // Territory hint: faint ring around each hut.
  for (const b of snap.buildings) {
    if (b.type !== 'hut') continue;
    ctx.strokeStyle = colorOf(b.realmId) + '55';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(b.x * TILE + 8, b.y * TILE + 8, 16 * TILE, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  for (const b of snap.buildings) {
    const ox = b.x * TILE;
    const oy = b.y * TILE;
    const color = colorOf(b.realmId);
    if (b.built) {
      drawBuildingSprite(ctx, b, ox, oy, color);
    } else {
      ctx.globalAlpha = 0.45;
      drawBuildingSprite(ctx, b, ox, oy, color);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = color;
      ctx.setLineDash([2, 2]);
      ctx.strokeRect(ox + 0.5, oy + 0.5, TILE - 1, TILE - 1);
      ctx.setLineDash([]);
      const p = b.workNeeded > 0 ? b.workDone / b.workNeeded : 0;
      px(ctx, ox + 1, oy + TILE - 3, TILE - 2, 2, '#000000aa');
      px(ctx, ox + 1, oy + TILE - 3, Math.round((TILE - 2) * p), 2, '#7cc46a');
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

  // Monster dens your villagers have found.
  for (const d of snap.dens) {
    if (!d.discoveredBy.includes(myRealmId)) continue;
    const ox = d.x * TILE;
    const oy = d.y * TILE;
    px(ctx, ox + 2, oy + 5, 12, 10, '#2a2420');
    px(ctx, ox + 4, oy + 3, 8, 2, '#2a2420');
    px(ctx, ox + 5, oy + 8, 6, 7, '#0a0806');
    px(ctx, ox + 6, oy + 10, 1, 1, '#ff4030');
    px(ctx, ox + 9, oy + 10, 1, 1, '#ff4030');
    for (let i = 0; i < 3; i++) px(ctx, ox + 3 + i * 4, oy + 14, 2, 1, '#e8e0c8');
  }

  // Raids, fires and storms of the last day: pulsing rings.
  const pulse = (performance.now() / 600) % 1;
  for (const inc of snap.incidents) {
    if (inc.realmId !== myRealmId) continue;
    const color = inc.kind === 'raid' ? '#e06a5a' : inc.kind === 'fire' ? '#ff9a30' : '#6ab0e8';
    ctx.strokeStyle = color;
    ctx.globalAlpha = 1 - pulse;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(inc.x * TILE + 8, inc.y * TILE + 8, 6 + pulse * 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Status dots on your own buildings.
  const STATUS_COLORS: Record<string, string> = { working: '#7cc46a', idle: '#e0b450', waiting: '#e0b450', noInput: '#e06a5a', outputFull: '#e06a5a', construction: '#4a8fe0' };
  for (const b of snap.buildings) {
    const c = b.realmId === myRealmId ? STATUS_COLORS[b.status] : undefined;
    if (!c) continue;
    px(ctx, b.x * TILE + 12, b.y * TILE + 1, 3, 3, '#000000');
    px(ctx, b.x * TILE + 12, b.y * TILE + 1, 2, 2, c);
  }

  // Villagers, smoothly walking along their next few tiles.
  const sorted = [...snap.villagers].sort((a, b) => a.y - b.y);
  for (const v of sorted) drawVillager(ctx, v, colorOf(v.realmId), ticksSinceSnapshot, ticksPerTile, v.realmId === myRealmId);

  if (ghost) {
    ctx.fillStyle = ghost.ok ? '#7cc46a55' : '#e06a5a55';
    ctx.fillRect(ghost.x * TILE, ghost.y * TILE, TILE, TILE);
    ctx.strokeStyle = ghost.ok ? '#7cc46a' : '#e06a5a';
    ctx.lineWidth = 1;
    ctx.strokeRect(ghost.x * TILE + 0.5, ghost.y * TILE + 0.5, TILE - 1, TILE - 1);
  }
  ctx.restore();

  // Realm names above huts (drawn unscaled so text stays crisp).
  ctx.font = '11px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  for (const realm of snap.realms) {
    const hut = snap.buildings.find((b) => b.id === realm.hutId);
    if (!hut) continue;
    const sx = (hut.x * TILE + 8 - cam.x) * cam.zoom;
    const sy = (hut.y * TILE - cam.y) * cam.zoom - 6;
    ctx.fillStyle = '#000000aa';
    const w = ctx.measureText(realm.name).width + 8;
    ctx.fillRect(sx - w / 2, sy - 12, w, 15);
    ctx.fillStyle = colorOf(realm.id);
    ctx.fillText(realm.name, sx, sy);
  }
}

function drawVillager(ctx: CanvasRenderingContext2D, v: VillagerView, color: string, sinceTicks: number, ticksPerTile: number, mine: boolean) {
  // Where along the path are we now?
  let fx = v.x;
  let fy = v.y;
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
  const jx = ((v.id * 7) % 9) - 4;
  const jy = ((v.id * 5) % 7) - 3;
  const x = Math.round(fx * TILE + 6 + (v.path.length ? 0 : jx));
  const y = Math.round(fy * TILE + 4 + (v.path.length ? 0 : jy));
  const resting = v.state === 'resting';
  ctx.globalAlpha = resting ? 0.5 : 1;
  const bob = v.path.length && Math.floor((v.mt + sinceTicks) * 2) % 2 ? 1 : 0;
  px(ctx, x + 1, y + bob, 2, 2, '#f0c8a0'); // head
  px(ctx, x, y + 2 + bob, 4, 3, v.sick ? '#7aa860' : color); // body (green when sick)
  px(ctx, x, y + 5, 1, 2, '#3a2a1a'); // legs
  px(ctx, x + 3, y + 5, 1, 2, '#3a2a1a');
  if (v.carrying) px(ctx, x + 3, y + 1 + bob, 3, 3, RESOURCE_COLORS[v.carrying] ?? '#ffffff');
  if (v.state === 'working') px(ctx, x - 1, y + 2 + (Math.floor(sinceTicks) % 2), 1, 2, '#e7e3d8'); // tool
  if (mine && v.state !== 'resting') px(ctx, x + 1, y - 2 + bob, 2, 1, v.striking ? '#e06a5a' : '#ffffffaa');
  if (v.striking) px(ctx, x + 4, y - 3, 1, 4, '#e06a5a'); // a raised fist
  ctx.globalAlpha = 1;
}
