/**
 * Процедурное «томографическое поле» в герое.
 *
 * Поле строится из тайлящегося value-noise с искажением домена, а изолинии
 * извлекаются методом marching squares и рисуются прямо на экране.
 * Благодаря этому линии остаются чёткими при любом масштабе — в отличие от
 * апскейла низкоразрешающего буфера, который давал «размытые точки».
 */

type Grid = { n: number; data: Float32Array };

const OCTAVES: { grid: Grid; amp: number; drift: number; scale: number }[] = [];
const LEVELS = 46; // плотность изолиний

let noiseSeed = 20261126;

function makeGrid(n: number): Grid {
  const data = new Float32Array(n * n);
  for (let i = 0; i < data.length; i++) {
    // детерминированный генератор: картинка одинакова при каждой загрузке
    noiseSeed = (noiseSeed * 1664525 + 1013904223) >>> 0;
    data[i] = noiseSeed / 4294967296;
  }
  return { n, data };
}

const smooth = (t: number): number => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Тайлящаяся билинейная выборка из сетки шума. x, y — в координатах одного тайла. */
function sampleGrid(grid: Grid, x: number, y: number): number {
  const fx = x * grid.n;
  const fy = y * grid.n;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = smooth(fx - x0);
  const ty = smooth(fy - y0);
  const x1 = ((x0 + 1) % grid.n + grid.n) % grid.n;
  const y1 = ((y0 + 1) % grid.n + grid.n) % grid.n;
  const xi = ((x0 % grid.n) + grid.n) % grid.n;
  const yi = ((y0 % grid.n) + grid.n) % grid.n;
  const n = grid.n;
  const a = grid.data[yi * n + xi];
  const b = grid.data[yi * n + x1];
  const c = grid.data[y1 * n + xi];
  const d = grid.data[y1 * n + x1];
  return lerp(lerp(a, b, tx), lerp(c, d, tx), ty);
}

