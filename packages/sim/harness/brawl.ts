// Combat-feel test realm: no village, no world map, just two sides of individual fighters on open ground.
// Many variants of the fight rules run against the same scenarios and seeds; each gets "feel" numbers
// (how often you see a blow land, how often a blow visibly does something, whether men fall through the
// fight or all at the end, back-and-forth, upsets, balance drift against today's rules) and a score.
//   npx tsx packages/sim/harness/brawl.ts [seeds=60]
// It is a model of the real engine (sim/src/battle.ts + engage.ts), not the engine itself; the winner's
// rules are then built into the engine and checked with the real game in brawlReal.ts.

type V = {
  name: string;
  /** 'dps': today's rules (damage drips every tick). 'swing': a blow every cycle (windup, strike, recover). */
  mode: 'dps' | 'swing';
  windup: number;
  recover: number;
  /** Who takes a blow: 'fresh' = the freshest in reach steps up (today); 'target' = whoever was swung at. */
  victim: 'fresh' | 'target' | 'cover';
  /** Damage spread: 0 = every blow the same; misses/glances/crits come from it. */
  spread: number;
  miss: number;
  crit: number;
  /** Knockback in tiles for a blow worth a whole even-fight share; 0 = none. */
  knock: number;
  /** A solid blow (share of max hp) during the victim's windup cancels his swing. 0 = off. */
  stagger: number;
  /** Charge: first blow after running in (x this much, and knocks down for these ticks). 1 = off. */
  charge: number;
  down: number;
  /** Soldiers may leave their slot this far to reach a foe (today 0.75); spring pulls them back. */
  roam: number;
  spring: number;
  /** Bodies push apart below this distance (tiles); 0 = they stack. */
  sep: number;
  /** Shield bearers block this share of blows from the front. */
  block: number;
};

