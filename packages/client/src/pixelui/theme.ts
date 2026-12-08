// Loads the pixel-art HUD theme and puts pixel icons into the static parts of the page.
// Import once from main.ts. Panels that build their own HTML can use pxIcon() from ./icons.
import './pixel.css';
import { pxIconUrl } from './icons';

/** Top-bar stats and the icon each one gets in place of its colour swatch. */
const HUD_ICONS: Record<string, string> = {
  calendar: 'day',
  popstat: 'people',
  foodstat: 'food',
  woodstat: 'wood',
  stonestat: 'stone',
  coinstat: 'coin',
  unreststat: 'unrest',
};

/** Swap the top bar's colour squares for pixel icons. Safe to call again after the bar changes. */
export function decorateHud(): void {
  for (const [id, icon] of Object.entries(HUD_ICONS)) {
    const stat = document.getElementById(id);
    if (!stat || stat.querySelector(':scope > .px-ic')) continue;
    const sw = stat.querySelector(':scope > .swatch');
    const ic = document.createElement('i');
    ic.className = 'px-ic swatch';
    ic.style.backgroundImage = `url("${pxIconUrl(icon)}")`;
    if (sw) sw.replaceWith(ic);
    else stat.prepend(ic);
  }
  const menu = document.getElementById('menu');
  if (menu && !menu.querySelector('.px-ic')) menu.innerHTML = `<i class="px-ic" style="width:20px;height:20px;background-image:url('${pxIconUrl('menu')}')"></i>`;
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', decorateHud);
  else decorateHud();
}

// Canvas text (map names, army counts) only switches to the pixel font once it has loaded.
if (typeof document !== 'undefined' && document.fonts) {
  void document.fonts.load('600 12px "Pixelify Sans"');
  void document.fonts.load('12px "Pixelify Sans"');
}
