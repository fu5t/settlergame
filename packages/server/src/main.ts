// The authoritative game server. The WebSocket server, tick loop and saves arrive in M2.
import { PROTOCOL_VERSION } from '@game/shared';
import { DEFAULT_CONFIG } from '@game/sim';

console.log(
  `Server placeholder (protocol v${PROTOCOL_VERSION}, ${DEFAULT_CONFIG.time.ticksPerSecond} ticks/s). Real server comes in M2.`,
);
