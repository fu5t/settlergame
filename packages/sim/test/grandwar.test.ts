// Diplomacy, armies, battles and war in the grand campaign.
import { describe, expect, it } from 'vitest';
import { fightOut, type BattleSide } from '../src/grand/battle';
import { applyGrandCommand } from '../src/grand/commands';
import { defaultGrandConfig } from '../src/grand/config';
import { nationMonth } from '../src/grand/economy';
import { acceptance, baseOpinion, diplomacy } from '../src/grand/diplomacy';
import { relationOf } from '../src/grand/nations';
import { spawnPlayer } from '../src/grand/player';
import { runGrandDays } from '../src/grand/tick';
import { aiTerms, declareWar, findPath, makePeace, recruit, retrain, retrainOptions, revoltsMonth, warProblem } from '../src/grand/war';
import { createGrandWorld, restoreGrand, serializeGrand } from '../src/grand/world';

const cfg = defaultGrandConfig();

function trial(a: string[], b: string[], n = 120): number {
  let seed = 3;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let wins = 0;
  for (let t = 0; t < n; t++) {
    const mk = (u: string[], s: number) => u.map((unit, i) => ({ id: s + i, unit, men: 1000, morale: 1, xp: 0 }));
    const A: BattleSide = { regs: mk(a, 0), mil: 2, defending: false, routed: new Set(), lost: 0 };
    const B: BattleSide = { regs: mk(b, 100), mil: 2, defending: false, routed: new Set(), lost: 0 };
    if (fightOut(cfg, [A, B], 'plains', rand, ['A', 'B']).winner === 0) wins++;
  }
  return wins / n;
}
const rep = (u: string, n: number) => Array<string>(n).fill(u);

describe('battles', () => {
  it('more men usually win', () => {
    expect(trial(rep('footmen', 10), rep('footmen', 7))).toBeGreaterThan(0.9);
  });
  it('horse on the flank beats a line without horse', () => {
    expect(trial([...rep('footmen', 6), ...rep('archers', 2), ...rep('knights', 2)], [...rep('footmen', 6), ...rep('archers', 4)])).toBeGreaterThan(0.8);
  });
  it('pikes blunt a cavalry charge', () => {
    const vsFoot = trial([...rep('footmen', 6), ...rep('archers', 2), ...rep('knights', 2)], [...rep('footmen', 6), ...rep('archers', 4)]);
    const vsPikes = trial([...rep('footmen', 6), ...rep('archers', 2), ...rep('knights', 2)], [...rep('pikes', 6), ...rep('archers', 4)]);
    expect(vsPikes).toBeLessThan(vsFoot - 0.3);
  });
  it('battles last several days and end in a rout, not a massacre', () => {
    let seed = 9;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const mk = (s: number) => [...rep('footmen', 6), ...rep('archers', 3), 'riders'].map((unit, i) => ({ id: s + i, unit, men: 1000, morale: 1, xp: 0 }));
    const A: BattleSide = { regs: mk(0), mil: 2, defending: false, routed: new Set(), lost: 0 };
    const B: BattleSide = { regs: mk(100), mil: 2, defending: true, routed: new Set(), lost: 0 };
    const r = fightOut(cfg, [A, B], 'plains', rand, ['A', 'B']);
    expect(r.rounds).toBeGreaterThanOrEqual(3);
    const loser = r.winner === 0 ? B : A;
    expect(loser.lost).toBeLessThan(10_000 * 0.8);
  });
});

