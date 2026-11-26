/**
 * Живой срез репозиториев GitHub.
 *
 * Данные берутся прямо в браузере с api.github.com (CORS разрешён).
 * Если API недоступен или сработал лимит — показываем заранее сохранённый
 * список настоящих репозиториев и честно помечаем это в строке статуса.
 */

const OWNER = 'BruceWayneBats';
const API = `https://api.github.com/users/${OWNER}/repos?sort=updated&per_page=8`;

interface Repo {
  name: string;
  html_url: string;
  description: string | null;
  language: string | null;
  stargazers_count: number;
  pushed_at: string;
}

const FALLBACK: Repo[] = [
  {
    name: 'portfolio',
    html_url: `https://github.com/${OWNER}/portfolio`,
    description: 'Портфолио: сайты с заявками в Telegram',
    language: 'TypeScript',
    stargazers_count: 0,
    pushed_at: '2026-11-16T21:21:02Z',
  },
  {
    name: 'scarletflowdemo',
    html_url: `https://github.com/${OWNER}/scarletflowdemo`,
    description: null,
    language: 'Astro',
    stargazers_count: 0,
    pushed_at: '2026-11-23T13:16:09Z',
  },
  {
    name: 'driada-demo-motion',
    html_url: `https://github.com/${OWNER}/driada-demo-motion`,
    description: null,
    language: 'TypeScript',
    stargazers_count: 0,
    pushed_at: '2026-11-05T19:31:00Z',
  },
  {
    name: 'driada-demo',
    html_url: `https://github.com/${OWNER}/driada-demo`,
    description: null,
    language: 'TypeScript',
    stargazers_count: 0,
    pushed_at: '2026-11-01T12:51:04Z',
  },
];

const MONTHS = [
  'янв', 'фев', 'мар', 'апр', 'мая', 'июн',
  'июл', 'авг', 'сен', 'окт', 'ноя', 'дек',
];

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]}`;
}

function row(repo: Repo): string {
  return `
    <li class="feed__row">
      <a class="feed__name" href="${repo.html_url}" target="_blank" rel="noopener">${repo.name}</a>
      <span class="feed__lang">${repo.language ?? '—'}</span>
      <span class="feed__stars">${repo.stargazers_count} ★</span>
      <span class="feed__updated">${formatDate(repo.pushed_at)}</span>
    </li>
  `;
}

export function initRepoFeed(
  list: HTMLElement,
  status: HTMLElement,
  feed: HTMLElement,
): void {
  const show = (repos: Repo[]): void => {
    list.innerHTML = repos.map(row).join('');
  };

  const fallback = (): void => {
    show(FALLBACK);
    feed.classList.add('is-error');
    status.textContent = 'API НЕДОСТУПЕН · ПОКАЗАН СПИСОК ИЗ КЭША';
  };

  fetch(API, { headers: { Accept: 'application/vnd.github+json' } })
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json() as Promise<Repo[]>;
    })
    .then((repos) => {
      if (!Array.isArray(repos) || repos.length === 0) throw new Error('empty');
      show(repos);
      feed.classList.add('is-live');
      const now = new Date();
      const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      status.textContent = `API.GITHUB.COM · ДАННЫЕ НА ${time}`;
    })
    .catch(fallback);
}
