// ─── Обзор ──────────────────────────────────────────────────────────────────
import { el, fmtDate, fmtQty } from '../util.js';
import { icon, kindIcon, MOVE_ICON_NAME } from '../icons.js';
import { api } from '../api.js';
import { store } from '../store.js';
import { itemRow, emptyState } from '../components.js';
import { openLocationEditor } from './location-editor.js';
import { openQuickAdd } from '../quickadd.js';

export default async function homeView({ go }) {
  const [stats, low, moves] = await Promise.all([
    api.stats(),
    api.items({ low: 1, limit: 6 }),
    api.movements({ limit: 8 })
  ]);

  const tile = (value, label, target, cls = '') =>
    el('div', { class: 'stat ' + cls, onclick: target ? () => go(target) : null },
      el('b', {}, String(value)), el('span', {}, label));

  const topLocations = store.locations
    .filter((l) => l.kind !== 'cell' && l.depth <= 1)
    .sort((a, b) => b.item_count_deep - a.item_count_deep)
    .slice(0, 8);

  if (!store.locations.length) {
    return el('div', {},
      el('h1', {}, 'Добро пожаловать'),
      el('p', { class: 'muted small' }, 'Склад пока пуст. Начните с органайзера — того самого, с рядами ящичков.'),
      el('div', { class: 'card', style: { marginTop: '16px' } },
        el('h2', {}, 'Шаг 1. Добавить хранилище'),
        el('p', { class: 'small muted', style: { marginBottom: '14px' } },
          'Можно выбрать готовую конфигурацию (44 ящика, 39, 24…) — ячейки и их коды создадутся сами.'),
        el('button', {
          class: 'btn btn-primary',
          onclick: () => openLocationEditor({ onSaved: (loc) => go('/l/' + loc.id) })
        }, '+ Создать хранилище')));
  }

  return el('div', {},
    el('h1', {}, 'Обзор'),
    el('p', { class: 'muted small' }, 'Всё, что лежит в мастерской, в одном месте'),

    el('div', { class: 'stat-row', style: { marginTop: '16px' } },
      tile(stats.items, 'позиций', '/search'),
      tile(fmtQty(stats.total_qty), 'штук всего', null),
      tile(stats.low, 'мало осталось', '/search?low=1', stats.low ? 'warn' : ''),
      tile(stats.unplaced, 'без места', '/search?unplaced=1'),
      tile(stats.cells, 'ячеек', '/places'),
      tile(stats.empty_cells, 'ячеек пустых', '/places')),

    el('div', { class: 'row row-wrap' },
      el('button', { class: 'btn btn-primary', onclick: () => openQuickAdd({ onSaved: () => go('/') }) }, '+ Добавить деталь'),
      el('button', { class: 'btn', onclick: () => openLocationEditor({ onSaved: (loc) => go('/l/' + loc.id) }) }, '+ Хранилище'),
      el('a', { class: 'btn', href: '#/places' }, 'Все места')),

    topLocations.length
      ? el('div', {},
        el('div', { class: 'section-title' }, el('h2', {}, 'Хранилища'), el('a', { class: 'btn btn-ghost btn-sm', href: '#/places' }, 'Все', icon('chevron', { size: 13 }))),
        el('div', { class: 'grid-cards' },
          ...topLocations.map((l) =>
            el('div', { class: 'card', style: { cursor: 'pointer' }, onclick: () => go('/l/' + l.id) },
              el('div', { class: 'card-head' },
                el('span', { class: 'kind-ico' }, kindIcon(l.kind, { size: 20 })),
                el('div', { class: 'item-main' },
                  el('div', { class: 'card-title' }, l.name || l.code),
                  el('div', { class: 'card-sub' }, el('span', { class: 'code-chip' }, l.code)))),
              el('div', { class: 'card-foot small muted' },
                `${l.children_count} мест · ${l.item_count_deep} позиц. · ${fmtQty(l.qty_deep)} шт`)))))
      : null,

    low.items.length
      ? el('div', {},
        el('div', { class: 'section-title' },
          el('h2', {}, 'Пора докупить'),
          el('a', { class: 'btn btn-ghost btn-sm', href: '#/search?low=1' }, 'Все', icon('chevron', { size: 13 }))),
        ...low.items.map((it) => itemRow(it, { onclick: () => go('/i/' + it.id) })))
      : null,

    el('div', {},
      el('div', { class: 'section-title' },
        el('h2', {}, 'Последние движения'),
        el('a', { class: 'btn btn-ghost btn-sm', href: '#/history' }, 'Журнал', icon('chevron', { size: 13 }))),
      moves.length
        ? el('div', { class: 'card' },
          ...moves.map((m, i) =>
            el('div', {},
              i ? el('div', { class: 'divider' }) : null,
              el('div', { class: 'row', style: { cursor: m.item_id ? 'pointer' : 'default' }, onclick: m.item_id ? () => go('/i/' + m.item_id) : null },
                el('span', { class: 'move-ico ' + m.kind }, icon(MOVE_ICON_NAME[m.kind] || 'dot', { size: 16 })),
                el('div', { class: 'item-main' },
                  el('div', { class: 'small' }, m.item_name || 'позиция удалена'),
                  el('div', { class: 'item-meta' }, moveText(m))),
                el('div', { class: 'small muted' }, fmtDate(m.created_at))))))
        : emptyState('history', 'Движений пока не было')));
}


export function moveText(m) {
  const q = fmtQty(m.qty);
  if (m.kind === 'move') return `${q} · ${m.from_code || '?'} → ${m.to_code || '?'}`;
  if (m.kind === 'in') return `+${q} → ${m.to_code || 'без места'}`;
  if (m.kind === 'out') return `−${q} из ${m.from_code || 'без места'}`;
  if (m.kind === 'count') return `инвентаризация · ${m.to_code || m.from_code || ''}`;
  if (m.kind === 'create') return 'создана позиция';
  return `${q}`;
}
