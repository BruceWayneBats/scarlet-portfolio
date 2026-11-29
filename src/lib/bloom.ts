import { clamp01, lerp, mulberry32, smoothstep } from './rng';
import { createSurface, splat } from './ascii';
import type { Surface } from './ascii';

/**
 * Трёхмерный бутон сакуры, разложенный на точки поверхности.
 *
 * Пять лепестков с выемкой на конце, чашеобразная изогнутость, загиб краёв
 * назад и скручивание поперечного сечения. Плюс тычинки из золотых тычинок.
 * Каждая точка несёт нормаль и базовый цвет — по ним считается объём.
 */

const PETALS = 5;
const PETAL_LEN = 1.05;
const PETAL_HALF = 0.3;

/** Наклон цветка к зрителю: низ цветка ближе, верх дальше. */
const POSE_X = -0.17;
const POSE_Z = 0.12;

/** Ширина лепестка вдоль его длины: широкий низ, округлая вершина. */
function petalWidth(u: number): number {
  const s = (u - 0.62) / 0.62;
  const base = 1 - s * s;
  if (base <= 0) return 0;
  return PETAL_HALF * Math.pow(base, 0.42);
}

/** Выемка на кончике лепестка — «рваная» кромка сакуры. */
function petalTipLimit(v: number): number {
  return 1 - 0.2 * Math.exp(-(v * v) / (0.13 * 0.13));
}

function petalPoint(
  u: number,
  v: number,
  theta: number,
  out: Float32Array,
  o: number,
): void {
  const hw = petalWidth(u);
  const localX = v * hw;
  const localY = u * PETAL_LEN;

  // Чашеобразный изгиб + загиб кончика назад.
  let z = -0.3 * Math.pow(u, 2.4) - 0.62 * v * v * hw;

  // Лёгкое скручивание сечения по длине.
  const tw = 0.34 * u;
  const ct = Math.cos(tw);
  const st = Math.sin(tw);
  const x2 = localX * ct + z * st;
  const z2 = -localX * st + z * ct;

  const c = Math.cos(theta);
  const sn = Math.sin(theta);

  out[o] = localY * c - x2 * sn;
  out[o + 1] = localY * sn + x2 * c;
  out[o + 2] = z2;
}

/** Базовый цвет лепестка: глубокий маджента у основания, розовый, белый по краю. */
function petalAlbedo(u: number, v: number, out: Float32Array): void {
  let r: number;
  let g: number;
  let b: number;

  if (u < 0.32) {
    const k = u / 0.32;
    r = lerp(0.5, 0.87, k);
    g = lerp(0.08, 0.3, k);
    b = lerp(0.29, 0.53, k);
  } else if (u < 0.72) {
    const k = (u - 0.32) / 0.4;
    r = lerp(0.87, 0.96, k);
    g = lerp(0.3, 0.5, k);
    b = lerp(0.53, 0.68, k);
  } else {
    const k = (u - 0.72) / 0.28;
    r = lerp(0.96, 1, k);
    g = lerp(0.5, 0.74, k);
    b = lerp(0.68, 0.84, k);
  }

  const edge = smoothstep(0.8, 1, Math.abs(v));
  const tip = smoothstep(0.9, 1, u);
  const white = Math.min(1, edge * 0.6 + tip * 0.3);

  out[0] = lerp(r, 1, white);
  out[1] = lerp(g, 0.96, white);
  out[2] = lerp(b, 0.98, white);
}

const _p = new Float32Array(3);
const _pu = new Float32Array(3);
const _pv = new Float32Array(3);
const _col = new Float32Array(3);

const CZ = Math.cos(POSE_Z);
const SZ = Math.sin(POSE_Z);
const CX = Math.cos(POSE_X);
const SX = Math.sin(POSE_X);

/** Поза цветка: поворот вокруг вертикали и наклон к зрителю. */
function pose(
  x: number,
  y: number,
  z: number,
  out: Float32Array,
  o: number,
): void {
  const x1 = x * CZ - y * SZ;
  const y1 = x * SZ + y * CZ;
  out[o] = x1;
  out[o + 1] = y1 * CX - z * SX;
  out[o + 2] = y1 * SX + z * CX;
}

const _t1 = new Float32Array(3);
const _t2 = new Float32Array(3);
const _t3 = new Float32Array(3);

/** Отладочная точка: цвет лепестка в произвольной точке. */
export function debugAlbedo(u: number, v: number): number[] {
  const o = new Float32Array(3);
  petalAlbedo(u, v, o);
  return [o[0], o[1], o[2]];
}

/**
 * Возвращает точки бутона: 9 float на точку — x, y, z, nx, ny, nz, r, g, b.
 */
