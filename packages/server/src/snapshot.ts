// What clients get of a village world each update: villagers trimmed to what drawing needs, recent log lines.
// Used for the shared village map and for any province's tile village that someone is looking inside.
import type { PlayerView, Snapshot, VillagerView } from '@game/shared';
import { efficiency, FOLK_DEFAULTS, forestView, leanFaction, proficiency, ticksPerTileFor, type World } from '@game/sim';

export function worldSnapshot(world: World, speed: number, players: PlayerView[]): Snapshot {
  const villagers: VillagerView[] = world.villagers.map((v) => {
    return {
      id: v.id,
      realmId: v.realmId,
      x: v.x,
      y: v.y,
      path: v.path.slice(0, 12).flatMap((t) => [t.x, t.y]),
      mt: v.moveTicks,
      tpt: ticksPerTileFor(world, v),
      state: v.state,
      job: v.job?.kind ?? null,
      carrying: v.carryAmount > 0 ? v.carrying : null,
      hasTool: v.tool > 0,
      traits: v.traits,
      lean: v.lean,
      fac: v.lean ? leanFaction(FOLK_DEFAULTS, v.lean) : null,
      sick: v.sick > 0,
      striking: v.striking,
      role: v.role,
      skill: Math.round(proficiency(world, v)),
      eff: Math.round(efficiency(world, v) * 100) / 100,
      squadId: v.squadId,
      hp: v.hp,
      ...(v.fx ? { fx: v.fx } : {}),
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
  // Newest log lines per realm (plus lines for everyone), oldest first.
  const perRealm = world.config.log.perRealmInSnapshot;
  const counts = new Map<number | null, number>();
  const log = [];
  for (let i = world.log.length - 1; i >= 0; i--) {
    const e = world.log[i]!;
    const n = counts.get(e.realmId) ?? 0;
    if (n >= perRealm) continue;
    counts.set(e.realmId, n + 1);
    log.push(e);
  }
  log.reverse();
  return { tick: world.tick, speed: speed, realms: world.realms, buildings: world.buildings, villagers, players, log, market: world.market, harvestQuality: world.harvestHinted ? world.harvestQuality : null, dens: world.dens.map((d) => (d.camp ? { ...d, camp: { ...d.camp, occupants: d.camp.occupants.map((o) => (o.path && o.path.length > 4 ? { ...o, path: o.path.slice(0, 4) } : o)) } } : d)), incidents: world.incidents, visitors: (world.visitors ?? []).map((v) => ({ ...v, path: v.path.slice(0, 8) })), battles: (world.battles ?? []).map((b) => ({ ...b, foes: b.foes.map((f) => ({ ...f, path: f.path.slice(0, 4) })) })), ...(world.clashBlows?.length ? { clashBlows: world.clashBlows } : {}), ...(world.forest ? { forest: forestView(world) } : {}) };
}
