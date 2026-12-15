// Monster pictures, drawn in code in the same pixel style as the people and buildings: a few body
// parts, each lit from the top-left (light edge) and shaded bottom-right (dark edge), with one warm
// dark outline round the whole shape. Pixel only: round parts are built from per-pixel masks, never
// canvas arcs. Each kind has two walking frames, cached per kind / frame / colour variant.

type Shade = readonly [light: string, mid: string, dark: string];

const OUT = '#2a1a14';
const RED = '#e0301c';
const BONE: Shade = ['#fff6dc', '#e8dcb8', '#b8a880'];

/** A sprite under construction: a grid of part numbers (0 = empty). */
class Grid {
  readonly cells: number[];
  readonly parts: Shade[] = [];
  readonly dots: { x: number; y: number; c: string }[] = [];
  constructor(readonly w: number, readonly h: number) {
    this.cells = new Array(w * h).fill(0);
  }
  /** Register a part's colours, returns its number. */
  part(s: Shade): number {
    this.parts.push(s);
    return this.parts.length;
  }
  set(x: number, y: number, p: number): void {
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.cells[y * this.w + x] = p;
  }
  rect(x: number, y: number, w: number, h: number, p: number): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, p);
  }
  /** A filled oval by pixel test, not an arc. */
  blob(cx: number, cy: number, rx: number, ry: number, p: number): void {
    for (let j = -ry; j <= ry; j++) for (let i = -rx; i <= rx; i++) {
      if ((i * i) / ((rx + 0.4) * (rx + 0.4)) + (j * j) / ((ry + 0.4) * (ry + 0.4)) <= 1) this.set(cx + i, cy + j, p);
    }
  }
  /** One fixed-colour pixel drawn over the shading (eyes, teeth). */
  dot(x: number, y: number, c: string): void {
    this.dots.push({ x, y, c });
  }
  /** Shade, outline and paint into a canvas (1 px margin for the outline). */
  paint(): HTMLCanvasElement {
    const cv = document.createElement('canvas');
    cv.width = this.w + 2;
    cv.height = this.h + 2;
    const g = cv.getContext('2d')!;
    const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : this.cells[y * this.w + x]!);
    for (let y = -1; y <= this.h; y++) for (let x = -1; x <= this.w; x++) {
      const p = at(x, y);
      if (p === 0) {
        if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) {
          g.fillStyle = OUT;
          g.fillRect(x + 1, y + 1, 1, 1);
        }
        continue;
      }
      const s = this.parts[p - 1]!;
      const lit = at(x, y - 1) !== p || at(x - 1, y) !== p;
      const dark = at(x, y + 1) !== p || at(x + 1, y) !== p;
      g.fillStyle = lit && !dark ? s[0] : dark && !lit ? s[2] : s[1];
      g.fillRect(x + 1, y + 1, 1, 1);
    }
    for (const d of this.dots) {
      g.fillStyle = d.c;
      g.fillRect(d.x + 1, d.y + 1, 1, 1);
    }
    return cv;
  }
}

/** Dire wolf, side view facing right. 30 x 20, feet on the last row. */
function wolf(frame: number, v: number): HTMLCanvasElement {
  const coats: Shade[] = [
    ['#8a8078', '#5e564e', '#3a342e'],
    ['#7a6a58', '#54463a', '#352b22'],
    ['#9a9a9e', '#6a6a70', '#44444a'],
  ];
  const coat = coats[v % coats.length]!;
  const g = new Grid(30, 20);
  const fur = g.part(coat);
  const far = g.part([coat[1], coat[2], '#241e1a']);
  const dk = g.part(['#4a423a', '#2a2420', '#1a1612']);
  const a = frame === 0 ? 1 : -1; // legs swing
  // Far legs first (darker), then body over them.
  g.rect(8 - a, 12, 2, 7, far); g.rect(21 + a, 12, 2, 7, far);
  g.rect(5, 6, 2, 3, fur); g.rect(3, 4, 2, 3, fur); g.rect(2, 2, 2, 3, fur); // tail, raised
  g.blob(12, 9, 8, 4, fur); // back half
  g.blob(19, 9, 5, 5, fur); // shoulders
  g.blob(24, 6, 3, 3, fur); // head
  g.rect(25, 7, 5, 2, fur); // muzzle
  g.rect(23, 1, 2, 3, dk); g.rect(21, 2, 2, 2, dk); // ears
  g.rect(8 + a, 12, 2, 7, fur); g.rect(7 + a, 18, 3, 1, dk); // near back leg + paw
  g.rect(20 - a, 12, 2, 7, fur); g.rect(19 - a, 18, 3, 1, dk); // near front leg + paw
  g.rect(8, 8, 8, 1, dk); // back ridge
  g.dot(26, 5, RED); g.dot(29, 7, '#000'); g.dot(27, 9, BONE[0]); g.dot(25, 9, BONE[0]); // eye, nose, fangs
  return g.paint();
}

