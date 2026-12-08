// What you know of a province on the world map (fog of war), and a short look at it that shows only that much.
// Used by the world map's province panel and by the village view's map edges (the lands next door).
import type { Character, GrandWorld, Province } from '@game/shared';
import { armyMen, devOf, estimate, knowledgeMap, knowledgeWord, type GrandConfig } from '@game/sim';
import { esc } from './common';

let cache: { world: GrandWorld; day: number; me: number; nation: number | null; know: number[] } | null = null;

/** Knowledge (0..1) of one province for this player, worked out once per world day. */
export function knowOf(world: GrandWorld, me: Character | undefined, id: number): number {
  if (!me) return 1;
  if (!cache || cache.world !== world || cache.day !== world.day || cache.me !== me.id || cache.nation !== me.nation) {
    cache = { world, day: world.day, me: me.id, nation: me.nation, know: knowledgeMap(world, me) };
  }
  return cache.know[id] ?? 1;
}

/** "12" when known well enough, else "9-15". */
export function guess(value: number, know: number, seed: number, day: number, exactAt: number): string {
  if (know >= exactAt) return String(Math.round(value));
  const [lo, hi] = estimate(value, know, seed, day);
  return lo === hi ? String(lo) : `${lo}-${hi}`;
}

/** How your realm stands with the province's owner, in a word or two. */
export function standing(world: GrandWorld, me: Character | undefined, p: Province): { text: string; cls: string } {
  if (p.owner === null) return { text: 'wild land', cls: 'muted' };
  if (!me || me.nation === null) return { text: 'foreign', cls: 'muted' };
  if (p.owner === me.nation) return { text: 'your realm', cls: 'good' };
  const mine = world.nations[me.nation]!;
  const rel = mine.relations[String(p.owner)];
  const war = world.wars.some((w) => (w.attackers.includes(mine.id) && w.defenders.includes(p.owner!)) || (w.defenders.includes(mine.id) && w.attackers.includes(p.owner!)));
  if (war) return { text: 'at war with you', cls: 'bad' };
  if (rel?.alliance) return { text: 'your ally', cls: 'good' };
  if (rel?.rival) return { text: 'your rival', cls: 'bad' };
  if (rel?.trade) return { text: 'trades with you', cls: 'good' };
  return { text: (rel?.opinion ?? 0) >= 50 ? 'friendly' : (rel?.opinion ?? 0) <= -50 ? 'unfriendly' : 'neutral', cls: 'muted' };
}

/** The knowledge bar: how much you know and why it is not more. */
export function knowBar(know: number): string {
  const pct = Math.round(know * 100);
  return `<div class="small">What you know: ${pct}% <span class="muted">(${knowledgeWord(know)})</span></div><div style="height:4px;background:#00000066;margin:2px 0 4px"><div style="height:4px;width:${pct}%;background:#7ab0d8"></div></div>`;
}

/** A short look at a province, showing only what you know. */
export function glimpse(world: GrandWorld, me: Character | undefined, p: Province, know: number): string {
  const cfg = world.config as GrandConfig;
  const k = cfg.intel;
  if (p.sea) return `<div class="small">Open sea${know >= k.showArmies ? armiesLine(world, p, know) : ''}</div>`;
  const owner = p.owner === null ? undefined : world.nations[p.owner];
  const st = standing(world, me, p);
  const rows: string[] = [];
  rows.push(`<div class="small">${esc(cfg.terrains[p.terrain]?.name ?? p.terrain)}${p.coastal ? ', on the coast' : ''}</div>`);
  rows.push(`<div class="small">${owner ? `<span class="dot" style="background:${owner.color}"></span> ${esc(owner.name)} · ` : ''}<span class="${st.cls}">${esc(st.text)}</span></div>`);
  rows.push(knowBar(know));
  const people = cfg.peoples.kinds[p.race];
  rows.push(`<div class="small">People: ${esc(people?.subraces[p.sub]?.name ?? people?.name ?? p.race)} · wealth ${guess(devOf(p), know, p.id * 7 + 1, world.day, k.exactAt)}</div>`);
  if (owner) {
    const lord = world.characters.find((c) => c.id === p.lord);
    rows.push(`<div class="small">${know >= k.showLord ? (lord ? `Held by Lord ${esc(lord.name)} ${esc(lord.dynasty)}` : 'Crown land') : '<span class="muted">Who holds it: not known</span>'}</div>`);
  }
  if (know >= k.showBuildings) {
    const built = p.buildings.map((b) => esc(cfg.buildings[b]?.name ?? b)).join(', ');
    rows.push(`<div class="small">Buildings: ${built || 'none'}</div>`);
  } else rows.push('<div class="small muted">Buildings: not known</div>');
  if (p.building) rows.push(`<div class="small">${know >= k.showProject ? `Building ${esc(cfg.buildings[p.building.type]?.name ?? p.building.type)} now` : '<span class="muted">Something is being built there: you cannot tell what.</span>'}</div>`);
  rows.push(armiesLine(world, p, know));
  if (p.lair) rows.push(`<div class="small bad">${esc(cfg.lairs[p.lair.kind]?.name ?? 'A lair')}${know >= k.showArmies ? ` (threat ${guess(p.lair.threat, know, p.id * 7 + 3, world.day, k.exactAt)})` : ''}</div>`);
  if (p.revolt) rows.push(`<div class="small bad">Rebels hold it (about ${guess(p.revolt.men, know, p.id * 7 + 4, world.day, k.exactAt)})</div>`);
  else if (p.unrest > 5 && know >= 0.5) rows.push('<div class="small bad">Restless people</div>');
  return rows.join('');
}

function armiesLine(world: GrandWorld, p: Province, know: number): string {
  const k = (world.config as GrandConfig).intel;
  if (know < k.showArmies) return '<div class="small muted">Armies: not known</div>';
  const here = world.armies.filter((a) => a.at === p.id);
  if (!here.length) return '<div class="small">No armies seen there.</div>';
  return `<div class="small">Armies: ${here.map((a) => `${esc(world.nations[a.nation]?.name ?? '?')} ~${guess(armyMen(a), know, a.id * 11, world.day, k.exactAt)} men`).join(', ')}</div>`;
}

let fogImg: { key: string; img: HTMLCanvasElement } | null = null;
/** The world map's fog: one pixel per map cell, darker the less you know of that land (soft when stretched). */
export function fogImage(world: GrandWorld, me: Character | undefined): HTMLCanvasElement | null {
  if (!me) return null;
  const key = `${world.day}|${me.id}|${me.nation}`;
  if (fogImg?.key === key && cache?.world === world) return fogImg.img;
  const { w, h, prov } = world.map;
  const canvas = fogImg?.img ?? document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  const img = g.createImageData(w, h);
  for (let i = 0; i < prov.length; i++) {
    const id = prov[i]!;
    const p = world.provinces[id];
    if (!p) continue;
    const know = knowOf(world, me, id);
    if (know >= 1) continue;
    img.data[i * 4] = 10;
    img.data[i * 4 + 1] = 14;
    img.data[i * 4 + 2] = 24;
    img.data[i * 4 + 3] = Math.round((1 - know) * (p.sea ? 120 : 170));
  }
  g.putImageData(img, 0, 0);
  fogImg = { key, img: canvas };
  return canvas;
}
