// ─── Шторка содержимого ячейки ──────────────────────────────────────────────
// Заглянуть в ящик и закрыть, не уходя со страницы органайзера: на телефоне
// переход в ячейку с возвратом «назад» превращает разбор мелочёвки в беготню.
import { el, mount, openModal, toast, fmtQty, KIND_NAME } from '../util.js';
import { icon, kindIcon } from '../icons.js';
import { api } from '../api.js';
import { store } from '../store.js';
import { emptyState, itemIcon } from '../components.js';
import { openQuickAdd } from '../quickadd.js';
import { openSetQtyDialog, openMoveDialog, bumpQty } from './stock-actions.js';

export function openCellSheet({ locationId, go, onChanged }) {
  const body = el('div', {}, el('div', { class: 'spinner' }));
  const stack = [];
  let currentId = Number(locationId);
  let changed = false;

  const known = store.loc(currentId);

  const { close, modal } = openModal({
    title: known ? known.code : 'Ячейка',
    body,
    actions: (done) => [
      el('button', {
        class: 'btn btn-ghost',
        onclick: () => { finish(done); go('/l/' + currentId); }
      }, 'Открыть страницу'),
      el('button', {
        class: 'btn btn-primary',
        onclick: () => openQuickAdd({ locationId: currentId, onSaved: () => { changed = true; draw(); } })
      }, '+ Положить сюда')
    ],
    onClose: () => { if (changed && onChanged) onChanged(); }
  });

  function finish(done) {
    done();
  }

  function setTitle(text) {
    const h = modal.querySelector('.modal-head h2');
    if (h) h.textContent = text;
  }

  async function open(id, remember = true) {
    if (remember && id !== currentId) stack.push(currentId);
    currentId = Number(id);
    await draw();
  }

  async function draw() {
    const loc = await api.location(currentId);
    setTitle(loc.code);

    const nested = loc.children || [];

    mount(body,
      // ─── Шапка ячейки ───────────────────────────────────────────────────
      el('div', { class: 'sheet-head' },
        stack.length
          ? el('button', {
            class: 'btn btn-icon btn-ghost', title: 'Назад',
            onclick: async () => { currentId = stack.pop(); await draw(); }
          }, icon('chevron', { size: 16, cls: 'flip' }))
          : null,
        el('span', { class: 'kind-ico' }, kindIcon(loc.kind, { size: 18 })),
        el('div', { class: 'item-main' },
          el('div', { class: 'item-name' }, loc.name || KIND_NAME[loc.kind]),
          el('div', { class: 'item-meta' },
            el('span', { class: 'code-chip' }, loc.code),
            el('span', {}, `${loc.item_count_deep} позиц. · ${fmtQty(loc.qty_deep)} шт`))),
        el('button', {
          class: 'btn btn-icon btn-ghost', title: 'Подписать ячейку',
          onclick: () => renameCell(loc)
        }, icon('edit', { size: 16 }))),

      // ─── Вложенные коробочки ────────────────────────────────────────────
      nested.length
        ? el('div', {},
          el('div', { class: 'sheet-label' }, 'Внутри'),
          ...nested.map((c) =>
            el('div', { class: 'item-row', onclick: () => open(c.id) },
              el('span', { class: 'kind-ico' }, kindIcon(c.kind, { size: 17 })),
              el('div', { class: 'item-main' },
                el('div', { class: 'item-name' }, c.name || KIND_NAME[c.kind]),
                el('div', { class: 'item-meta' }, el('span', { class: 'code-chip muted' }, c.code))),
              el('div', { class: 'small muted' }, `${c.item_count_deep} позиц.`),
              icon('chevron', { size: 14 }))))
        : null,

      // ─── Содержимое ─────────────────────────────────────────────────────
      loc.stock.length
        ? el('div', {},
          el('div', { class: 'sheet-label' }, 'Лежит здесь'),
          ...loc.stock.map((s) => stockRow(loc, s)))
        : nested.length
          ? null
          : emptyState('cell', 'Ящик пустой'));
  }

  function stockRow(loc, s) {
    const item = { ...s, total_qty: s.qty };
    return el('div', { class: 'item-row' },
      itemIcon(s),
      el('div', {
        class: 'item-main', style: { cursor: 'pointer' },
        onclick: () => { finish(close); go('/i/' + s.id); }
      },
        el('div', { class: 'item-name' }, s.name),
        el('div', { class: 'item-meta' },
          s.sku ? el('span', { class: 'mono' }, s.sku) : null,
          s.category_name ? el('span', {}, s.category_name) : null)),
      el('div', { class: 'qty-stepper' },
        el('button', {
          title: 'Убрать одну',
          onclick: async () => { await bumpQty({ item, locationId: loc.id, delta: -1 }); changed = true; draw(); }
        }, icon('minus', { size: 16 })),
        el('span', {
          class: 'item-qty mono', style: { minWidth: '48px', textAlign: 'center', cursor: 'pointer' },
          title: 'Указать точное количество',
          onclick: () => openSetQtyDialog({
            item, locationId: loc.id, current: s.qty,
            onDone: () => { changed = true; draw(); }
          })
        }, fmtQty(s.qty)),
        el('button', {
          title: 'Добавить одну',
          onclick: async () => { await bumpQty({ item, locationId: loc.id, delta: 1 }); changed = true; draw(); }
        }, icon('plus', { size: 16 })),
        el('button', {
          title: 'Переместить',
          onclick: () => openMoveDialog({
            item, fromLocationId: loc.id, maxQty: s.qty,
            onDone: () => { changed = true; draw(); }
          })
        }, icon('right', { size: 16 }))));
  }

  /** Подпись ячейки правится прямо здесь — это самая частая правка. */
  function renameCell(loc) {
    const input = el('input', { class: 'input input-lg', value: loc.name || '', placeholder: 'Например: Резисторы 0805' });
    const dlg = openModal({
      title: 'Подпись ' + loc.code,
      body: el('div', { class: 'field' }, input),
      actions: (done) => [
        el('button', { class: 'btn btn-ghost', onclick: done }, 'Отмена'),
        el('button', {
          class: 'btn btn-primary',
          onclick: async () => {
            await api.updateLocation(loc.id, { name: input.value.trim() });
            store.invalidate();
            await store.load(true);
            toast('Подпись сохранена');
            changed = true;
            done();
            draw();
          }
        }, 'Сохранить')
      ]
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') dlg.modal.querySelector('.btn-primary').click();
    });
  }

  draw();
  return { close };
}
