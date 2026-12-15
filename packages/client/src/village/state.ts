// Shared mutable client state: values that more than one village-view module reads or changes.
// Moved here from main.ts so the modules can share them (ES modules cannot reassign each other's `let`s).
import { type BuildingType, type Headcounts, type Snapshot, type Welcome } from '@game/shared';
import { type GameConfig } from '@game/sim';
import { type Tab } from '../ui';

export const S = {
  // ---- State ----
  welcome: null as (Welcome | null),
  config: null as (GameConfig | null),
  snap: null as (Snapshot | null),
  snapAt: 0,
  terrainImage: null as (HTMLCanvasElement | null),
  /** Building type being placed (Build tab), or null. */
  placing: null as (BuildingType | null),
  /** What is selected on the map. */
  sel: null as ({ kind: 'building' | 'squad' | 'den' | 'hamlet' | 'villager' | 'edge' | 'beast'; id: number } | null),
  /** More squads picked with shift-click: they take orders together with the selected one. */
  group: [] as number[],
  /** A right-drag in progress (move there and face the way you drag). */
  rdrag: null as ({ start: { x: number; y: number }; cur: { x: number; y: number }; moved: boolean } | null),
  /** A squad order waiting for a click on the map. */
  orderMode: null as ('move' | 'guard' | 'scout' | null),
  hover: null as ({ x: number; y: number } | null),
  nextCmdId: 1,
  /** The raid danger picked on the map or in the danger strip (village/dangers.ts). */
  dangerKey: null as (string | null),
  flash: null as ({ x: number; y: number; until: number } | null),
  tab: 'build' as Tab,
  skipConfirm: false,
  /** Headcounts just sent, shown until the server's next update catches up. */
  pendingJobs: null as ({ jobs: Headcounts; at: number } | null),
  seenLogId: -1,
  /** The tab that the first open goal is done from (that tab's button glows until opened). */
  goalTab: null as (Tab | null),
  // ---- Build tab ----
  buildKey: '',
  // ---- People tab ----
  peopleKey: '',
  // ---- Troops: designs, gear, ranks, forge ----
  editingDesign: null as (number | 'new' | null),
  // ---- Security tab ----
  securityKey: '',
  // ---- Events: a pop-up in the middle of the screen, and the Events tab ----
  eventKey: '',
  popupKey: '',
  selKey: '',
  // ---- The inspector card (selected building, person, or the town hall's ledger) ----
  inspectKey: '',
  // ---- Town tab: hall, research, magic ----
  townKey: '',
  /** A road being dragged out: the tiles it will cover. */
  roadDrag: null as ({ tiles: { x: number; y: number }[] } | null),
};
