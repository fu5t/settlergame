// Stress and robustness harness. Pushes the sim hard and checks that it stays valid.
//   npx tsx packages/sim/harness/stress.ts [mode] [seeds] [days]
// Modes: fuzz (garbage commands), long (many days, many seeds), save (save/load cycles + determinism),
//        scale (more realms/villagers, tick cost), grand (world map years + grand command fuzz), all.
import { checkUnlocks } from '../src/unlocks';
import { addBuilding, addRealm, applyCommand, applyGrandCommand, botTurn, createGrandWorld, createWorld, defaultConfig, defaultGrandConfig, restoreGrand, restoreWorld, runGrandDays, runTicks, serializeGrand, serializeWorld, spawnPlayer, spawnVillager, type World } from '../src/index';
import { badNumbers, fuzzCommand, fuzzGrandCommand, worldProblems, grandProblems, Rand } from './stresslib';

const mode = process.argv[2] ?? 'all';
const seeds = Number(process.argv[3] ?? 4);
const days = Number(process.argv[4] ?? 60);
let failures = 0;
const fail = (msg: string): void => { failures++; if (failures < 40) console.log('  FAIL', msg); };

function village(seed: number, realms = 3): World {
  const w = createWorld(seed, defaultConfig());
  for (let i = 0; i < realms; i++) addRealm(w, { owner: `p${i}`, name: `R${i}` });
  return w;
}
function play(w: World, d: number, each?: (day: number) => void): number {
  const step = w.config.work.reassignEveryTicks;
  const tpd = w.config.time.ticksPerDay;
  let worst = 0;
  for (let t = 0; t < d * tpd; t += step) {
    for (const r of w.realms) botTurn(w, r);
    const s = performance.now();
    runTicks(w, step);
    worst = Math.max(worst, (performance.now() - s) / step);
    if ((t + step) % tpd === 0) each?.((t + step) / tpd);
  }
  return worst;
}
function check(w: World, label: string): void {
  for (const p of [...badNumbers(w, 'world'), ...worldProblems(w)].slice(0, 5)) fail(`${label}: ${p}`);
}

if (mode === 'fuzz' || mode === 'all') {
  console.log('== fuzz: random and garbage commands mixed into normal play');
  for (let s = 1; s <= seeds; s++) {
    const w = village(s);
    const rand = new Rand(s * 7919);
    let ok = 0, sent = 0;
    play(w, days, (day) => {
      for (let i = 0; i < 40; i++) {
        const cmd = fuzzCommand(w, rand);
        sent++;
        try { if (applyCommand(w, cmd).ok) ok++; } catch (e) { fail(`seed ${s} day ${day} threw on ${JSON.stringify(cmd).slice(0, 160)}: ${(e as Error).message}`); }
      }
      if (day % 5 === 0) check(w, `seed ${s} day ${day}`);
    });
    try { restoreWorld(serializeWorld(w)); } catch (e) { fail(`seed ${s} save after fuzz: ${(e as Error).message}`); }
    console.log(`  seed ${s}: ${sent} commands, ${ok} accepted, villagers ${w.villagers.length}`);
  }
}

if (mode === 'long' || mode === 'all') {
  console.log(`== long: ${seeds} seeds x ${days * 4} days, 4 bot realms`);
  for (let s = 1; s <= seeds; s++) {
    const w = village(100 + s, 4);
    const sizes: number[] = [];
    const t0 = performance.now();
    const worst = play(w, days * 4, (day) => { if (day % 20 === 0) { check(w, `seed ${100 + s} day ${day}`); sizes.push(Math.round(serializeWorld(w).length / 1024)); } });
    const ms = (performance.now() - t0) / (days * 4 * w.config.time.ticksPerDay);
    const coin = w.realms.map((r) => Math.round(r.stock.coin ?? 0)).join('/');
    console.log(`  seed ${100 + s}: ${w.villagers.length} villagers, ${w.buildings.length} buildings, ${ms.toFixed(3)} ms/tick (worst batch ${worst.toFixed(2)}), save KB ${sizes.join(' ')}, coin ${coin}, log ${w.log.length}`);
  }
}