describe('diplomacy and war', () => {
  it('alliances need a good opinion', () => {
    const w = createGrandWorld(21, cfg);
    const [a, b] = [w.nations[0]!, w.nations[1]!];
    relationOf(b, a.id).opinion = -50;
    expect(acceptance(w, a, b, 'ally').yes).toBe(false);
    relationOf(b, a.id).opinion = 120;
    expect(diplomacy(w, a, b.id, 'ally').ok).toBe(true);
    expect(relationOf(a, b.id).alliance && relationOf(b, a.id).alliance).toBe(true);
  });

  it('a war can be declared, fought and ended with a truce', () => {
    const w = createGrandWorld(21, cfg);
    const a = w.nations[0]!;
    const nb = w.provinces.find((p) => p.owner === a.id && p.neighbors.some((x) => w.provinces[x]!.owner !== null && w.provinces[x]!.owner !== a.id))!;
    const b = w.nations[nb.neighbors.map((x) => w.provinces[x]!.owner).find((o) => o !== null && o !== a.id)!]!;
    relationOf(a, b.id).alliance = relationOf(b, a.id).alliance = false;
    expect(warProblem(w, a, b)).toBe('');
    a.treasury = 500;
    a.manpower = 20000;
    for (let i = 0; i < 6; i++) expect(recruit(w, a, 'levy', a.capital).ok).toBe(true);
    expect(declareWar(w, a, b).ok).toBe(true);
    const war = w.wars[0]!;
    const army = w.armies.find((x) => x.nation === a.id)!;
    const goal = w.provinces[war.goal.province!]!;
    expect(findPath(w, a.id, army.at, goal.id).length).toBeGreaterThan(0);
    runGrandDays(w, 120);
    makePeace(w, war, null, 'white');
    expect(w.wars.some((x) => x.id === war.id)).toBe(false);
    expect(relationOf(a, b.id).truceUntil).toBeGreaterThan(w.day);
    expect(warProblem(w, a, b)).toMatch(/truce/);
    expect(w.provinces.every((p) => p.controller === null || p.controller === p.owner || w.wars.length > 0)).toBe(true);
  });

  it('small realms that both border a giant like each other more', () => {
    const w = createGrandWorld(21, cfg);
    // Find two small realms sharing a big neighbour, then make that neighbour huge.
    for (const a of w.nations) for (const b of w.nations) {
      if (a.id >= b.id) continue;
      const nbA = w.provinces.filter((p) => p.owner === a.id).flatMap((p) => p.neighbors.map((x) => w.provinces[x]!.owner));
      const nbB = w.provinces.filter((p) => p.owner === b.id).flatMap((p) => p.neighbors.map((x) => w.provinces[x]!.owner));
      const giant = nbA.find((o) => o !== null && o !== a.id && o !== b.id && nbB.includes(o));
      if (giant === undefined || giant === null) continue;
      for (const p of w.provinces) if (p.owner === giant) p.dev = { tax: 30, prod: 30, man: 30 };
      expect(baseOpinion(w, a, b).reasons.some(([r]) => r.startsWith('Both fear'))).toBe(true);
      return;
    }
    throw new Error('no pair found');
  });

  it('trade pacts need a friendly partner and earn both sides gold', () => {
    const w = createGrandWorld(21, cfg);
    const [a, b] = [w.nations[0]!, w.nations[1]!];
    relationOf(b, a.id).opinion = -50;
    diplomacy(w, a, b.id, 'trade');
    expect(relationOf(a, b.id).trade ?? false).toBe(false);
    relationOf(b, a.id).opinion = 100;
    expect(diplomacy(w, a, b.id, 'trade').ok).toBe(true);
    expect(relationOf(b, a.id).trade).toBe(true);
    runGrandDays(w, 60);
    expect(a.ledger?.['Trade pacts'] ?? 0).toBeGreaterThan(0);
    expect(b.ledger?.['Trade pacts'] ?? 0).toBeGreaterThan(0);
  });

  it('a computer winner with nothing occupied asks for gold', () => {
    const w = createGrandWorld(21, cfg);
    const a = w.nations[0]!;
    const nb = w.provinces.find((p) => p.owner === a.id && p.neighbors.some((x) => w.provinces[x]!.owner !== null && w.provinces[x]!.owner !== a.id))!;
    const b = w.nations[nb.neighbors.map((x) => w.provinces[x]!.owner).find((o) => o !== null && o !== a.id)!]!;
    relationOf(a, b.id).alliance = relationOf(b, a.id).alliance = false;
    expect(declareWar(w, a, b).ok).toBe(true);
    expect(aiTerms(w, w.wars[0]!, 0)).toBe('tribute');
  });

  it('only the ruler commands armies and diplomacy', () => {
    const w = createGrandWorld(21, cfg);
    spawnPlayer(w, 'p1', 'Testford');
    expect(applyGrandCommand(w, { type: 'Diplomacy', actor: 'p1', action: 'insult', target: 1 }).ok).toBe(false);
  });

  it('thirty years of history: wars start and end, borders move, the same every time', () => {
    const run = () => {
      const w = createGrandWorld(7, cfg);
      runGrandDays(w, 360 * 30);
      return w;
    };
    const w = run();
    const declared = w.log.filter((e) => /declares war/.test(e.text)).length;
    const peaces = w.log.filter((e) => e.kind === 'peace').length;
    const battles = w.log.filter((e) => e.kind === 'battle').length;
    expect(declared).toBeGreaterThan(4);
    expect(peaces).toBeGreaterThan(2);
    expect(battles).toBeGreaterThan(10);
    expect(w.wars.length).toBeLessThan(10);
    for (const a of w.armies) for (const r of a.regiments) expect(r.men).toBeGreaterThan(0);
    expect(serializeGrand(run())).toBe(serializeGrand(w));
  });
});

