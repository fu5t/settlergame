// World map: mouse and keyboard wiring and hover tooltips.
import type { GrandCommand, Province } from '@game/shared';
import { armyMen, devOf } from '@game/sim';
import { openVisit } from '../village/visit';
import { MAP_MODES, pixelOf, provinceAt, S, type MapMode } from './map';
import type { GrandView } from './view';
import { GTab, esc } from './common';
import { guess, knowOf } from './knowledge';
import { installPeaceInput } from './peace';

export function wire(gv: GrandView): void {
  const c = gv.canvas;
  c.addEventListener('mousedown', (e) => {
    gv.drag = { x: e.clientX, y: e.clientY, cx: gv.cam.x, cy: gv.cam.y, moved: false };
  });
  window.addEventListener('mousemove', (e) => {
    if (!gv.visible) return;
    if (gv.drag) {
      const dx = e.clientX - gv.drag.x;
      const dy = e.clientY - gv.drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) gv.drag.moved = true;
      if (gv.drag.moved) {
        gv.cam.x = gv.drag.cx - dx / gv.cam.zoom;
        gv.cam.y = gv.drag.cy - dy / gv.cam.zoom;
      }
    }
    if (e.target === c) {
      gv.hover = { x: e.clientX, y: e.clientY };
      showTip(gv, e);
    } else if (gv.hover) {
      gv.hover = null;
      gv.tip.classList.add('hidden');
    }
  });
  window.addEventListener('mouseup', (e) => {
    if (!gv.visible || !gv.drag) return;
    const moved = gv.drag.moved;
    gv.drag = null;
    if (!moved && e.target === c && gv.world) {
      const cell = gv.toCell(e);
      const p = provinceAt(gv.world, cell.x, cell.y);
      gv.select(p ? p.id : null);
    }
  });
  // Double-click a province: look inside its village (the real tile map, live).
  c.addEventListener('dblclick', (e) => {
    if (!gv.world) return;
    const cell = gv.toCell(e);
    const p = provinceAt(gv.world, cell.x, cell.y);
    if (p && !p.sea) openVisit(p.id, 'map');
  });
  c.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (!gv.world) return;
    const cell = gv.toCell(e);
    const p = provinceAt(gv.world, cell.x, cell.y);
    if (gv.bandSel && gv.me()?.band) {
      if (p && !p.sea) gv.command({ type: 'Band', action: 'move', to: p.id } as GrandCommand);
      return;
    }
    if (gv.army === null) return;
    if (p && !p.sea) gv.command({ type: 'MoveArmy', army: gv.army, to: p.id } as GrandCommand);
  });
  c.addEventListener('mouseleave', () => {
    gv.hover = null;
    gv.tip.classList.add('hidden');
  });
  c.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const before = gv.toCell(e);
      // One whole art-pixel step per notch (the frame keeps it within the map's limits).
      const z = S * pixelOf(gv.cam.zoom + (e.deltaY < 0 ? S : -S));
      gv.cam.zoom = z;
      const r = c.getBoundingClientRect();
      gv.cam.x = before.x - (e.clientX - r.left) / z;
      gv.cam.y = before.y - (e.clientY - r.top) / z;
    },
    { passive: false },
  );
  document.getElementById('gzoom')?.addEventListener('click', (e) => {
    const d = Number((e.target as HTMLElement).closest<HTMLElement>('[data-z]')?.dataset.z);
    if (!d) return;
    const r = c.getBoundingClientRect();
    const mx = r.width / 2;
    const my = r.height / 2;
    const bx = gv.cam.x + mx / gv.cam.zoom;
    const by = gv.cam.y + my / gv.cam.zoom;
    const z = S * pixelOf(gv.cam.zoom + d * S);
    gv.cam.zoom = z;
    gv.cam.x = bx - mx / z;
    gv.cam.y = by - my / z;
  });
  installPeaceInput(gv);
  gv.panel.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-cmd],[data-goto],[data-tab],[data-army],[data-visit]');
    if (!el || (el as HTMLButtonElement).disabled) return;
    if (el.dataset.visit) return openVisit(Number(el.dataset.visit), 'map');
    if (el.dataset.army === 'band') {
      gv.bandSel = !gv.bandSel;
      gv.army = null;
      gv.panelDirty = true;
      if (gv.bandSel) gv.toast('War band selected: right-click a province to march there. Stop on a lair to attack it.', true);
    } else if (el.dataset.army) {
      gv.bandSel = false;
      const id = Number(el.dataset.army);
      gv.army = gv.army === id ? null : id;
      gv.panelDirty = true;
      if (gv.army !== null) gv.toast('Right-click a province on the map to march there.', true);
    } else if (el.dataset.cmd) gv.command(JSON.parse(el.dataset.cmd) as GrandCommand);
    else if (el.dataset.goto) gv.select(Number(el.dataset.goto), true);
    else if (el.dataset.tab) gv.setTab(el.dataset.tab as GTab);
  });
  document.getElementById('gtabs')!.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
    if (el) gv.setTab(el.dataset.tab as GTab);
  });
  const modes = document.getElementById('gmodes')!;
  modes.innerHTML = MAP_MODES.map((m) => `<button data-mode="${m.id}" title="${esc(m.desc)}">${m.name}</button>`).join('');
  modes.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-mode]');
    if (!el) return;
    gv.mode = el.dataset.mode as MapMode;
    for (const b of modes.querySelectorAll('button')) b.classList.toggle('on', b === el);
    gv.renderLegend();
  });
  modes.querySelector('button')!.classList.add('on');
  document.getElementById('ghud')!.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (el?.dataset.act === 'village') gv.host.toVillage();
    else if (el?.dataset.act === 'kingdom') gv.showScope('kingdom');
    else if (el?.dataset.act === 'world') gv.showScope('world');
    else if (el?.dataset.act === 'events') gv.setTab('you');
    else if (el?.dataset.act === 'wars') gv.setTab('world');
    else if (el?.dataset.act === 'home') gv.key(new KeyboardEvent('keydown', { key: 'h' }));
  });
}

