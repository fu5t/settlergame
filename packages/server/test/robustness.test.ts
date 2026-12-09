import { mkdtempSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { defaultConfig } from '@game/sim';
import { GameHost } from '../src/host';
import { loadHost, writeSave } from '../src/server';

let n = 0;
const newHost = () => new GameHost({ seed: 7, config: defaultConfig(), speed: 4 }, () => `tok${++n}`);

describe('server robustness', () => {
  it('players spamming garbage commands get errors, never a crash', () => {
    const host = newHost();
    const players = ['A', 'B', 'C'].map((name) => {
      const r = host.join(name);
      if (!r.ok) throw new Error(r.error);
      return r.player;
    });
    const junk: unknown[] = [null, 1, 'x', {}, { type: 'Trade' }, { type: 'Give', realmId: 1, to: 2, resource: '__proto__', amount: 3 }, { type: 'PlaceBuilding', realmId: 1, building: 'farm', x: {}, y: [] }, { type: 'SquadOrder', realmId: 1, squadId: 1, order: 'go' }];
    let answers = 0;
    for (let round = 0; round < 20; round++) {
      for (const p of players) for (const c of junk) host.submit(p.id, c as never, () => answers++);
      for (const p of players) host.submitGrand(p.id, { type: 'MoveArmy', army: 'x', to: null } as never, () => answers++);
      expect(() => host.advance(100)).not.toThrow();
    }
    expect(answers).toBe(20 * players.length * (junk.length + 1));
    expect(() => host.snapshot()).not.toThrow();
  });

  it('turns away a flood of orders instead of queueing it forever', () => {
    const host = newHost();
    const r = host.join('A');
    if (!r.ok) throw new Error(r.error);
    let refused = 0;
    for (let i = 0; i < 1000; i++) host.submit(r.player.id, { type: 'Trade', realmId: r.player.realmId, resource: 'grain', amount: 1 }, (ok, error) => { if (!ok && /Too many/.test(error ?? '')) refused++; });
    expect(refused).toBeGreaterThan(500);
    host.advance(100);
  });

  it('keeps the previous save and falls back to it when the save is broken', () => {
    const dir = mkdtempSync(join(tmpdir(), 'save-'));
    const path = join(dir, 'world.json');
    const host = newHost();
    host.join('A');
    writeSave(host, path);
    host.advance(1000);
    writeSave(host, path);
    expect(existsSync(`${path}.bak`)).toBe(true);
    writeFileSync(path, '{"half a fi');
    const logs: string[] = [];
    const loaded = loadHost(path, (m) => logs.push(m));
    expect(loaded?.players.length).toBe(1);
    expect(logs.join(' ')).toMatch(/previous one/);
    expect(readdirSync(dir).some((f) => f.includes('.broken-'))).toBe(true);
  });
});
