// ─── Переиспользуемые куски интерфейса ──────────────────────────────────────
import { el, mount, debounce, toast } from './util.js';
import { icon, categoryIcon } from './icons.js';
import { api, uploadPhoto } from './api.js';
import { store } from './store.js';

/** Выпадающий список мест с отступами по уровням вложенности. */
export function locationSelect(value, { onchange, allowEmpty = true, emptyLabel = '— без места —' } = {}) {
  const select = el('select', { class: 'select', onchange: onchange ? (e) => onchange(e.target.value) : null });
  const options = store.locationOptions();
  if (allowEmpty) select.append(el('option', { value: '' }, emptyLabel));
  for (const l of options) {
    select.append(
      el('option', { value: String(l.id) },
        `${'　'.repeat(l.depth)}${l.code}${l.name ? ' · ' + l.name : ''}`)
    );
  }
  select.value = value ? String(value) : '';
  return select;
}

/** Список мест + кнопка сканера рядом. */
export function locationField(value, { onchange } = {}) {
  const select = locationSelect(value, { onchange });
  const scanBtn = el('button', {
    class: 'btn btn-icon', type: 'button', title: 'Сканировать код места',
    onclick: async () => {
      const { openScanner } = await import('./scan.js');
      openScanner({
        pickLocation: true,
        onLocation: (loc) => {
          select.value = String(loc.id);
          if (onchange) onchange(String(loc.id));
        }
      });
    }
  }, icon('scan'));
  return { node: el('div', { class: 'row' }, select, scanBtn), select };
}

export function categorySelect(value, { onchange, allowEmpty = true } = {}) {
  const select = el('select', { class: 'select', onchange: onchange ? (e) => onchange(e.target.value) : null });
  if (allowEmpty) select.append(el('option', { value: '' }, '— без категории —'));
  for (const c of store.categories) {
    select.append(el('option', { value: String(c.id) }, c.name));
  }
  select.value = value ? String(value) : '';
  return select;
}

/** Редактор пользовательских полей категории. Возвращает { node, read, setCategory }. */
export function attrsEditor(category, values = {}) {
  const node = el('div', {});
  let current = category;
  let data = { ...values };

  function draw() {
    const fields = (current && current.fields) || [];
    if (!fields.length) {
      mount(node, el('p', { class: 'hint' }, current ? 'У категории нет дополнительных полей' : 'Выберите категорию, чтобы заполнить параметры'));
      return;
    }
    mount(
      node,
      el('div', { class: 'field-row' },
        ...fields.map((f) => {
          const id = 'attr-' + f.key;
          let input;
          if (f.type === 'select') {
            input = el('select', { class: 'select', id },
              el('option', { value: '' }, '—'),
              ...(f.options || []).map((o) => el('option', { value: o }, o)));
            input.value = data[f.key] || '';
          } else {
            input = el('input', {
              class: 'input', id,
              type: f.type === 'number' ? 'number' : 'text',
              step: f.type === 'number' ? 'any' : null,
              value: data[f.key] != null ? data[f.key] : '',
              placeholder: f.label
            });
          }
          input.addEventListener('input', () => { data[f.key] = input.value; });
          input.addEventListener('change', () => { data[f.key] = input.value; });
          return el('div', { class: 'field' }, el('label', { for: id }, f.label), input);
        }))
    );
  }

  draw();

  return {
    node,
    read: () => {
      const out = {};
      for (const [k, v] of Object.entries(data)) if (v !== '' && v != null) out[k] = v;
      return out;
    },
    setCategory(cat) {
      current = cat;
      draw();
    },
    setValues(v) {
      data = { ...v };
      draw();
    }
  };
}

/**
 * Поле с автодополнением по существующим позициям.
 * onPick(item|null) — выбрана существующая позиция либо сброшено на «новая».
 */