const BASE: V = { name: 'today (dps, slots)', mode: 'dps', windup: 0, recover: 0, victim: 'fresh', spread: 0, miss: 0, crit: 0, knock: 0, stagger: 0, charge: 1, down: 0, roam: 0.75, spring: 0, sep: 0, block: 0 };
const SW: V = { ...BASE, name: 'swing only', mode: 'swing', windup: 5, recover: 9 };
const VARIANTS: V[] = [
  BASE,
  SW,
  { ...SW, name: 'swing + target victim', victim: 'target' },
  { ...SW, name: 'swing + spread', victim: 'target', spread: 0.3, miss: 0.12, crit: 0.1 },
  { ...SW, name: 'swing + knockback', victim: 'target', knock: 0.9, roam: 1.5, spring: 0.08, sep: 0.4 },
  { ...SW, name: 'swing + stagger', victim: 'target', stagger: 0.06 },
  { ...SW, name: 'swing + charge', victim: 'target', charge: 2.5, down: 20 },
  { ...SW, name: 'free roam (no slots)', victim: 'target', roam: 4, spring: 0.01, sep: 0.4 },
  { ...SW, name: 'fast jabs (3+5)', victim: 'target', windup: 3, recover: 5, spread: 0.3, miss: 0.12, crit: 0.1, knock: 0.9, roam: 1.5, spring: 0.08, sep: 0.4, stagger: 0.06 },
  { ...SW, name: 'heavy blows (9+15)', victim: 'target', windup: 9, recover: 15, spread: 0.3, miss: 0.12, crit: 0.1, knock: 0.9, roam: 1.5, spring: 0.08, sep: 0.4, stagger: 0.06 },
  { ...SW, name: 'TABG mix', victim: 'target', windup: 6, recover: 10, spread: 0.3, miss: 0.12, crit: 0.1, knock: 1.1, roam: 1.5, spring: 0.08, sep: 0.42, stagger: 0.06, charge: 2.5, down: 20, block: 0.25 },
  { ...SW, name: 'TABG mix, loose', victim: 'target', windup: 6, recover: 10, spread: 0.3, miss: 0.12, crit: 0.1, knock: 1.1, roam: 3, spring: 0.03, sep: 0.42, stagger: 0.06, charge: 2.5, down: 20, block: 0.25 },
  { ...SW, name: 'TABG mix, wild', victim: 'target', windup: 6, recover: 10, spread: 0.5, miss: 0.2, crit: 0.15, knock: 1.6, roam: 2, spring: 0.06, sep: 0.42, stagger: 0.04, charge: 3, down: 30, block: 0.25 },
  { ...SW, name: 'Bannerlord mix (tight)', victim: 'target', windup: 7, recover: 11, spread: 0.2, miss: 0.1, crit: 0.08, knock: 0.6, roam: 1, spring: 0.12, sep: 0.42, stagger: 0.08, charge: 2, down: 15, block: 0.35 },
  { ...SW, name: 'cover (mates step in)', victim: 'cover' },
  { ...SW, name: 'heavy + cover + soft knock', victim: 'cover', windup: 8, recover: 12, spread: 0.35, miss: 0.12, crit: 0.1, knock: 0.35, roam: 1.5, spring: 0.08, sep: 0.42, stagger: 0.06, charge: 2.5, down: 20, block: 0.3 },
  { ...SW, name: 'mid + cover + soft knock', victim: 'cover', windup: 6, recover: 10, spread: 0.35, miss: 0.12, crit: 0.1, knock: 0.35, roam: 1.5, spring: 0.08, sep: 0.42, stagger: 0.06, charge: 2.5, down: 20, block: 0.3 },
  { ...SW, name: 'mid + cover + wild spread', victim: 'cover', windup: 6, recover: 10, spread: 0.5, miss: 0.18, crit: 0.14, knock: 0.35, roam: 1.5, spring: 0.08, sep: 0.42, stagger: 0.06, charge: 2.5, down: 20, block: 0.3 },
  { ...SW, name: 'mid + cover + hard knock', victim: 'cover', windup: 6, recover: 10, spread: 0.35, miss: 0.12, crit: 0.1, knock: 0.7, roam: 1.5, spring: 0.12, sep: 0.42, stagger: 0.06, charge: 2.5, down: 20, block: 0.3 },
  { ...SW, name: 'PICK: brawl', victim: 'cover', windup: 6, recover: 10, spread: 0.45, miss: 0.16, crit: 0.12, knock: 0.55, roam: 1.75, spring: 0.08, sep: 0.42, stagger: 0.05, charge: 2.5, down: 24, block: 0.3 },
  { ...SW, name: 'PICK: brawl, wild knock', victim: 'cover', windup: 6, recover: 10, spread: 0.5, miss: 0.18, crit: 0.14, knock: 1.2, roam: 2, spring: 0.06, sep: 0.42, stagger: 0.04, charge: 3, down: 30, block: 0.25 },
];

type Side = 0 | 1;
type U = {
  id: number; side: Side; x: number; y: number; sx: number; sy: number; hp: number; maxHp: number; power: number;
  reach: number; mass: number; speed: number; shield: boolean; cd: number; wind: number; stun: number; target: number;
  ran: number; alive: boolean; died: number; px: number; py: number; moved: number;
};
type Spec = { n: number; power: number; hp: number; reach: number; mass: number; speed: number; shield?: number };
type Scenario = { name: string; a: Spec; b: Spec; gap: number };

const SCEN: Scenario[] = [
  { name: '8 soldiers v 8 soldiers', a: { n: 8, power: 1, hp: 1, reach: 1.5, mass: 1, speed: 0.12, shield: 0.5 }, b: { n: 8, power: 1, hp: 1, reach: 1.5, mass: 1, speed: 0.12, shield: 0.5 }, gap: 8 },
  { name: '8 soldiers v 8 weaker (0.8)', a: { n: 8, power: 1, hp: 1, reach: 1.5, mass: 1, speed: 0.12 }, b: { n: 8, power: 0.8, hp: 1, reach: 1.5, mass: 1, speed: 0.12 }, gap: 8 },
  { name: '6 soldiers v 6 wolves', a: { n: 6, power: 1, hp: 1, reach: 1.5, mass: 1, speed: 0.12, shield: 0.5 }, b: { n: 6, power: 0.7, hp: 0.7, reach: 1.1, mass: 0.6, speed: 0.25 }, gap: 9 },
  { name: '6 soldiers v troll boss', a: { n: 6, power: 1, hp: 1, reach: 1.5, mass: 1, speed: 0.12, shield: 0.5 }, b: { n: 1, power: 4.5, hp: 5, reach: 2, mass: 4, speed: 0.1 }, gap: 8 },
];

