// ─── Поиск и фильтры по позициям ────────────────────────────────────────────
import { el, mount, debounce } from '../util.js';
import { api } from '../api.js';
import { store } from '../store.js';
import { itemRow, emptyState, locationSelect } from '../components.js';
import { openItemEditor } from './item.js';

export default async function searchView({ params, go }) {
  const state = {
    q: params.get('q') || '',
    category_id: params.get('category') || '',
    location_id: params.get('location') || '',
    low: params.get('low') === '1',
    unplaced: params.get('unplaced') === '1',
    sort: params.get('sort') || ''
  };

  const input = el('input', { class: 'input input-lg', placeholder: 'Что ищем? «резистор 10к», «M3», «SUP-0004»…', value: state.q, autocomplete: 'off', enterkeyhint: 'search' });
  const results = el('div', {});
  const counter = el('p', { class: 'muted small' }, 'Загрузка…');

  const chips = el('div', { class: 'chips' });
  const locFilter = locationSelect(state.location_id, {
    emptyLabel: '— во всех местах —',
    onchange: (v) => { state.location_id = v; run(); }
  });

  function drawChips() {
    const chip = (label, active, onclick, color) =>
      el('div', { class: 'chip' + (active ? ' active' : ''), onclick },
        color ? el('span', { class: 'dot', style: { background: color } }) : null,
        label);

    mount(chips,
      chip('Мало осталось', state.low, () => { state.low = !state.low; run(); }),
      chip('Без места', state.unplaced, () => { state.unplaced = !state.unplaced; run(); }),
      ...store.categories
        .filter((c) => c.item_count > 0)
        .map((c) => chip(`${c.name} · ${c.item_count}`, String(c.id) === String(state.category_id),
          () => { state.category_id = String(c.id) === String(state.category_id) ? '' : String(c.id); run(); }, c.color)));
  }

  function syncUrl() {
    const p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.category_id) p.set('category', state.category_id);
    if (state.location_id) p.set('location', state.location_id);
    if (state.low) p.set('low', '1');
    if (state.unplaced) p.set('unplaced', '1');
    if (state.sort) p.set('sort', state.sort);
    history.replaceState(null, '', '#/search' + (p.toString() ? '?' + p.toString() : ''));
  }

  async function run() {
    drawChips();
    syncUrl();
    mount(counter, 'Ищем…');
    const data = await api.items({
      q: state.q,
      category_id: state.category_id,
      location_id: state.location_id,
      low: state.low ? 1 : '',
      unplaced: state.unplaced ? 1 : '',
      sort: state.sort,
      limit: 300
    });
    mount(counter, `Найдено: ${data.total}`);
    if (!data.items.length) {
      mount(results, emptyState('search', state.q ? `По запросу «${state.q}» ничего нет` : 'Пока ничего не добавлено',
        el('button', { class: 'btn btn-primary', style: { marginTop: '12px' }, onclick: () => openItemEditor({ onSaved: run }) }, '+ Новая позиция')));
      return;
    }
    mount(results, ...data.items.map((it) => itemRow(it, { onclick: () => go('/i/' + it.id) })));
  }

  const runDebounced = debounce(() => { state.q = input.value.trim(); run(); }, 260);
  input.addEventListener('input', runDebounced);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      state.q = input.value.trim();
      run();
    }
  });

  const sortSelect = el('select', { class: 'select', onchange: (e) => { state.sort = e.target.value; run(); } },
    el('option', { value: '' }, 'Сначала недавние'),
    el('option', { value: 'name' }, 'По названию'),
    el('option', { value: 'qty' }, 'По количеству'),
    el('option', { value: 'new' }, 'Сначала новые'));
  sortSelect.value = state.sort;

  await run();
  setTimeout(() => input.focus(), 50);

  return el('div', {},
    el('div', { class: 'section-title', style: { marginTop: 0 } },
      el('div', {}, el('h1', {}, 'Поиск'), counter),
      el('button', { class: 'btn btn-primary', onclick: () => openItemEditor({ onSaved: run }) }, '+ Позиция')),
    el('div', { class: 'field' }, input),
    chips,
    el('div', { class: 'row row-wrap filters-row', style: { marginBottom: '14px' } }, locFilter, sortSelect),
    results);
}
