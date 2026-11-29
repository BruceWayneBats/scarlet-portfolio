import { createSurface, splat } from './ascii';
import type { Surface } from './ascii';
import { sampleBlossom } from './bloom';
import { lerp, mulberry32 } from './rng';

/**
 * Сакура-дерево для заставки: рекурсивные ветви, растущие во времени,
 * и цветущие кроны из маленьких бутонов.
 *
 * Каждая точка ветви знает момент своего появления (t0) — по нему
 * дерево «прорастает» на экране.
 */

interface Branch {
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  x1: number;
  y1: number;
  w0: number;
  w1: number;
  born: number;
  span: number;
  depth: number;
}

export interface TreeResult {
  surface: Surface;
  /** Точки, с которых может сорваться лепесток (в экранных координатах). */
  petals: Array<{ x: number; y: number }>;
  growTime: number;
}

const TRUNK = { r: 0.5, g: 0.14, b: 0.34 };
const TWIG = { r: 1, g: 0.72, b: 0.86 };

export function buildTree(
  cols: number,
  rows: number,
  cellW: number,
  cellH: number,
  ox: number,
  oy: number,
  scale: number,
  seed = 5,
): TreeResult {
  const rnd = mulberry32(seed);
  const s = createSurface(cols, rows, cellW, cellH);
  s.ox = ox;
  s.oy = oy;
  s.scale = scale;

  const branches: Branch[] = [];
  const tips: Array<{ x: number; y: number; born: number }> = [];

  const grow = (
    x: number,
    y: number,
    angle: number,
    len: number,
    w: number,
    depth: number,
    maxDepth: number,
    born: number,
  ): void => {
    const bend = (rnd() - 0.5) * 0.5;
    const a = angle - bend;
    const b = angle + bend * 1.4;
    const ex = x + Math.cos(a) * len;
    const ey = y + Math.sin(a) * len;
    const cx = x + Math.cos(b) * len * 0.55;
    const cy = y + Math.sin(b) * len * 0.55;

    const span = 0.2 + len * 0.34;
    branches.push({
      x0: x,
      y0: y,
      cx,
      cy,
      x1: ex,
      y1: ey,
      w0: w,
      w1: w * 0.66,
      born,
      span,
      depth,
    });

    if (depth >= maxDepth || len < 0.055) {
      tips.push({ x: ex, y: ey, born: born + span });
      return;
    }

    const kids = rnd() < 0.22 ? 3 : 2;
    for (let i = 0; i < kids; i++) {
      const spread = (i - (kids - 1) / 2) * (0.44 + rnd() * 0.2) + (rnd() - 0.5) * 0.14;
      grow(
        ex,
        ey,
        angle + spread,
        len * (0.66 + rnd() * 0.12),
        w * 0.68,
        depth + 1,
        maxDepth,
        born + span,
      );
    }
  };

  grow(0, 0, Math.PI / 2, 0.54, 0.115, 0, 6, 0);

  const bez = (b: Branch, t: number): [number, number] => {
    const mt = 1 - t;
    return [
      mt * mt * b.x0 + 2 * mt * t * b.cx + t * t * b.x1,
      mt * mt * b.y0 + 2 * mt * t * b.cy + t * t * b.y1,
    ];
  };

  // Точки ветвей: ствол плотный, крона — тонкие нити.
  for (const b of branches) {
    const steps = Math.max(6, Math.round(Math.hypot(b.x1 - b.x0, b.y1 - b.y0) * scale * 1.1));
    const mix = Math.min(1, b.depth / 5);

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const [x, y] = bez(b, t);
      const [x2, y2] = bez(b, Math.min(1, t + 0.02));
      const tx = x2 - x;
      const ty = y2 - y;
      const tl = Math.hypot(tx, ty) || 1;
      const nx = -ty / tl;
      const ny = tx / tl;

      const radiusWorld = lerp(b.w0, b.w1, t);
      const widthPx = radiusWorld * 2 * scale;
      // Точки расставляются ровно поперёк ветви — иначе ствол выглядит дырявым.
      const across = Math.max(1, Math.ceil(widthPx / (cellW * 0.8)));
      const born = b.born + t * b.span;

      for (let k = 0; k < across; k++) {
        const frac = (k + 0.5) / across;
        const off = (frac * 2 - 1) * radiusWorld;
        const jx = (rnd() - 0.5) * cellW * 0.7;
        const jy = (rnd() - 0.5) * cellH * 0.7;
        const r = lerp(TRUNK.r, TWIG.r, mix) * 255;
        const g = lerp(TRUNK.g, TWIG.g, mix) * 255;
        const bl = lerp(TRUNK.b, TWIG.b, mix) * 255;
        splat(
          s,
          x + nx * off + jx / scale,
          y + ny * off + jy / scale,
          0.1 * t,
          0,
          0,
          1,
          r,
          g,
          bl,
          born,
        );
      }
    }
  }

  // Крона: маленькие бутоны на концах ветвей.
  const bloomPts = sampleBlossom(18, 12, seed + 3);
  const petals: Array<{ x: number; y: number }> = [];

  for (const tip of tips) {
    const clusters = rnd() < 0.45 ? 2 : 1;
    for (let c = 0; c < clusters; c++) {
      const cs = 0.1 + rnd() * 0.045;
      const rot = rnd() * Math.PI * 2;
      const dx = (rnd() - 0.5) * 0.14;
      const dy = (rnd() - 0.5) * 0.1;
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      const born = tip.born + 0.1 + c * 0.07;

      for (let i = 0; i < bloomPts.length; i += 9) {
        const bx = bloomPts[i] * cs;
        const by = bloomPts[i + 1] * cs;
        const bz = bloomPts[i + 2] * cs;
        splat(
          s,
          tip.x + dx + bx * cos - by * sin,
          tip.y + dy + bx * sin + by * cos,
          0.2 + bz,
          bloomPts[i + 3],
          bloomPts[i + 4],
          bloomPts[i + 5],
          bloomPts[i + 6] * 255,
          bloomPts[i + 7] * 255,
          bloomPts[i + 8] * 255,
          born,
        );
      }

      if (c === 0) petals.push({ x: tip.x + dx, y: tip.y + dy });
    }
  }

  let growTime = 0;
  for (let i = 0; i < s.used.length; i++) if (s.used[i] && s.t0[i] > growTime) growTime = s.t0[i];

  return { surface: s, petals, growTime: growTime + 0.3 };
}
