import { hash2 } from './rng';

/**
 * Один лепесток сакуры, собранный из тех же «0»/«1», что и сам бутон.
 *
 * Форма — параметрическая: ширина по длине и выемка на кончике.
 * Объём даёт наклон поверхности: края лепестка заворачиваются назад,
 * поэтому свет ложится на него неровно.
 */

const LIGHT = { x: -0.46, y: 0.34, z: 0.82 };

function halfWidth(u: number): number {
  const s = (u - 0.45) / 0.6;
  const base = 1 - s * s;
  if (base <= 0) return 0;
  return 0.42 * Math.pow(base, 0.5);
}

/** Выемка на кончике. */
function tipLimit(v: number): number {
  return 1 - 0.18 * Math.exp(-(v * v) / (0.25 * 0.25));
}

export interface PetalOptions {
  cx: number;
  cy: number;
  /** Диаметр лепестка в пикселях. */
  size: number;
  rotation: number;
  cellW: number;
  cellH: number;
  fontPx: number;
  fontFamily: string;
  alpha: number;
  /** Дополнительная яркость — для лепестка в заставке. */
  flash?: number;
}

/**
 * Рисует лепесток в указанной точке. Контекст вращается вместе с лепестком,
 * поэтому символы поворачиваются вместе с формой — как настоящий осколок.
 */
export function drawPetal(ctx: CanvasRenderingContext2D, o: PetalOptions): void {
  const { size, cellW, cellH, fontPx } = o;
  const half = size / 2;

  ctx.save();
  ctx.translate(o.cx, o.cy);
  ctx.rotate(o.rotation);
  ctx.globalAlpha = o.alpha;
  ctx.textBaseline = 'top';
  const cols = Math.ceil(size / cellW) + 1;
  const rows = Math.ceil(size / cellH) + 1;

  // Бюджет ячеек: когда лепесток летит в камеру, зерно должно крупнеть,
  // но не упираться в десятки тысяч вызовов за кадр.
  let cw = cellW;
  let ch = cellH;
  const cells = cols * rows;
  const maxCells = 22000;
  if (cells > maxCells) {
    const k = Math.sqrt(cells / maxCells);
    cw = cellW * k;
    ch = cellH * k;
  }
  const cols2 = Math.ceil(size / cw) + 1;
  const rows2 = Math.ceil(size / ch) + 1;
  const font = Math.max(fontPx, Math.round(Math.min(cw, ch) * 1.5));
  const flash = o.flash ?? 0;

  ctx.font = `${font}px ${o.fontFamily}`;

  for (let j = 0; j < rows2; j++) {
    for (let i = 0; i < cols2; i++) {
      const x = -half + (i + 0.5) * cw;
      const y = -half + (j + 0.5) * ch;

      const u = (half - y) / size;
      if (u < 0.02 || u > 0.99) continue;

      const hw = halfWidth(u);
      if (hw <= 0) continue;

      const v = x / (hw * size);
      if (v < -1 || v > 1) continue;
      if (u > tipLimit(v)) continue;

      // Наклон поверхности: края заворачиваются назад.
      const nx = v * 0.85;
      const ny = (u - 0.55) * 0.55;
      const nl = Math.hypot(nx, ny, 1);
      const lam = (nx * LIGHT.x + ny * LIGHT.y + LIGHT.z) / nl;
      const shade = 0.62 + 0.95 * Math.max(0, lam);

      // Цвет: розовый в середине, белый по краю.
      const edge = Math.max(0, (Math.abs(v) - 0.7) / 0.3);
      const white = Math.min(1, edge * 0.75 + Math.max(0, (u - 0.82) / 0.18) * 0.4);

      let r = (0.95 + (1 - 0.95) * white) * shade;
      let g = (0.4 + (0.97 - 0.4) * white) * shade;
      let b = (0.6 + (0.98 - 0.6) * white) * shade;

      if (flash > 0) {
        r += flash * 90;
        g += flash * 70;
        b += flash * 80;
      }

      const glyph = hash2(i * 13 + 5, j * 29 + 17) < 0.5 ? '0' : '1';
      ctx.fillStyle = `rgb(${Math.min(255, r * 255) | 0},${Math.min(255, g * 255) | 0},${Math.min(255, b * 255) | 0})`;
      ctx.fillText(glyph, x, y + (ch - font) * 0.5);
    }
  }

  ctx.restore();
}

interface AmbientPetal {
  x: number;
  y: number;
  size: number;
  rotation: number;
  spin: number;
  sway: number;
  swaySpeed: number;
  fall: number;
  alpha: number;
}

/**
 * Фоновые лепестки: медленно падают, покачиваются и реагируют на ветер.
 */
export class PetalField {
  private petals: AmbientPetal[] = [];
  private width: number;
  private height: number;
  private cellW: number;
  private cellH: number;
  private fontPx: number;
  private fontFamily: string;

  constructor(
    width: number,
    height: number,
    count: number,
    cellW: number,
    cellH: number,
    fontPx: number,
    fontFamily: string,
  ) {
    this.width = width;
    this.height = height;
    this.cellW = cellW;
    this.cellH = cellH;
    this.fontPx = fontPx;
    this.fontFamily = fontFamily;
    for (let i = 0; i < count; i++) this.petals.push(this.spawn(true));
  }

  private spawn(anywhere: boolean): AmbientPetal {
    const size = 9 + Math.random() * 13;
    return {
      x: Math.random() * this.width,
      y: anywhere ? Math.random() * this.height : -size,
      size,
      rotation: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.5,
      sway: Math.random() * Math.PI * 2,
      swaySpeed: 0.4 + Math.random() * 0.7,
      fall: 14 + Math.random() * 26,
      alpha: 0.28 + Math.random() * 0.4,
    };
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
  }

  update(dt: number, wind: number): void {
    for (const p of this.petals) {
      p.sway += dt * p.swaySpeed;
      p.y += (p.fall + Math.abs(wind) * 40) * dt;
      p.x += (Math.sin(p.sway) * 14 + wind * 90) * dt;
      p.rotation += p.spin * dt;

      if (p.y > this.height + 30) Object.assign(p, this.spawn(false));
      if (p.x < -40) p.x = this.width + 20;
      if (p.x > this.width + 40) p.x = -20;
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const p of this.petals) {
      drawPetal(ctx, {
        cx: p.x,
        cy: p.y,
        size: p.size,
        rotation: p.rotation,
        cellW: this.cellW,
        cellH: this.cellH,
        fontPx: this.fontPx,
        fontFamily: this.fontFamily,
        alpha: p.alpha,
      });
    }
  }
}
