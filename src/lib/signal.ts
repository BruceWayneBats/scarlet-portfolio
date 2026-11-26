/**
 * ЭКГ-линия в нижней рамке HUD.
 *
 * Форма волны — PQRST-комплекс. Амплитуда зависит от скорости скролла:
 * чем быстрее читатель скроллит, тем «громче» прибор. Линия рисуется
 * непрерывно и уходит вправо, как на настоящем мониторе.
 */

const BEAT_WIDTH = 240; // пикселей на один цикл

function beatShape(f: number): number {
  // f — позиция внутри цикла, 0..1
  let v = 0.1 * Math.exp(-Math.pow((f - 0.12) / 0.035, 2)); // P
  v -= 0.14 * Math.exp(-Math.pow((f - 0.245) / 0.014, 2)); // Q
  v += 1 * Math.exp(-Math.pow((f - 0.278) / 0.016, 2)); // R
  v -= 0.3 * Math.exp(-Math.pow((f - 0.318) / 0.022, 2)); // S
  v += 0.24 * Math.exp(-Math.pow((f - 0.49) / 0.055, 2)); // T
  return v;
}

export function initSignal(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return;

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let width = 0;
  let height = 0;
  let dpr = 1;
  let phase = 0;
  let amplitude = 0.22;
  let lastY = window.scrollY;
  let velocity = 0;
  let raf = 0;

  const resize = (): void => {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(1, Math.floor(rect.width * dpr));
    height = Math.max(1, Math.floor(rect.height * dpr));
    canvas.width = width;
    canvas.height = height;
  };

  const sample = (): void => {
    const y = window.scrollY;
    velocity = y - lastY;
    lastY = y;
    const target = Math.min(1, 0.2 + Math.abs(velocity) / 900);
    amplitude += (target - amplitude) * 0.12;
    phase += 0.006 + Math.abs(velocity) / 26000;
  };

  const draw = (): void => {
    raf = requestAnimationFrame(draw);
    if (!width || !height) return;

    sample();

    ctx.clearRect(0, 0, width, height);

    const mid = height * 0.55;

    // Базовая линия
    ctx.strokeStyle = 'rgba(233, 239, 243, 0.07)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, mid + 0.5);
    ctx.lineTo(width, mid + 0.5);
    ctx.stroke();

    // Волна
    const step = 3;
    const scale = height * 0.34 * amplitude;
    const drift = Math.sin(phase * 0.7) * 3;
    const beatWidth = BEAT_WIDTH * dpr;

    ctx.lineWidth = 1.35 * dpr;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    let prevX = -10;
    let prevY = mid;
    let prevHot = false;

    for (let x = 0; x <= width; x += step) {
      const t = x / beatWidth - phase;
      const f = t - Math.floor(t);
      const jitter = (Math.sin(x * 0.21 + phase * 12) + Math.sin(x * 0.07 - phase * 7)) * 0.012;
      const value = beatShape(f) + jitter;
      const y = mid - value * scale + drift;

      const hot = value > 0.55;

      if (x > 0) {
        ctx.beginPath();
        ctx.strokeStyle = hot
          ? 'rgba(255, 75, 38, 0.92)'
          : prevHot
            ? 'rgba(160, 120, 105, 0.55)'
            : 'rgba(126, 140, 153, 0.62)';
        ctx.moveTo(prevX, prevY);
        ctx.lineTo(x, y);
        ctx.stroke();
      }

      prevX = x;
      prevY = y;
      prevHot = hot;
    }

    // Указатель времени
    const cursorX = width - ((phase * beatWidth) % width);
    ctx.strokeStyle = 'rgba(255, 75, 38, 0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cursorX, 0);
    ctx.lineTo(cursorX, height);
    ctx.stroke();
  };

  resize();
  window.addEventListener('resize', resize, { passive: true });

  if (reduced) {
    // Статичный кадр без анимации
    draw();
    cancelAnimationFrame(raf);
    return;
  }

  raf = requestAnimationFrame(draw);

  window.addEventListener(
    'scroll',
    () => {
      lastY = window.scrollY;
    },
    { passive: true },
  );
}