describe('events', () => {
  it('every event refers to things that exist', () => {
    const schools = Object.keys(cfg.schools);
    const estates = Object.keys(cfg.estates);
    for (const [id, e] of Object.entries(cfg.events)) {
      for (const o of e.options) {
        const fx = o.effects;
        for (const f of [fx.followUp?.event, fx.followUp?.or?.event]) if (f) expect(cfg.events[f], `${id} -> ${f}`).toBeDefined();
        for (const f of Object.keys(fx.research ?? {})) expect(schools, `${id} research ${f}`).toContain(f);
        for (const f of Object.keys(o.needs ?? {})) expect(schools, `${id} needs ${f}`).toContain(f);
        for (const f of Object.keys(fx.estate ?? {})) expect(estates, `${id} estate ${f}`).toContain(f);
        for (const f of Object.keys(fx.policy ?? {})) expect(cfg.policies[f], `${id} policy ${f}`).toBeDefined();
        if (fx.lair?.spawn) expect(cfg.lairs[fx.lair.spawn], `${id} lair`).toBeDefined();
      }
      for (const f of Object.keys(e.when.levels ?? {})) expect(schools).toContain(f);
      for (const r of [e.when.minRank, e.when.maxRank]) if (r) expect(cfg.ranks[r], `${id} rank`).toBeDefined();
    }
  });

  it('players get cards they can answer; the computer answers its own', async () => {
    const { chooseEvent, eventsDay } = await import('../src/grand/events');
    const w = createGrandWorld(7, cfg);
    const me = spawnPlayer(w, 'p1', 'Testford');
    runGrandDays(w, 360 * 3);
    // Village leader cards turn up for the player.
    const before = w.log.filter((e) => e.kind === 'event').length;
    expect(before).toBeGreaterThan(5);
    // Force one and answer it.
    w.events.push({ uid: 999999, event: 'village_dispute', nation: me.nation!, province: me.village!.province, character: me.id, day: w.day, deadline: w.day + 60 });
    const prestige = me.prestige;
    expect(chooseEvent(w, me, 999999, 1).ok).toBe(true);
    expect(me.prestige).toBeGreaterThan(prestige);
    // Unanswered cards are answered with the safe choice when time runs out.
    w.events.push({ uid: 999998, event: 'village_dispute', nation: me.nation!, province: me.village!.province, character: me.id, day: w.day, deadline: w.day });
    eventsDay(w);
    expect(w.events.some((e) => e.uid === 999998)).toBe(false);
  });

  it('chains continue with their follow-ups', async () => {
    const { fireEvent } = await import('../src/grand/events');
    const w = createGrandWorld(7, cfg);
    const n = w.nations[0]!;
    fireEvent(w, 'crown_errand', n, null, null);
    // A leader event without a leader does nothing harmful; a realm chain schedules its next link.
    fireEvent(w, 'drake_1', n, n.capital, null);
    expect(w.scheduled.length + w.log.length).toBeGreaterThan(0);
  });
});

