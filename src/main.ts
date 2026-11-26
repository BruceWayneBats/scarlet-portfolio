/**
 * Scarlet — портфолио разработчика.
 * Сценарий: приборная рамка, процедурный томограф, живой срез GitHub.
 */

import '@fontsource-variable/unbounded';
import '@fontsource-variable/golos-text';
import '@fontsource-variable/jetbrains-mono';
import './style.css';

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

import { initScanField } from './lib/scanfield';
import { initSignal } from './lib/signal';
import { initRepoFeed } from './lib/repos';

gsap.registerPlugin(ScrollTrigger);

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const $ = <T extends Element = HTMLElement>(selector: string): T | null =>
  document.querySelector<T>(selector);
const $$ = <T extends Element = HTMLElement>(selector: string): T[] =>
  Array.from(document.querySelectorAll<T>(selector));

/* ── Приборные модули ───────────────────────────────────────────────── */

const scanCanvas = $<HTMLCanvasElement>('[data-scanfield]');
if (scanCanvas) initScanField(scanCanvas);

const signalCanvas = $<HTMLCanvasElement>('[data-signal]');
if (signalCanvas) initSignal(signalCanvas);

const feedList = $('[data-feed="list"]');
const feedStatus = $('[data-feed="status"]');
const feedBox = $('.feed');
if (feedList && feedStatus && feedBox) initRepoFeed(feedList, feedStatus, feedBox);

/* ── HUD ─────────────────────────────────────────────────────────────── */

const hud = $('.hud');
const hudCursor = $('[data-hud="cursor"]');
const hudSection = $('[data-hud="section"]');
const hudProgress = $('[data-hud="progress"]');
const hudState = $('[data-hud="state"]');

const setSection = (name: string): void => {
  if (hudSection && hudSection.textContent !== name) hudSection.textContent = name;
};

/* ── Кастомный курсор ───────────────────────────────────────────────── */

const cursor = $('[data-cursor]');
const cursorLabel = cursor ? cursor.querySelector<HTMLElement>('.cursor__label') : null;

if (cursor && window.matchMedia('(pointer: fine)').matches && !reduced) {
  document.body.classList.add('has-custom-cursor');
  const xTo = gsap.quickTo(cursor, 'x', { duration: 0.28, ease: 'power3.out' });
  const yTo = gsap.quickTo(cursor, 'y', { duration: 0.28, ease: 'power3.out' });

  window.addEventListener(
    'pointermove',
    (event) => {
      xTo(event.clientX);
      yTo(event.clientY);
      cursor.classList.add('is-visible');
      if (hudCursor) {
        hudCursor.textContent = `X ${String(Math.round(event.clientX)).padStart(4, '0')} · Y ${String(
          Math.round(event.clientY),
        ).padStart(4, '0')}`;
      }
    },
    { passive: true },
  );

  document.addEventListener('pointerleave', () => cursor.classList.remove('is-visible'));

  const interactive = 'a, button, .work, .layer, .chips li';
  document.addEventListener('pointerover', (event) => {
    const target = (event.target as HTMLElement).closest(interactive);
    if (!target) return;
    cursor.classList.add('is-hot');
    if (cursorLabel) {
      cursorLabel.textContent =
        target.classList.contains('work')
          ? 'ОТКРЫТЬ'
          : target.tagName === 'A'
            ? 'ПЕРЕЙТИ'
            : '';
    }
  });
  document.addEventListener('pointerout', (event) => {
    if ((event.target as HTMLElement).closest(interactive)) {
      cursor.classList.remove('is-hot');
      if (cursorLabel) cursorLabel.textContent = '';
    }
  });
}

/* ── Загрузочная последовательность ──────────────────────────────────── */

const boot = (): void => {
  const hero = $('.hero');
  const lines = $$('.hero__line > span');

  if (reduced) {
    gsap.set(lines, { yPercent: 0 });
    gsap.set(['.eyebrow', '.hero__lead', '.hero__actions', '.readout'], { opacity: 1, y: 0 });
    gsap.set('.readout__cell', { opacity: 1, y: 0 });
    hero?.classList.add('is-lit');
    hud?.classList.add('is-ready');
    if (hudState) hudState.textContent = 'ГОТОВО';
    return;
  }

  gsap.set(lines, { yPercent: 110 });
  gsap.set(['.eyebrow', '.hero__lead', '.hero__actions', '.readout'], { opacity: 0, y: 20 });
  gsap.set('.readout__cell', { opacity: 0, y: 16 });

  const tl = gsap.timeline({ delay: 0.25, defaults: { ease: 'power4.out' } });

  tl.to(lines, { yPercent: 0, duration: 1.25, stagger: 0.13 })
    .to('.eyebrow', { opacity: 1, y: 0, duration: 0.8 }, '-=0.95')
    .to('.hero__lead', { opacity: 1, y: 0, duration: 0.9 }, '-=0.7')
    .to('.hero__actions', { opacity: 1, y: 0, duration: 0.8 }, '-=0.6')
    .to('.readout__cell', { opacity: 1, y: 0, duration: 0.7, stagger: 0.07 }, '-=0.5')
    .add(() => {
      hero?.classList.add('is-lit');
      hud?.classList.add('is-ready');
      if (hudState) hudState.textContent = 'ГОТОВО';
    });
};

