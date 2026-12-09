// The game host: owns the world, the players, the command queue and game speed.
// No Node.js or browser APIs here, so the same code runs the real server and the
// in-browser "play now" version. Real time comes in through advance(ms).
import type { ChatLine, ClientCommand, Command, GrandCommand, GrandResult, GrandState, GrandWorld, PlayerView, Snapshot, VillagerView, Village } from '@game/shared';
import { ensureFamily, syncVillage, ticksPerTileFor, devGrand, devLog, devStats, devVillage, grandStats, setConfigValue, defaultConfig, hamletPeople, log, addRealm, applyCommand, applyGrandCommand, botTurn, botWarTurn, botBandTurn, soldierEdge, isRanged, createGrandWorld, createWorld, defaultGrandConfig, efficiency, grandTick, playerChar, proficiency, restoreGrand, restoreWorld, serializeGrand, serializeWorld, spawnPlayer, tick, villagersOf, worksEffect, type GameConfig, type GrandConfig, type World } from '@game/sim';

export interface Player {
  id: string;
  name: string;
  /** Secret the client stores to reconnect. Never sent to other players. */
  token: string;
  realmId: number;
  /** Computer-run neighbour (only used by the in-browser version). */
  bot?: boolean;
}

export interface HostSave {
  version: 1;
  world: World;
  players: Player[];
  speed: number;
  hostPlayerId: string | null;
  /** The grand campaign (missing in saves from before it existed). */
  grand?: GrandWorld;
  /** Lobby details: the game's name, single-player or not, invite code for private games. */
  meta?: GameMeta;
  chat?: ChatLine[];
}

export interface GameMeta {
  name: string;
  solo: boolean;
  /** Private games need this code to join (empty = open to anyone on the server). */
  code: string;
  /** A creative world (testing realm): hidden from the launcher, joined only with a creative key, faster speeds allowed. */
  creative?: boolean;
}

export const MAX_SPEED = 16;
/** Creative worlds can run much faster, to see the long run quickly. */
export const CREATIVE_MAX_SPEED = 128;

/** What a creative-mode request did. */
export interface DevResult {
  ok: boolean;
  error?: string;
  message?: string;
  data?: unknown;
  /** A setting changed: everyone in the game needs the new settings. */
  configChanged?: boolean;
}
/** Never run more than this many ticks in one advance() (e.g. after the computer slept). */
const MAX_TICKS_PER_ADVANCE = 2000;
/** Orders one player may have waiting for the next tick (a flood of commands is turned away, not queued forever). */
const MAX_QUEUED = 300; // a long road drag sends one order per tile

interface Queued {
  playerId: string;
  cmd: ClientCommand;
  done: (ok: boolean, error?: string) => void;
}

interface QueuedGrand {
  playerId: string;
  cmd: GrandCommand;
  done: (r: GrandResult) => void;
}

export class GameHost {
  world: World;
  grand: GrandWorld;
  private grandQueue: QueuedGrand[] = [];
  players: Player[];
  speed: number;
  hostPlayerId: string | null;
  meta: GameMeta = { name: 'Main world', solo: false, code: '' };
  /** Recent chat (kept in the save). */
  chat: ChatLine[] = [];
  private online = new Set<string>();
  private queue: Queued[] = [];
  private tickDebt = 0;

  constructor(
    init: { seed: number; config: GameConfig; speed?: number } | { save: HostSave },
    private makeToken: () => string,
  ) {
    if ('save' in init) {
      this.world = restoreWorld(JSON.stringify(init.save.world));
      this.players = init.save.players;
      this.speed = 0; // a loaded game always starts paused
      this.hostPlayerId = init.save.hostPlayerId;
      if (init.save.meta) this.meta = init.save.meta;
      this.chat = init.save.chat ?? [];
      if (init.save.grand) this.grand = restoreGrand(JSON.stringify(init.save.grand));
      else {
        this.grand = createGrandWorld(this.world.seed, defaultGrandConfig());
        this.grand.villageTick0 = this.world.tick;
      }
    } else {
      this.grand = createGrandWorld(init.seed, defaultGrandConfig());
      this.world = createWorld(init.seed, init.config);
      this.players = [];
      this.speed = init.speed ?? 0; // new games start paused
      this.hostPlayerId = null;
    }
    // Players from before the grand campaign get a character now.
    for (const p of this.players) if (!playerChar(this.grand, p.id)) this.placeInGrand(p);
    // Leaders from before families existed get theirs now.
    for (const p of this.players) {
      const c = playerChar(this.grand, p.id);
      if (c) ensureFamily(this.grand, c);
    }
  }