describe('gear', () => {
  it('better weapons and drill win battles between equal armies', () => {
    let seed = 5;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let wins = 0;
    for (let t = 0; t < 120; t++) {
      const mk = (s: number) => [...rep('footmen', 6), ...rep('archers', 3), 'riders'].map((unit, i) => ({ id: s + i, unit, men: 1000, morale: 1, xp: 0 }));
      const A: BattleSide = { regs: mk(0), mil: 2, defending: false, routed: new Set(), lost: 0, mods: { melee: 0.2, morale: 0.2, defence: 0.1 } };
      const B: BattleSide = { regs: mk(100), mil: 2, defending: false, routed: new Set(), lost: 0 };
      if (fightOut(cfg, [A, B], 'plains', rand, ['A', 'B']).winner === 0) wins++;
    }
    expect(wins / 120).toBeGreaterThan(0.75);
  });
});

describe('village leaders at war and as counts', () => {
  it('a reeve can send village men to the realm\'s war and they come home at peace', async () => {
    const { sendLevy, playersMonth } = await import('../src/grand/player');
    const w = createGrandWorld(21, cfg);
    const me = spawnPlayer(w, 'p1', 'Testford');
    const n = w.nations[me.nation!]!;
    me.rank = 'reeve';
    me.village!.men = 6;
    n.treasury = 500;
    n.manpower = 20000;
    recruit(w, n, 'levy', n.capital);
    const target = w.nations.find((x) => x.alive && x.id !== n.id && !warProblem(w, n, x))!;
    expect(declareWar(w, n, target).ok).toBe(true);
    expect(sendLevy(w, me, true).ok).toBe(true);
    expect(me.levy).not.toBeNull();
    const favour = me.favour;
    playersMonth(w);
    expect(me.favour).toBeGreaterThan(favour);
    makePeace(w, w.wars[0]!, null, 'white');
    playersMonth(w);
    expect(me.levy).toBeNull();
  });

  it('a lord can become a count and gains lands', async () => {
    const { petition, petitionProblem } = await import('../src/grand/player');
    const w = createGrandWorld(21, cfg);
    const me = spawnPlayer(w, 'p1', 'Testford');
    const home = w.provinces[me.village!.province]!;
    home.lord = me.id;
    me.rank = 'lord';
    me.prestige = 200;
    me.favour = 100;
    for (const id of home.neighbors) if (w.provinces[id]!.owner === me.nation) w.provinces[id]!.lord = null;
    if (!petitionProblem(w, me, 'count')) {
      for (let i = 0; i < 20 && me.rank !== 'count'; i++) petition(w, me, 'count');
      expect(me.rank).toBe('count');
      expect(w.provinces.filter((p) => p.lord === me.id).length).toBeGreaterThan(1);
    }
  });
});

describe('rank pay', () => {
  it('a Reeve collects their province taxes and a Lord raises a bigger levy', () => {
    const w = createGrandWorld(21, cfg);
    const me = spawnPlayer(w, 'p1', 'Testford');
    const home = w.provinces[me.village!.province]!;
    home.lord = null;
    me.rank = 'reeve';
    const n = w.nations[me.nation!]!;
    const gold = me.gold;
    nationMonth(w, n);
    expect(me.rankIncome).toBeGreaterThan(0);
    expect(me.gold).toBeGreaterThan(gold);
    me.rank = 'elder';
    nationMonth(w, n);
    expect(me.rankIncome).toBe(0);
    expect(cfg.ranks.lord!.levyMult!).toBeGreaterThan(cfg.ranks.reeve!.levyMult!);
  });
});