/** Cave troll, front view. 30 x 36. Mirrored by the caller when it faces left. */
function troll(frame: number, v: number): HTMLCanvasElement {
  const skins: Shade[] = [
    ['#92a878', '#6c8258', '#46583a'],
    ['#9aa090', '#74786c', '#4c5048'],
  ];
  const skin = skins[v % skins.length]!;
  const g = new Grid(30, 36);
  const sk = g.part(skin);
  const limb = g.part([skin[1], skin[2], '#32402a']);
  const cloth = g.part(['#a8784a', '#7a5030', '#4a2e1a']);
  const wood = g.part(['#a07848', '#70502c', '#42301a']);
  const moss = g.part(['#7ab050', '#4e8038', '#2e5024']);
  const dk = g.part(['#2a3020', '#1a2014', '#10140c']);
  const a = frame;
  g.rect(9, 24, 5, 9 - a, limb); g.rect(17, 24, 5, 8 + a, limb); // legs
  g.rect(8, 32 - a, 7, 2, dk); g.rect(16, 31 + a, 7, 2, dk); // feet
  g.blob(15, 17, 7, 8, sk); g.blob(15, 12, 8, 4, sk); // torso, wide shoulders
  g.rect(7, 22, 17, 4, cloth); g.rect(10, 25, 4, 4, cloth); g.rect(17, 25, 4, 3, cloth); // loincloth
  g.rect(3, 12, 4, 15, limb); g.blob(5, 28, 3, 2, limb); // left arm and fist
  g.rect(24, 12, 4, 13, limb); g.blob(26, 26, 3, 2, limb); // right arm and fist
  g.rect(27, 5, 3, 24, wood); g.rect(26, 3, 5, 5, wood); // club
  g.dot(28, 8, '#b0b4bc'); g.dot(26, 6, '#b0b4bc'); g.dot(30, 6, '#b0b4bc'); // studs
  g.blob(15, 7, 5, 5, sk); // head
  g.rect(9, 6, 2, 3, sk); g.rect(20, 6, 2, 3, sk); // ears
  g.rect(11, 4, 9, 1, dk); // brow
  g.rect(12, 11, 7, 2, dk); // mouth
  g.set(7, 13, moss); g.set(8, 13, moss); g.rect(18, 14, 3, 2, moss); g.rect(12, 19, 2, 2, moss); // moss
  g.dot(12, 6, RED); g.dot(18, 6, RED); g.dot(12, 11, BONE[0]); g.dot(18, 11, BONE[0]); g.dot(12, 12, BONE[1]); g.dot(18, 12, BONE[1]);
  return g.paint();
}

/** Drowner, front view: a hunched, fish-faced thing. 20 x 28. */
function drowner(frame: number, v: number): HTMLCanvasElement {
  const skins: Shade[] = [
    ['#7ab8b0', '#4c8a88', '#2c5a5c'],
    ['#8aa8c0', '#5a7a98', '#34506c'],
  ];
  const skin = skins[v % skins.length]!;
  const g = new Grid(20, 28);
  const sk = g.part(skin);
  const limb = g.part([skin[1], skin[2], '#1e3e40']);
  const belly = g.part(['#d8e8d0', '#a8c8b8', '#6a9488']);
  const weed = g.part(['#5a8a4c', '#3a6a38', '#244a28']);
  const dk = g.part(['#1e3a3c', '#142a2c', '#0c1c1e']);
  const a = frame;
  g.rect(5, 17, 3, 8 - a, limb); g.rect(12, 17, 3, 7 + a, limb); // legs
  g.rect(3, 25 - a, 6, 2, dk); g.rect(11, 24 + a, 6, 2, dk); // webbed feet
  g.blob(10, 13, 4, 5, sk); // torso
  g.rect(8, 12, 5, 5, belly); // pale belly
  g.rect(2, 9, 3, 10, limb); g.rect(15, 9, 3, 10, limb); // arms
  g.rect(1, 19, 1, 3, dk); g.rect(3, 19, 1, 3, dk); g.rect(16, 19, 1, 3, dk); g.rect(18, 19, 1, 3, dk); // claws
  g.blob(10, 6, 4, 3, sk); // head
  g.rect(9, 1, 2, 3, weed); g.rect(6, 2, 1, 4, weed); g.rect(13, 2, 1, 4, weed); // crest and weed
  g.rect(7, 9, 6, 1, dk); // mouth
  g.set(5, 13, dk); g.set(15, 13, dk); g.set(9, 15, dk); g.set(11, 15, dk); // gills and ribs
  g.dot(7, 6, RED); g.dot(8, 6, RED); g.dot(12, 6, RED); g.dot(13, 6, RED);
  g.dot(8, 9, BONE[0]); g.dot(10, 9, BONE[0]); g.dot(12, 9, BONE[0]);
  return g.paint();
}

const BUILDERS: Record<string, (frame: number, v: number) => HTMLCanvasElement> = { wolves: wolf, trolls: troll, drowners: drowner };
const cache = new Map<string, HTMLCanvasElement>();


/**
 * Draw a monster with its feet at (fx, fy). Side-view beasts face right, front-view ones face you;
 * the caller mirrors for left. Unknown kinds draw as wolves.
 */
export function drawMonsterArt(ctx: CanvasRenderingContext2D, kind: string, id: number, frame: number, fx: number, fy: number): void {
  const b = BUILDERS[kind] ?? wolf;
  const v = id % 3;
  const key = `${BUILDERS[kind] ? kind : 'wolves'}:${frame}:${v}`;
  let img = cache.get(key);
  if (!img) {
    img = b(frame, v);
    cache.set(key, img);
  }
  ctx.drawImage(img, Math.round(fx - img.width / 2), Math.round(fy - img.height + 1));
}
