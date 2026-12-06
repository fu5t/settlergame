// Start the game server from the command line.
//   npm start                         (port 8080, saves in ./saves/world.json)
// Options: --port N  --speed N  --seed N  --save path  --fresh (start a new world)
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './server';

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const num = (name: string) => {
  const v = opt(name);
  return v === undefined ? undefined : Number(v);
};

const root = resolve(fileURLToPath(import.meta.url), '../../../..');
const server = await startServer({
  port: num('port') ?? Number(process.env.PORT ?? 8080),
  speed: num('speed'),
  seed: num('seed'),
  fresh: args.includes('--fresh'),
  savePath: resolve(opt('save') ?? resolve(root, 'saves/world.json')),
  clientDir: resolve(root, 'packages/client/dist'),
});
console.log(`Game running. Open http://localhost:${server.port} in your browser. Press Ctrl+C to stop (the world is saved).`);

let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  console.log('Saving and stopping...');
  await server.close();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