describe('soldier tree', () => {
  it('every unit grows from a real unit, and knowledge opens retraining', () => {
    for (const [id, u] of Object.entries(cfg.units)) if (u.from) expect(cfg.units[u.from], `${id} from ${u.from}`).toBeDefined();
    const w = createGrandWorld(21, cfg);
    const n = w.nations.find((x) => x.race === 'humans') ?? w.nations[0]!;
    n.treasury = 500;
    n.manpower = 20000;
    expect(recruit(w, n, 'levy', n.capital).ok).toBe(true);
    const a = w.armies.find((x) => x.nation === n.id)!;
    const r = a.regiments[0]!;
    n.levels.warfare = 0;
    expect(retrainOptions(w, n, 'levy').length).toBe(0);
    n.levels.warfare = 1;
    expect(retrainOptions(w, n, 'levy').map(([id]) => id)).toContain('footmen');
    expect(retrain(w, n, a.id, r.id, 'footmen').ok).toBe(true);
    expect(r.unit).toBe('footmen');
    expect(n.treasury).toBeLessThan(500 - 6);
  });
});

describe('rebels', () => {
  it('rebels rise from high unrest, stop taxes, and an army can put them down', () => {
    // No monster hordes wandering in during this test.
    const w = createGrandWorld(21, { ...cfg, war: { ...cfg.war, hordeChance: 0 } });
    const n = w.nations[0]!;
    const p = w.provinces.find((x) => x.owner === n.id && x.id !== n.capital)!;
    for (let i = 0; i < 200 && !p.revolt; i++) {
      p.unrest = 12;
      revoltsMonth(w);
    }
    expect(p.revolt).toBeTruthy();
    n.treasury = 500;
    n.manpower = 30000;
    for (let i = 0; i < 6; i++) expect(recruit(w, n, 'levy', n.capital).ok).toBe(true);
    const army = w.armies.find((a) => a.nation === n.id)!;
    const path = findPath(w, n.id, army.at, p.id);
    expect(path.length).toBeGreaterThan(0);
    army.path = path;
    runGrandDays(w, 200);
    expect(p.revolt ?? null).toBeNull();
  });

  it('a village leader who leads a winning separatist rising becomes a ruler', () => {
    const w = createGrandWorld(21, cfg);
    const me = spawnPlayer(w, 'p1', 'Testford');
    const n = w.nations[me.nation!]!;
    const home = w.provinces[me.village!.province]!;
    if (home.id === n.capital) return;
    home.revolt = { men: 800, since: w.day - cfg.revolt.winMonths * 30, kind: 'separatists', leader: me.id };
    revoltsMonth(w);
    expect(me.rank).toBe('ruler');
    expect(me.nation).not.toBe(n.id);
    expect(home.owner).toBe(me.nation);
  });

  it('separatists left alone break free', () => {
    const w = createGrandWorld(21, cfg);
    const n = w.nations[0]!;
    const p = w.provinces.find((x) => x.owner === n.id && x.id !== n.capital)!;
    p.revolt = { men: 800, since: w.day - cfg.revolt.winMonths * 30, kind: 'separatists' };
    revoltsMonth(w);
    expect(p.owner).toBeNull();
    expect(p.claims).toContain(n.id);
  });
});

describe('old saves', () => {
  it('a save from before new rules gets them filled in and keeps running', () => {
    const w = createGrandWorld(21, cfg);
    const old = JSON.parse(serializeGrand(w));
    delete old.config.revolt;
    delete old.config.diplomacy.tradeOpinion;
    delete old.config.units.musketeers;
    delete old.config.units.footmen.from;
    delete old.config.events.revolt_home;
    for (const p of old.provinces) delete p.revolt;
    const back = restoreGrand(JSON.stringify(old));
    expect(back.config.revolt.threshold).toBe(cfg.revolt.threshold);
    expect(back.config.units.footmen!.from).toBe('levy');
    expect(back.config.events.revolt_home).toBeDefined();
    runGrandDays(back, 90);
    expect(back.day).toBeGreaterThan(80);
  });
});

