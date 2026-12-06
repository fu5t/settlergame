// World map generation for the grand campaign: a seeded fantasy continent
// split into provinces and sea zones, with terrain, peoples, faiths, goods
// and magic. Same seed and config -> the same map, every time.
import type { GMap, GTerrain, Province } from '@game/shared';
import { makeRng } from '../rng';
import type { GrandConfig } from './config';
import { placeName, seaName } from './names';

type Rng = () => number;

/** Smooth value noise on a w x h grid with features about `scale` cells apart. */
function valueNoise(rng: Rng, w: number, h: number, scale: number): Float32Array {
  const gw = Math.ceil(w / scale) + 2;
  const gh = Math.ceil(h / scale) + 2;
  const lattice = new Float32Array(gw * gh);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rng();
  const out = new Float32Array(w * h);
  const s = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < h; y++) {
    const fy = y / scale;
    const y0 = Math.floor(fy);
    const ty = s(fy - y0);
    for (let x = 0; x < w; x++) {
      const fx = x / scale;
      const x0 = Math.floor(fx);
      const tx = s(fx - x0);
      const a = lattice[y0 * gw + x0]!;
      const b = lattice[y0 * gw + x0 + 1]!;
      const c = lattice[(y0 + 1) * gw + x0]!;
      const d = lattice[(y0 + 1) * gw + x0 + 1]!;
      out[y * w + x] = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
    }
  }
  return out;
}

/** Tiny binary heap of [cost, cell, owner]. */
class Heap {
  private items: [number, number, number][] = [];
  get size(): number {
    return this.items.length;
  }
  push(item: [number, number, number]): void {
    const a = this.items;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p]![0] <= a[i]![0]) break;
      [a[p], a[i]] = [a[i]!, a[p]!];
      i = p;
    }
  }
  pop(): [number, number, number] {
    const a = this.items;
    const top = a[0]!;
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l]![0] < a[m]![0]) m = l;
        if (r < a.length && a[r]![0] < a[m]![0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i]!, a[m]!];
        i = m;
      }
    }
    return top;
  }
}

function weighted<T extends string>(rng: Rng, weights: Partial<Record<T, number>>): T | null {
  const entries = Object.entries(weights) as [T, number][];
  const total = entries.reduce((s, [, w]) => s + w, 0);
  if (total <= 0) return null;
  let r = rng() * total;
  for (const [k, w] of entries) {
    r -= w;
    if (r <= 0) return k;
  }
  return entries[entries.length - 1]![0];
}

export interface GeneratedMap {
  map: GMap;
  provinces: Province[];
}

