/**
 * Процедурное «томографическое поле» в герое.
 *
 * Идея: считаем низкоразрешающее поле из сумм синусов с искажением
 * домена, из него строим изолинии (контурные полосы), растягиваем буфер
 * на весь экран — получается мягкий объёмный срез, как УЗИ-картинка.
 * Сверху рисуем острый луч сканера и сетку развёртки.
 */

const LW = 168; // ширина буфера поля
const LH = 104; // высота буфера поля

interface Pointer {
  x: number;
  y: number;
}

export function initScanField(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return;

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const buffer = document.createElement('canvas');
  buffer.width = LW;
  buffer.height = LH;
  const bctx = buffer.getContext('2d', { alpha: true });
  if (!bctx) return;
  const image = bctx.createImageData(LW, LH);
  const px = image.data;

  const pointer: Pointer = { x: 0.72, y: 0.42 };
  const pointerTarget: Pointer = { x: 0.72, y: 0.42 };
  let width = 0;
  let height = 0;
  let time = 0;
  let raf = 0;
  let running = true;
  let lastFrame = 0;

  const resize = (): void => {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    width = Math.max(1, Math.floor(rect.width * dpr));
    height = Math.max(1, Math.floor(rect.height * dpr));
    canvas.width = width;
    canvas.height = height;
  };

  /** Одна точка поля: сумма синусов с искажением домена + локальная рябь от курсора. */
  const field = (x: number, y: number): number => {
    const warpX = x + 0.17 * (Math.sin(y * 6.1 + time * 0.31) + 0.6 * Math.sin(y * 13.3 - time * 0.19));
    const warpY = y + 0.17 * (Math.sin(x * 5.3 - time * 0.27) + 0.6 * Math.sin(x * 11.7 + time * 0.15));

    let v =
      Math.sin(warpX * 8.4 + Math.sin(warpY * 4.7 + time * 0.4) * 1.7) +
      Math.sin(warpY * 7.1 - time * 0.33) +
      0.6 * Math.sin((warpX + warpY) * 11 + time * 0.22) +
      0.4 * Math.sin((warpX - warpY) * 17 - time * 0.18);

    const dx = x - pointer.x;
    const dy = y - pointer.y;
    const dist2 = dx * dx + dy * dy;
    v += 2.4 * Math.exp(-dist2 * 16) * Math.sin(Math.sqrt(dist2) * 24 - time * 1.7);

    return v;
  };

  const render = (now: number): void => {
    raf = requestAnimationFrame(render);
    if (!running) return;
    // Ограничиваем частоту: 45 кадров в секунду достаточно для «прибора»
    if (now - lastFrame < 22) return;
    lastFrame = now;

    time += 0.016;
    pointer.x += (pointerTarget.x - pointer.x) * 0.06;
    pointer.y += (pointerTarget.y - pointer.y) * 0.06;

    // Положение луча сканера
    const sweep = 0.5 + 0.44 * Math.sin(time * 0.21);
    const aspect = width / Math.max(1, height);

    for (let y = 0; y < LH; y++) {
      const ny = y / (LH - 1);
      for (let x = 0; x < LW; x++) {
        const nx = x / (LW - 1);
        const v = field(nx * aspect, ny);

        // Расстояние до ближайшей изолинии
        const s = v * 0.95 + 4.6;
        const frac = s - Math.floor(s);
        const dist = Math.min(frac, 1 - frac);
        let line = Math.max(0, 1 - dist * 9);
        line *= line;

        // Мягкая объёмная подсветка вокруг курсора
        const dx = nx - pointer.x;
        const dy = ny - pointer.y;
        const glow = Math.exp(-(dx * dx + dy * dy) * 11);

        // Подсветка рядом с лучом
        const beam = Math.exp(-Math.pow((nx - sweep) * 3.4, 2));

        const r = 108 * line + 250 * line * beam + 40 * glow;
        const g = 142 * line + 96 * line * beam + 70 * glow;
        const b = 168 * line + 52 * line * beam + 96 * glow;
        const a = Math.min(1, line * 0.92 + glow * 0.16) * 255;

        const i = (y * LW + x) * 4;
        px[i] = r;
        px[i + 1] = g;
        px[i + 2] = b;
        px[i + 3] = a;
      }
    }

    bctx.putImageData(image, 0, 0);

    ctx.clearRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(buffer, 0, 0, width, height);

    // Луч сканера
    const beamX = sweep * width;
    const grad = ctx.createLinearGradient(beamX - 90, 0, beamX + 90, 0);
    grad.addColorStop(0, 'rgba(255, 75, 38, 0)');
    grad.addColorStop(0.5, 'rgba(255, 110, 70, 0.16)');
    grad.addColorStop(1, 'rgba(255, 75, 38, 0)');
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = grad;
    ctx.fillRect(beamX - 90, 0, 180, height);

    // Развёртка: тонкие горизонтальные линии
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = 'rgba(233, 239, 243, 0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = 0; y < height; y += 6) {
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
    vign.addColorStop(1, 'rgba(0,0,0,0.72)');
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
    // Статичный кадр: без анимации, но поле всё равно нарисовано
    time = 0.6;
    lastFrame = -1000;
    render(0);
    cancelAnimationFrame(raf);
    return;
  }

  raf = requestAnimationFrame(render);

  // Останавливаем рендер, когда герой вне экрана
  const io = new IntersectionObserver(
    (entries) => {
      running = entries[0]?.isIntersecting ?? true;
    },
    { threshold: 0 },
  );
  io.observe(canvas);
}
