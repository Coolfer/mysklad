// ─── Карточка позиции ───────────────────────────────────────────────────────
import { el, mount, openModal, toast, confirmDialog, fmtQty, fmtDate } from '../util.js';
import { api, guard } from '../api.js';
import { store } from '../store.js';
import { categorySelect, attrsEditor, locationField, photoField } from '../components.js';
import { emptyState } from '../components.js';
import { openMoveDialog, openSetQtyDialog, bumpQty } from './stock-actions.js';
import { moveText } from './home.js';
import { icon, categoryIcon, MOVE_ICON_NAME } from '../icons.js';

export default async function itemView({ args, go }) {
  const id = Number(args[0]);
  const root = el('div', {});
  await draw();
  return root;

  async function reload() {
    store.invalidate();
    await draw();
  }

  async function draw() {
    const item = await api.item(id);
    const fields = (item.category && item.category.fields) || [];
    const attrRows = fields
      .map((f) => ({ label: f.label, value: item.attrs[f.key] }))
      .filter((r) => r.value != null && r.value !== '');

    // атрибуты, оставшиеся от других категорий, тоже показываем
    for (const [k, v] of Object.entries(item.attrs)) {
      if (!fields.some((f) => f.key === k) && v !== '') attrRows.push({ label: k, value: v });
    }

    mount(root,
      el('div', { class: 'breadcrumbs' },
        el('a', { href: '#/search' }, 'Позиции'),
        el('span', {}, '/'),
        el('span', { class: 'mono' }, item.sku || '')),

      el('div', { class: 'section-title', style: { marginTop: 0, alignItems: 'flex-start' } },
        el('div', {},
          el('div', { class: 'row' },
            item.photo
              ? el('span', {
                class: 'item-photo', title: 'Открыть фото',
                onclick: () => openModal({
                  title: item.name,
                  body: el('img', { src: item.photo, alt: '', style: { width: '100%', borderRadius: '12px' } })
                })
              }, el('img', { src: item.photo, alt: '' }))
              : el('span', { class: 'item-ico lg', style: { color: item.category_color || 'var(--text-3)' } },
                categoryIcon(item.category_icon, { size: 24 })),
            el('h1', {}, item.name)),
          el('p', { class: 'muted small' },
            [item.sku, item.category_name, item.tag_list.join(', ')].filter(Boolean).join(' · '))),
        el('div', { class: 'row row-wrap' },
          el('button', { class: 'btn btn-primary', onclick: () => openMoveDialog({ item, onDone: reload }) }, 'Разместить'),
          el('button', { class: 'btn btn-icon', title: 'Правка', onclick: () => openItemEditor({ item, onSaved: reload }) }, icon('edit')),
          el('button', {
            class: 'btn btn-icon btn-danger', title: 'Удалить',
            onclick: async () => {
              if (!(await confirmDialog(`Удалить позицию «${item.name}» вместе с остатками и историей?`))) return;
              await guard(api.deleteItem(item.id));
              toast('Удалено');
              store.invalidate();
              go('/search');
            }
          }, icon('trash'))),
      ),

      el('div', { class: 'stat-row' },
        el('div', { class: 'stat' + (item.low ? ' warn' : '') },
          el('b', {}, fmtQty(item.total_qty)), el('span', {}, 'всего ' + (item.unit || 'шт'))),
        el('div', { class: 'stat' }, el('b', {}, String(item.places.length)), el('span', {}, 'мест')),
        el('div', { class: 'stat' }, el('b', {}, fmtQty(item.min_qty)), el('span', {}, 'минимум')),
        item.price != null ? el('div', { class: 'stat' }, el('b', {}, String(item.price)), el('span', {}, 'цена, ₽')) : null),

      item.low
        ? el('div', { class: 'card', style: { borderColor: 'var(--yellow)', marginBottom: '12px' } },
          el('span', { class: 'small' }, `Остаток ниже минимума (${fmtQty(item.min_qty)}) — пора докупить`))
        : null,

      // ─── Где лежит ──────────────────────────────────────────────────────
      el('div', {},
        el('div', { class: 'section-title' }, el('h2', {}, 'Где лежит')),
        item.places.length
          ? el('div', {}, ...item.places.map((p) =>
            el('div', { class: 'item-row' },
              el('span', { class: 'code-chip', style: { cursor: 'pointer' }, onclick: () => go('/l/' + p.location_id) }, p.code),
              el('div', { class: 'item-main' },
                el('div', { class: 'item-name' }, p.name || ''),
                el('div', { class: 'item-meta' }, 'обновлено ' + fmtDate(p.updated_at))),
              el('div', { class: 'qty-stepper' },
                el('button', { title: 'Убрать одну', onclick: async () => { await bumpQty({ item, locationId: p.location_id, delta: -1 }); draw(); } }, icon('minus', { size: 16 })),
                el('span', {
                  class: 'item-qty mono', style: { minWidth: '52px', textAlign: 'center', cursor: 'pointer' },
                  onclick: () => openSetQtyDialog({ item, locationId: p.location_id, current: p.qty, onDone: reload })
                }, fmtQty(p.qty)),
                el('button', { title: 'Добавить одну', onclick: async () => { await bumpQty({ item, locationId: p.location_id, delta: 1 }); draw(); } }, icon('plus', { size: 16 })),
                el('button', { title: 'Переместить', onclick: () => openMoveDialog({ item, fromLocationId: p.location_id, maxQty: p.qty, onDone: reload }) }, icon('right'))))))
          : emptyState('box', 'Позиция ещё нигде не размещена',
            el('button', { class: 'btn btn-primary', style: { marginTop: '12px' }, onclick: () => openMoveDialog({ item, onDone: reload }) }, 'Указать место'))),

      // ─── Параметры ──────────────────────────────────────────────────────
      attrRows.length || item.description || item.link
        ? el('div', {},
          el('div', { class: 'section-title' }, el('h2', {}, 'Параметры')),
          el('div', { class: 'card' },
            ...attrRows.map((r, i) =>
              el('div', {},
                i ? el('div', { class: 'divider' }) : null,
                el('div', { class: 'row' },
                  el('span', { class: 'muted small', style: { minWidth: '140px' } }, r.label),
                  el('span', {}, String(r.value))))),
            item.description ? el('p', { class: 'small', style: { marginTop: '12px' } }, item.description) : null,
            item.link
              ? el('p', { style: { marginTop: '10px' } },
                el('a', { class: 'btn btn-sm', href: item.link, target: '_blank', rel: 'noopener' }, 'Даташит / ссылка', icon('right', { size: 14 })))
              : null))
        : null,

      // ─── История ────────────────────────────────────────────────────────
      el('div', {},
        el('div', { class: 'section-title' }, el('h2', {}, 'История')),
        item.history.length
          ? el('div', { class: 'card' },
            ...item.history.map((m, i) =>
              el('div', {},
                i ? el('div', { class: 'divider' }) : null,
                el('div', { class: 'row' },
                  el('span', { class: 'move-ico ' + m.kind }, icon(MOVE_ICON_NAME[m.kind] || 'dot', { size: 16 })),
                  el('div', { class: 'item-main' },
                    el('div', { class: 'small' }, moveText(m)),
                    m.note ? el('div', { class: 'item-meta' }, m.note) : null),
                  el('div', { class: 'small muted' }, fmtDate(m.created_at))))))
          : emptyState('history', 'Пока пусто')));
  }
}