boot();

/* ── Появление блоков ────────────────────────────────────────────────── */

if (!reduced) {
  ScrollTrigger.batch('.reveal', {
    start: 'top 86%',
    once: true,
    onEnter: (batch) =>
      gsap.to(batch, {
        opacity: 1,
        y: 0,
        duration: 0.95,
        stagger: 0.08,
        ease: 'power3.out',
        overwrite: true,
      }),
  });
} else {
  gsap.set('.reveal', { opacity: 1, y: 0 });
}

/* ── Работы: горизонтальная лента ────────────────────────────────────── */

const viewport = $('.works__viewport');
const track = $('[data-works-track]');
const worksProgress = $('[data-works-progress]');

const mm = gsap.matchMedia();

mm.add('(min-width: 861px)', () => {
  if (!viewport || !track) return;

  const distance = (): number =>
    Math.max(0, track.scrollWidth - window.innerWidth + 64);

  const tween = gsap.to(track, {
    x: () => -distance(),
    ease: 'none',
    scrollTrigger: {
      trigger: viewport,
      pin: true,
      scrub: 0.7,
      start: 'top top',
      end: () => `+=${distance()}`,
      invalidateOnRefresh: true,
      anticipatePin: 1,
      onUpdate: (self) => {
        if (worksProgress) gsap.set(worksProgress, { scaleX: self.progress });
      },
    },
  });

  // Подсветка карточки, когда она проходит через центр экрана
  $$('.work').forEach((card) => {
    ScrollTrigger.create({
      trigger: card,
      containerAnimation: tween,
      start: 'left 80%',
      end: 'right 20%',
      onToggle: (self) => card.classList.toggle('is-focused', self.isActive),
    });
  });

  return () => {
    tween.scrollTrigger?.kill();
    tween.kill();
    gsap.set(track, { x: 0 });
  };
});

mm.add('(max-width: 860px)', () => {
  if (!viewport || !track) return;
  viewport.style.overflowX = 'auto';
  viewport.style.scrollSnapType = 'x mandatory';
  (viewport.style as unknown as Record<string, string>).webkitOverflowScrolling = 'touch';
  $$('.work').forEach((card) => {
    card.style.scrollSnapAlign = 'start';
  });
});

/* ── Бегущая строка стека ────────────────────────────────────────────── */

if (!reduced) {
  $$('.stack__row').forEach((row, index) => {
    const direction = index % 2 === 0 ? -1 : 1;
    gsap.to(row, {
      xPercent: -50 * direction,
      duration: 46,
      ease: 'none',
      repeat: -1,
    });
  });
}

/* ── Протокол: линия шагов ───────────────────────────────────────────── */

$$('.protocol__step').forEach((step) => {
  ScrollTrigger.create({
    trigger: step,
    start: 'top 82%',
    once: true,
    onEnter: () => step.classList.add('is-lit'),
  });
});

/* ── HUD: имя раздела и прогресс ─────────────────────────────────────── */

$$('[data-section]').forEach((section) => {
  const name = section.getAttribute('data-section') ?? '';
  ScrollTrigger.create({
    trigger: section,
    start: 'top 55%',
    end: 'bottom 45%',
    onToggle: (self) => {
      if (self.isActive) setSection(name);
    },
  });
});

ScrollTrigger.create({
  trigger: document.body,
  start: 'top top',
  end: 'bottom bottom',
  onUpdate: (self) => {
    if (!hudProgress) return;
    const value = (self.progress * 100).toFixed(1).padStart(4, '0');
    hudProgress.textContent = `${value}%`;
  },
});

/* ── Плавная прокрутка к якорям ──────────────────────────────────────── */

document.addEventListener('click', (event) => {
  const link = (event.target as HTMLElement).closest('a[href^="#"]');
  if (!link) return;
  const id = link.getAttribute('href');
  if (!id || id === '#') return;
  const target = document.querySelector(id);
  if (!target) return;
  event.preventDefault();
  target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
});

/* ── После загрузки шрифтов пересчитываем позиции триггеров ─────────── */

document.fonts?.ready.then(() => ScrollTrigger.refresh());
window.addEventListener('load', () => ScrollTrigger.refresh());
