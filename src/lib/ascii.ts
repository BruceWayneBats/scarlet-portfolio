import { hash2 } from './rng';

/**
 * Поле символьных ячеек.
 *
 * Каждая ячейка хранит: позицию в мире, нормаль поверхности, «альбедо» (базовый цвет
 * материала), глубину (z-буфер) и момент появления — для intro-дерева, которое
 * проявляется во времени.
 *
 * Мир → экран: sx = ox + x * scale, sy = oy - y * scale.
 */
export interface Surface {
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
  ox: number;
  oy: number;
  scale: number;

  px: Float32Array;
  py: Float32Array;
  pz: Float32Array;
  nx: Float32Array;
  ny: Float32Array;
  nz: Float32Array;
  ar: Float32Array;
  ag: Float32Array;
  ab: Float32Array;
  depth: Float32Array;
  t0: Float32Array;
  used: Uint8Array;
  count: number;
}

export function createSurface(
  cols: number,
  rows: number,
  cellW: number,
  cellH: number,
): Surface {
  const n = Math.max(1, cols * rows);
  return {
    cols,
    rows,
    cellW,
    cellH,
    ox: 0,
    oy: 0,
    scale: 1,
    px: new Float32Array(n),
    py: new Float32Array(n),
    pz: new Float32Array(n),
    nx: new Float32Array(n),
    ny: new Float32Array(n),
    nz: new Float32Array(n),
    ar: new Float32Array(n),
    ag: new Float32Array(n),
    ab: new Float32Array(n),
    depth: new Float32Array(n),
    t0: new Float32Array(n),
    used: new Uint8Array(n),
    count: 0,
  };
}

/** Кладёт точку в ячейку, если она ближе всего к зрителю. */
export function splat(
  s: Surface,
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
  r: number,
  g: number,
  b: number,
  t0 = 0,
): void {
  const sx = s.ox + x * s.scale;
  const sy = s.oy - y * s.scale;
  const col = Math.floor(sx / s.cellW);
  const row = Math.floor(sy / s.cellH);
  if (col < 0 || row < 0 || col >= s.cols || row >= s.rows) return;

  const i = row * s.cols + col;
  if (s.used[i] && s.depth[i] >= z) return;

  s.used[i] = 1;
  s.depth[i] = z;
  s.px[i] = x;
  s.py[i] = y;
  s.pz[i] = z;
  s.nx[i] = nx;
  s.ny[i] = ny;
  s.nz[i] = nz;
  s.ar[i] = r;
  s.ag[i] = g;
  s.ab[i] = b;
  s.t0[i] = t0;
  s.count++;
}

export interface DrawOptions {
  fontPx: number;
  fontFamily: string;
  /** Направление основного света (мировые координаты, нормализовано). */
  light: [number, number, number];
  /** Цвет и сила заполняющего света с противоположной стороны. */
  fill: [number, number, number];
  ambient: number;
  diffuse: number;
  rim: number;
  rimColor: [number, number, number];
  /** Текущее время проявления (секунды). Ячейка появляется, когда t0 <= reveal. */
  reveal: number;
  /** Длительность вспышки в момент появления. */
  revealFade: number;
  alpha: number;
}

/**
 * Рисует поле: каждая занятая ячейка — символ «0» или «1», цвет которого
 * вычисляется из нормали (объём) и глубины (воздух).
 */
export function drawSurface(
  ctx: CanvasRenderingContext2D,
  s: Surface,
  o: DrawOptions,
): void {
  ctx.save();
  ctx.font = `${o.fontPx}px ${o.fontFamily}`;
  ctx.textBaseline = 'top';
  ctx.globalAlpha = o.alpha;

  const [lx, ly, lz] = o.light;
  const [fr, fg, fb] = o.fill;
  const [rr, rg, rb] = o.rimColor;
  const fade = o.revealFade;

  for (let i = 0; i < s.used.length; i++) {
    if (!s.used[i]) continue;

    const born = s.t0[i];
    if (born > o.reveal) continue;

    let r = s.ar[i];
    let g = s.ag[i];
    let b = s.ab[i];

    // Полуобёрнутый диффузный свет: лепесток просвечивает, но складки уходят в тень.
    const lambert = s.nx[i] * lx + s.ny[i] * ly + s.nz[i] * lz;
    const wrap = Math.pow(Math.max(0, lambert * 0.8 + 0.2), 2.2);
    const back = lambert < 0 ? -lambert * 0.22 : 0;

    // Контровой свет ловит край лепестка и рисует белую кайму.
    const facing = s.nz[i] < 0 ? -s.nz[i] : s.nz[i];
    const rim = Math.pow(1 - facing, 2.3);
    const shade = o.ambient + wrap * o.diffuse + back * o.diffuse;

    r = r * shade + fr * back + rr * rim * o.rim;
    g = g * shade + fg * back + rg * rim * o.rim;
    b = b * shade + fb * back + rb * rim * o.rim;

    // Вспышка в момент появления ячейки.
    if (fade > 0) {
      const age = o.reveal - born;
      if (age < fade) {
        const k = 1 - age / fade;
        const f = k * k * 190;
        r += f;
        g += f * 0.86;
        b += f * 0.9;
      }
    }

    // Воздух: дальние ячейки чуть уходят в холодную тень.
    const far = s.pz[i] < 0 ? 1 + s.pz[i] * 0.35 : 1;
    r *= far;
    g *= far;
    b *= far;

    const col = i % s.cols;
    const row = (i / s.cols) | 0;
    const glyph = hash2(col * 17 + 3, row * 53 + 11) < 0.5 ? '0' : '1';

    ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
    ctx.fillText(glyph, col * s.cellW, row * s.cellH + (s.cellH - o.fontPx) * 0.5);
  }

  ctx.restore();
}
