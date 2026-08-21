// ─── Диалоги операций с остатками ───────────────────────────────────────────
import { el, openModal, toast, fmtQty } from '../util.js';
import { api, guard } from '../api.js';
import { store } from '../store.js';
import { locationField } from '../components.js';

/** Переместить количество между местами. */
export function openMoveDialog({ item, fromLocationId = null, maxQty = null, onDone }) {
  const from = locationField(fromLocationId);
  const to = locationField(null);
  const qty = el('input', { class: 'input', type: 'number', step: 'any', value: maxQty != null ? String(maxQty) : '1', inputmode: 'decimal' });

  openModal({
    title: 'Переместить',
    body: el('div', {},
      el('p', { class: 'small muted', style: { marginBottom: '12px' } }, item.name),
      el('div', { class: 'field' }, el('label', {}, 'Откуда'), from.node),
      el('div', { class: 'field' }, el('label', {}, 'Куда'), to.node),
      el('div', { class: 'field' }, el('label', {}, 'Сколько'), qty)),
    actions: (done) => [
      el('button', { class: 'btn btn-ghost', onclick: done }, 'Отмена'),
      el('button', {
        class: 'btn btn-primary',
        onclick: async () => {
          if (!to.select.value) return toast('Выберите, куда перемещаем', 'err');
          await guard(api.move({
            item_id: item.id,
            from_location_id: from.select.value ? Number(from.select.value) : null,
            to_location_id: Number(to.select.value),
            qty: Number(qty.value) || 0
          }));
          toast('Перемещено');
          store.invalidate();
          done();
          if (onDone) onDone();
        }
      }, 'Переместить')
    ]
  });
}

/** Точное количество в конкретном месте (пересчёт). */
export function openSetQtyDialog({ item, locationId, current, onDone }) {
  const qty = el('input', { class: 'input input-lg', type: 'number', step: 'any', value: String(current), inputmode: 'decimal' });
  const loc = store.loc(locationId);

  openModal({
    title: 'Фактическое количество',
    body: el('div', {},
      el('p', { class: 'small muted', style: { marginBottom: '12px' } },
        `${item.name} · ${loc ? loc.code : ''} · было ${fmtQty(current)}`),
      el('div', { class: 'field' }, qty)),
    actions: (done) => [
      el('button', { class: 'btn btn-ghost', onclick: done }, 'Отмена'),
      el('button', {
        class: 'btn btn-primary',
        onclick: async () => {
          await guard(api.adjust({ item_id: item.id, location_id: locationId, set: Number(qty.value) || 0, note: 'Пересчёт' }));
          toast('Обновлено');
          store.invalidate();
          done();
          if (onDone) onDone();
        }
      }, 'Записать')
    ]
  });
}

/** Быстрое +/− без диалога. */
export async function bumpQty({ item, locationId, delta, onDone }) {
  await guard(api.adjust({ item_id: item.id, location_id: locationId, delta }));
  store.invalidate();
  if (onDone) onDone();
}