  /** Give a player their village leader in the grand campaign. */
  private placeInGrand(p: Player): void {
    const realm = this.world.realms.find((r) => r.id === p.realmId);
    spawnPlayer(this.grand, p.id, p.name, realm?.founders, realm?.foundersSub, p.realmId);
  }

  /** The village view tells the grand campaign how each player's village is doing. */
  private syncVillages(): void {
    for (const p of this.players) {
      const c = playerChar(this.grand, p.id);
      const realm = this.world.realms.find((r) => r.id === p.realmId);
      if (!c?.village || !realm) continue;
      // Men lost by the war band come home wounded.
      if (c.band && c.band.casualties > 0) {
        const fit = villagersOf(this.world, realm.id).filter((v) => v.role === 'guard' && v.hp >= 0.3);
        for (const v of fit.slice(0, c.band.casualties)) v.hp = 0.05;
        c.band.casualties = 0;
      }
      const people = villagersOf(this.world, realm.id);
      c.village.pop = people.length + hamletPeople(realm);
      const fighters = people.filter((v) => v.role === 'guard' && v.hp >= 0.3);
      c.village.men = fighters.length;
      // How good the soldiers are (rank and gear) and how many carry bows: the war band takes the field like that.
      c.village.quality = fighters.length ? Math.round((fighters.reduce((a, v) => a + soldierEdge(this.world, v), 0) / fighters.length) * 100) / 100 : 1;
      c.village.ranged = fighters.length ? fighters.filter((v) => isRanged(this.world, v)).length / fighters.length : 0;
      c.village.wealth = Math.max(0, realm.stock.coin ?? 0);
      syncVillage(this.grand, c, realm.id);
      // The age of the world reaches the village: guns, workshops, fading magic.
      if (realm.age !== (this.grand.age ?? 0)) {
        const ages = (this.grand.config as GrandConfig).ages;
        if (realm.age !== undefined && ages?.[this.grand.age ?? 0]) log(this.world, realm.id, 'info', `News from the world: the ${ages[this.grand.age ?? 0]!.name} has begun. ${ages[this.grand.age ?? 0]!.desc}`);
        realm.age = this.grand.age ?? 0;
      }
      // The village's magic comes from the land it stands on.
      const prov = this.grand.provinces[c.village.province];
      if (prov) {
        realm.faith = prov.religion;
        const [school, power] = Object.entries(prov.magic ?? {}).sort((a, b) => b[1] - a[1])[0] ?? ['none', 0];
        realm.magic = { school: (this.grand.config as GrandConfig).schools[school]?.name ?? 'none', power: Math.max(0, Math.min(3, power)) };
      }
    }
  }

