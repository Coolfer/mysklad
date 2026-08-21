// ─── Точка входа: маршрутизация, шапка, глобальные действия ─────────────────
import { el, mount, toast, debounce } from './util.js';
import { icon } from './icons.js';
import { itemIcon } from './components.js';
import { api } from './api.js';
import { store } from './store.js';
import { openQuickAdd } from './quickadd.js';
import { openScanner } from './scan.js';

import homeView from './views/home.js';
import searchView from './views/search.js';
import placesView from './views/places.js';
import locationView from './views/location.js';
import itemView from './views/item.js';
import categoriesView from './views/categories.js';
import settingsView from './views/settings.js';
import historyView from './views/history.js';
import intakeView from './views/intake.js';

const NAV = [
  { path: '/', label: 'Обзор', icon: 'home' },
  { path: '/search', label: 'Поиск', icon: 'search' },
  { path: '/places', label: 'Места', icon: 'organizer' },
  { path: '/history', label: 'Журнал', icon: 'history' },
  { path: '/settings', label: 'Ещё', icon: 'sliders' }
];

const ROUTES = [
  { re: /^\/?$/, view: homeView },
  { re: /^\/search$/, view: searchView },
  { re: /^\/places$/, view: placesView },
  { re: /^\/l\/(.+)$/, view: locationView },
  { re: /^\/i\/(\d+)$/, view: itemView },
  { re: /^\/categories$/, view: categoriesView },
  { re: /^\/settings$/, view: settingsView },
  { re: /^\/history$/, view: historyView },
  { re: /^\/intake$/, view: intakeView }
];

export function go(path) {
  location.hash = '#' + path;
}

export function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, query] = raw.split('?');
  return { path: decodeURI(path), params: new URLSearchParams(query || '') };
}

async function render() {
  const { path, params } = parseHash();
  const view = document.getElementById('view');
  mount(view, el('div', { class: 'spinner' }));

  const match = ROUTES.map((r) => ({ r, m: r.re.exec(path) })).find((x) => x.m);
  // текущий раздел на body — чтобы стили могли подстроиться (например, убрать
  // круглую кнопку там, где она мешает)
  document.body.dataset.view = path.split('/')[1] || 'home';
  renderNav(path);

  if (!match) {
    mount(view, el('div', { class: 'empty' }, el('div', { class: 'big' }, icon('search', { size: 40, stroke: 1.4 })), 'Страница не найдена'));
    return;
  }

  try {
    await store.load();
    const node = await match.r.view({ params, args: match.m.slice(1), go });
    mount(view, node);
    window.scrollTo({ top: 0 });
  } catch (e) {
    console.error(e);
    mount(
      view,
      el('div', { class: 'empty' },
        el('div', { class: 'big' }, icon('warning', { size: 40, stroke: 1.4 })),
        el('div', {}, 'Не удалось загрузить: ' + e.message),
        el('button', { class: 'btn btn-sm', style: { marginTop: '12px' }, onclick: () => render() }, 'Повторить')
      )
    );
  }
}

function renderNav(path) {
  const active = (p) => (p === '/' ? path === '/' || path === '' : path.startsWith(p));

  mount(
    document.getElementById('nav-desktop'),
    ...NAV.map((n) => el('a', { href: '#' + n.path, class: active(n.path) ? 'active' : '' }, n.label))
  );

  mount(
    document.getElementById('nav-mobile'),
    ...NAV.map((n) =>
      el('a', { href: '#' + n.path, class: active(n.path) ? 'active' : '' },
        el('span', { class: 'ic' }, icon(n.icon, { size: 21, stroke: 1.6 })),
        el('span', {}, n.label))
    )
  );
}

// ─── Поиск в шапке: подсказки по позициям и кодам мест ───────────────────────
function buildHeaderSearch() {
  const input = el('input', {
    class: 'search-input',
    type: 'search',
    placeholder: 'Найти деталь или код места…',
    autocomplete: 'off',
    enterkeyhint: 'search'
  });
  const drop = el('div', { class: 'suggest', style: { display: 'none' } });

  const hide = () => {
    drop.style.display = 'none';
  };

  const runSuggest = debounce(async () => {
    const q = input.value.trim();
    if (q.length < 2) return hide();
    try {
      const loc = store.locByCode(q);
      const items = await api.suggestItems(q);
      const rows = [];
      if (loc) {
        rows.push(
          el('div', { class: 'suggest-item', onclick: () => { hide(); input.blur(); go('/l/' + loc.id); } },
            el('span', { class: 'code-chip' }, loc.code),
            el('span', {}, loc.name || 'Место'))
        );
      }
      for (const it of items) {
        rows.push(
          el('div', { class: 'suggest-item', onclick: () => { hide(); input.blur(); go('/i/' + it.id); } },
            itemIcon(it),
            el('div', { class: 'item-main' },
              el('div', { class: 'item-name' }, it.name),
              el('div', { class: 'item-meta' },
                it.location_codes ? el('span', { class: 'code-chip muted' }, it.location_codes) : el('span', {}, 'без места'))),
            el('div', { class: 'item-qty' }, String(it.total_qty)))
        );
      }
      if (!rows.length) rows.push(el('div', { class: 'suggest-empty' }, 'Ничего не найдено'));
      mount(drop, ...rows);
      drop.style.display = '';
    } catch {
      hide();
    }
  }, 200);

  input.addEventListener('input', runSuggest);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      hide();
      input.blur();
      go('/search?q=' + encodeURIComponent(input.value.trim()));
    }
    if (e.key === 'Escape') hide();
  });
  input.addEventListener('blur', () => setTimeout(hide, 180));

  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement.tagName)) {
      e.preventDefault();
      input.focus();
    }
  });

  mount(document.getElementById('header-search'),
    el('span', { class: 'search-icon' }, icon('search', { size: 16 })), input, drop);
}

// ─── Запуск ──────────────────────────────────────────────────────────────────
function boot() {
  document.documentElement.dataset.theme = store.theme;
  mount(document.querySelector('.logo-mark'), icon('logo', { size: 16, filled: true }));
  mount(document.getElementById('btn-scan'), icon('scan'));
  mount(document.getElementById('fab'), icon('plus', { size: 24, stroke: 2 }));
  buildHeaderSearch();

  const quick = () => openQuickAdd({ onSaved: () => render() });
  document.getElementById('btn-quick-add').onclick = () => go('/intake');
  document.getElementById('fab').onclick = quick;
  document.getElementById('btn-scan').onclick = () => openScanner();

  window.addEventListener('hashchange', render);
  render();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
}

window.addEventListener('unhandledrejection', (e) => {
  if (e.reason && e.reason.message) toast(e.reason.message, 'err');
});

boot();
