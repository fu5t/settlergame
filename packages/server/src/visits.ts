// Looking inside provinces from the world map. A province with a village on the shared village map (a friend's
// or a computer neighbour's) is watched there. Any other province gets its own tile village, built from the
// world map's numbers when the first person looks and run live with the normal rules while anyone watches;
// when the last one leaves it is written back into the province's Site (people, buildings, stores) and dropped;
// the next look rebuilds that same village. Only the `keep` most recently visited places are remembered.
// What you see depends on how well you know the province (fog of war on the world map).
import type { GrandWorld, Snapshot, VisitView } from '@game/shared';
import { sideLinks, SIDES, botTurn, dehydrateProvince, forgetOldSites, hydrateProvince, villageSite, knowledgeMap, playerChar, tick, visitCfg, type ProvinceVillage, type World } from '@game/sim';
import { worldSnapshot } from './snapshot';

interface Open {
  pv: ProvinceVillage;
  viewers: Set<string>;
}

export class Visits {
  private open = new Map<number, Open>();
  /** Which province each player is looking inside. */
  private watching = new Map<string, number>();

  constructor(private game: { world: World; grand: GrandWorld }) {}

  /** Start looking inside a province (or stop, with null). */
  start(playerId: string, province: number | null): { view: VisitView | null; error?: string } {
    this.stop(playerId);
    if (province === null) return { view: null };
    const { world, grand } = this.game;
    const p = grand.provinces[province];
    if (!Number.isInteger(province) || !p) return { view: null, error: 'No such province.' };
    if (p.sea) return { view: null, error: 'Nobody lives out at sea.' };
    const c = visitCfg(grand);
    const me = playerChar(grand, playerId);
    const know = knowledgeMap(grand, me)[province] ?? 0;
    const village = grand.villages?.[province];
    const links = sideLinks(grand, province);
    const edges: NonNullable<VisitView['edges']> = {};
    for (const side of SIDES) {
      const l = links[side];
      if (l) edges[side] = { province: l.province, name: grand.villages?.[l.province]?.name ?? grand.provinces[l.province]!.name, joined: l.joined };
    }
    const base = { province, name: village?.name ?? p.name, know, seeAt: c.seeAt, clearAt: c.clearAt, edges };
    if (me?.village?.province === province) return { view: { ...base, mode: 'home', realmId: me.village.realmId ?? -1 } };
    // A village on the shared map: linked on the world map, or led by a player or computer neighbour who lives there.
    const leader = grand.characters.find((x) => x.alive && x.village?.province === province && x.village.realmId != null);
    const realmId = village?.realmId ?? leader?.village?.realmId ?? null;
    const shared = realmId !== null ? world.realms.find((r) => r.id === realmId) : undefined;
    if (shared) return { view: { ...base, name: shared.name, mode: 'live', realmId: shared.id } };
    let o = this.open.get(province);
    if (!o) {
      if (this.open.size >= c.maxOpen) return { view: null, error: 'Too many villages are being looked at in this game right now. Try again in a moment.' };
      const pv = hydrateProvince(grand, world.config, province, world.tick);
      if (!pv) return { view: null, error: 'There is no village there to look at.' };
      o = { pv, viewers: new Set() };
      this.open.set(province, o);
      const site = villageSite(grand, province);
      if (site) site.watched = true;
    }
    o.viewers.add(playerId);
    this.watching.set(playerId, province);
    const w = o.pv.world;
    return { view: { ...base, mode: 'sim', realmId: o.pv.realmId, width: w.width, height: w.height, terrain: w.terrain, snapshot: this.snapshotOf(o, know, c.seeAt) } };
  }

  stop(playerId: string): void {
    const province = this.watching.get(playerId);
    if (province === undefined) return;
    this.watching.delete(playerId);
    const o = this.open.get(province);
    if (!o) return;
    o.viewers.delete(playerId);
    if (o.viewers.size) return;
    this.open.delete(province);
    const { grand } = this.game;
    dehydrateProvince(grand, province, o.pv);
    const site = villageSite(grand, province);
    if (site) site.watched = false;
    forgetOldSites(grand, visitCfg(grand).keep);
  }

  /** Writes every open village back into its site (before saving), leaving them open. */
  flush(): void {
    for (const [province, o] of this.open) dehydrateProvince(this.game.grand, province, o.pv);
  }

  /** One tick for every village someone is looking inside, at the game's pace (its builder keeps it going). */
  step(): void {
    for (const o of this.open.values()) {
      const w = o.pv.world;
      const realm = w.realms.find((r) => r.id === o.pv.realmId);
      if (realm && w.tick % w.config.work.reassignEveryTicks === 0) botTurn(w, realm);
      tick(w);
    }
  }

  /** The village this player is looking inside, as it is now (null when they are not looking at a tile village). */
  stateFor(playerId: string, speed: number): { province: number; snapshot: Snapshot } | null {
    const province = this.watching.get(playerId);
    const o = province !== undefined ? this.open.get(province) : undefined;
    if (province === undefined || !o) return null;
    const { grand } = this.game;
    const know = knowledgeMap(grand, playerChar(grand, playerId))[province] ?? 0;
    return { province, snapshot: this.snapshotOf(o, know, visitCfg(grand).seeAt, speed) };
  }

  /** How many provinces are open now (for tests and the server log). */
  get openCount(): number {
    return this.open.size;
  }

  /** What one viewer may see: everything when they know the land well enough, else the buildings only. */
  private snapshotOf(o: Open, know: number, seeAt: number, speed = 1): Snapshot {
    const s = worldSnapshot(o.pv.world, speed, []);
    // The village's store and plans are not yours to read from outside.
    s.realms = s.realms.map((r) => ({ ...r, stock: {}, dayStartStock: {}, events: [], agents: [] }));
    if (know >= seeAt) return s;
    return { ...s, villagers: [], battles: [], log: [], visitors: [] };
  }
}
