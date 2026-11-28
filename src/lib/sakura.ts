/**
 * ASCII-сакура: цветок распускается прямо в браузере.
 *
 * Логика:
 *  1. в offscreen-канвас рисуется векторный бутон (5 лепестков с выемкой,
 *     тычинки, мягкое свечение);
 *  2. картинка сэмплится в сетку ячеек, плотность каждой ячейки → символ
 *     из плотностной шкалы;
 *  3. распускание — волна заполнения: символы проходят шкалу от «·» до «@»,
 *     лепестки раскрываются по очереди, от основания к краю;
 *  4. после распускания остаются медленно падающие ASCII-лепестки.
 *
 * Сетка не квадратная по пикселям (моноширинный шрифт), поэтому при
 * сэмплировании применяется поправка на соотношение сторон ячейки —
 * иначе бутон вышел бы вытянутым.
 */

const RAMP = ' .:-=+*oO@';
const BUCKETS = 6;
const COLORS = ['#c05a7c', '#d8708e', '#e88aa2', '#f2a5b6', '#f9c4d0', '#fde3ea'];

interface Cell {
  x: number;
  y: number;
  density: number;
  bucket: number;
  birth: number;
}

interface Petal {
  x: number;
  y: number;
  ch: string;
  vy: number;
  phase: number;
  spin: number;
  life: number;
  age: number;
}

const rand = (a: number, b: number): number => a + Math.random() * (b - a);

