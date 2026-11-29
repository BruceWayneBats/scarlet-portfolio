/**
 * Scarlet — демо личной нейросети.
 *
 * Три слоя: заставка (дерево сакуры → падающий лепесток → вход в сайт),
 * фоновая бинарная сакура в герое и консоль диалога с подготовленными ответами.
 */

import '@fontsource-variable/unbounded';
import '@fontsource-variable/golos-text';
import '@fontsource-variable/jetbrains-mono';
import './style.css';

import { drawSurface } from './lib/ascii';
import type { Surface } from './lib/ascii';
import { buildBloom } from './lib/bloom';
import { runIntro } from './lib/intro';
import type { IntroApi } from './lib/intro';
import { PetalField } from './lib/petal';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const MONO = "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace";

/* ── Подготовленные ответы Scarlet ──────────────────────────────────── */

interface Dialog {
  key: string;
  label: string;
  glyph: string;
  hint: string;
  request: string;
  answer: string;
  excerpt: string;
}

const DIALOGS: Dialog[] = [
  {
    key: 'idea',
    label: 'Придумать продукт',
    glyph: '✧',
    hint: 'Необычный цифровой проект',
    request: 'Хочу придумать цифровой проект, которого ещё нет.',
    answer:
      'Хорошая идея начинается с ограничения, а не с фичи.\n\n' +
      'Сформулируйте проект одним предложением: кто, в какой момент и что получает. ' +
      'Например: «студент за день до экзамена получает план подготовки за десять минут». ' +
      'Всё, что не помогает этой фразе, можно не делать.\n\n' +
      'Дальше — самый маленький прототип: одно поле ввода, один экран, один сценарий. ' +
      'Пять человек дадут больше, чем месяц проектирования.',
    excerpt: 'Хорошая идея начинается с ограничения, а не с фичи…',
  },
  {
    key: 'code',
    label: 'Разобрать код',
    glyph: '⌘',
    hint: 'Очередь задач по одному',
    request: 'Зачем в этой очереди finally?',
    answer:
      'const queue = [];\nlet busy = false;\n\n' +
      'async function runNext() {\n' +
      '  if (busy || queue.length === 0) return;\n' +
      '  busy = true;\n' +
      '  const task = queue.shift();\n' +
      '  try {\n' +
      '    await task();\n' +
      '  } finally {\n' +
      '    busy = false;\n' +
      '    runNext();\n' +
      '  }\n' +
      '}\n\n' +
      'Очередь выполняет задачи строго по одной. Флаг busy не даёт войти в функцию повторно, ' +
      'а блок finally освобождает очередь, даже если задача упала с ошибкой.\n\n' +
      'Это проще, чем Promise.all, и такой код легко отменять: достаточно не вызывать ' +
      'runNext() в finally, если выставлен флаг отмены.',
    excerpt: 'finally освобождает очередь, даже если задача упала с ошибкой…',
  },
  {
    key: 'words',
    label: 'Найти слова',
    glyph: 'Aa',
    hint: 'Вступление для нового проекта',
    request: 'Нужно вступление для нового проекта.',
    answer:
      '«Мы сделали Scarlet, потому что захотелось видеть, как машина думает. ' +
      'Не пересказывает инструкции, а предлагает направление: первая мысль, второй вариант, ' +
      'третий — и всегда понятно, зачем она предложила именно этот.\n\n' +
      'Scarlet — не голосовой помощник за клавиатурой. Это второй голос, который думает вместе с вами.»\n\n' +
      'Текст работает, если начать с главного: кто это, зачем и чем отличается. ' +
      'Детали — после, когда читатель сам захочет их искать.',
    excerpt: '«Мы сделали Scarlet, потому что захотелось видеть, как машина думает…»',
  },
];

const CUSTOM_ANSWER =
  'Запрос принят, но Scarlet пока отвечает из подготовленных примеров: модель и API ещё не подключены.\n\n' +
  'Посмотрите, как будет выглядеть настоящий ответ, — откройте один из трёх примеров рядом: ' +
  '«Придумать продукт», «Разобрать код» или «Найти слова».\n\n' +
  'Когда API будет готов, эта же консоль начнёт отвечать по-настоящему — разметку менять не придётся.';