  /** Add a chat line from a player; returns it (or null if empty). */
  say(playerId: string, text: string): ChatLine | null {
    const p = this.players.find((x) => x.id === playerId);
    const clean = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!p || !clean) return null;
    const realm = this.world.realms.find((r) => r.id === p.realmId);
    const line: ChatLine = { from: realm?.name ?? p.name, realmId: p.realmId, text: clean, tick: this.world.tick };
    this.chat.push(line);
    if (this.chat.length > 80) this.chat.splice(0, this.chat.length - 80);
    return line;
  }

  /** How many players have a page open right now. */
  onlineCount(): number {
    return this.online.size;
  }

  submitGrand(playerId: string, cmd: GrandCommand, done: (r: GrandResult) => void): void {
    if (this.grandQueue.filter((q) => q.playerId === playerId).length >= MAX_QUEUED) return done({ ok: false, error: 'Too many orders at once: wait a moment.' });
    this.grandQueue.push({ playerId, cmd, done });
  }

  /** The grand campaign without its fixed parts (map, config). */
  grandState(): GrandState {
    const { map: _map, config: _config, villages: _villages, log, ...rest } = this.grand;
    void _map;
    void _config;
    void _villages;
    // Only recent news: the full log stays in the save. Villages go out per player (villagesFor), never to everyone.
    return { ...rest, log: log.slice(-200) };
  }

  /** The villages one player may see: their own, and (for a ruler) every village their realm holds. Control, standing and garrisons stay private to their owner. */
  villagesFor(playerId: string): Village[] {
    const c = playerChar(this.grand, playerId);
    const villages = this.grand.villages;
    if (!c || !villages) return [];
    const mine = new Set<number>();
    if (c.village) mine.add(c.village.province);
    const nation = c.nation !== null ? this.grand.nations[c.nation] : undefined;
    if (nation && nation.ruler === c.id) for (const p of this.grand.provinces) if (p.owner === nation.id) mine.add(p.id);
    return [...mine].map((id) => villages[id]).filter((v): v is Village => !!v);
  }

  /** The world as one player's welcome shows it: villages limited to what they may see. */
  grandFor(playerId: string): GrandWorld {
    return { ...this.grand, villages: this.villagesFor(playerId) };
  }

  characterOf(playerId: string): number | null {
    return playerChar(this.grand, playerId)?.id ?? null;
  }

  /** Join with a known token (get your realm back) or a name (new realm). */
  join(name: string, token?: string, people?: string, sub?: string): { ok: true; player: Player } | { ok: false; error: string } {
    if (token) {
      const known = this.players.find((p) => p.token === token);
      if (known) return { ok: true, player: known };
    }
    const clean = String(name ?? '').trim().slice(0, 24);
    if (!clean) return { ok: false, error: 'Please enter a name.' };
    let realmId: number;
    try {
      realmId = addRealm(this.world, { owner: '', name: clean, people, sub }).id;
    } catch {
      return { ok: false, error: 'The map is full: no room for another realm.' };
    }
    const player: Player = { id: `p${this.players.length + 1}`, name: clean, token: this.makeToken(), realmId };
    const realm = this.world.realms.find((r) => r.id === realmId)!;
    realm.owner = player.id;
    this.players.push(player);
    if (this.hostPlayerId === null) this.hostPlayerId = player.id;
    this.placeInGrand(player);
    return { ok: true, player };
  }

  /** Add a computer-run neighbour (in-browser version only). */
  addBot(name: string, people?: string, sub?: string): Player {
    const result = this.join(name, undefined, people, sub);
    if (!result.ok) throw new Error(result.error);
    result.player.bot = true;
    if (this.hostPlayerId === result.player.id) this.hostPlayerId = null;
    return result.player;
  }

  setOnline(playerId: string, online: boolean): void {
    if (online) this.online.add(playerId);
    else this.online.delete(playerId);
  }

  isHost(playerId: string): boolean {
    return this.hostPlayerId === playerId;
  }

  /** Queue a command; it is applied at the next tick. */
  submit(playerId: string, cmd: ClientCommand, done: (ok: boolean, error?: string) => void): void {
    if (this.queue.filter((q) => q.playerId === playerId).length >= MAX_QUEUED) return done(false, 'Too many orders at once: wait a moment.');
    this.queue.push({ playerId, cmd, done });
  }

  setSpeed(playerId: string, speed: number): { ok: boolean; error?: string } {
    if (!this.isHost(playerId)) return { ok: false, error: 'Only the host can change the game speed.' };
    const max = this.meta.creative ? CREATIVE_MAX_SPEED : MAX_SPEED;
    if (typeof speed !== 'number' || !Number.isFinite(speed) || speed < 0 || speed > max) {
      return { ok: false, error: `Speed must be between 0 and ${max}.` };
    }
    this.speed = speed;
    return { ok: true };
  }

  /** Let `ms` of real time pass. Returns how many ticks ran. */
  advance(ms: number): number {
    this.applyQueue();
    this.tickDebt += (ms * this.world.config.time.ticksPerSecond * this.speed) / 1000;
    let ticks = Math.floor(this.tickDebt);
    this.tickDebt -= ticks;
    if (ticks > MAX_TICKS_PER_ADVANCE) ticks = MAX_TICKS_PER_ADVANCE;
    for (let i = 0; i < ticks; i++) {
      this.applyQueue();
      this.step();
    }
    return ticks;
  }

  /** One tick: computer players and stewards, the village world, then the world map catching up. */
  private step(): void {
    const botEvery = this.world.config.work.reassignEveryTicks;
    if (this.world.tick % botEvery === 0) {
      for (const p of this.players) {
        const realm = this.world.realms.find((r) => r.id === p.realmId);
        if (!realm || realm.conqueredBy !== undefined) continue;
        if (p.bot) realm.computer = true;
        if (!p.bot) {
          // A steward runs a player's village while they are away (or always, if they asked).
          const mode = realm.steward ?? 'off';
          if (mode === 'off' || (mode === 'away' && this.online.has(p.id))) continue;
          const placed = botTurn(this.world, realm, 'good', realm.stewardRules ?? {});
          if (placed) log(this.world, realm.id, 'placed', `Your steward started building a ${this.world.config.buildings[placed]?.name ?? placed}.`);
          continue;
        }
        botTurn(this.world, realm);
        if (this.world.tick % this.world.config.time.ticksPerDay === 0) botWarTurn(this.world, realm);
        // Computer neighbours take any alliance offered to them.
        for (const from of [...(realm.allyOffers ?? [])]) applyCommand(this.world, { type: 'Alliance', actor: realm.owner, realmId: realm.id, to: from, action: 'accept' });
      }
    }
    tick(this.world);
    this.grandCatchUp();
  }

  /** The world map's calendar runs several days for every village day (GrandConfig.time). */
  private grandCatchUp(): void {
    const perDay = (this.grand.config as GrandConfig).time.daysPerVillageDay;
    const target = Math.floor(((this.world.tick - this.grand.villageTick0) * perDay) / this.world.config.time.ticksPerDay);
    // Catch up a little at a time so one slow moment never freezes the game.
    for (let i = 0; i < 20 && this.grand.day < target; i++) {
      if (i === 0) this.syncVillages();
      grandTick(this.grand);
      // Computer villages lead their war bands like players do.
      if (this.grand.day % 5 === 0) {
        for (const p of this.players) {
          if (!p.bot) continue;
          const c = playerChar(this.grand, p.id);
          if (c) botBandTurn(this.grand, c);
        }
      }
      if (this.grand.day % 30 === 0) this.villagesMonth();
    }
  }

  private warsSeen = new Set<number>();
  /** Each month on the world map: tribute leaves the village, and the village hears of its realm's wars. */
  private villagesMonth(): void {
    for (const p of this.players) {
      const c = playerChar(this.grand, p.id);
      const realm = this.world.realms.find((r) => r.id === p.realmId);
      if (!c || !realm || c.nation === null) continue;
      const nation = this.grand.nations[c.nation];
      // Monuments in the village bring renown.
      c.prestige += this.world.buildings.reduce((a, b) => a + (b.realmId === realm.id && b.built ? (this.world.config.buildings[b.type]?.prestige ?? 0) : 0), 0);
      c.prestige += worksEffect(this.world, realm, 'prestige');
      c.prestige += this.world.config.growth.hall[realm.hall - 1]?.prestige ?? 0;
      if (nation && nation.ruler !== c.id && c.tribute) {
        const due = Math.ceil(villagersOf(this.world, realm.id).length * 0.06);
        if ((realm.stock.coin ?? 0) >= due) {
          realm.stock.coin = (realm.stock.coin ?? 0) - due;
          log(this.world, realm.id, 'coin', `Tribute to the crown of ${nation.name}: ${due} coin. (Stop paying on the world map, You tab: favour falls.)`);
        }
      }
      // The realm's wars reach the village: the quartermaster comes asking, and the crown remembers the answer.
      const atWar = this.grand.wars.some((w) => w.attackers.includes(c.nation!) || w.defenders.includes(c.nation!));
      if (atWar && nation?.ruler !== c.id) realm.flags.realm_at_war = 0;
      else delete realm.flags.realm_at_war;
      if (realm.flags.crown_helped !== undefined) {
        c.favour = Math.min(100, c.favour + 6);
        c.prestige += 1;
        delete realm.flags.crown_helped;
      }
      if (realm.flags.crown_refused !== undefined) {
        c.favour = Math.max(-100, c.favour - 6);
        delete realm.flags.crown_refused;
      }
      // A new task from the crown: a rider brings the word to the village.
      const taskKey = c.task ? `${c.task.kind}:${c.task.due}` : '';
      if (taskKey && realm.flags[`task_${taskKey}`] === undefined) {
        for (const f of Object.keys(realm.flags)) if (f.startsWith('task_')) delete realm.flags[f];
        realm.flags[`task_${taskKey}`] = 0;
        log(this.world, realm.id, 'event', `A rider from the crown: ${c.task!.text} (world map, You tab. Reward: favour +${c.task!.reward.favour}, prestige +${c.task!.reward.prestige}.)`);
      }
      // A monster horde in the village's province stirs up the dens around it.
      const home = c.village ? this.grand.provinces[c.village.province] : undefined;
      if (home?.revolt?.kind === 'horde') {
        for (const d of this.world.dens) if (d.realmId === realm.id) d.threat = Math.min(this.world.config.monsters.maxThreat, d.threat + 3);
        log(this.world, realm.id, 'raid', `A monster horde is loose in ${home.name}! The dens around the village grow bolder (threat +3). Keep soldiers ready until the realm's army drives the horde off.`);
      }
      for (const w of this.grand.wars) {
        if (this.warsSeen.has(w.id)) continue;
        const ours = w.attackers.includes(c.nation) || w.defenders.includes(c.nation);
        if (!ours) continue;
        const foes = (w.attackers.includes(c.nation) ? w.defenders : w.attackers).map((id) => this.grand.nations[id]?.name ?? '?').join(', ');
        log(this.world, realm.id, 'event', `War! ${nation?.name ?? 'Your realm'} is at war with ${foes}. A reeve or higher can send village men to the realm's army (world map, You tab).`);
      }
    }
    for (const w of this.grand.wars) this.warsSeen.add(w.id);
  }

  /**
   * Creative mode: stats, cheats, time skips and live setting changes for one
   * player's village and character. The caller (the server) must already have
   * checked that this person holds a creative key.
   */
  dev(playerId: string, action: string, args: Record<string, unknown> = {}): DevResult {
    const player = this.players.find((p) => p.id === playerId);
    const realm = this.world.realms.find((r) => r.id === player?.realmId);
    const c = playerChar(this.grand, playerId);
    if (!player || !realm) return { ok: false, error: 'You have no village in this game.' };
    const gcfg = this.grand.config as GrandConfig;
    const num = (k: string, min: number, max: number) => {
      const n = Math.floor(Number(args[k]));
      if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${k} must be between ${min} and ${max}.`);
      return n;
    };
    try {
      switch (action) {
        case 'stats':
          return {
            ok: true,
            data: {
              village: devStats(this.world, realm),
              world: c ? grandStats(this.grand, c) : [],
              creative: !!this.meta.creative,
              speed: this.speed,
              dens: this.world.dens.filter((d) => d.realmId === realm.id && !d.cleared).map((d) => ({ id: d.id, kind: d.kind, threat: Math.round(d.threat) })),
              changed: this.changedSettings(),
            },
          };
        case 'addNeighbour': {
          const names = ['Ashford', 'Briarwood', 'Copperhill', 'Dunmere', 'Eastwatch', 'Foxden', 'Greyharbour', 'Hollowell'];
          const name = names.find((n) => !this.world.realms.some((r) => r.name === n)) ?? `Neighbour ${this.world.realms.length + 1}`;
          const kinds = Object.keys(this.world.config.peoples.kinds);
          const people = typeof args.people === 'string' && kinds.includes(args.people) ? args.people : kinds[this.world.realms.length % kinds.length];
          this.addBot(name, people);
          return { ok: true, message: `A computer village, ${name}, has settled nearby.` };
        }
        case 'speed': {
          this.speed = num('speed', 0, CREATIVE_MAX_SPEED);
          return { ok: true, message: `Speed set to ${this.speed}x.` };
        }
        case 'skipDays': {
          const days = num('days', 1, 90);
          const ticks = days * this.world.config.time.ticksPerDay;
          for (let i = 0; i < ticks; i++) this.step();
          devLog(this.world, realm, `Skipped ${days} days.`);
          return { ok: true, message: `${days} days went by.` };
        }
        case 'runYears': {
          // Only the world map runs; the village stays as it is.
          const years = num('years', 1, 25);
          const days = years * 360;
          for (let d = 0; d < days; d++) {
            grandTick(this.grand);
            if (this.grand.day % 30 === 0) this.villagesMonth();
          }
          // Keep the two calendars in step: the village "was" this much further along.
          this.grand.villageTick0 -= Math.ceil((days * this.world.config.time.ticksPerDay) / gcfg.time.daysPerVillageDay);
          this.syncVillages();
          return { ok: true, message: `The world map ran ${years} years ahead (the village did not).` };
        }
        case 'setConfig': {
          const scope = args.scope === 'world' ? 'world' : 'village';
          const path = String(args.path ?? '');
          const live = (scope === 'world' ? this.grand.config : this.world.config) as object;
          const old = setConfigValue(live, path, args.value);
          const now = JSON.stringify(path.split('.').reduce<unknown>((n, k) => (n as Record<string, unknown>)[k], live));
          devLog(this.world, realm, `Setting ${scope === 'world' ? 'world map: ' : ''}${path} changed from ${JSON.stringify(old)} to ${now}.`);
          return { ok: true, message: `${path}: ${JSON.stringify(old)} -> ${now}`, configChanged: true };
        }
        case 'resetConfig': {
          const scope = args.scope === 'world' ? 'world' : 'village';
          const path = String(args.path ?? '');
          const live = (scope === 'world' ? this.grand.config : this.world.config) as unknown as Record<string, unknown>;
          const fresh = (scope === 'world' ? defaultGrandConfig() : defaultConfig()) as unknown as Record<string, unknown>;
          if (!path) {
            for (const k of Object.keys(fresh)) live[k] = fresh[k];
            return { ok: true, message: `Every ${scope === 'world' ? 'world map' : 'village'} setting is back to normal.`, configChanged: true };
          }
          const value = path.split('.').reduce<unknown>((n, k) => (n && typeof n === 'object' ? (n as Record<string, unknown>)[k] : undefined), fresh);
          if (value === undefined) return { ok: false, error: `${path} has no normal value.` };
          setConfigValue(live, path, value);
          return { ok: true, message: `${path} is back to ${JSON.stringify(value)}.`, configChanged: true };
        }
        case 'gold':
        case 'prestige':
        case 'favour':
        case 'rankUp':
        case 'treasury':
        case 'age':
        case 'worldEvent':
        case 'peace': {
          if (!c) return { ok: false, error: 'You have no character on the world map.' };
          const msg = devGrand(this.grand, c, action === 'worldEvent' ? 'event' : action, args);
          if (action === 'age') this.syncVillages();
          return { ok: true, message: msg };
        }
        default: {
          const msg = devVillage(this.world, realm, action, args);
          devLog(this.world, realm, msg);
          return { ok: true, message: msg };
        }
      }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }

  /** Settings that differ from the normal ones, for the creative settings editor. */
  changedSettings(): { scope: 'village' | 'world'; path: string; value: unknown; normal: unknown }[] {
    const out: { scope: 'village' | 'world'; path: string; value: unknown; normal: unknown }[] = [];
    const walk = (scope: 'village' | 'world', a: unknown, b: unknown, path: string) => {
      if (out.length > 300) return;
      if (a && b && typeof a === 'object' && typeof b === 'object' && !(Array.isArray(a) && (a as unknown[]).every((v) => typeof v !== 'object'))) {
        for (const k of Object.keys(a as object)) walk(scope, (a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], path ? `${path}.${k}` : k);
        return;
      }
      if (JSON.stringify(a) !== JSON.stringify(b)) out.push({ scope, path, value: a, normal: b });
    };
    walk('village', this.world.config, defaultConfig(), '');
    walk('world', this.grand.config, defaultGrandConfig(), '');
    return out;
  }

  /** Village coin to your purse (deposit) or back (withdraw), at the config's rate. */
  private purse(playerId: string, action: 'deposit' | 'withdraw', goldIn: number): GrandResult {
    const c = playerChar(this.grand, playerId);
    const player = this.players.find((p) => p.id === playerId);
    const realm = this.world.realms.find((r) => r.id === player?.realmId);
    if (!c || !realm) return { ok: false, error: 'You have no village.' };
    const rate = (this.grand.config as GrandConfig).player.coinPerGold ?? 4;
    if (action !== 'deposit' && action !== 'withdraw') return { ok: false, error: 'Bad command.' };
    const gold = Math.floor(Number(goldIn));
    if (!(gold >= 1 && gold <= 10000)) return { ok: false, error: 'Pick an amount.' };
    if (action === 'deposit') {
      if ((realm.stock.coin ?? 0) < gold * rate) return { ok: false, error: `That needs ${gold * rate} coin in the village (it has ${Math.floor(realm.stock.coin ?? 0)}).` };
      realm.stock.coin = (realm.stock.coin ?? 0) - gold * rate;
      c.gold += gold;
      return { ok: true, message: `${gold * rate} village coin became ${gold} gold in your purse.` };
    }
    if (c.gold < gold) return { ok: false, error: `You only have ${Math.floor(c.gold)} gold.` };
    c.gold -= gold;
    realm.stock.coin = (realm.stock.coin ?? 0) + gold * rate;
    return { ok: true, message: `${gold} gold went home as ${gold * rate} village coin.` };
  }

  private applyQueue(): void {
    const grandQueued = this.grandQueue;
    this.grandQueue = [];
    for (const q of grandQueued) {
      let r: GrandResult;
      if (q.cmd.type === 'Purse') {
        q.done(this.purse(q.playerId, q.cmd.action, q.cmd.gold));
        continue;
      }
      try {
        r = applyGrandCommand(this.grand, { ...q.cmd, actor: q.playerId } as GrandCommand);
      } catch {
        r = { ok: false, error: 'Bad command.' };
      }
      q.done(r);
    }
    const queued = this.queue;
    this.queue = [];
    for (const q of queued) {
      const command = { ...q.cmd, actor: q.playerId } as Command;
      let result;
      try {
        result = applyCommand(this.world, command);
      } catch {
        result = { ok: false as const, error: 'Bad command.' };
      }
      q.done(result.ok, result.ok ? undefined : result.error);
    }
  }

  snapshot(): Snapshot {
    const villagers: VillagerView[] = this.world.villagers.map((v) => {
      return {
        id: v.id,
        realmId: v.realmId,
        x: v.x,
        y: v.y,
        path: v.path.slice(0, 12).flatMap((t) => [t.x, t.y]),
        mt: v.moveTicks,
        tpt: ticksPerTileFor(this.world, v),
        state: v.state,
        job: v.job?.kind ?? null,
        carrying: v.carryAmount > 0 ? v.carrying : null,
        hasTool: v.tool > 0,
        sick: v.sick > 0,
        striking: v.striking,
        role: v.role,
        skill: Math.round(proficiency(this.world, v)),
        eff: Math.round(efficiency(this.world, v) * 100) / 100,
        squadId: v.squadId,
        hp: v.hp,
        prevRole: v.prevRole,
        people: v.people,
        sub: v.sub,
        looks: v.looks,
        name: v.name,
        female: v.female,
        born: v.born,
        bid: v.job?.buildingId ?? null,
        energy: Math.round(v.energy * 100) / 100,
        ...(v.squadId !== null ? { xp: Math.floor(v.xp ?? 0), rank: v.rank ?? 0, kit: v.kit, train: v.train } : {}),
      };
    });
    const players: PlayerView[] = this.players.map((p) => ({ playerId: p.id, name: p.name, realmId: p.realmId, online: p.bot ? true : this.online.has(p.id), ...(p.bot ? { bot: true } : {}) }));
    // Newest log lines per realm (plus lines for everyone), oldest first.
    const perRealm = this.world.config.log.perRealmInSnapshot;
    const counts = new Map<number | null, number>();
    const log = [];
    for (let i = this.world.log.length - 1; i >= 0; i--) {
      const e = this.world.log[i]!;
      const n = counts.get(e.realmId) ?? 0;
      if (n >= perRealm) continue;
      counts.set(e.realmId, n + 1);
      log.push(e);
    }
    log.reverse();
    return { tick: this.world.tick, speed: this.speed, realms: this.world.realms, buildings: this.world.buildings, villagers, players, log, market: this.world.market, harvestQuality: this.world.harvestHinted ? this.world.harvestQuality : null, dens: this.world.dens, incidents: this.world.incidents, monsters: this.world.monsters.map((m) => ({ ...m, path: m.path.slice(0, 8) })), fights: this.world.fights, visitors: (this.world.visitors ?? []).map((v) => ({ ...v, path: v.path.slice(0, 8) })), battles: (this.world.battles ?? []).map((b) => ({ ...b, foes: b.foes.map((f) => ({ ...f, path: f.path.slice(0, 4) })) })) };
  }

  toSave(): HostSave {
    return { chat: this.chat, meta: this.meta, version: 1, world: JSON.parse(serializeWorld(this.world)) as World, players: this.players, speed: this.speed, hostPlayerId: this.hostPlayerId, grand: JSON.parse(serializeGrand(this.grand)) as GrandWorld };
  }
}
