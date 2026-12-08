// Small helpers and tab list shared by the world-map screen modules.
import type { Character } from '@game/shared';

export type GTab = 'you' | 'realm' | 'province' | 'learn' | 'army' | 'world';

export const TABS: { id: GTab; icon: string; name: string; key: string }[] = [
  { id: 'you', icon: '☗', name: 'You', key: 'Y' },
  { id: 'realm', icon: '♛', name: 'Realm', key: 'R' },
  { id: 'province', icon: '⌖', name: 'Place', key: 'I' },
  { id: 'learn', icon: '✦', name: 'Learn', key: 'K' },
  { id: 'army', icon: '⚔', name: 'Troops', key: 'T' },
  { id: 'world', icon: '◎', name: 'World', key: 'W' },
];

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const num = (n: number) => (Math.abs(n) >= 100 ? Math.round(n).toString() : (Math.round(n * 10) / 10).toString());
export const signed = (n: number) => (n > 0 ? '+' : '') + num(n);
export const SKILLS: [keyof Character & ('adm' | 'dip' | 'mil' | 'mag'), string][] = [
  ['adm', 'Rule'],
  ['dip', 'Talk'],
  ['mil', 'War'],
  ['mag', 'Magic'],
];