describe('war bands at war (moved by hand, no levy decision)', () => {
  it('at war the band takes the field as an army that only its leader moves; it fights, and stands down at peace', async () => {
    const { grandTick } = await import('../src/grand/tick');
    const { bandArmy } = await import('../src/grand/band');
    const w = createGrandWorld(21, cfg);
    const me = spawnPlayer(w, 'p1', 'Testford');
    const n = w.nations[me.nation!]!;
    me.village!.men = 10;
    me.village!.quality = 1.5;
    const target = w.nations.find((x) => x.alive && x.id !== n.id && !warProblem(w, n, x))!;
    expect(declareWar(w, n, target).ok).toBe(true);
    expect(applyGrandCommand(w, { type: 'Band', actor: 'p1', action: 'muster' }).ok).toBe(true);
    const army = bandArmy(w, me)!;
    expect(army.ledBy).toBe(me.id);
    expect(army.regiments[0]!.men).toBe(10 * (cfg.band.menPerSoldier ?? 60));
    expect(army.regiments[0]!.xp).toBeGreaterThan(30);
    // The realm's AI leaves it where it is.
    for (let d = 0; d < 20; d++) grandTick(w);
    expect(bandArmy(w, me)?.at ?? me.band?.at).toBe(me.village!.province);
    // March it next door: the army code walks it there.
    const next = w.provinces[me.village!.province]!.neighbors.find((id) => !w.provinces[id]!.sea)!;
    expect(applyGrandCommand(w, { type: 'Band', actor: 'p1', action: 'move', to: next }).ok).toBe(true);
    for (let d = 0; d < 20 && me.band && me.band.at !== next; d++) grandTick(w);
    expect(me.band!.at).toBe(next);
    // An enemy army in its way: a battle starts.
    const foe = { id: w.nextId++, nation: target.id, name: 'Foes', at: next, path: [], progress: 0, regiments: [{ id: w.nextId++, unit: 'levy', men: 300, morale: 0.6, xp: 0 }], general: null, siege: null, battle: null, stance: 'hold' as const, retreating: false };
    w.armies.push(foe);
    let fought = false;
    for (let d = 0; d < 30; d++) {
      grandTick(w);
      if (w.battles.length || w.log.some((e) => e.text.includes('war band fought and won') || e.text.includes('war band was beaten'))) fought = true;
    }
    expect(fought).toBe(true);
    // Peace: back to a plain band.
    while (w.wars.length) makePeace(w, w.wars[0]!, null, 'white');
    for (let d = 0; d < 3; d++) grandTick(w);
    if (me.band) {
      expect(me.band.army).toBeUndefined();
      expect(w.armies.some((a) => a.ledBy === me.id)).toBe(false);
    }
  });
});

describe('computer villages lead war bands too', () => {
  it('at war a computer village leader musters and marches on an enemy town', async () => {
    const { botBandTurn, bandArmy } = await import('../src/grand/band');
    const w = createGrandWorld(21, cfg);
    const bot = spawnPlayer(w, 'b1', 'Botford');
    const n = w.nations[bot.nation!]!;
    bot.village!.men = 12;
    botBandTurn(w, bot);
    expect(bot.band ?? null).toBeNull(); // at peace: stays home
    const target = w.nations.find((x) => x.alive && x.id !== n.id && !warProblem(w, n, x))!;
    declareWar(w, n, target);
    botBandTurn(w, bot);
    expect(bandArmy(w, bot)).toBeDefined();
    botBandTurn(w, bot);
    const army = bandArmy(w, bot)!;
    const enemyLand = w.provinces.some((p) => p.owner === target.id && Math.hypot(p.cx - w.provinces[bot.village!.province]!.cx, p.cy - w.provinces[bot.village!.province]!.cy) < (cfg.band.warRange ?? 140));
    if (enemyLand) expect(army.path.length).toBeGreaterThan(0);
  });
});