export function itemAutocomplete({ placeholder = 'Что кладём?', onPick, value = '' } = {}) {
  const input = el('input', { class: 'input input-lg', placeholder, autocomplete: 'off', value });
  const drop = el('div', { class: 'suggest', style: { display: 'none' } });
  const wrap = el('div', { style: { position: 'relative' } }, input, drop);
  let picked = null;

  const hide = () => { drop.style.display = 'none'; };

  const search = debounce(async () => {
    const q = input.value.trim();
    if (picked && picked.name !== q) {
      picked = null;
      if (onPick) onPick(null);
    }
    if (q.length < 2) return hide();
    try {
      const items = await api.suggestItems(q);
      if (!items.length) return hide();
      mount(drop, ...items.map((it) =>
        el('div', {
          class: 'suggest-item',
          onmousedown: (e) => {
            e.preventDefault();
            picked = it;
            input.value = it.name;
            hide();
            if (onPick) onPick(it);
          }
        },
          itemIcon(it),
          el('div', { class: 'item-main' },
            el('div', { class: 'item-name' }, it.name),
            el('div', { class: 'item-meta' },
              it.sku ? el('span', { class: 'mono' }, it.sku) : null,
              it.location_codes ? el('span', { class: 'code-chip muted' }, it.location_codes) : null)),
          el('div', { class: 'item-qty small muted' }, 'есть: ' + it.total_qty))
      ));
      drop.style.display = '';
    } catch {
      hide();
    }
  }, 180);

  input.addEventListener('input', search);
  input.addEventListener('blur', () => setTimeout(hide, 150));

  return { node: wrap, input, get picked() { return picked; }, reset() { picked = null; input.value = ''; } };
}

/** Поле количества с быстрыми кнопками. */
export function qtyField(value = 1) {
  const input = el('input', { class: 'input', type: 'number', step: 'any', value: String(value), inputmode: 'decimal' });
  const bump = (n) => el('button', {
    class: 'btn btn-sm', type: 'button',
    onclick: () => { input.value = String((Number(input.value) || 0) + n); }
  }, (n > 0 ? '+' : '') + n);
  return {
    node: el('div', { class: 'row' }, input, bump(1), bump(5), bump(10), bump(50)),
    input,
    read: () => Number(input.value) || 0
  };
}

/** Строка списка позиций. */
export function itemRow(item, { onclick, right } = {}) {
  const qtyClass = item.total_qty === 0 ? 'zero' : item.low ? 'low' : '';
  return el('div', { class: 'item-row', onclick },
    itemIcon(item),
    el('div', { class: 'item-main' },
      el('div', { class: 'item-name' }, item.name),
      el('div', { class: 'item-meta' },
        item.sku ? el('span', { class: 'mono' }, item.sku) : null,
        item.category_name ? el('span', {}, item.category_name) : null,
        item.location_codes
          ? el('span', { class: 'code-chip muted' }, item.location_codes)
          : el('span', { class: 'tag' }, 'без места'),
        ...(item.tag_list || []).slice(0, 3).map((t) => el('span', { class: 'tag' }, t)))),
    right || el('div', { class: 'item-qty ' + qtyClass }, String(item.total_qty), ' ', el('small', {}, item.unit || 'шт'))
  );
}

export function emptyState(iconName, text, action) {
  return el('div', { class: 'empty' },
    el('div', { class: 'big' }, icon(iconName, { size: 40, stroke: 1.4 })),
    el('div', {}, text),
    action || null);
}

/**
 * Картинка позиции в списках: фото, если оно есть, иначе значок категории.
 * Пустой рамки «фото нет» не показываем — фото есть далеко не у всего.
 */
export function itemIcon(item) {
  if (item.photo) {
    return el('span', { class: 'item-ico photo' }, el('img', { src: item.photo, alt: '', loading: 'lazy' }));
  }
  return el('span', { class: 'item-ico', style: { color: item.category_color || 'var(--text-3)' } },
    categoryIcon(item.category_icon, { size: 19 }));
}

/**
 * Поле фото для форм. Без фото — одна кнопка, никакой заглушки.
 * На телефоне `capture` открывает камеру сразу, без файлового менеджера.
 */
export function photoField(value) {
  let url = value || null;
  const node = el('div', { class: 'photo-field' });

  const picker = el('input', {
    type: 'file', accept: 'image/*', capture: 'environment', style: { display: 'none' }
  });
  picker.addEventListener('change', async () => {
    const file = picker.files && picker.files[0];
    picker.value = '';
    if (!file) return;
    try {
      url = await uploadPhoto(file);
      draw();
    } catch (e) {
      toast(e.message, 'err');
    }
  });

  function draw() {
    if (!url) {
      mount(node,
        el('button', { class: 'btn btn-sm', type: 'button', onclick: () => picker.click() },
          icon('camera', { size: 15 }), 'Добавить фото'),
        picker);
      return;
    }
    mount(node,
      el('div', { class: 'row' },
        el('span', { class: 'photo-thumb' }, el('img', { src: url, alt: '' })),
        el('div', { class: 'row' },
          el('button', { class: 'btn btn-sm', type: 'button', onclick: () => picker.click() }, 'Заменить'),
          el('button', {
            class: 'btn btn-sm btn-ghost', type: 'button',
            onclick: () => { url = null; draw(); }
          }, 'Убрать'))),
      picker);
  }

  draw();
  return { node, value: () => url };
}