/** Generate the continent: terrain, provinces, sea zones, regions, peoples, faiths, goods and magic. */
export function generateMap(seed: number, cfg: GrandConfig): GeneratedMap {
  const rng = makeRng(seed ^ 0x5eed);
  const { w, h } = cfg.map;
  const N = w * h;
  const order = cfg.terrainOrder;
  const code = (t: GTerrain) => order.indexOf(t);

  // 1. Height: noise plus a few continent blobs, falling to sea at the edges.
  const n1 = valueNoise(rng, w, h, 26);
  const n2 = valueNoise(rng, w, h, 11);
  const n3 = valueNoise(rng, w, h, 5);
  const blobs = Array.from({ length: 3 + Math.floor(rng() * 2) }, () => ({
    x: w * (0.2 + rng() * 0.6),
    y: h * (0.2 + rng() * 0.6),
    r: Math.min(w, h) * (0.28 + rng() * 0.22),
  }));
  const height = new Float32Array(N);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let mask = 0;
      for (const b of blobs) mask = Math.max(mask, 1 - Math.hypot((x - b.x) / b.r, ((y - b.y) / b.r) * 1.2));
      const edge = Math.min(x, y, w - 1 - x, h - 1 - y) / 10;
      height[i] = 0.5 * n1[i]! + 0.3 * n2[i]! + 0.2 * n3[i]! + Math.max(0, mask) * 0.7 - (edge < 1 ? (1 - edge) * 0.8 : 0);
    }
  }
  const sorted = Array.from(height).sort((a, b) => a - b);
  const sea = sorted[Math.floor(N * cfg.map.seaLevel)]!;
  const landHeights = sorted.filter((v) => v >= sea);
  const q = (share: number) => landHeights[Math.floor(landHeights.length * share)] ?? Infinity;
  const mountainAt = q(0.92);
  const hillAt = q(0.8);
  const lowAt = q(0.3);

  // 2. Climate: cold to the north, moisture from noise (both as percentiles over the land, so shares are stable).
  const moistRaw = valueNoise(rng, w, h, 18);
  const tnoise = valueNoise(rng, w, h, 20);
  const landIdx: number[] = [];
  for (let i = 0; i < N; i++) if (height[i]! >= sea) landIdx.push(i);
  const pct = (vals: (i: number) => number) => {
    const out = new Float32Array(N);
    const idx = [...landIdx].sort((a, b) => vals(a) - vals(b));
    idx.forEach((i, k) => (out[i] = k / idx.length));
    return out;
  };
  const moist = pct((i) => moistRaw[i]!);
  const temp = pct((i) => 0.7 * (Math.floor(i / w) / h) + 0.3 * tnoise[i]!);
  const terrain = new Array<number>(N);
  for (let i = 0; i < N; i++) {
    const hv = height[i]!;
    if (hv < sea) {
      terrain[i] = code('ocean');
      continue;
    }
    const tp = temp[i]!;
    const m = moist[i]!;
    let t: GTerrain;
    if (hv >= mountainAt) t = 'mountains';
    else if (hv >= hillAt) t = 'hills';
    else if (tp < 0.1) t = 'tundra';
    else if (m > 0.88 && hv < lowAt) t = 'marsh';
    else if (m < 0.12 && tp > 0.5) t = 'desert';
    else if (m < 0.26) t = 'steppe';
    else if (m > 0.66) t = 'forest';
    else if (m > 0.46 && tp > 0.25) t = 'farmland';
    else t = 'plains';
    terrain[i] = code(t);
  }
  // Lakes: water not connected to the map edge.
  const ocean = new Uint8Array(N);
  const stack: number[] = [];
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
  while (stack.length) {
    const i = stack.pop()!;
    if (ocean[i] || terrain[i] !== code('ocean')) continue;
    ocean[i] = 1;
    const x = i % w;
    const y = (i - x) / w;
    if (x > 0) stack.push(i - 1);
    if (x < w - 1) stack.push(i + 1);
    if (y > 0) stack.push(i - w);
    if (y < h - 1) stack.push(i + w);
  }
  for (let i = 0; i < N; i++) if (terrain[i] === code('ocean') && !ocean[i]) terrain[i] = code('lake');
  const isWater = (i: number) => terrain[i] === code('ocean') || terrain[i] === code('lake');

  // 3. Provinces: seeds spaced apart, grown over the land (rough ground grows slower).
  const prov = new Array<number>(N).fill(-1);
  const grow = (water: boolean, spacing: number, firstId: number): number => {
    const cells: number[] = [];
    for (let i = 0; i < N; i++) if (isWater(i) === water) cells.push(i);
    for (let i = cells.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [cells[i], cells[j]] = [cells[j]!, cells[i]!];
    }
    const seeds: number[] = [];
    const bucket = new Map<number, number[]>();
    const bs = Math.ceil(spacing * 1.4);
    const key = (x: number, y: number) => Math.floor(y / bs) * 10000 + Math.floor(x / bs);
    for (const i of cells) {
      const x = i % w;
      const y = (i - x) / w;
      const t = order[terrain[i]!]!;
      const sp = water ? spacing : spacing * (t === 'mountains' || t === 'desert' || t === 'tundra' ? 1.3 : 1);
      let ok = true;
      for (let dy = -1; dy <= 1 && ok; dy++) {
        for (let dx = -1; dx <= 1 && ok; dx++) {
          for (const s of bucket.get(key(x + dx * bs, y + dy * bs)) ?? []) {
            const sx = s % w;
            const sy = (s - sx) / w;
            if (Math.hypot(sx - x, sy - y) < sp) {
              ok = false;
              break;
            }
          }
        }
      }
      if (!ok) continue;
      seeds.push(i);
      const k = key(x, y);
      if (!bucket.has(k)) bucket.set(k, []);
      bucket.get(k)!.push(i);
    }
    let next = firstId;
    const heap = new Heap();
    const best = new Float64Array(N).fill(Infinity);
    const start = (cell: number) => {
      const id = next++;
      best[cell] = 0;
      heap.push([0, cell, id]);
    };
    const flood = () => {
      while (heap.size) {
        const [c, i, id] = heap.pop();
        if (prov[i] !== -1) continue;
        prov[i] = id;
        const x = i % w;
        const y = (i - x) / w;
        const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
        for (const j of nb) {
          if (j < 0 || prov[j] !== -1 || isWater(j) !== water) continue;
          const nc = c + (water ? 1 : cfg.terrains[order[terrain[j]!]!].growCost) * (0.85 + rng() * 0.3);
          if (nc < best[j]!) {
            best[j] = nc;
            heap.push([nc, j, id]);
          }
        }
      }
    };
    for (const s of seeds) start(s);
    flood();
    // Islands or lakes that no seed reached get a province of their own.
    for (const i of cells) {
      if (prov[i] === -1) {
        start(i);
        flood();
      }
    }
    return next;
  };
  const landEnd = grow(false, cfg.map.provinceSpacing, 0);
  const seaEnd = grow(true, cfg.map.seaSpacing, landEnd);

  // 4. Merge provinces that came out too small into their biggest neighbour (same kind).
  const countCells = () => {
    const c = new Array<number>(seaEnd).fill(0);
    for (let i = 0; i < N; i++) c[prov[i]!]! += 1;
    return c;
  };
  let counts = countCells();
  for (let pass = 0; pass < 3; pass++) {
    for (let id = 0; id < seaEnd; id++) {
      if (counts[id] === 0 || counts[id]! >= cfg.map.minProvinceCells) continue;
      const border = new Map<number, number>();
      for (let i = 0; i < N; i++) {
        if (prov[i] !== id) continue;
        const x = i % w;
        const y = (i - x) / w;
        for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
          if (j < 0) continue;
          const o = prov[j]!;
          if (o !== id && isWater(j) === isWater(i)) border.set(o, (border.get(o) ?? 0) + 1);
        }
      }
      let target = -1;
      let most = 0;
      for (const [o, n] of border) if (n > most) [target, most] = [o, n];
      if (target < 0) continue;
      for (let i = 0; i < N; i++) if (prov[i] === id) prov[i] = target;
    }
    counts = countCells();
  }
  // Renumber 0..n-1 (land first, then sea).
  const remap = new Map<number, number>();
  for (let id = 0; id < seaEnd; id++) if (counts[id]! > 0) remap.set(id, remap.size);
  for (let i = 0; i < N; i++) prov[i] = remap.get(prov[i]!)!;
  const total = remap.size;

  // 5. Province records: terrain, centre, size, neighbours.
  const tally = Array.from({ length: total }, () => new Map<number, number>());
  const sx = new Float64Array(total);
  const sy = new Float64Array(total);
  const size = new Array<number>(total).fill(0);
  const nbs = Array.from({ length: total }, () => new Set<number>());
  const coast = new Uint8Array(total);
  for (let i = 0; i < N; i++) {
    const p = prov[i]!;
    const x = i % w;
    const y = (i - x) / w;
    tally[p]!.set(terrain[i]!, (tally[p]!.get(terrain[i]!) ?? 0) + 1);
    sx[p]! += x;
    sy[p]! += y;
    size[p]! += 1;
    for (const j of [x < w - 1 ? i + 1 : -1, y < h - 1 ? i + w : -1]) {
      if (j < 0) continue;
      const o = prov[j]!;
      if (o === p) continue;
      nbs[p]!.add(o);
      nbs[o]!.add(p);
      if (isWater(i) !== isWater(j)) {
        if (!isWater(i)) coast[p] = 1;
        else coast[o] = 1;
      }
    }
  }
  const usedNames = new Set<string>();
  const provinces: Province[] = [];
  for (let p = 0; p < total; p++) {
    let best = -1;
    let most = -1;
    for (const [t, n] of tally[p]!) if (n > most) [best, most] = [t, n];
    const t = order[best]!;
    const isSea = t === 'ocean' || t === 'lake';
    // The centre is the cell of this province closest to the average position.
    let cx = sx[p]! / size[p]!;
    let cy = sy[p]! / size[p]!;
    let bestD = Infinity;
    let bx = 0;
    let by = 0;
    for (let i = 0; i < N; i++) {
      if (prov[i] !== p) continue;
      const x = i % w;
      const y = (i - x) / w;
      const d = (x - cx) ** 2 + (y - cy) ** 2;
      if (d < bestD) [bestD, bx, by] = [d, x, y];
    }
    cx = bx;
    cy = by;
    provinces.push({
      id: p,
      name: isSea ? seaName(rng, usedNames) : '',
      sea: isSea,
      terrain: t,
      cx,
      cy,
      cells: size[p]!,
      neighbors: [...nbs[p]!].sort((a, b) => a - b),
      coastal: !isSea && coast[p] === 1,
      region: -1,
      dev: { tax: 0, prod: 0, man: 0 },
      race: '',
      sub: '',
      religion: '',
      good: '',
      magic: {},
      site: null,
      owner: null,
      lord: null,
      controller: null,
      cores: [],
      claims: [],
      buildings: [],
      building: null,
      unrest: 0,
      devastation: 0,
      fort: 0,
      lair: null,
      revolt: null,
    });
  }
  const land = provinces.filter((p) => !p.sea);
  const landNb = (p: Province) => p.neighbors.filter((n) => !provinces[n]!.sea);

  // 6. Regions: groups of nearby provinces.
  {
    const order2 = land.map((p) => p.id);
    for (let i = order2.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [order2[i], order2[j]] = [order2[j]!, order2[i]!];
    }
    const hop = new Map<number, number>();
    const seeds: number[] = [];
    const gap = Math.max(2, Math.round(Math.sqrt(cfg.map.regionSize)));
    for (const id of order2) {
      if ((hop.get(id) ?? Infinity) < gap) continue;
      seeds.push(id);
      const q2 = [id];
      hop.set(id, 0);
      while (q2.length) {
        const c = q2.shift()!;
        const d = hop.get(c)!;
        if (d >= gap) continue;
        for (const n of landNb(provinces[c]!)) if ((hop.get(n) ?? Infinity) > d + 1) {
          hop.set(n, d + 1);
          q2.push(n);
        }
      }
    }
    const queue = seeds.map((s, r) => [s, r] as [number, number]);
    for (const [s, r] of queue) provinces[s]!.region = r;
    while (queue.length) {
      const [c, r] = queue.shift()!;
      for (const n of landNb(provinces[c]!)) {
        if (provinces[n]!.region !== -1) continue;
        provinces[n]!.region = r;
        queue.push([n, r]);
      }
    }
    let extra = seeds.length;
    for (const p of land) if (p.region === -1) p.region = extra++;
  }

  // 7. Peoples: race homelands grow over the land they like, each a subrace and faith.
  {
    const races = Object.keys(cfg.homelands);
    const suit = (race: string, t: GTerrain) => cfg.homelands[race]!.terrain[t] ?? 0.2;
    const quota: Record<string, number> = {};
    for (const r of races) quota[r] = Math.round(cfg.homelands[r]!.share * land.length);
    const heap = new Heap();
    const homeSub: string[] = [];
    const homeFaith: string[] = [];
    const homeRace: string[] = [];
    const taken = new Set<number>();
    for (const race of races) {
      const nSeeds = Math.max(1, Math.round(quota[race]! / 9));
      for (let k = 0; k < nSeeds; k++) {
        const weights: Record<string, number> = {};
        for (const p of land) if (!taken.has(p.id)) weights[String(p.id)] = suit(race, p.terrain) ** 2;
        const pickId = weighted(rng, weights);
        if (pickId === null) break;
        const pid = Number(pickId);
        taken.add(pid);
        const home = homeRace.length;
        homeRace.push(race);
        const subs = Object.keys(cfg.peoples.kinds[race]!.subraces);
        homeSub.push(cfg.homelands[race]!.subByTerrain[provinces[pid]!.terrain] ?? subs[Math.floor(rng() * subs.length)]!);
        const faiths = Object.entries(cfg.religions).filter(([, r]) => r.races.includes(race)).map(([id]) => id);
        const roll = rng();
        homeFaith.push(roll < 0.03 ? 'hollow' : roll < 0.13 && race !== 'orcs' ? 'reason' : faiths[0] ?? 'radiance');
        heap.push([0, pid, home]);
      }
    }
    const homeOf = new Map<number, number>();
    const filled: Record<string, number> = {};
    while (heap.size) {
      const [c, pid, home] = heap.pop();
      if (homeOf.has(pid)) continue;
      const race = homeRace[home]!;
      if ((filled[race] ?? 0) >= quota[race]! * 1.15 && c > 0) continue;
      homeOf.set(pid, home);
      filled[race] = (filled[race] ?? 0) + 1;
      for (const n of landNb(provinces[pid]!)) {
        if (homeOf.has(n)) continue;
        heap.push([c + 1 / (0.3 + suit(race, provinces[n]!.terrain)) + rng() * 0.3, n, home]);
      }
    }
    // Anything left (islands, leftovers) takes the people of its nearest assigned neighbour, or humans.
    for (let pass = 0; pass < 5; pass++) {
      for (const p of land) {
        if (homeOf.has(p.id)) continue;
        const n = landNb(p).find((x) => homeOf.has(x));
        if (n !== undefined) homeOf.set(p.id, homeOf.get(n)!);
      }
    }
    for (const p of land) {
      const home = homeOf.get(p.id);
      if (home === undefined) {
        p.race = 'humans';
        p.sub = cfg.homelands.humans!.subByTerrain[p.terrain] ?? 'lowlanders';
        p.religion = 'radiance';
        continue;
      }
      p.race = homeRace[home]!;
      // Within a homeland, most provinces share the subrace; terrain sometimes shifts it.
      const bySub = cfg.homelands[p.race]!.subByTerrain[p.terrain];
      p.sub = bySub && rng() < 0.3 ? bySub : homeSub[home]!;
      p.religion = rng() < 0.06 ? (rng() < 0.6 ? 'reason' : 'hollow') : homeFaith[home]!;
    }
  }

  // 8. Development, goods, magic, names.
  for (const p of land) {
    const td = cfg.terrains[p.terrain];
    p.dev = {
      tax: Math.max(1, td.dev[0] + Math.floor(rng() * 3) - 1),
      prod: Math.max(1, td.dev[1] + Math.floor(rng() * 3) - 1 + (p.coastal ? 1 : 0)),
      man: Math.max(1, td.dev[2] + Math.floor(rng() * 3) - 1),
    };
    p.good = weighted(rng, p.coastal ? { ...td.goods, fish: (td.goods.fish ?? 0) + 2 } : td.goods) ?? 'grain';
    const magic: Record<string, number> = {};
    for (const [s, v] of Object.entries(td.magic)) magic[s] = v;
    for (const s of Object.keys(cfg.schools)) {
      if (cfg.schools[s]!.kind !== 'magic') continue;
      if (rng() < 0.12) magic[s] = (magic[s] ?? 0) + 1;
    }
    const faithMagic = { radiance: 'faith', verdance: 'nature', ancestors: 'earth', spirits: 'storm', hollow: 'shadow', reason: 'artifice' } as Record<string, string>;
    const fm = faithMagic[p.religion];
    if (fm && rng() < 0.3) magic[fm] = (magic[fm] ?? 0) + 1;
    for (const s of Object.keys(magic)) magic[s] = Math.min(3, magic[s]!);
    p.magic = magic;
    p.fort = td.fort;
    p.name = placeName(rng, p.race, usedNames);
  }
  // 9. Places of power: one province each, where its school is already strong.
  for (const [id, wd] of Object.entries(cfg.wonders)) {
    const weights: Record<string, number> = {};
    for (const p of land) if (!p.site) weights[String(p.id)] = 0.2 + (p.magic[wd.school] ?? 0) ** 2;
    const pid = weighted(rng, weights);
    if (pid === null) continue;
    const p = provinces[Number(pid)]!;
    p.site = id;
    p.magic[wd.school] = Math.min(3, (p.magic[wd.school] ?? 0) + wd.power);
  }

  return { map: { w, h, prov, terrain }, provinces };
}
