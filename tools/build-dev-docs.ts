// Builds dev-reference.html: one local page to inspect research trees, stats tables and all art.
// Run: npm run docs:dev. Reads only config, config docs and the sprite/icon modules.
import { build } from 'esbuild';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CONFIG } from '../packages/sim/src/config';
import { DEFAULT_GRAND } from '../packages/sim/src/grand/config';
import { VILLAGE_DOCS, WORLD_DOCS, USED_IN } from '../packages/sim/src/configDocs';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

const data = {
  village: DEFAULT_CONFIG,
  world: DEFAULT_GRAND,
  villageDocs: VILLAGE_DOCS,
  worldDocs: WORLD_DOCS,
  usedIn: USED_IN,
};

const bundle = await build({
  entryPoints: [here('./dev-docs-client.ts')],
  bundle: true,
  write: false,
  format: 'iife',
  target: 'es2020',
  logLevel: 'error',
});
const js = bundle.outputFiles[0]!.text.replace(/<\/script/gi, '<\\/script');
const json = JSON.stringify(data).replace(/</g, '\\u003c');

const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Dev reference</title>
<script src="https://unpkg.com/cytoscape@3.30.2/dist/cytoscape.min.js"></script>
<style>
body{font:13px/1.4 system-ui,sans-serif;margin:0;background:#1b1712;color:#eadfc6}
nav{position:sticky;top:0;background:#2a231a;padding:8px 12px;border-bottom:1px solid #554a36;z-index:5;display:flex;gap:14px;flex-wrap:wrap;align-items:center}
nav a{color:#f6c94c;text-decoration:none}main{padding:12px 16px}h1,h2{margin:18px 0 6px}h2{border-bottom:1px solid #554a36}h3{margin:14px 0 4px;color:#f6c94c}
.graph{height:560px;border:1px solid #554a36;background:#14110d;margin:6px 0}
table{border-collapse:collapse;margin:4px 0 12px;font-size:12px}th,td{border:1px solid #3d3527;padding:2px 6px;vertical-align:top;text-align:left}
th{background:#2a231a;position:sticky;top:34px;cursor:help}td.n{color:#f6c94c;white-space:nowrap}
.used{color:#9fb48a;font-size:12px}.doc{color:#b8a98a;font-size:12px}
.sprites{display:flex;flex-wrap:wrap;gap:8px}.sp{background:#14110d;border:1px solid #3d3527;padding:4px;text-align:center;font-size:11px;width:96px}
canvas{image-rendering:pixelated;display:block;margin:0 auto 2px}#info{background:#2a231a;border:1px solid #554a36;padding:6px 10px;min-height:48px;margin-bottom:4px}
input{background:#14110d;color:#eadfc6;border:1px solid #554a36;padding:2px 6px}
</style></head><body>
<nav><b>Dev reference</b><a href="#maps">Research maps</a><a href="#stats">Stats &amp; modifiers</a><a href="#art">Sprites &amp; icons</a><span class="doc">generated ${new Date().toISOString().slice(0, 10)}</span></nav>
<main><div id="root"></div></main>
<script>window.DEVDATA=${json};</script>
<script>${js}</script>
</body></html>`;

writeFileSync(here('../dev-reference.html'), html);
console.log(`dev-reference.html written (${Math.round(html.length / 1024)} KB)`);
