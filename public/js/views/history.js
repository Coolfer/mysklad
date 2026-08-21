// ─── Журнал движений ────────────────────────────────────────────────────────
import { el, mount, fmtDate } from '../util.js';
import { api } from '../api.js';
import { emptyState } from '../components.js';
import { moveText } from './home.js';
import { icon, MOVE_ICON_NAME } from '../icons.js';

export default async function historyView({ go }) {
  const moves = await api.movements({ limit: 200 });

  const byDay = new Map();
  for (const m of moves) {
    const day = String(m.created_at || '').slice(0, 10);
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(m);
  }

  const body = el('div', {});
  if (!moves.length) {
    mount(body, emptyState('history', 'Движений пока не было'));
  } else {
    mount(body,
      ...[...byDay.entries()].map(([day, list]) =>
        el('div', {},
          el('div', { class: 'section-title' }, el('h2', {}, formatDay(day))),
          el('div', { class: 'card' },
            ...list.map((m, i) =>
              el('div', {},
                i ? el('div', { class: 'divider' }) : null,
                el('div', {
                  class: 'row',
                  style: { cursor: m.item_id ? 'pointer' : 'default' },
                  onclick: m.item_id ? () => go('/i/' + m.item_id) : null
                },
                  el('span', { class: 'move-ico ' + m.kind }, icon(MOVE_ICON_NAME[m.kind] || 'dot', { size: 17 })),
                  el('div', { class: 'item-main' },
                    el('div', { class: 'item-name' }, m.item_name || 'позиция удалена'),
                    el('div', { class: 'item-meta' },
                      el('span', {}, moveText(m)),
                      m.note ? el('span', { class: 'tag' }, m.note) : null)),
                  el('div', { class: 'small muted' }, fmtDate(m.created_at).replace(/^сегодня /, ''))))))))
    );
  }

  return el('div', {},
    el('h1', {}, 'Журнал'),
    el('p', { class: 'muted small' }, 'Что, куда и когда переезжало — последние 200 операций'),
    body);
}

function formatDay(day) {
  const d = new Date(day + 'T00:00:00');
  if (isNaN(d)) return day;
  const today = new Date().toDateString();
  const yesterday = new Date(Date.now() - 864e5).toDateString();
  if (d.toDateString() === today) return 'Сегодня';
  if (d.toDateString() === yesterday) return 'Вчера';
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
}