const EVEN = 360; // ticks for an even fight (config squads.battle.evenFightTicks)
const T_MAX = 2400;

function lcg(seed: number) {
  let s = (seed * 2654435761) % 2147483647 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

function makeSide(sp: Spec, side: Side, gap: number, rnd: () => number, start: number): U[] {
  const out: U[] = [];
  for (let i = 0; i < sp.n; i++) {
    const sx = (i - (sp.n - 1) / 2) * 0.5;
    const sy = side === 0 ? 0 : gap;
    out.push({ id: start + i, side, x: sx, y: sy, sx, sy, hp: sp.hp, maxHp: sp.hp, power: sp.power, reach: sp.reach, mass: sp.mass, speed: sp.speed, shield: rnd() < (sp.shield ?? 0), cd: Math.floor(rnd() * 12), wind: -1, stun: 0, target: -1, ran: 0, alive: true, died: -1, px: sx, py: sy, moved: 0 });
  }
  return out;
}

type Out = { ticks: number; winner: Side | -1; lossA: number; lossB: number; strikes: number; reacts: number; firstDeath: number; deaths: number[]; leads: number; moved: number; duels: number };

function fight(v: V, sc: Scenario, seed: number): Out {
  const rnd = lcg(seed);
  const A = makeSide(sc.a, 0, sc.gap, rnd, 0);
  const B = makeSide(sc.b, 1, sc.gap, rnd, 100);
  const all = [...A, ...B];
  const byId = new Map(all.map((u) => [u.id, u]));
  // Formation spot of each side walks toward the other until in contact.
  const center = [{ x: 0, y: 0 }, { x: 0, y: sc.gap }];
  let strikes = 0, reacts = 0, leads = 0, lastLead = 0;
  const deaths: number[] = [];
  const pairs = new Map<string, number>();
  let t = 0;
  for (; t < T_MAX; t++) {
    const liveA = A.filter((u) => u.alive), liveB = B.filter((u) => u.alive);
    if (!liveA.length || !liveB.length) break;
    // Squads close in (formation centre), soldiers keep slots relative to it.
    for (const s of [0, 1] as Side[]) {
      const mine = s === 0 ? liveA : liveB, foes = s === 0 ? liveB : liveA;
      const fc = { x: foes.reduce((q, u) => q + u.x, 0) / foes.length, y: foes.reduce((q, u) => q + u.y, 0) / foes.length };
      const c = center[s]!;
      const d = Math.hypot(fc.x - c.x, fc.y - c.y);
      const sp = Math.min(...mine.map((u) => u.speed));
      if (d > 1.2) { c.x += ((fc.x - c.x) / d) * sp; c.y += ((fc.y - c.y) / d) * sp; }
      const n = mine.length;
      mine.forEach((u, i) => { u.sx = c.x + (i - (n - 1) / 2) * 0.5; u.sy = c.y; });
    }
    for (const u of all) {
      if (!u.alive) continue;
      const foes = (u.side === 0 ? B : A).filter((f) => f.alive);
      // Target: keep the one you have while alive and close, else nearest.
      let tg = byId.get(u.target);
      if (!tg || !tg.alive || Math.hypot(tg.x - u.x, tg.y - u.y) > u.reach + 1.5) {
        tg = foes.sort((p, q) => Math.hypot(p.x - u.x, p.y - u.y) - Math.hypot(q.x - u.x, q.y - u.y) || p.id - q.id)[0];
        u.target = tg ? tg.id : -1;
      }
      if (!tg) continue;
      const d = Math.hypot(tg.x - u.x, tg.y - u.y);
      // Movement: toward slot, or step off it toward the target (within roam).
      let gx = u.sx, gy = u.sy;
      if (d > u.reach * 0.8) {
        const toward = Math.min(v.roam, Math.hypot(tg.x - u.sx, tg.y - u.sy) - u.reach * 0.8);
        if (toward > 0) { const a = Math.atan2(tg.y - u.sy, tg.x - u.sx); gx = u.sx + Math.cos(a) * toward; gy = u.sy + Math.sin(a) * toward; }
      }
      if (u.stun <= t) {
        const gd = Math.hypot(gx - u.x, gy - u.y);
        const step = Math.min(gd, u.speed);
        if (gd > 0.01) { u.x += ((gx - u.x) / gd) * step; u.y += ((gy - u.y) / gd) * step; u.ran = step > 0.05 ? u.ran + step : Math.max(0, u.ran - 0.2); }
      }
      if (v.spring > 0) { u.x += (u.sx - u.x) * v.spring * 0.2; u.y += (u.sy - u.y) * v.spring * 0.2; }
    }
    if (v.sep > 0) for (const p of all) for (const q of all) {
      if (p.id >= q.id || !p.alive || !q.alive) continue;
      const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 0.01;
      const want = v.sep * (Math.sqrt(p.mass) + Math.sqrt(q.mass)) / 2;
      if (d < want) { const push = (want - d) / 2; const mp = q.mass / (p.mass + q.mass), mq = 1 - mp; p.x -= (dx / d) * push * mp * 2; p.y -= (dy / d) * push * mp * 2; q.x += (dx / d) * push * mq * 2; q.y += (dy / d) * push * mq * 2; }
    }
    // Blows.
    const rate = 1 / EVEN;
    for (const u of all) {
      if (!u.alive || u.stun > t) continue;
      const tg = byId.get(u.target);
      if (!tg || !tg.alive) { u.wind = -1; continue; }
      const d = Math.hypot(tg.x - u.x, tg.y - u.y);
      const foesHere = (u.side === 0 ? B : A).filter((f) => f.alive && Math.hypot(f.x - u.x, f.y - u.y) <= u.reach);
      if (!foesHere.length) { u.wind = -1; continue; }
      let covered = false;
      const victimOf = (): U => {
        if (v.victim !== 'fresh' && d <= u.reach) {
          // 'cover': a hurt man's mate with more life, right beside him, steps in and takes the blow.
          if (v.victim === 'cover' && tg.hp / tg.maxHp < 0.4) {
            const mate = (tg.side === 0 ? A : B).filter((m) => m.alive && m !== tg && Math.hypot(m.x - tg.x, m.y - tg.y) <= 0.9 && m.hp / m.maxHp > tg.hp / tg.maxHp + 0.3).sort((p, q) => q.hp - p.hp || p.id - q.id)[0];
            if (mate) { covered = true; return mate; }
          }
          return tg;
        }
        return foesHere.sort((p, q) => q.hp / q.maxHp - p.hp / p.maxHp || p.id - q.id)[0]!;
      };
      // Damage: power x 1/EVEN health per tick, as in the engine.
      const scale = (_who: U) => rate;
      if (v.mode === 'dps') {
        const vic = victimOf();
        vic.hp -= u.power * scale(u);
        if (t % 14 === u.id % 14) strikes++;
        hitBook(u, vic);
        continue;
      }
      if (u.wind < 0) {
        if (u.cd > t) continue;
        u.wind = t + v.windup;
        continue;
      }
      if (u.wind > t) continue;
      // Strike.
      u.wind = -1;
      u.cd = t + v.recover;
      const vic = victimOf();
      strikes++;
      let mult: number;
      const r = rnd();
      if (r < v.miss) mult = 0;
      else if (r < v.miss + v.crit) mult = 2;
      else mult = 1 + (rnd() * 2 - 1) * v.spread;
      // Keep the average blow the same as today's drip: misses and crits balance out.
      const avg = (1 - v.miss - v.crit) * 1 + v.crit * 2;
      mult /= avg || 1;
      const front = Math.abs(vic.side === 0 ? 1 : 1) > 0;
      let reacted = covered;
      if (mult > 0 && vic.shield && front && rnd() < v.block) { mult *= 0.25; reacted = true; }
      let dmg = u.power * scale(u) * (v.windup + v.recover) * mult;
      if (v.charge > 1 && u.ran >= 2) { dmg *= v.charge; vic.stun = t + v.down; u.ran = 0; reacted = true; }
      vic.hp -= dmg;
      if (mult === 0) { reacts++; continue; } // a miss is a visible dodge
      hitBook(u, vic);
      const share = dmg / vic.maxHp;
      if (v.knock > 0) {
        const a = Math.atan2(vic.y - u.y, vic.x - u.x);
        const k = Math.min(1.2, v.knock * share * 20 * Math.sqrt(u.mass / vic.mass));
        vic.x += Math.cos(a) * k; vic.y += Math.sin(a) * k;
        if (k > 0.15) reacted = true;
      }
      if (v.stagger > 0 && share >= v.stagger && vic.wind > t) { vic.wind = -1; vic.cd = t + 4; reacted = true; }
      if (mult >= 1.9) reacted = true;
      if (reacted) reacts++;
    }
    for (const u of all) if (u.alive && u.hp <= 0) { u.alive = false; u.died = t; deaths.push(t); }
    for (const u of all) if (u.alive) { u.moved += Math.hypot(u.x - u.px, u.y - u.py); u.px = u.x; u.py = u.y; }
    if (t % 20 === 0) {
      const ha = A.reduce((q, u) => q + Math.max(0, u.hp), 0) / (sc.a.hp * sc.a.n), hb = B.reduce((q, u) => q + Math.max(0, u.hp), 0) / (sc.b.hp * sc.b.n);
      const lead = ha - hb > 0.04 ? 1 : ha - hb < -0.04 ? -1 : 0;
      if (lead !== 0 && lastLead !== 0 && lead !== lastLead) leads++;
      if (lead !== 0) lastLead = lead;
    }
  }
  function hitBook(u: U, vic: U) { const k = `${Math.min(u.id, vic.id)}-${Math.max(u.id, vic.id)}`; pairs.set(k, (pairs.get(k) ?? 0) + 1); }
  const la = A.filter((u) => !u.alive).length, lb = B.filter((u) => !u.alive).length;
  const winner: Side | -1 = A.every((u) => !u.alive) ? 1 : B.every((u) => !u.alive) ? 0 : -1;
  const moved = all.reduce((q, u) => q + u.moved, 0) / all.length / (t / 10);
  const duels = [...pairs.values()].filter((n) => n >= 3).length;
  return { ticks: t, winner, lossA: la, lossB: lb, strikes, reacts, firstDeath: deaths.length ? deaths[0]! / t : 1, deaths, leads, moved, duels };
}

const seeds = Number(process.argv[2] ?? 60);
type Row = { v: V; sc: string; dur: number; winA: number; lossA: number; beats: number; react: number; first: number; spread: number; leads: number; moved: number; duels: number };
const rows: Row[] = [];
for (const v of VARIANTS) for (const sc of SCEN) {
  let dur = 0, winA = 0, lossA = 0, strikes = 0, reacts = 0, first = 0, spread = 0, leads = 0, moved = 0, duels = 0, uSec = 0;
  for (let s = 1; s <= seeds; s++) {
    const o = fight(v, sc, s * 7919 + 13);
    dur += o.ticks; winA += o.winner === 0 ? 1 : 0; lossA += o.lossA / sc.a.n; strikes += o.strikes; reacts += o.reacts; first += o.firstDeath; leads += o.leads; moved += o.moved; duels += o.duels;
    uSec += ((sc.a.n + sc.b.n) * o.ticks) / 10;
    if (o.deaths.length > 1) { const m = o.deaths.reduce((q, x) => q + x, 0) / o.deaths.length; spread += Math.sqrt(o.deaths.reduce((q, x) => q + (x - m) ** 2, 0) / o.deaths.length) / o.ticks; }
  }
  rows.push({ v, sc: sc.name, dur: dur / seeds / 10, winA: winA / seeds, lossA: lossA / seeds, beats: strikes / uSec, react: strikes ? reacts / strikes : 0, first: first / seeds, spread: spread / seeds, leads: leads / seeds, moved: moved / seeds, duels: duels / seeds });
}

// Feel score, per variant over all scenarios (0-100). Targets: a visible blow per fighter every 1-2 s;
// at least a third of blows do something you can see; the first man falls early-ish (not all at the end);
// deaths spread out; some back-and-forth in even fights; the 0.8 side wins sometimes; balance close to today.
const band = (x: number, lo: number, hi: number, soft: number) => (x < lo ? Math.max(0, 1 - (lo - x) / soft) : x > hi ? Math.max(0, 1 - (x - hi) / soft) : 1);
const base = new Map(rows.filter((r) => r.v === BASE).map((r) => [r.sc, r]));
console.log('variant'.padEnd(26), 'scenario'.padEnd(28), 'secs  winA lossA beats/s react 1stDeath spread leads moved duels');
const scores: { name: string; score: number; parts: string }[] = [];
for (const v of VARIANTS) {
  const rs = rows.filter((r) => r.v === v);
  let beat = 0, react = 0, first = 0, spr = 0, lead = 0, upset = 0, bal = 0, pace = 0, move = 0;
  for (const r of rs) {
    console.log(v.name.padEnd(26), r.sc.padEnd(28), r.dur.toFixed(0).padStart(4), r.winA.toFixed(2).padStart(5), r.lossA.toFixed(2).padStart(5), r.beats.toFixed(2).padStart(7), r.react.toFixed(2).padStart(5), r.first.toFixed(2).padStart(8), r.spread.toFixed(2).padStart(6), r.leads.toFixed(1).padStart(5), r.moved.toFixed(2).padStart(5), r.duels.toFixed(1).padStart(5));
    const b = base.get(r.sc)!;
    beat += band(r.beats, 0.5, 1.0, 0.5);
    react += band(r.react, 0.33, 0.8, 0.3);
    first += band(r.first, 0.15, 0.5, 0.4);
    spr += band(r.spread, 0.18, 0.4, 0.2);
    move += band(r.moved, 0.25, 0.9, 0.5);
    if (r.sc.includes('weaker')) upset += band(1 - r.winA, 0.08, 0.3, 0.15);
    if (r.sc.includes('8 soldiers v 8 soldiers')) lead += band(r.leads, 0.8, 3, 1);
    bal += band(Math.abs(r.winA - b.winA), 0, 0.12, 0.25) * band(Math.abs(r.lossA - b.lossA), 0, 0.12, 0.25);
    pace += band(r.dur / b.dur, 0.75, 1.3, 0.5);
  }
  const n = rs.length;
  const parts = { beat: beat / n, react: react / n, first: first / n, spread: spr / n, move: move / n, lead, upset, balance: bal / n, pace: pace / n };
  const w = { beat: 15, react: 15, first: 10, spread: 10, move: 10, lead: 10, upset: 10, balance: 12, pace: 8 };
  const score = Object.entries(parts).reduce((q, [k, x]) => q + x * w[k as keyof typeof w], 0);
  scores.push({ name: v.name, score, parts: Object.entries(parts).map(([k, x]) => `${k} ${x.toFixed(2)}`).join(' ') });
}
console.log('\nFeel score (0-100):');
for (const s of scores.sort((a, b) => b.score - a.score)) console.log(s.score.toFixed(1).padStart(5), s.name.padEnd(26), s.parts);
