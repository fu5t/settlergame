// The browser client. Canvas rendering, HUD and build menu arrive in M3.
import { PROTOCOL_VERSION } from '@game/shared';

const canvas = document.getElementById('game') as HTMLCanvasElement | null;
const ctx = canvas?.getContext('2d');
if (ctx) {
  ctx.fillStyle = '#2d4a2b';
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.fillStyle = '#ffffff';
  ctx.font = '16px monospace';
  ctx.fillText(`Client placeholder (protocol v${PROTOCOL_VERSION}). Real client comes in M3.`, 16, 32);
}