if (mode === 'save' || mode === 'all') {
  console.log('== save: save/load every day vs uninterrupted run (must match exactly)');
  for (let s = 1; s <= seeds; s++) {
    const a = village(200 + s);
    let b = restoreWorld(serializeWorld(village(200 + s)));
    const step = a.config.work.reassignEveryTicks;
    const tpd = a.config.time.ticksPerDay;
    let diverged = -1;
    for (let d = 1; d <= days && diverged < 0; d++) {
      for (let t = 0; t < tpd; t += step) {
        for (const r of a.realms) botTurn(a, r);
        runTicks(a, step);
        for (const r of b.realms) botTurn(b, r);
        runTicks(b, step);
      }
      b = restoreWorld(serializeWorld(b));
      if (serializeWorld(a) !== serializeWorld(b)) diverged = d;
    }
    if (diverged >= 0) {
      const ja = JSON.parse(serializeWorld(a)) as Record<string, unknown>, jb = JSON.parse(serializeWorld(b)) as Record<string, unknown>;
      const keys = Object.keys(ja).filter((k) => JSON.stringify(ja[k]) !== JSON.stringify(jb[k]));
      fail(`seed ${200 + s}: save/load run diverged on day ${diverged} (fields ${keys.join(', ')})`);
    } else console.log(`  seed ${200 + s}: identical after ${days} days with ${days} save/load cycles (${Math.round(serializeWorld(a).length / 1024)} KB)`);
  }
}

if (mode === 'scale' || mode === 'all') {
  console.log('== scale: tick cost as the world grows');
  for (const [realms, people] of [[2, 100], [4, 300], [8, 600], [12, 1000], [16, 1500]] as const) {
    const config = defaultConfig();
    config.storage.base.food = 1e9;
    config.unrest.desertAt = 101;
    const w = createWorld(realms, config);
    for (let i = 0; i < realms; i++) addRealm(w, { owner: `p${i}`, name: `R${i}` });
    let r = 0;
    while (w.villagers.length < people) spawnVillager(w, w.realms[r++ % realms]!);
    for (const realm of w.realms) realm.stock.grain = 1e6;
    play(w, 5);
    const t0 = performance.now();
    play(w, 5);
    const ms = (performance.now() - t0) / (5 * w.config.time.ticksPerDay);
    const heap = Math.round(process.memoryUsage().heapUsed / 1048576);
    const t1 = performance.now();
    const json = serializeWorld(w);
    restoreWorld(json);
    const saveMs = performance.now() - t1;
    check(w, `scale ${realms}x${people}`);
    console.log(`  ${realms} realms, ${w.villagers.length} villagers, ${w.buildings.length} buildings: ${ms.toFixed(3)} ms/tick, save ${Math.round(json.length / 1024)} KB in ${saveMs.toFixed(0)} ms, heap ${heap} MB`);
  }
}

if (mode === 'grand' || mode === 'all') {
  console.log('== grand: world map years, save/load, command fuzz');
  for (let s = 1; s <= seeds; s++) {
    let g = createGrandWorld(s, defaultGrandConfig());
    for (let i = 0; i < 4; i++) spawnPlayer(g, `p${i}`, `V${i}`);
    const rand = new Rand(s * 31);
    const t0 = performance.now();
    const years = Math.max(1, Math.round(days / 6));
    let sent = 0, ok = 0;
    for (let y = 0; y < years; y++) {
      for (let m = 0; m < 12; m++) {
        runGrandDays(g, 30);
        for (let i = 0; i < 20; i++) {
          const cmd = fuzzGrandCommand(g, rand);
          sent++;
          try { if (applyGrandCommand(g, cmd).ok) ok++; } catch (e) { fail(`grand seed ${s} y${y} threw on ${JSON.stringify(cmd).slice(0, 160)}: ${(e as Error).message}`); }
        }
      }
      for (const p of [...badNumbers(g, 'grand'), ...grandProblems(g)].slice(0, 5)) fail(`grand seed ${s} year ${y}: ${p}`);
      const a = serializeGrand(g);
      g = restoreGrand(a);
      if (serializeGrand(g) !== a) fail(`grand seed ${s} year ${y}: save/load changed the world`);
    }
    const ms = (performance.now() - t0) / (years * 360);
    console.log(`  seed ${s}: ${years} years, ${ms.toFixed(2)} ms/day, nations alive ${g.nations.filter((n) => n.alive).length}, armies ${g.armies.length}, wars ${g.wars.length}, save ${Math.round(serializeGrand(g).length / 1024)} KB, cmds ${ok}/${sent} ok`);
  }
}