export function showTip(gv: GrandView, e: MouseEvent): void {
  if (!gv.world || !gv.cfg || gv.drag?.moved) return gv.tip.classList.add('hidden');
  const cell = gv.toCell(e);
  const p = provinceAt(gv.world, cell.x, cell.y);
  if (!p) return gv.tip.classList.add('hidden');
  gv.tip.innerHTML = provinceTip(gv, p);
  gv.tip.classList.remove('hidden');
  const r = gv.tip.getBoundingClientRect();
  gv.tip.style.left = Math.min(window.innerWidth - r.width - 8, e.clientX + 14) + 'px';
  gv.tip.style.top = Math.min(window.innerHeight - r.height - 8, e.clientY + 14) + 'px';
}

export function provinceTip(gv: GrandView, p: Province): string {
  const cfg = gv.cfg!;
  const w = gv.world!;
  if (p.sea) return `<b>${esc(p.name)}</b><div class="muted">Sea</div>`;
  const owner = p.owner === null ? null : w.nations[p.owner]!;
  const people = cfg.peoples.kinds[p.race];
  // Fog of war: numbers you do not know well are a range; armies you cannot see are left out.
  const know = knowOf(w, gv.me(), p.id);
  const k = cfg.intel;
  const exact = know >= k.exactAt;
  const lines = [
    `<b>${esc(p.name)}</b> <span class="muted">${cfg.terrains[p.terrain]?.name ?? p.terrain}</span>`,
    owner ? `<span class="dot" style="background:${owner.color}"></span> ${esc(owner.name)}${owner.capital === p.id ? ' (capital)' : ''}` : '<span class="muted">Wild land: no realm rules here</span>',
    `${esc(people?.subraces[p.sub]?.name ?? p.race)}, ${esc(cfg.religions[p.religion]?.name ?? p.religion)}`,
    `${exact ? `Wealth ${devOf(p)} <span class="muted">(tax ${p.dev.tax}, goods ${p.dev.prod}, men ${p.dev.man})</span>` : `Wealth about ${guess(devOf(p), know, p.id * 7 + 1, w.day, k.exactAt)}`} · ${esc(cfg.goods[p.good]?.name ?? p.good)}`,
  ];
  if (know < 1) lines.push(`<span class="muted">What you know: ${Math.round(know * 100)}%</span>`);
  if (p.lair) lines.push(`<span class="bad">${esc(cfg.lairs[p.lair.kind]?.name ?? 'Lair')}: threat ${exact ? Math.ceil(p.lair.threat) : guess(p.lair.threat, know, p.id * 7 + 3, w.day, k.exactAt)}</span>`);
  for (const mg of gv.world!.migrations ?? []) if (mg.at === p.id) lines.push(`<span>${mg.people} ${esc(gv.cfg!.peoples.kinds[mg.race]?.subraces[mg.sub]?.name ?? mg.race)} on the move, heading for ${esc(gv.world!.provinces[mg.path[mg.path.length - 1] ?? mg.at]!.name)}</span>`);
  if (p.revolt) lines.push(`<span class="bad">${p.revolt.kind === 'horde' ? `A horde of ${esc(gv.cfg!.lairs[p.revolt.lair ?? '']?.monsters ?? 'monsters')}: ${p.revolt.men} strong` : `Rebels hold it: ${p.revolt.men} ${p.revolt.kind === 'separatists' ? 'separatists' : 'angry peasants'}`}</span>`);
  const myN = gv.myNation()?.id;
  for (const a of w.armies.filter((x) => x.at === p.id && (x.nation === myN || know >= k.showArmies))) lines.push(`<span class="dot" style="background:${w.nations[a.nation]!.color}"></span> ${esc(a.name)}: ${exact || a.nation === myN ? armyMen(a) : `about ${guess(armyMen(a), know, a.id * 11, w.day, k.exactAt)}`} men${a.battle !== null ? ' <span class="bad">in battle</span>' : a.siege ? ` besieging (${Math.round((a.siege.progress / a.siege.days) * 100)}%)` : a.retreating ? ' retreating' : ''}`);
  if (p.controller !== null && p.controller !== p.owner) lines.push(`<span class="bad">Occupied by ${esc(w.nations[p.controller]?.name ?? '?')}</span>`);
  if (p.site) lines.push(`<span style="color:#c9a0ff">${esc(cfg.wonders[p.site]?.name ?? p.site)}</span>`);
  const me = gv.me();
  if (me?.village?.province === p.id) lines.push(`<b>Your village: ${esc(me.village.name)}</b>`);
  return lines.join('<br>');
}
