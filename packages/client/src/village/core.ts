// Basics every village-view module needs: page params, the connection, the canvas, local storage.
import { captureAdminKey } from '../creative';
import { SpeedControl } from '../speed';
import { type Connection, connectLocal, connectWebSocket } from '../connection';
import { type Headcounts, type Realm } from '@game/shared';
import { seasonOf, type World } from '@game/sim';
import { type Camera, tintTerrain } from '../render';
import { type Tab } from '../ui';
import { S } from './state';

declare const __STANDALONE__: boolean;
captureAdminKey();
export const standalone = __STANDALONE__ || new URLSearchParams(location.search).has('local');
// Which game to play: none means the launcher (hub) is shown.
const params = new URLSearchParams(location.search);
export const gameId: string | null = params.get('game') ?? (params.has('local') ? 'local' : null);
export const inviteCode = params.get('code') ?? undefined;
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const canvas = $<HTMLCanvasElement>('game');
export const ctx = canvas.getContext('2d')!;
export const speed = new SpeedControl();
const idle: Connection = { send() {}, onMessage() {}, onStatus() {} };
export const conn: Connection = !gameId ? idle : standalone ? connectLocal() : connectWebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
/** The terrain per season (autumn and winter painted from the summer one when first needed). */
const seasonImages: Record<string, HTMLCanvasElement> = {};
/** The ground was repainted (woods felled or grown back): tint the seasons again. */
export function resetSeasonImages(): void {
  for (const k of Object.keys(seasonImages)) delete seasonImages[k];
}
export function terrainFor(tick: number): HTMLCanvasElement {
  const idx = seasonOf({ tick, config: S.config! } as unknown as World).index;
  const key = idx === 2 ? 'autumn' : idx === 3 ? 'winter' : 'summer';
  if (key === 'summer') return S.terrainImage!;
  return (seasonImages[key] ??= tintTerrain(S.terrainImage!, key));
}
// ---- Village view state that does not change identity (the rest is in ./state.ts) ----
export const cam: Camera = { x: 0, y: 0, zoom: 2 };
export const lit = new Set<Tab>();
export const openGroups = new Set<string>();
export const jobsNow = (realm: Realm): Headcounts => (S.pendingJobs && performance.now() - S.pendingJobs.at < 1500 ? S.pendingJobs.jobs : realm.workforce.jobs);
export const freshBuild = new Set<string>();
export const tokenKey = standalone ? 'untitled-token-local' : gameId === 'main' || !gameId ? `untitled-token-${location.host}` : `untitled-token-${location.host}-${gameId}`;
export const store = (() => {
  try {
    localStorage.setItem('__t', '1');
    return localStorage;
  } catch {
    return null;
  }
})();
