// Feeds the "war declared on you" alert with this village's wars that someone else declared.
import { syncWars } from '../warAlert';
import { myRealm, worldView } from '../main';
import { openVillageTalks } from './peaceTalks';
import { centerCam } from '../iso';
import { hutOf } from '@game/sim';
import { canvas, cam } from './core';

export function syncVillageWars(): void {
  const realm = myRealm();
  const world = worldView();
  if (!realm || !world) return;
  const list = (realm.wars ?? []).filter((w) => w.by !== undefined && w.by !== realm.id);
  syncWars('village', list.map((w) => {
    const foe = world.realms.find((r) => r.id === w.with);
    return {
      key: `v${w.with}:${w.since}`,
      who: foe?.name ?? 'A village',
      why: w.why ?? 'They gave no reason',
      talks: () => openVillageTalks(w.with),
      look: foe ? () => { const h = hutOf(world, foe); centerCam(cam, canvas.width, canvas.height, h.x, h.y); } : undefined,
    };
  }));
}
