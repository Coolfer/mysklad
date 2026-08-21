// ─── Печать этикеток ────────────────────────────────────────────────────────
import { el, openModal } from '../util.js';
import { store } from '../store.js';

export function openLabelDialog({ location }) {
  const size = store.labelSize;
  const w = el('input', { class: 'input', type: 'number', value: String(size.w), min: '15', max: '120' });
  const h = el('input', { class: 'input', type: 'number', value: String(size.h), min: '8', max: '80' });

  const scope = el('select', { class: 'select' },
    el('option', { value: 'children' }, 'Все места внутри (ячейки/коробки)'),
    el('option', { value: 'subtree' }, 'Это место и всё внутри, включая вложенное'),
    el('option', { value: 'self' }, 'Только это место'));

  const withQr = el('input', { type: 'checkbox', checked: true });
  const withName = el('input', { type: 'checkbox', checked: true });
  const withPath = el('input', { type: 'checkbox' });

  const check = (input, label) =>
    el('label', { class: 'row', style: { cursor: 'pointer', marginBottom: '8px' } }, input, el('span', {}, label));

  openModal({
    title: 'Этикетки',
    body: el('div', {},
      el('p', { class: 'small muted', style: { marginBottom: '12px' } },
        'Откроется страница для печати. QR ведёт на карточку места — навёл камерой и сразу видишь содержимое.'),
      el('div', { class: 'field' }, el('label', {}, 'Что печатаем'), scope),
      el('div', { class: 'field-row' },
        el('div', { class: 'field' }, el('label', {}, 'Ширина, мм'), w),
        el('div', { class: 'field' }, el('label', {}, 'Высота, мм'), h)),
      check(withQr, 'QR-код'),
      check(withName, 'Название места'),
      check(withPath, 'Родительское хранилище')),
    actions: (done) => [
      el('button', { class: 'btn btn-ghost', onclick: done }, 'Отмена'),
      el('button', {
        class: 'btn btn-primary',
        onclick: () => {
          store.labelSize = { w: Number(w.value) || 50, h: Number(h.value) || 20 };
          const params = new URLSearchParams({
            location_id: String(location.id),
            scope: scope.value,
            w: String(Number(w.value) || 50),
            h: String(Number(h.value) || 20),
            qr: withQr.checked ? '1' : '0',
            name: withName.checked ? '1' : '0',
            path: withPath.checked ? '1' : '0'
          });
          window.open('/api/labels/sheet?' + params.toString(), '_blank');
          done();
        }
      }, 'Открыть для печати')
    ]
  });
}