export function sampleBlossom(nu: number, nv: number, seed = 7): Float32Array {
  const rnd = mulberry32(seed);
  const perPetal = nu * nv;
  const stamens = 18;
  const filamentSamples = 9;
  const antherSamples = 8;

  const total = PETALS * perPetal + stamens * (filamentSamples + antherSamples);
  const out = new Float32Array(total * 9);
  let w = 0;

  const eps = 0.006;

  for (let p = 0; p < PETALS; p++) {
    const theta = (p / PETALS) * Math.PI * 2 + 0.22;
    for (let i = 0; i < nu; i++) {
      const u = clamp01((i + rnd()) / nu);
      for (let j = 0; j < nv; j++) {
        const v = -1 + (2 * (j + rnd())) / nv;
        if (u > petalTipLimit(v)) continue;

        petalPoint(u, v, theta, _p, 0);
        petalPoint(Math.min(1, u + eps), v, theta, _pu, 0);
        petalPoint(Math.max(0, u - eps), v, theta, _t1, 0);
        petalPoint(u, Math.min(1, v + eps), theta, _pv, 0);
        petalPoint(u, Math.max(-1, v - eps), theta, _t2, 0);

        const dux = _pu[0] - _t1[0];
        const duy = _pu[1] - _t1[1];
        const duz = _pu[2] - _t1[2];
        const dvx = _pv[0] - _t2[0];
        const dvy = _pv[1] - _t2[1];
        const dvz = _pv[2] - _t2[2];

        let nx = duy * dvz - duz * dvy;
        let ny = duz * dvx - dux * dvz;
        let nz = dux * dvy - duy * dvx;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len;
        ny /= len;
        nz /= len;
        if (nz < 0) {
          nx = -nx;
          ny = -ny;
          nz = -nz;
        }

        petalAlbedo(u, v, _col);

        pose(_p[0], _p[1], _p[2], _t1, 0);
        pose(nx, ny, nz, _t2, 0);

        out[w++] = _t1[0];
        out[w++] = _t1[1];
        out[w++] = _t1[2];
        out[w++] = _t2[0];
        out[w++] = _t2[1];
        out[w++] = _t2[2];
        out[w++] = _col[0];
        out[w++] = _col[1];
        out[w++] = _col[2];
      }
    }
  }

  // Тычинки: нить из центра наружу и золотая пыльца на конце.
  for (let s = 0; s < stamens; s++) {
    const a = (s / stamens) * Math.PI * 2 + rnd() * 0.28;
    const len = 0.2 + rnd() * 0.13;
    const lift = 0.15 + rnd() * 0.11;
    const tx = Math.cos(a) * len;
    const ty = Math.sin(a) * len;
    const cx = Math.cos(a) * len * 0.38;
    const cy = Math.sin(a) * len * 0.38;

    for (let f = 0; f < filamentSamples; f++) {
      const s0 = f / filamentSamples;
      const bx = 2 * (1 - s0) * s0 * cx + s0 * s0 * tx;
      const by = 2 * (1 - s0) * s0 * cy + s0 * s0 * ty;
      const bz = 2 * (1 - s0) * s0 * 0.34 + s0 * s0 * lift;
      const r = 0.93;
      const g = 0.72;
      const b = 0.52;

      pose(bx, by, bz, _t3, 0);
      pose(Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0.82, _t1, 0);

      out[w++] = _t3[0];
      out[w++] = _t3[1];
      out[w++] = _t3[2];
      out[w++] = _t1[0];
      out[w++] = _t1[1];
      out[w++] = _t1[2];
      out[w++] = r;
      out[w++] = g;
      out[w++] = b;
    }

    for (let f = 0; f < antherSamples; f++) {
      const th = (f / antherSamples) * Math.PI * 2;
      const ph = Math.acos(1 - (2 * (f + 0.5)) / antherSamples);
      const nx = Math.sin(ph) * Math.cos(th);
      const ny = Math.sin(ph) * Math.sin(th);
      const nz = Math.cos(ph);
      const rad = 0.028;

      pose(tx + nx * rad, ty + ny * rad, lift + nz * rad, _t3, 0);
      pose(nx, ny, nz, _t1, 0);

      out[w++] = _t3[0];
      out[w++] = _t3[1];
      out[w++] = _t3[2];
      out[w++] = _t1[0];
      out[w++] = _t1[1];
      out[w++] = _t1[2];
      out[w++] = 0.99;
      out[w++] = 0.88;
      out[w++] = 0.45;
    }
  }

  return out.subarray(0, w);
}

let cachedPoints: Float32Array | null = null;

function blossomPoints(): Float32Array {
  if (!cachedPoints) cachedPoints = sampleBlossom(132, 68, 21);
  return cachedPoints;
}

/**
 * Раскладывает бутон по символьной сетке.
 */
export function buildBloom(
  cols: number,
  rows: number,
  cellW: number,
  cellH: number,
  ox: number,
  oy: number,
  scale: number,
): Surface {
  const s = createSurface(cols, rows, cellW, cellH);
  s.ox = ox;
  s.oy = oy;
  s.scale = scale;

  const pts = blossomPoints();
  for (let i = 0; i < pts.length; i += 9) {
    splat(
      s,
      pts[i],
      pts[i + 1],
      pts[i + 2],
      pts[i + 3],
      pts[i + 4],
      pts[i + 5],
      pts[i + 6] * 255,
      pts[i + 7] * 255,
      pts[i + 8] * 255,
    );
  }

  return s;
}
