// ─── Карточка места хранения ────────────────────────────────────────────────
import { el, mount, toast, confirmDialog, fmtQty, KIND_NAME, openModal } from '../util.js';
import { icon, kindIcon } from '../icons.js';
import { api, guard } from '../api.js';
import { store } from '../store.js';
import { itemRow, emptyState } from '../components.js';
import { openQuickAdd } from '../quickadd.js';
import { openLocationEditor } from './location-editor.js';
import { openLabelDialog } from './labels-dialog.js';
import { openMoveDialog, openSetQtyDialog, bumpQty } from './stock-actions.js';
import { openCellSheet } from './cell-sheet.js';

export default async function locationView({ args, go }) {
  const key = args[0];
  let id = /^\d+$/.test(key) ? Number(key) : null;
  if (!id) {
    const cached = store.locByCode(key);
    id = cached ? cached.id : (await api.locationByCode(key)).id;
  }

  const root = el('div', {});
  await draw();
  return root;

  async function reload() {
    store.invalidate();
    await store.load(true);
    await draw();
  }

  async function draw() {
    const loc = await api.location(id);

    const cells = loc.children.filter((c) => c.kind === 'cell');
    const others = loc.children.filter((c) => c.kind !== 'cell');

    mount(root,
      // ─── Хлебные крошки ─────────────────────────────────────────────────
      el('div', { class: 'breadcrumbs' },
        el('a', { href: '#/places' }, 'Места'),
        ...loc.breadcrumbs.flatMap((b) => [
          el('span', {}, '/'),
          el('a', { href: '#/l/' + b.id }, b.name || b.code)
        ]),
        el('span', {}, '/'),
        el('span', { class: 'mono' }, loc.code)),

      // ─── Заголовок ──────────────────────────────────────────────────────
      el('div', { class: 'section-title', style: { marginTop: 0, alignItems: 'flex-start' } },
        el('div', {},
          el('div', { class: 'row' },
            el('span', { class: 'kind-ico lg' }, kindIcon(loc.kind, { size: 24 })),
            el('h1', {}, loc.name || KIND_NAME[loc.kind]),
            el('span', { class: 'code-chip' }, loc.code)),
          el('p', { class: 'muted small' },
            `${KIND_NAME[loc.kind]} · внутри ${loc.item_count_deep} позиц. · ${fmtQty(loc.qty_deep)} шт`)),
        el('div', { class: 'row row-wrap' },
          el('button', { class: 'btn btn-primary', onclick: () => openQuickAdd({ locationId: loc.id, onSaved: reload }) }, '+ Положить сюда'),
          el('button', { class: 'btn', onclick: () => openLabelDialog({ location: loc }) }, 'Этикетки'),
          el('button', { class: 'btn btn-icon', title: 'Правка', onclick: () => openLocationEditor({ location: loc, onSaved: reload }) }, icon('edit')),
          el('button', { class: 'btn btn-icon', title: 'Ещё', onclick: (e) => moreMenu(e, loc) }, icon('more')))),

      loc.notes ? el('div', { class: 'card small muted', style: { marginBottom: '12px' } }, loc.notes) : null,

      // ─── Сетка ящичков ──────────────────────────────────────────────────
      cells.length ? organizerGrid(loc, cells) : null,

      // ─── Вложенные места ────────────────────────────────────────────────
      others.length
        ? el('div', {},
          el('div', { class: 'section-title' },
            el('h2', {}, 'Внутри'),
            el('button', { class: 'btn btn-sm', onclick: () => openLocationEditor({ parentId: loc.id, onSaved: reload }) }, '+ Место')),
          el('div', { class: 'grid-cards' },
            ...others.map((c) =>
              el('div', { class: 'card', style: { cursor: 'pointer' }, onclick: () => go('/l/' + c.id) },
                el('div', { class: 'card-head' },
                  el('span', { class: 'kind-ico' }, kindIcon(c.kind, { size: 20 })),
                  el('div', { class: 'item-main' },
                    el('div', { class: 'card-title' }, c.name || KIND_NAME[c.kind]),
                    el('div', { class: 'card-sub' }, el('span', { class: 'code-chip' }, c.code)))),
                el('div', { class: 'card-foot small muted' },
                  `${c.children_count ? c.children_count + ' мест · ' : ''}${c.item_count_deep} позиц.`)))))
        : !cells.length
          ? el('div', { class: 'row', style: { margin: '12px 0' } },
            el('button', { class: 'btn btn-sm', onclick: () => openLocationEditor({ parentId: loc.id, onSaved: reload }) }, '+ Место внутри'))
          : null,

      // ─── Содержимое ─────────────────────────────────────────────────────
      el('div', {},
        el('div', { class: 'section-title' },
          el('h2', {}, 'Лежит здесь'),
          el('div', { class: 'row' },
            loc.stock.length
              ? el('button', { class: 'btn btn-sm', onclick: () => inventoryMode(loc) }, 'Инвентаризация')
              : null,
            el('button', { class: 'btn btn-sm', onclick: () => go('/intake?loc=' + loc.id) }, 'Списком…'))),
        loc.stock.length
          ? el('div', {}, ...loc.stock.map((s) => stockRow(loc, s)))
          : emptyState('cell', 'Здесь пока пусто',
            el('button', { class: 'btn btn-primary', style: { marginTop: '12px' }, onclick: () => openQuickAdd({ locationId: loc.id, onSaved: reload }) }, '+ Положить сюда'))));
  }

  // ─── Визуальная сетка органайзера ─────────────────────────────────────────
  function organizerGrid(loc, cells) {
    const rowsConfig = loc.grid_rows || [];
    const byRow = new Map();
    for (const c of cells) {
      const r = c.row_index ?? 0;
      if (!byRow.has(r)) byRow.set(r, []);
      byRow.get(r).push(c);
    }
    const rowIndexes = [...byRow.keys()].sort((a, b) => a - b);

    return el('div', {},
      el('div', { class: 'section-title' },
        el('h2', {}, 'Ящички'),
        el('span', { class: 'muted small' }, `${cells.length} шт · заполнено ${cells.filter((c) => c.item_count_deep > 0).length}`)),
      el('div', { class: 'organizer-scroll' }, el('div', { class: 'organizer' },
        ...rowIndexes.map((r) => {
          const list = byRow.get(r).sort((a, b) => (a.col_index ?? 0) - (b.col_index ?? 0));
          const cols = rowsConfig[r] || list.length;
          // minmax не даёт ящику схлопнуться в нечитаемую полоску на телефоне —
          // вместо этого вся сетка уезжает в горизонтальную прокрутку
          return el('div', { class: 'organizer-row', style: { gridTemplateColumns: `repeat(${cols}, minmax(58px, 1fr))` } },
            ...list.map((c) =>
              el('div', {
                class: 'drawer' + (c.item_count_deep > 0 ? ' filled' : ''),
                title: c.code + (c.name ? ' · ' + c.name : ''),
                // шторка вместо перехода: заглянул в ящик и закрыл, не теряя сетку
                onclick: () => openCellSheet({ locationId: c.id, go, onChanged: reload })
              },
                el('span', { class: 'd-code' }, c.segment),
                c.name ? el('span', { class: 'd-name' }, c.name) : null,
                c.item_count_deep ? el('span', { class: 'd-count' }, `${c.item_count_deep} поз.`) : null)));
        }))));
  }

  // ─── Строка содержимого с быстрым изменением количества ───────────────────
  function stockRow(loc, s) {
    const item = { ...s, id: s.id, total_qty: s.qty };
    const right = el('div', { class: 'qty-stepper', onclick: (e) => e.stopPropagation() },
      el('button', { title: 'Убрать одну', onclick: async () => { await bumpQty({ item, locationId: loc.id, delta: -1 }); toast('−1 ' + s.name); draw(); } }, icon('minus', { size: 16 })),
      el('span', {
        class: 'item-qty mono',
        style: { minWidth: '52px', textAlign: 'center', cursor: 'pointer' },
        title: 'Указать точное количество',
        onclick: () => openSetQtyDialog({ item, locationId: loc.id, current: s.qty, onDone: draw })
      }, fmtQty(s.qty)),
      el('button', { title: 'Добавить одну', onclick: async () => { await bumpQty({ item, locationId: loc.id, delta: 1 }); draw(); } }, icon('plus', { size: 16 })),
      el('button', { title: 'Переместить', onclick: () => openMoveDialog({ item, fromLocationId: loc.id, maxQty: s.qty, onDone: draw }) }, icon('right')));

    return itemRow(
      { ...s, total_qty: s.qty, location_codes: null, tag_list: s.tags ? s.tags.split(',').filter(Boolean) : [] },
      { onclick: () => go('/i/' + s.id), right }
    );
  }

  // ─── Инвентаризация: вписал фактические числа — записал разом ─────────────
  function inventoryMode(loc) {
    const inputs = new Map();
    const body = el('div', {},
      el('p', { class: 'small muted', style: { marginBottom: '12px' } },
        'Пересчитайте содержимое и впишите фактические количества. Разница попадёт в журнал.'),
      ...loc.stock.map((s) => {
        const input = el('input', { class: 'input', type: 'number', step: 'any', value: String(s.qty), style: { maxWidth: '110px' }, inputmode: 'decimal' });
        inputs.set(s.id, input);
        return el('div', { class: 'row', style: { marginBottom: '8px' } },
          el('div', { class: 'item-main' },
            el('div', { class: 'item-name' }, s.name),
            el('div', { class: 'item-meta' }, `было ${fmtQty(s.qty)} ${s.unit || 'шт'}`)),
          input);
      }));

    openModal({
      title: 'Инвентаризация ' + loc.code,
      wide: true,
      body,
      actions: (done) => [
        el('button', { class: 'btn btn-ghost', onclick: done }, 'Отмена'),
        el('button', {
          class: 'btn btn-primary',
          onclick: async () => {
            const entries = [...inputs.entries()].map(([itemId, input]) => ({ item_id: itemId, qty: Number(input.value) || 0 }));
            const r = await guard(api.countStock({ location_id: loc.id, entries }));
            toast(r.changed.length ? `Обновлено позиций: ${r.changed.length}` : 'Расхождений нет');
            done();
            reload();
          }
        }, 'Записать')
      ]
    });
  }

  // ─── Дополнительные действия ──────────────────────────────────────────────
  function moreMenu(e, loc) {
    openModal({
      title: 'Действия с местом',
      body: el('div', {},
        el('button', { class: 'btn', style: { width: '100%', marginBottom: '8px' }, onclick: () => openLocationEditor({ parentId: loc.id, onSaved: reload }) }, '+ Создать место внутри'),
        el('button', { class: 'btn', style: { width: '100%', marginBottom: '8px' }, onclick: () => openLabelDialog({ location: loc }) }, 'Печать этикеток'),
        el('button', {
          class: 'btn btn-danger', style: { width: '100%' },
          onclick: async () => {
            const ok = await confirmDialog(`Удалить «${loc.name || loc.code}» вместе со всеми вложенными местами? Позиции останутся, но потеряют место.`);
            if (!ok) return;
            try {
              await api.deleteLocation(loc.id);
            } catch (err) {
              if (err.status === 409) {
                const force = await confirmDialog(err.message + ' Удалить всё равно?', { okText: 'Удалить' });
                if (!force) return;
                await guard(api.deleteLocation(loc.id, true));
              } else throw err;
            }
            toast('Место удалено');
            store.invalidate();
            go(loc.breadcrumbs.length ? '/l/' + loc.breadcrumbs[loc.breadcrumbs.length - 1].id : '/places');
          }
        }, 'Удалить место')),
      actions: (done) => [el('button', { class: 'btn btn-ghost', onclick: done }, 'Закрыть')]
    });
    void e;
  }
}