export function initScanField(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return;

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (OCTAVES.length === 0) {
    OCTAVES.push(
      { grid: makeGrid(4), amp: 1, drift: 0.021, scale: 1 },
      { grid: makeGrid(9), amp: 0.45, drift: 0.034, scale: 1 },
      { grid: makeGrid(19), amp: 0.22, drift: 0.052, scale: 1 },
    );
  }

  const LW = 264; // ячеек по ширине
  const LH = 152; // ячеек по высоте
  const field = new Float32Array(LW * LH);

  const pointer = { x: 0.72, y: 0.42 };
  const pointerTarget = { x: 0.72, y: 0.42 };
  let width = 0;
  let height = 0;
  let time = 0;
  let raf = 0;
  let running = true;
  let lastFrame = 0;
  let aspectTiles = 2;

  const resize = (): void => {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(1, Math.floor(rect.width * dpr));
    height = Math.max(1, Math.floor(rect.height * dpr));
    canvas.width = width;
    canvas.height = height;
    aspectTiles = Math.max(1, Math.round(width / Math.max(1, height)));
  };

  /** Многооктавный шум. Возвращает 0..1. */
  const fbm = (x: number, y: number, t: number): number => {
    let v = 0;
    let norm = 0;
    for (const o of OCTAVES) {
      v += o.amp * sampleGrid(o.grid, x * o.scale + t * o.drift, y * o.scale - t * o.drift * 0.72);
      norm += o.amp;
    }
    return v / norm;
  };

  /** Значения в узлах сетки: 0..1. */
  const computeField = (): void => {
    for (let y = 0; y < LH; y++) {
      const ny = y / (LH - 1);
      for (let x = 0; x < LW; x++) {
        const nx = x / (LW - 1);
        const tx = nx * aspectTiles;

        // искажение домена (аргументы кратны тайлам — шов не появляется)
        const wx = tx + 0.42 * (fbm(ny + 3.1, tx + 0.4, time * 0.42) - 0.5);
        const wy = ny + 0.42 * (fbm(tx + 7.7, ny + 2.3, time * 0.36) - 0.5);

        let v = fbm(wx, wy, time);

        // локальная рябь от курсора
        const dx = nx - pointer.x;
        const dy = ny - pointer.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        v += 0.13 * Math.exp(-dist * dist * 12) * Math.sin(dist * 17 - time * 1.6);

        field[y * LW + x] = v;
      }
    }
  };

  /** Изолинии методом marching squares → пути на экране. */
  const buildPaths = (sweep: number): { path: Path2D; hot: Path2D } => {
    const path = new Path2D();
    const hot = new Path2D();
    const cellW = width / (LW - 1);
    const cellH = height / (LH - 1);
    const hotBand = 0.1;

    const pointOnEdge = (
      edge: number,
      x: number,
      y: number,
      v00: number,
      v10: number,
      v01: number,
      v11: number,
      level: number,
    ): [number, number] => {
      switch (edge) {
        case 0: {
          const t = (level - v00) / (v10 - v00 || 1e-6);
          return [x + t, y];
        }
        case 1: {
          const t = (level - v10) / (v11 - v10 || 1e-6);
          return [x + 1, y + t];
        }
        case 2: {
          const t = (level - v01) / (v11 - v01 || 1e-6);
          return [x + t, y + 1];
        }
        default: {
          const t = (level - v00) / (v01 - v00 || 1e-6);
          return [x, y + t];
        }
      }
    };

    for (let y = 0; y < LH - 1; y++) {
      for (let x = 0; x < LW - 1; x++) {
        const v00 = field[y * LW + x];
        const v10 = field[y * LW + x + 1];
        const v11 = field[(y + 1) * LW + x + 1];
        const v01 = field[(y + 1) * LW + x];

        const min = Math.min(v00, v10, v11, v01);
        const max = Math.max(v00, v10, v11, v01);
        if (max - min < 1e-5) continue;

        const k0 = Math.floor(min * LEVELS) + 1;
        const k1 = Math.ceil(max * LEVELS) - 1;

        for (let k = k0; k <= k1; k++) {
          const level = k / LEVELS;

          let idx = 0;
          if (v00 >= level) idx |= 1;
          if (v10 >= level) idx |= 2;
          if (v11 >= level) idx |= 4;
          if (v01 >= level) idx |= 8;
          if (idx === 0 || idx === 15) continue;

          const center = (v00 + v10 + v11 + v01) / 4;
          let pairs: number[][];

          switch (idx) {
            case 1: pairs = [[3, 0]]; break;
            case 2: pairs = [[0, 1]]; break;
            case 3: pairs = [[3, 1]]; break;
            case 4: pairs = [[1, 2]]; break;
            case 6: pairs = [[0, 2]]; break;
            case 7: pairs = [[3, 2]]; break;
            case 8: pairs = [[2, 3]]; break;
            case 9: pairs = [[0, 2]]; break;
            case 11: pairs = [[0, 1]]; break;
            case 12: pairs = [[3, 1]]; break;
            case 13: pairs = [[3, 0]]; break;
            case 14: pairs = [[0, 3]]; break;
            case 5:
              pairs = center >= level ? [[3, 0], [1, 2]] : [[0, 1], [2, 3]];
              break;
            case 10:
              pairs = center >= level ? [[0, 1], [2, 3]] : [[3, 0], [1, 2]];
              break;
            default: pairs = [];
          }

          for (const [e1, e2] of pairs) {
            const p1 = pointOnEdge(e1, x, y, v00, v10, v01, v11, level);
            const p2 = pointOnEdge(e2, x, y, v00, v10, v01, v11, level);
            const sx1 = p1[0] * cellW;
            const sy1 = p1[1] * cellH;
            const sx2 = p2[0] * cellW;
            const sy2 = p2[1] * cellH;

            path.moveTo(sx1, sy1);
            path.lineTo(sx2, sy2);

            const midX = (p1[0] + p2[0]) / 2;
            if (Math.abs(midX - sweep) < hotBand) {
              hot.moveTo(sx1, sy1);
              hot.lineTo(sx2, sy2);
            }
          }
        }
      }
    }

    return { path, hot };
  };

  const render = (now: number): void => {
    raf = requestAnimationFrame(render);
    if (!running) return;
    if (now - lastFrame < 22) return; // ~45 кадров в секунду
    lastFrame = now;

    time += 0.016;
    pointer.x += (pointerTarget.x - pointer.x) * 0.06;
    pointer.y += (pointerTarget.y - pointer.y) * 0.06;

    const sweep = 0.5 + 0.44 * Math.sin(time * 0.19);

    computeField();
    const { path, hot } = buildPaths(sweep);

    ctx.clearRect(0, 0, width, height);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Свечение вокруг изолиний
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(112, 158, 192, 0.14)';
    ctx.lineWidth = 4 * dpr;
    ctx.stroke(path);

    // Ядро изолиний
    ctx.strokeStyle = 'rgba(186, 214, 232, 0.62)';
    ctx.lineWidth = 1 * dpr;
    ctx.stroke(path);

    // Участки, подсвеченные лучом сканера
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(255, 92, 58, 0.85)';
    ctx.lineWidth = 1.4 * dpr;
    ctx.stroke(hot);

    // Луч сканера
    const beamX = sweep * width;
    const grad = ctx.createLinearGradient(beamX - 110, 0, beamX + 110, 0);
    grad.addColorStop(0, 'rgba(255, 75, 38, 0)');
    grad.addColorStop(0.5, 'rgba(255, 110, 70, 0.13)');
    grad.addColorStop(1, 'rgba(255, 75, 38, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(beamX - 110, 0, 220, height);

    // Свечение под курсором
    const glowX = pointer.x * width;
    const glowY = pointer.y * height;
    const glow = ctx.createRadialGradient(glowX, glowY, 0, glowX, glowY, 260);
    glow.addColorStop(0, 'rgba(150, 200, 230, 0.10)');
    glow.addColorStop(1, 'rgba(150, 200, 230, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    ctx.globalCompositeOperation = 'source-over';

    // Развёртка: тонкие горизонтальные линии
    ctx.strokeStyle = 'rgba(233, 239, 243, 0.035)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = 0; y < height; y += 6 * dpr) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
    }
    ctx.stroke();

    // Виньетка
    const vign = ctx.createRadialGradient(
      width * 0.62,
      height * 0.45,
      Math.min(width, height) * 0.15,
      width * 0.62,
      height * 0.45,
      Math.max(width, height) * 0.78,
    );
    vign.addColorStop(0, 'rgba(0,0,0,0)');
    vign.addColorStop(1, 'rgba(0,0,0,0.62)');
    ctx.fillStyle = vign;
    ctx.fillRect(0, 0, width, height);
  };

  const onPointer = (event: PointerEvent): void => {
    const rect = canvas.getBoundingClientRect();
    pointerTarget.x = (event.clientX - rect.left) / rect.width;
    pointerTarget.y = (event.clientY - rect.top) / rect.height;
  };

  resize();
  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('pointermove', onPointer, { passive: true });

  if (reduced) {
    time = 1.2;
    lastFrame = -1000;
    render(0);
    cancelAnimationFrame(raf);
    return;
  }

  raf = requestAnimationFrame(render);

  const io = new IntersectionObserver(
    (entries) => {
      running = entries[0]?.isIntersecting ?? true;
    },
    { threshold: 0 },
  );
  io.observe(canvas);
}