if (mode === 'war' || mode === 'all') {
  console.log('== war: big armies marching on each other plus busy monster dens');
  for (const soldiers of [20, 60, 120]) {
    const config = defaultConfig();
    config.storage.base.food = 1e9;
    config.unrest.desertAt = 101;
    config.monsters.densPerRealm = 4;
    const w = createWorld(soldiers, config);
    for (let i = 0; i < 4; i++) addRealm(w, { owner: `p${i}`, name: `R${i}` });
    let r = 0;
    while (w.villagers.length < 4 * (soldiers + 30)) spawnVillager(w, w.realms[r++ % 4]!);
    for (const realm of w.realms) {
      realm.stock.grain = 1e6;
      const hut = w.buildings.find((b) => b.id === realm.hutId)!;
      addBuilding(w, realm.id, 'watchtower', hut.x + 2, hut.y + 3, true);
      checkUnlocks(w, realm);
      const res = applyCommand(w, { type: 'SetWorkforce', actor: realm.owner, realmId: realm.id, jobs: { guard: soldiers } });
      if (!res.ok) fail(`war setup: ${res.error}`);
    }
    runTicks(w, 20);
    for (let i = 0; i < 4; i++) {
      const a = w.realms[i]!, b = w.realms[(i + 1) % 4]!;
      applyCommand(w, { type: 'Alliance', actor: a.owner, realmId: a.id, to: b.id, action: 'war' });
      for (const sq of a.squads) applyCommand(w, { type: 'SquadOrder', actor: a.owner, realmId: a.id, squadId: sq.id, order: { kind: 'attack', targetRealm: b.id } });
    }
    for (const d of w.dens) d.threat = w.config.monsters.maxThreat;
    const before = w.villagers.length;
    const t0 = performance.now();
    let worst = 0;
    const ticks = 3 * w.config.time.ticksPerDay;
    for (let t = 0; t < ticks; t += 10) {
      const s = performance.now();
      runTicks(w, 10);
      worst = Math.max(worst, (performance.now() - s) / 10);
    }
    check(w, `war ${soldiers}`);
    const squads = w.realms.reduce((n, x) => n + x.squads.length, 0);
    console.log(`  4 x ${soldiers} soldiers (${squads} squads): ${((performance.now() - t0) / ticks).toFixed(3)} ms/tick, worst ${worst.toFixed(2)} ms, fights ${w.fights.length}, battles ${(w.battles ?? []).length}, villagers ${before} -> ${w.villagers.length}`);
  }
}

if (mode === 'edge' || mode === 'all') {
  console.log('== edge: an event every day, empty villages, zero and huge stocks');
  const cases: [string, (w: World) => void, (w: World, day: number) => void][] = [
    ['events every day', (w) => { w.config.events.dailyChance = 1; }, () => {}],
    ['village emptied', () => {}, (w, day) => { if (day === 5) w.villagers = w.villagers.filter((v) => v.realmId !== w.realms[0]!.id); }],
    ['stock zeroed daily', () => {}, (w) => { for (const r of w.realms) for (const k of Object.keys(r.stock)) r.stock[k] = 0; }],
    ['huge stock', () => {}, (w, day) => { if (day === 1) for (const r of w.realms) for (const k of Object.keys(w.config.resources)) r.stock[k] = 1e12; }],
    ['monster swarm', (w) => { w.config.monsters.densPerRealm = 8; }, (w) => { for (const d of w.dens) d.threat = w.config.monsters.maxThreat; }],
  ];
  for (const [name, setup, daily] of cases) {
    for (let s = 1; s <= Math.min(seeds, 2); s++) {
      const config = defaultConfig();
      const w = createWorld(300 + s, config);
      setup(w);
      for (let i = 0; i < 3; i++) addRealm(w, { owner: `p${i}`, name: `R${i}` });
      try {
        play(w, Math.min(days, 40), (day) => { daily(w, day); if (day % 5 === 0) check(w, `${name} seed ${s} day ${day}`); });
        restoreWorld(serializeWorld(w));
      } catch (e) { fail(`${name} seed ${s} threw: ${(e as Error).stack?.split('\n').slice(0, 3).join(' | ')}`); }
    }
    console.log(`  ${name}: done`);
  }
}

console.log(failures ? `${failures} problems found` : 'no problems found');
process.exitCode = failures ? 1 : 0;
