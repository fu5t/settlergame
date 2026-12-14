// World map: drawing armies, war bands and battles on the map canvas.
import { armyMen, type GrandConfig } from '@game/sim';
import { drawSprite, soldierSprite } from './sprites';
import type { GrandView } from './view';
import { knowOf } from './knowledge';
import { pxFrame, pxPath, pxRing } from './pixdraw';

export function drawArmies(gv: GrandView, g: CanvasRenderingContext2D, sx: (x: number) => number, sy: (y: number) => number, P: number, now: number): void {
  const w = gv.world!;
  // P: screen pixels per art pixel; m: marker size, as on the rest of the map.
  const m = 5 * P;
  const bob = () => (Math.floor(now / 300) % 2) * P;
  // Where each army stands, part way along its march.
  const stacks = new Map<number, number>();
  for (const a of w.armies) {
    // Players' war bands are drawn as bands (banner and men), not as a second army.
    if (a.ledBy !== undefined) continue;
    // Fog of war: armies in lands you know too little of are not shown (your own always are).
    if (a.nation !== gv.myNation()?.id && knowOf(w, gv.me(), a.at) < ((w.config as GrandConfig).intel?.showArmies ?? 0)) continue;
    const here = w.provinces[a.at]!;
    let x = here.cx;
    let y = here.cy;
    if (a.path.length && !a.battle) {
      const next = w.provinces[a.path[0]!]!;
      const t = Math.min(1, a.progress / Math.max(2, Math.round(8 * (gv.cfg!.terrains[next.terrain]?.move ?? 1))));
      x += (next.cx - here.cx) * t;
      y += (next.cy - here.cy) * t;
      // The planned march, dashed.
      if (a.id === gv.army || a.nation === gv.myNation()?.id) {
        pxPath(g, [[sx(x), sy(y)], ...a.path.map((id): [number, number] => [sx(w.provinces[id]!.cx), sy(w.provinces[id]!.cy)])], P, a.retreating ? 'rgba(224,106,90,0.8)' : 'rgba(255,255,255,0.7)');
      }
    }
    const k = stacks.get(a.at) ?? 0;
    stacks.set(a.at, k + 1);
    const n = w.nations[a.nation]!;
    const men = armyMen(a);
    const label = men >= 1000 ? `${Math.round(men / 100) / 10}k` : String(men);
    const bw = Math.max(22, label.length * 7 + 8);
    const bh = 13;
    const px = Math.round(sx(x) - bw / 2);
    const py = Math.round(sy(y) - m * 2.2 - bh - k * (bh + 2));
    g.fillStyle = '#120e0a';
    g.fillRect(px - 1, py - 1, bw + 2, bh + 2);
    g.fillStyle = n.color;
    g.fillRect(px, py, bw, bh);
    if (a.retreating) {
      g.fillStyle = 'rgba(0,0,0,0.45)';
      g.fillRect(px, py, bw, bh);
    }
    if (a.id === gv.army) pxFrame(g, px - 2, py - 2, bw + 4, bh + 4, 2, '#fff');
    g.font = 'bold 10px Pixelify Sans, ui-monospace, Menlo, Consolas, monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    g.strokeStyle = 'rgba(0,0,0,0.8)';
    g.lineWidth = 3;
    g.strokeText(label, px + bw / 2, py + bh / 2 + 1);
    g.fillText(label, px + bw / 2, py + bh / 2 + 1);
    // A little pole down to a soldier in the realm's colours.
    g.fillStyle = '#120e0a';
    g.fillRect(Math.round(sx(x)) - 1, py + bh, 2, Math.max(2, m * 2.2 - k * (bh + 2)));
    if (k === 0) drawSprite(g, soldierSprite(w.age), sx(x), sy(y) - P, P, n.color);
    if (a.siege) {
      const t = a.siege.progress / Math.max(1, a.siege.days);
      pxRing(g, sx(x), sy(y), m * 1.2, P, '#e8c252', t);
    }
  }
  // Your war band (and other players' bands): a small banner over a soldier.
  for (const c of w.characters) {
    const band = c.band;
    if (!band) continue;
    const here = w.provinces[band.at]!;
    let x = here.cx;
    let y = here.cy;
    const mine = c.id === gv.me()?.id;
    if (band.path.length) {
      const next = w.provinces[band.path[0]!]!;
      const need = Math.max(1, Math.round(gv.cfg!.band.daysPerProvince * (gv.cfg!.terrains[next.terrain]?.move ?? 1)));
      const t = Math.min(1, band.progress / need);
      x += (next.cx - here.cx) * t;
      y += (next.cy - here.cy) * t;
      if (mine) {
        pxPath(g, [[sx(x), sy(y)], ...band.path.map((id): [number, number] => [sx(w.provinces[id]!.cx), sy(w.provinces[id]!.cy)])], P, 'rgba(255,230,120,0.85)');
      }
    }
    const label = `${band.men}`;
    const bw = Math.max(26, label.length * 7 + 16);
    const bh = 13;
    const px = Math.round(sx(x) + m * 1.2);
    const py = Math.round(sy(y) - m * 1.5 - bh);
    g.fillStyle = '#120e0a';
    g.fillRect(px - 1, py - 1, bw + 2, bh + 2);
    g.fillStyle = mine ? '#e8c252' : '#a0a0a0';
    g.fillRect(px, py, bw, bh);
    if (mine && gv.bandSel) pxFrame(g, px - 2, py - 2, bw + 4, bh + 4, 2, '#fff');
    g.font = 'bold 10px Pixelify Sans, ui-monospace, Menlo, Consolas, monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#120e0a';
    g.fillText(`⚑${label}`, px + bw / 2, py + bh / 2 + 1);
    drawSprite(g, soldierSprite(gv.world!.age), sx(x) + m * 1.2, sy(y), P, mine ? '#e8c252' : '#a0a0a0');
    if (band.fighting) drawSprite(g, 'swords', sx(here.cx), sy(here.cy) - bob(), P);
  }
  // Battles: crossed swords that bob.
  for (const b of w.battles) {
    const p = w.provinces[b.province]!;
    drawSprite(g, 'swords', sx(p.cx), sy(p.cy) - bob(), P);
  }
}
