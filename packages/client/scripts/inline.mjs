/* global URL, console */
// Turn the standalone build into ONE self-contained HTML file (game.html).
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = new URL('../dist-standalone/', import.meta.url).pathname;
let html = readFileSync(join(dir, 'index.html'), 'utf8');
for (const file of readdirSync(join(dir, 'assets'))) {
  const code = readFileSync(join(dir, 'assets', file), 'utf8');
  if (file.endsWith('.js')) {
    const re = new RegExp(`<script[^>]*src="[^"]*${file.replace('.', '\\.')}"[^>]*></script>`);
    html = html.replace(re, () => `<script type="module">${code.replaceAll('</script', '<\\/script')}</script>`);
  } else if (file.endsWith('.css')) {
    const re = new RegExp(`<link[^>]*href="[^"]*${file.replace('.', '\\.')}"[^>]*>`);
    html = html.replace(re, () => `<style>${code}</style>`);
  }
}
writeFileSync(join(dir, 'game.html'), html);
console.log(`Wrote ${join(dir, 'game.html')} (${Math.round(html.length / 1024)} KB)`);