/* ── Заставка ────────────────────────────────────────────────────────── */

const introEl = document.querySelector<HTMLElement>('#intro');
const introCanvas = document.querySelector<HTMLCanvasElement>('#intro-canvas');
const introSkip = document.querySelector<HTMLButtonElement>('#intro-skip');

const revealPage = (): void => {
  document.body.classList.remove('is-intro');
  document.body.classList.add('is-ready');
  introEl?.classList.add('is-done');
  document.documentElement.scrollTop = 0;
};

const startIntro = (): void => {
  if (!introEl || !introCanvas) {
    revealPage();
    return;
  }
  document.body.classList.add('is-intro');
  document.body.classList.remove('is-ready');
  introEl.classList.remove('is-done');
  introApi = runIntro({
    canvas: introCanvas,
    onDone: revealPage,
    reduced,
  });
};

let introApi: IntroApi | null = null;

introSkip?.addEventListener('click', () => introApi?.skip());
startIntro();

/* ── Фоновая сакура в герое ──────────────────────────────────────────── */

const bloomCanvas = document.querySelector<HTMLCanvasElement>('#bloom-canvas');
const statGlyphs = document.querySelector<HTMLElement>('#stat-glyphs');
const statFps = document.querySelector<HTMLElement>('#stat-fps');

if (bloomCanvas) {
  const ctx = bloomCanvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const hero = bloomCanvas.parentElement as HTMLElement;

  let W = 0;
  let H = 0;
  let surface: Surface | null = null;
  let petals: PetalField | null = null;
  let cellW = 6;
  let cellH = 9;
  let fontPx = 9;
  let visible = true;
  let wind = 0;
  let pointerX = 0.5;

  const measure = (): void => {
    const rect = hero.getBoundingClientRect();
    W = Math.max(320, Math.round(rect.width));
    H = Math.max(320, Math.round(rect.height));

    const narrow = W < 760;
    cellW = narrow ? 5 : 6;
    cellH = cellW * 1.5;
    fontPx = Math.round(cellW * 1.45);

    bloomCanvas.width = Math.round(W * dpr);
    bloomCanvas.height = Math.round(H * dpr);
    bloomCanvas.style.width = `${W}px`;
    bloomCanvas.style.height = `${H}px`;
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = narrow ? W * 0.5 : W * 0.73;
    const cy = narrow ? H * 0.14 : H * 0.46;
    const scale = narrow ? Math.min(W * 0.42, H * 0.18) : Math.min(W * 0.3, H * 0.44);

    surface = buildBloom(
      Math.ceil(W / cellW),
      Math.ceil(H / cellH),
      cellW,
      cellH,
      cx,
      cy,
      scale,
    );

    petals = new PetalField(W, H, narrow ? 7 : 15, cellW, cellH, fontPx, MONO);

    if (statGlyphs) statGlyphs.textContent = String(surface.count).padStart(5, '0');
  };

  measure();

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(measure, 200);
  });

  hero.addEventListener('pointermove', (event) => {
    const rect = hero.getBoundingClientRect();
    pointerX = (event.clientX - rect.left) / rect.width;
  });

  const observer = new IntersectionObserver(
    (entries) => {
      visible = entries[0]?.isIntersecting ?? true;
    },
    { threshold: 0 },
  );
  observer.observe(hero);

  let last = performance.now();
  let frames = 0;
  let fpsClock = last;
  let elapsed = 0;

  const frame = (now: number): void => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    elapsed += dt;
    frames++;
    if (now - fpsClock > 500) {
      const fps = Math.round((frames * 1000) / (now - fpsClock));
      frames = 0;
      fpsClock = now;
      if (statFps) statFps.textContent = String(fps).padStart(2, '0');
    }

    if (!ctx || !surface) {
      requestAnimationFrame(frame);
      return;
    }

    ctx.clearRect(0, 0, W, H);
    if (!visible) {
      requestAnimationFrame(frame);
      return;
    }

    // Свет медленно обходит бутон — объём проявляется сменой бликов.
    const a = elapsed * 0.2;
    const light = [Math.cos(a) * 0.42, Math.sin(a) * 0.36, 0.84];
    const len = Math.hypot(light[0], light[1], light[2]);

    wind += ((pointerX - 0.5) * 2 - wind) * Math.min(1, dt * 2);

    const breath = 1 + Math.sin(elapsed * 0.8) * 0.008;

    ctx.save();
    ctx.scale(1, breath);
    drawSurface(ctx, surface, {
      fontPx,
      fontFamily: MONO,
      light: [light[0] / len, light[1] / len, light[2] / len],
      fill: [64, 26, 104],
      ambient: 0.16,
      diffuse: 1.3,
      rim: 0.55,
      rimColor: [255, 238, 246],
      reveal: 999,
      revealFade: 0,
      alpha: 1,
    });
    ctx.restore();

    if (petals) {
      petals.update(dt, wind);
      petals.draw(ctx);
    }

    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}