/** Полная форма позиции. */
export function openItemEditor({ item = null, onSaved } = {}) {
  const isNew = !item;
  const name = el('input', { class: 'input', value: item ? item.name : '', placeholder: 'Название' });
  const sku = el('input', { class: 'input mono', value: item ? item.sku || '' : '', placeholder: 'создастся автоматически' });
  const tags = el('input', { class: 'input', value: item ? item.tags : '', placeholder: 'через запятую: smd, 0805' });
  const unit = el('input', { class: 'input', value: item ? item.unit : 'шт' });
  const minQty = el('input', { class: 'input', type: 'number', step: 'any', value: item ? String(item.min_qty) : '0' });
  const price = el('input', { class: 'input', type: 'number', step: 'any', value: item && item.price != null ? String(item.price) : '' });
  const link = el('input', { class: 'input', value: item ? item.link || '' : '', placeholder: 'https://…' });
  const description = el('textarea', { class: 'textarea', placeholder: 'Заметки' }, item ? item.description : '');
  const photo = photoField(item ? item.photo : null);

  const attrs = attrsEditor(item && item.category_id ? store.cat(item.category_id) : null, item ? item.attrs : {});
  const cat = categorySelect(item ? item.category_id : store.lastCategoryId, {
    onchange: (v) => attrs.setCategory(store.cat(v))
  });

  const place = isNew ? locationField(store.lastLocationId) : null;
  const qty = isNew ? el('input', { class: 'input', type: 'number', step: 'any', value: '1' }) : null;

  openModal({
    title: isNew ? 'Новая позиция' : 'Правка позиции',
    wide: true,
    body: el('div', {},
      el('div', { class: 'field' }, el('label', {}, 'Название'), name),
      el('div', { class: 'field-row' },
        el('div', { class: 'field' }, el('label', {}, 'Категория'), cat),
        el('div', { class: 'field' }, el('label', {}, 'Артикул'), sku)),
      attrs.node,
      isNew
        ? el('div', { class: 'field-row' },
          el('div', { class: 'field' }, el('label', {}, 'Куда положить'), place.node),
          el('div', { class: 'field' }, el('label', {}, 'Количество'), qty))
        : null,
      el('div', { class: 'field-row' },
        el('div', { class: 'field' }, el('label', {}, 'Единица'), unit),
        el('div', { class: 'field' }, el('label', {}, 'Минимальный остаток'), minQty)),
      el('div', { class: 'field-row' },
        el('div', { class: 'field' }, el('label', {}, 'Цена'), price),
        el('div', { class: 'field' }, el('label', {}, 'Теги'), tags)),
      el('div', { class: 'field' }, el('label', {}, 'Фото'), photo.node),
      el('div', { class: 'field' }, el('label', {}, 'Ссылка / даташит'), link),
      el('div', { class: 'field' }, el('label', {}, 'Описание'), description)),
    actions: (done) => [
      el('button', { class: 'btn btn-ghost', onclick: done }, 'Отмена'),
      el('button', {
        class: 'btn btn-primary',
        onclick: async () => {
          if (!name.value.trim()) return toast('Нужно название', 'err');
          const payload = {
            name: name.value.trim(),
            sku: sku.value.trim(),
            category_id: cat.value ? Number(cat.value) : null,
            attrs: attrs.read(),
            tags: tags.value.trim(),
            unit: unit.value.trim() || 'шт',
            min_qty: Number(minQty.value) || 0,
            price: price.value === '' ? null : Number(price.value),
            link: link.value.trim(),
            description: description.value,
            photo: photo.value()
          };
          if (isNew) {
            payload.location_id = place.select.value ? Number(place.select.value) : null;
            payload.qty = Number(qty.value) || 0;
          }
          const saved = isNew ? await guard(api.createItem(payload)) : await guard(api.updateItem(item.id, payload));
          toast('Сохранено');
          store.invalidate();
          done();
          if (onSaved) onSaved(saved);
        }
      }, 'Сохранить')
    ]
  });
}