export function initSakura(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return;

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let width = 0;
  let height = 0;
  let dpr = 1;
  let buckets: Cell[][] = [];
  let petals: Petal[] = [];
  let bloomStart = 0;
  const BLOOM_MS = 5200;
  let raf = 0;
  let running = true;
  let lastFrame = 0;
  let wind = 0;
  let windTarget = 0;
  let pointerX = 0.5;

  /* ── Рисуем бутон в offscreen ─────────────────────────────────────── */

  const drawBlossom = (off: HTMLCanvasElement, stretch: number): void => {
    const octx = off.getContext('2d');
    if (!octx) return;
    octx.clearRect(0, 0, off.width, off.height);

    const R = off.height * 0.29;
    const cx = off.width / 2;
    const cy = off.height / 2;

    octx.save();
    octx.translate(cx, cy);
    // компенсация вытянутости сетки: символы уже, чем строки
    octx.scale(stretch, 1);

    // мягкое свечение
    const glow = octx.createRadialGradient(0, 0, R * 0.1, 0, 0, R * 1.05);
    glow.addColorStop(0, 'rgba(255, 224, 238, 0.08)');
    glow.addColorStop(1, 'rgba(255, 186, 214, 0)');
    octx.fillStyle = glow;
    octx.fillRect(-R * 1.3, -R * 1.3, R * 2.6, R * 2.6);

    // пять широких лепестков с глубокой выемкой
    const L = R * 0.9;
    for (let i = 0; i < 5; i++) {
      octx.save();
      octx.rotate((-90 + i * 72 + (i % 2 ? 2 : -2)) * (Math.PI / 180));

      octx.beginPath();
      octx.moveTo(0, 0);
      octx.bezierCurveTo(-0.2 * L, -0.2 * L, -0.4 * L, -0.5 * L, -0.385 * L, -0.78 * L);
      octx.bezierCurveTo(-0.37 * L, -0.95 * L, -0.19 * L, -1.0 * L, -0.125 * L, -0.92 * L);
      octx.quadraticCurveTo(-0.05 * L, -0.73 * L, 0, -0.77 * L);
      octx.quadraticCurveTo(0.05 * L, -0.73 * L, 0.125 * L, -0.92 * L);
      octx.bezierCurveTo(0.19 * L, -1.0 * L, 0.37 * L, -0.95 * L, 0.385 * L, -0.78 * L);
      octx.bezierCurveTo(0.4 * L, -0.5 * L, 0.2 * L, -0.2 * L, 0, 0);
      octx.closePath();

      // заливка почти равномерная — иначе лепесток «тает» к краю
      const petal = octx.createRadialGradient(0, -0.2 * L, L * 0.05, 0, -0.2 * L, L);
      petal.addColorStop(0, 'rgba(255, 240, 247, 0.85)');
      petal.addColorStop(0.6, 'rgba(252, 214, 232, 0.7)');
      petal.addColorStop(1, 'rgba(240, 168, 202, 0.5)');
      octx.fillStyle = petal;
      octx.fill();

      octx.restore();
    }

    // тычинки
    octx.strokeStyle = 'rgba(255, 236, 214, 0.42)';
    octx.lineWidth = Math.max(1, off.width * 0.004);
    octx.fillStyle = 'rgba(255, 240, 214, 0.5)';
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + 0.2;
      const len = R * (0.16 + 0.1 * Math.sin(i * 1.7));
      const x = Math.cos(a) * len;
      const y = Math.sin(a) * len;
      octx.beginPath();
      octx.moveTo(0, 0);
      octx.lineTo(x, y);
      octx.stroke();
      octx.beginPath();
      octx.arc(x, y, Math.max(1, off.width * 0.006), 0, Math.PI * 2);
      octx.fill();
    }

    octx.restore();
  };

  /* ── Сэмплирование в сетку символов ──────────────────────────────── */

  const buildCells = (
    originX: number,
    originY: number,
    cellW: number,
    cellH: number,
    cols: number,
    rows: number,
    fontPx: number,
  ): void => {
    const SS = 3; // суперсэмплинг
    const off = document.createElement('canvas');
    off.width = cols * SS;
    off.height = rows * SS;
    const stretch = cellH / cellW; // символы уже строк — компенсируем в оффскрине
    drawBlossom(off, stretch);

    const octx = off.getContext('2d');
    if (!octx) return;
    const data = octx.getImageData(0, 0, off.width, off.height).data;

    const list: Cell[] = [];
    const maxDist = Math.hypot(cols / 2, rows / 2);
    let maxBirth = 0;

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        let sum = 0;
        for (let sy = 0; sy < SS; sy++) {
          for (let sx = 0; sx < SS; sx++) {
            const px = col * SS + sx;
            const py = row * SS + sy;
            sum += data[(py * off.width + px) * 4 + 3];
          }
        }
        const density = sum / (255 * SS * SS);
        if (density < 0.04) continue;
        // мягкая кривая: середина лепестка не превращается в сплошную стену
        const shade = Math.pow(density, 0.9);

        const gx = (col + 0.5 - cols / 2) / (cols / 2);
        const gy = (row + 0.5 - rows / 2) / (rows / 2);
        const dist = Math.hypot(gx, gy);

        // лепестки раскрываются по очереди
        const angle = (Math.atan2(gy, gx) * 180) / Math.PI;
        const petalIndex = ((((angle + 90 + 36) % 360) - 36) / 72) % 5;
        const petalOrder = ((petalIndex + 5) % 5) * 0.22;

        // от основания к краю
        const radial = Math.min(1, dist / maxDist) * 1.45;

        const warmth = Math.max(0, Math.min(1, 1 - dist / 0.62));
        const bucket = Math.min(BUCKETS - 1, Math.floor(warmth * BUCKETS));

        const birth = petalOrder + radial + rand(0, 0.12);
        if (birth > maxBirth) maxBirth = birth;

        list.push({
          x: originX + col * cellW + cellW / 2,
          y: originY + row * cellH + cellH / 2,
          density: shade,
          bucket,
          birth,
        });
      }
    }

    buckets = Array.from({ length: BUCKETS }, () => [] as Cell[]);
    // нормализуем задержки: весь разброс укладывается в первые 65% раскрытия
    for (const c of list) {
      c.birth = (c.birth / Math.max(0.001, maxBirth)) * 0.65;
      buckets[c.bucket].push(c);
    }
    void fontPx;
  };

  /* ── Падающие лепестки ────────────────────────────────────────────── */

  const spawnPetal = (): Petal => ({
    x: rand(0, width),
    y: rand(-height * 0.3, height),
    ch: RAMP[6 + Math.floor(rand(0, 4))],
    vy: rand(0.12, 0.42),
    phase: rand(0, Math.PI * 2),
    spin: rand(-0.02, 0.02),
    life: rand(0.5, 1),
    age: 0,
  });

  /* ── Раскладка и пересборка ──────────────────────────────────────── */

  const layout = (): void => {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(1, Math.floor(rect.width * dpr));
    height = Math.max(1, Math.floor(rect.height * dpr));
    canvas.width = width;
    canvas.height = height;

    const mobile = window.innerWidth <= 860;
    const cols = mobile ? 64 : 104;
    const rows = cols;
    const fontCss = mobile ? 6 : 6.4;
    const fontPx = fontCss * dpr;
    const cellW = fontPx * 0.6;
    const cellH = fontPx;

    const regionW = cols * cellW;
    const regionH = rows * cellH;

    // На телефоне бутон живёт в верхней части экрана, текст — под ним
    const cx = mobile ? width * 0.5 : width * 0.755;
    const cy = mobile ? 148 * dpr : height * 0.5;

    buildCells(cx - regionW / 2, cy - regionH / 2, cellW, cellH, cols, rows, fontPx);

    petals = [];
    const count = mobile ? 34 : 72;
    for (let i = 0; i < count; i++) petals.push(spawnPetal());

    bloomStart = performance.now();

  };

  /* ── Отрисовка ────────────────────────────────────────────────────── */

  const easeOut = (t: number): number => 1 - Math.pow(1 - t, 3);

  const render = (now: number): void => {
    raf = requestAnimationFrame(render);
    if (!running) return;
    if (now - lastFrame < 24) return; // ~40 к/с
    lastFrame = now;

    const dt = Math.min(60, now - (render.prev ?? now));
    render.prev = now;

    wind += (windTarget - wind) * 0.04;

    ctx.clearRect(0, 0, width, height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const fontPx = (window.innerWidth <= 860 ? 6 : 6.4) * dpr;
    ctx.font = `${fontPx}px "JetBrains Mono Variable", "JetBrains Mono", ui-monospace, monospace`;

    // 1. распускание бутона
    const t = reduced ? 1 : Math.min(1, (now - bloomStart) / BLOOM_MS);


    for (let b = 0; b < BUCKETS; b++) {
      ctx.fillStyle = COLORS[b];
      const list = buckets[b];
      for (let i = 0; i < list.length; i++) {
        const cell = list[i];
        const local = t - cell.birth;
        if (local <= 0) continue;
        const k = easeOut(Math.min(1, local / 0.35));
        // лёгкое «дыхание» текстуры: символы слегка «дышат» в ритме
        const shimmer = 1 + 0.07 * Math.sin(now * 0.0011 + cell.x * 0.013 + cell.y * 0.009);
        const idx = Math.floor(cell.density * (RAMP.length - 1) * k * shimmer);
        if (idx <= 0) continue;
        ctx.fillText(RAMP[idx], cell.x, cell.y);
      }
    }

    // 2. падающие лепестки
    for (let i = 0; i < petals.length; i++) {
      const p = petals[i];
      p.age += dt * 0.001;
      p.y += p.vy * dt * 0.06;
      p.x += Math.sin(p.phase + p.age * 1.4) * dt * 0.012 + wind * dt * 0.02;
      p.phase += p.spin * dt * 0.05;

      if (p.y > height * 1.08 || p.x < -width * 0.15 || p.x > width * 1.15) {
        petals[i] = spawnPetal();
        petals[i].y = rand(-height * 0.35, -height * 0.02);
        continue;
      }

      const fade = Math.max(0, Math.min(1, p.age * 1.6)) * Math.max(0, Math.min(1, (1 - p.age) * 2.2));
      if (fade <= 0.02) continue;
      ctx.globalAlpha = 0.55 * fade;
      ctx.fillStyle = COLORS[3 + Math.floor(rand(0, 3))];
      ctx.fillText(p.ch, p.x, p.y);
    }
    ctx.globalAlpha = 1;
  };

  render.prev = 0;

  /* ── События ──────────────────────────────────────────────────────── */

  const onPointer = (event: PointerEvent): void => {
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    pointerX = x;
    windTarget = (x - 0.5) * 0.9;
  };

  const onClick = (): void => {
    bloomStart = performance.now();

  };

  layout();
  window.addEventListener('resize', () => layout(), { passive: true });
  window.addEventListener('pointermove', onPointer, { passive: true });
  canvas.addEventListener('click', onClick);
  canvas.style.pointerEvents = 'auto';

  if (reduced) {
    bloomStart = performance.now() - BLOOM_MS;
    render(performance.now());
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

  void pointerX;
}