/* ── Консоль диалога ─────────────────────────────────────────────────── */

const thread = document.querySelector<HTMLElement>('#thread');
const threadUser = document.querySelector<HTMLElement>('#thread-user');
const threadAnswer = document.querySelector<HTMLElement>('#thread-answer');
const threadReset = document.querySelector<HTMLButtonElement>('#thread-reset');
const form = document.querySelector<HTMLFormElement>('#prompt-form');
const input = document.querySelector<HTMLTextAreaElement>('#prompt');
const starters = document.querySelector<HTMLElement>('#starters');
const exampleList = document.querySelector<HTMLElement>('#example-list');

const showAnswer = (dialog: Dialog | null, userText: string): void => {
  if (!thread || !threadUser || !threadAnswer) return;
  threadUser.textContent = userText || dialog?.request || '';
  threadAnswer.textContent = dialog ? dialog.answer : CUSTOM_ANSWER;
  thread.hidden = false;
};

starters?.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-starter]');
  if (!button) return;
  const dialog = DIALOGS.find((d) => d.key === button.dataset.starter);
  if (!dialog) return;
  showAnswer(dialog, dialog.request);
  thread?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
  input?.focus({ preventScroll: true });
});

form?.addEventListener('submit', (event) => {
  event.preventDefault();
  const text = input?.value.trim() ?? '';
  if (!text) {
    input?.setCustomValidity('Введите запрос');
    input?.reportValidity();
    return;
  }
  const match = DIALOGS.find((d) => d.request === text);
  showAnswer(match ?? null, text);
  if (input) {
    input.value = '';
    input.setCustomValidity('');
  }
});

input?.addEventListener('input', () => input.setCustomValidity(''));
input?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    form?.requestSubmit();
  }
});

threadReset?.addEventListener('click', () => {
  if (thread) thread.hidden = true;
  input?.focus();
});

/* ── Карточки примеров ───────────────────────────────────────────────── */

if (exampleList) {
  DIALOGS.forEach((dialog, index) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'example';
    card.innerHTML = `
      <span class="example__num">0${index + 1} / ${String(DIALOGS.length).padStart(2, '0')}</span>
      <span class="example__title">${dialog.label}</span>
      <span class="example__qa">
        <span class="example__turn"><b>Запрос</b>${dialog.request}</span>
        <span class="example__turn example__turn--answer"><b>Ответ</b>${dialog.excerpt}</span>
      </span>
      <span class="example__more">Открыть в консоли ↗</span>
    `;
    card.addEventListener('click', () => {
      showAnswer(dialog, dialog.request);
      document.querySelector('#demo')?.scrollIntoView({
        behavior: reduced ? 'auto' : 'smooth',
        block: 'start',
      });
      input?.focus({ preventScroll: true });
    });
    exampleList.append(card);
  });
}

/* ── Появление блоков при прокрутке ──────────────────────────────────── */

const revealTargets = document.querySelectorAll<HTMLElement>(
  '.section__head, .console, .examples, .about, .contacts, .footer',
);
revealTargets.forEach((el) => el.classList.add('reveal'));

if (reduced) {
  revealTargets.forEach((el) => el.classList.add('is-in'));
} else {
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-in');
        revealObserver.unobserve(entry.target);
      });
    },
    { rootMargin: '0px 0px -12% 0px', threshold: 0.08 },
  );
  revealTargets.forEach((el) => revealObserver.observe(el));
}
