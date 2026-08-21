// ─── Быстрое добавление: главный сценарий при разборе покупок ───────────────
import { el, mount, openModal, toast } from './util.js';
import { api, guard } from './api.js';
import { store } from './store.js';
import { itemAutocomplete, locationField, categorySelect, attrsEditor, qtyField } from './components.js';

export function openQuickAdd({ locationId = null, onSaved } = {}) {
  const startLocation = locationId || store.lastLocationId;
  let picked = null;

  const nameField = itemAutocomplete({
    placeholder: 'Название детали…',
    onPick: (item) => {
      picked = item;
      drawMode();
    }
  });

  const loc = locationField(startLocation, {
    onchange: (v) => {
      store.lastLocationId = v ? Number(v) : null;
    }
  });
  const qty = qtyField(1);
  const cat = categorySelect(store.lastCategoryId, {
    onchange: (v) => {
      store.lastCategoryId = v ? Number(v) : null;
      attrs.setCategory(store.cat(v));
    }
  });
  const attrs = attrsEditor(store.cat(store.lastCategoryId));

  const modeNote = el('div', { class: 'hint' });
  const newFields = el('div', {});

  function drawMode() {
    if (picked) {
      mount(modeNote,
        el('span', {}, 'Найдена позиция '),
        el('b', {}, picked.name),
        el('span', {}, ` — добавим количество к имеющимся ${picked.total_qty} ${picked.unit || 'шт'}`));
      newFields.style.display = 'none';
    } else {
      mount(modeNote, 'Новая позиция. Совпадение по названию подставится автоматически.');
      newFields.style.display = '';
    }
  }

  mount(newFields,
    el('div', { class: 'field' }, el('label', {}, 'Категория'), cat),
    attrs.node);
  drawMode();

  const body = el('div', {},
    el('div', { class: 'field' }, el('label', {}, 'Что кладём'), nameField.node, modeNote),
    el('div', { class: 'field-row' },
      el('div', { class: 'field' }, el('label', {}, 'Куда'), loc.node),
      el('div', { class: 'field' }, el('label', {}, 'Количество'), qty.node)),
    newFields,
    el('p', { class: 'hint hint-desktop' }, 'Ctrl+Enter — сохранить и сразу добавить следующую деталь')
  );

  async function save({ again }) {
    const name = nameField.input.value.trim();
    const locationValue = loc.select.value ? Number(loc.select.value) : null;
    const amount = qty.read();

    if (!name) return toast('Нужно название', 'err');
    if (picked && !locationValue) return toast('Для существующей позиции нужно указать место', 'err');

    if (picked) {
      await guard(api.adjust({ item_id: picked.id, location_id: locationValue, delta: amount, note: 'Быстрое добавление' }));
      toast(`+${amount} → ${picked.name}`);
    } else {
      const created = await guard(api.createItem({
        name,
        category_id: store.lastCategoryId || null,
        attrs: attrs.read(),
        location_id: locationValue,
        qty: amount
      }));
      toast(`Создано: ${created.name}${created.sku ? ' · ' + created.sku : ''}`);
    }

    store.invalidate();
    if (onSaved) onSaved();

    if (again) {
      picked = null;
      nameField.reset();
      qty.input.value = '1';
      drawMode();
      nameField.input.focus();
    }
    return true;
  }

  const { close } = openModal({
    title: 'Быстрое добавление',
    body,
    actions: (done) => [
      el('button', {
        class: 'btn btn-ghost',
        onclick: async () => {
          done();
          const { go } = await import('./app.js');
          go('/intake' + (loc.select.value ? '?loc=' + loc.select.value : ''));
        }
      }, 'Списком…'),
      el('button', { class: 'btn', onclick: () => save({ again: true }) }, 'Сохранить и ещё'),
      el('button', { class: 'btn btn-primary', onclick: async () => { if (await save({ again: false })) done(); } }, 'Сохранить')
    ]
  });

  body.addEventListener('keydown', async (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      await save({ again: true });
    } else if (e.key === 'Enter' && e.target === nameField.input) {
      // из поля названия Enter ведёт к количеству, а не сохраняет — чтобы не
      // терять выбор подсказки и успеть поправить число
      e.preventDefault();
      qty.input.focus();
      qty.input.select();
    } else if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA' && !e.isComposing) {
      e.preventDefault();
      if (await save({ again: false })) close();
    }
  });
}
