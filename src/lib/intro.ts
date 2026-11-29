import gsap from 'gsap';

import { drawSurface } from './ascii';
import { buildTree } from './tree';
import { drawPetal } from './petal';

const MONO = "'JetBrains Mono', ui-monospace, monospace";

export interface IntroOptions {
  canvas: HTMLCanvasElement;
  onDone: () => void;
  reduced: boolean;
}

/**
 * Заставка: из тьмы прорастает бинарное дерево сакуры, с кроны срывается
 * лепесток, падает и влетает в экран — сайт открывается сквозь него.
 */
export interface IntroApi {
  skip: () => void;
}

export function runIntro(opts: IntroOptions): IntroApi {
  const { canvas, onDone } = opts;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    onDone();
    return { skip: () => undefined };
  }

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  let W = window.innerWidth;
  let H = window.innerHeight;

  const cellW = W < 720 ? 5 : 6;
  const cellH = cellW * 1.55;
  const fontPx = Math.round(cellW * 1.55);

  const state = {
    treeReveal: 0,
    treeAlpha: 1,
    pAlpha: 0,
    px: 0,
    py: 0,
    psize: 22,
    prot: 0,
    pflash: 0,
    sway: 0,
    elapsed: 0,
  };

  let tree = buildTree(
    Math.ceil(W / cellW),
    Math.ceil(H / cellH),
    cellW,
    cellH,
    W * 0.5,
    H * 0.92,
    H * 0.37,
  );

  const resize = (): void => {
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    tree = buildTree(
      Math.ceil(W / cellW),
      Math.ceil(H / cellH),
      cellW,
      cellH,
      W * 0.5,
      H * 0.94,
      H * 0.33,
    );
  };

  resize();
  window.addEventListener('resize', resize);

  // Точка, с которой срывается лепесток, — одна из верхних ветвей.
  const anchor =
    tree.petals.length > 0
      ? tree.petals[Math.floor(tree.petals.length * 0.42)]
      : { x: 0, y: 1 };
  const anchorX = W * 0.5 + anchor.x * H * 0.33;
  const anchorY = H * 0.94 - anchor.y * H * 0.33;

  let raf = 0;
  let last = performance.now();

  const frame = (now: number): void => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    state.elapsed += dt;
    state.sway += dt;

    ctx.clearRect(0, 0, W, H);

    if (state.treeAlpha > 0.002) {
      drawSurface(ctx, tree.surface, {
        fontPx,
        fontFamily: MONO,
        light: [0.1, 0.35, 0.93],
        fill: [40, 10, 30],
        ambient: 0.55,
        diffuse: 0.62,
        rim: 0.35,
        rimColor: [255, 214, 232],
        reveal: state.treeReveal,
        revealFade: 0.5,
        alpha: state.treeAlpha,
      });
    }

    if (state.pAlpha > 0.002) {
      const sway = Math.sin(state.sway * 2.1) * 16 * (1 - state.pAlpha * 0.4);

      drawPetal(ctx, {
        cx: state.px + sway,
        cy: state.py,
        size: state.psize,
        rotation: state.prot,
        cellW,
        cellH,
        fontPx,
        fontFamily: MONO,
        alpha: state.pAlpha,
        flash: state.pflash,
      });
    }

    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  const finish = (): void => {
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', resize);
    onDone();
  };

  if (opts.reduced) {
    state.treeReveal = tree.growTime;
    gsap.delayedCall(0.35, finish);
    return { skip: finish };
  }

  const grow = tree.growTime;
  const fall = grow + 0.35;
  const tl = gsap.timeline({ onComplete: finish });

  tl.to(state, { treeReveal: grow, duration: grow, ease: 'none' }, 0)
    .set(state, { px: anchorX, py: anchorY, psize: 26, prot: 0, pAlpha: 0 }, fall)
    .to(state, { treeAlpha: 0.28, duration: 0.5, ease: 'power1.out' }, fall)
    .to(state, { pAlpha: 1, duration: 0.3, ease: 'power2.out' }, fall + 0.12)
    .to(
      state,
      { py: anchorY + H * 0.38, prot: 1.9, psize: 96, duration: 1.05, ease: 'power1.in' },
      fall + 0.12,
    )
    .to(
      state,
      {
        px: W * 0.5,
        py: H * 0.46,
        psize: Math.max(W, H) * 2.6,
        prot: 3.4,
        duration: 0.62,
        ease: 'power3.in',
      },
      fall + 1.05,
    )
    .to(state, { pflash: 1, duration: 0.1, ease: 'power2.out' }, fall + 1.5)
    .to(state, { pflash: 0, duration: 0.4, ease: 'power2.out' }, fall + 1.6)
    .to(state, { pAlpha: 0, duration: 0.45, ease: 'power2.inOut' }, fall + 1.62)
    .to(state, { treeAlpha: 0, duration: 0.4 }, fall + 1.6);

  const skip = (): void => {
    tl.progress(1);
    tl.kill();
    finish();
  };

  return { skip };
}
