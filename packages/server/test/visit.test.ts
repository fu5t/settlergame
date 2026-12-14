// Looking inside provinces from the world map.
import { describe, expect, it } from 'vitest';
import { defaultConfig, playerChar, villageSite } from '@game/sim';
import { GameHost } from '../src/host';

let n = 0;
const newHost = () => new GameHost({ seed: 42, config: defaultConfig(), speed: 1 }, () => `tok${++n}`);

describe('looking inside provinces', () => {
  it('opens a tile village for a province without one, runs it live, and drops it when you leave', () => {
    const host = newHost();
    const a = host.join('Anna');
    if (!a.ok) throw new Error(a.error);
    const home = playerChar(host.grand, a.player.id)!.village!.province;
    const other = host.grand.provinces.find((p) => !p.sea && p.id !== home && host.grand.villages?.[p.id]?.realmId == null)!;
    const m = host.visit(a.player.id, other.id);
    if (m.t !== 'visit' || !m.view) throw new Error('no view');
    expect(m.view.mode).toBe('sim');
    expect(m.view.terrain!.length).toBe(m.view.width! * m.view.height!);
    expect(m.view.snapshot!.buildings.length).toBeGreaterThan(3);
    // Their store stays private.
    expect(Object.keys(m.view.snapshot!.realms[0]!.stock)).toEqual([]);
    const t0 = host.visits['open'].get(other.id)!.pv.world.tick;
    host.advance(1000);
    expect(host.visits['open'].get(other.id)!.pv.world.tick).toBe(t0 + 10);
    const s = host.visitState(a.player.id);
    expect(s?.t).toBe('vstate');
    host.visit(a.player.id, null);
    expect(host.visits.openCount).toBe(0);
    expect(host.visitState(a.player.id)).toBeNull();
    // The place remembers its people: looking again shows the same villagers, and they stay on the server.
    const site = villageSite(host.grand, other.id)!;
    expect(site.roster!.length).toBeGreaterThan(0);
    expect(site.watched).toBe(false);
    const again = host.visit(a.player.id, other.id);
    if (again.t !== 'visit' || !again.view) throw new Error('no view');
    const pv = host.visits['open'].get(other.id)!.pv;
    expect(pv.world.villagers.filter((v) => v.realmId === pv.realmId).map((v) => v.name)).toEqual(site.roster!.map((r) => r.name));
    expect(host.grandFor(a.player.id).sites).toBeUndefined();
    expect('sites' in host.grandState()).toBe(false);
  });

  it('tells you what lies past each side, and walking on opens the next province and lets the last one go', () => {
    const host = newHost();
    const a = host.join('Anna');
    if (!a.ok) throw new Error(a.error);
    const home = playerChar(host.grand, a.player.id)!.village!.province;
    const free = (id: number) => id !== home && host.grand.villages?.[id]?.realmId == null && !host.grand.characters.some((x) => x.village?.province === id);
    let from = -1;
    let next = -1;
    for (const p of host.grand.provinces) {
      if (p.sea || !free(p.id)) continue;
      const m = host.visit(a.player.id, p.id);
      if (m.t !== 'visit' || !m.view) continue;
      const e = Object.values(m.view.edges ?? {}).find((x) => x.joined && free(x.province));
      if (e) {
        expect(e.name.length).toBeGreaterThan(0);
        from = p.id;
        next = e.province;
        break;
      }
    }
    expect(next).toBeGreaterThanOrEqual(0);
    const m = host.visit(a.player.id, next);
    if (m.t !== 'visit' || !m.view) throw new Error('no view');
    expect(m.view.mode).toBe('sim');
    expect(Object.values(m.view.edges ?? {}).some((x) => x.province === from && x.joined)).toBe(true);
    expect(host.visits.openCount).toBe(1);
    expect(villageSite(host.grand, from)!.roster!.length).toBeGreaterThan(0);
  });

  it("shows your own village as home and a friend's village live on the shared map", () => {
    const host = newHost();
    const a = host.join('Anna');
    const b = host.join('Bert');
    if (!a.ok || !b.ok) throw new Error('join');
    const homeA = playerChar(host.grand, a.player.id)!.village!.province;
    const homeB = playerChar(host.grand, b.player.id)!.village!.province;
    const mine = host.visit(a.player.id, homeA);
    expect(mine.t === 'visit' && mine.view?.mode).toBe('home');
    if (homeB !== homeA) {
      const friend = host.visit(a.player.id, homeB);
      expect(friend.t === 'visit' && friend.view?.mode).toBe('live');
      expect(friend.t === 'visit' && friend.view?.realmId).toBe(b.player.realmId);
    }
    expect(host.visits.openCount).toBe(0);
  });

  it('refuses the sea and stops when the player leaves', () => {
    const host = newHost();
    const a = host.join('Anna');
    if (!a.ok) throw new Error(a.error);
    const sea = host.grand.provinces.find((p) => p.sea)!;
    const r = host.visit(a.player.id, sea.id);
    expect(r.t === 'visit' && r.view).toBeNull();
    const land = host.grand.provinces.find((p) => !p.sea && host.grand.villages?.[p.id]?.realmId == null && p.id !== playerChar(host.grand, a.player.id)!.village!.province)!;
    host.visit(a.player.id, land.id);
    expect(host.visits.openCount).toBe(1);
    host.setOnline(a.player.id, false);
    expect(host.visits.openCount).toBe(0);
  });
});
