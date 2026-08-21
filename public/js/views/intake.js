// ─── Приёмка листом ─────────────────────────────────────────────────────────
// Разбор покупок построчно: одна строка — одна деталь. Параметры не прячутся
// в модальное окно, а становятся колонками — но только те, что есть у выбранной
// категории листа. Иначе колонок было бы столько, сколько полей во всех
// категориях сразу, и таблица перестала бы помещаться куда угодно.
import { el, mount, toast, fmtQty, debounce } from '../util.js';
import { icon } from '../icons.js';
import { api, guard } from '../api.js';
import { store } from '../store.js';
import { categorySelect, locationField } from '../components.js';

const EMPTY = () => ({ name: '', qty: 1, attrs: {}, locationId: '', itemId: null, existing: null });

export default async function intakeView({ params, go }) {
  const state = {
    categoryId: params.get('cat') || (store.lastCategoryId ? String(store.lastCategoryId) : ''),
    locationId: params.get('loc') || (store.lastLocationId ? String(store.lastLocationId) : ''),
    perRowPlace: false,
    rows: [EMPTY(), EMPTY(), EMPTY()]
  };

  const root = el('div', {});
  const sheet = el('div', { class: 'sheet' });
  const summary = el('div', { class: 'sheet-summary' });

  // Подсказки существующих названий отдаём нативным datalist — в таблице это
  // надёжнее самодельного выпадающего списка и нормально работает на телефоне.
  const suggestList = el('datalist', { id: 'intake-names' });
  const knownNames = new Map();

  const loadSuggestions = debounce(async (q) => {
    if (q.length < 2) return;
    try {
      const items = await api.suggestItems(q);
      mount(suggestList, ...items.map((it) => {
        knownNames.set(it.name.toLowerCase(), it);
        return el('option', { value: it.name });
      }));
    } catch { /* подсказки не критичны */ }
  }, 220);

  const cat = categorySelect(state.categoryId, {
    onchange: (v) => {
      state.categoryId = v;
      store.lastCategoryId = v ? Number(v) : null;
      drawSheet();
    }
  });
  const place = locationField(state.locationId, {
    onchange: (v) => {
      state.locationId = v;
      store.lastLocationId = v ? Number(v) : null;
    }
  });
  const perRowToggle = el('input', {
    type: 'checkbox',
    onchange: (e) => { state.perRowPlace = e.target.checked; drawSheet(); }
  });

  const fields = () => {
    const c = store.cat(state.categoryId);
    return (c && c.fields) || [];
  };

  // ─── Разбор вставки из буфера ───────────────────────────────────────────────
  // Excel и Google Таблицы кладут в буфер строки с табуляцией — раскладываем их
  // по колонкам как есть. Обычный текст «Резистор 10к x50» тоже понимаем.
  function parseClipboard(text) {
    return text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const cells = line.split('\t');
        if (cells.length > 1) {
          const row = EMPTY();
          row.name = cells[0].trim();
          const rest = cells.slice(1);
          const f = fields();
          f.forEach((field, i) => {
            if (rest[i] != null && rest[i].trim()) row.attrs[field.key] = rest[i].trim();
          });
          const tail = rest[f.length] != null ? rest[f.length] : rest[rest.length - 1];
          const num = Number(String(tail || '').replace(',', '.'));
          row.qty = Number.isFinite(num) && num > 0 ? num : 1;
          return row;
        }
        const m = /^(.*?)[\s;,|]+x?\s*(\d+(?:[.,]\d+)?)$/i.exec(line);
        const row = EMPTY();
        row.name = (m ? m[1] : line).trim();
        row.qty = m ? Number(String(m[2]).replace(',', '.')) : 1;
        return row;
      });
  }

  // ─── Строка листа ───────────────────────────────────────────────────────────
  function rowNode(row, index) {
    const cells = [];

    const nameInput = el('input', {
      class: 'input', value: row.name, placeholder: 'Название детали',
      list: 'intake-names', autocomplete: 'off'
    });
    nameInput.addEventListener('input', () => {
      row.name = nameInput.value;
      loadSuggestions(row.name.trim());
      markExisting(row, nameInput);
      ensureTrailingRow();
      updateSummary();
    });
    nameInput.addEventListener('paste', (e) => {
      const text = (e.clipboardData || window.clipboardData).getData('text');
      if (!/[\n\t]/.test(text)) return;
      e.preventDefault();
      const parsed = parseClipboard(text);
      state.rows.splice(index, Math.max(1, parsed.length), ...parsed);
      drawSheet();
      markAllExisting();
      toast(`Вставлено строк: ${parsed.length}`);
    });
    cells.push(cell('Название', nameInput, 'cell-name'));

    for (const f of fields()) {
      let input;
      if (f.type === 'select') {
        input = el('select', { class: 'select' },
          el('option', { value: '' }, '—'),
          ...(f.options || []).map((o) => el('option', { value: o }, o)));
        input.value = row.attrs[f.key] || '';
      } else {
        input = el('input', {
          class: 'input', type: f.type === 'number' ? 'number' : 'text',
          step: f.type === 'number' ? 'any' : null,
          value: row.attrs[f.key] || '', placeholder: f.label
        });
      }
      const write = () => { row.attrs[f.key] = input.value; };
      input.addEventListener('input', write);
      input.addEventListener('change', write);
      cells.push(cell(f.label, input));
    }

    const qtyInput = el('input', {
      class: 'input', type: 'number', step: 'any', inputmode: 'decimal', value: String(row.qty)
    });
    qtyInput.addEventListener('input', () => { row.qty = Number(qtyInput.value) || 0; updateSummary(); });
    cells.push(cell('Кол-во', qtyInput, 'cell-qty'));

    if (state.perRowPlace) {
      const sel = locationField(row.locationId || state.locationId).select;
      sel.addEventListener('change', () => { row.locationId = sel.value; });
      cells.push(cell('Место', sel));
    }

    const del = el('button', {
      class: 'btn btn-icon btn-ghost', title: 'Убрать строку',
      onclick: () => {
        state.rows.splice(index, 1);
        if (!state.rows.length) state.rows.push(EMPTY());
        drawSheet();
      }
    }, icon('close', { size: 15 }));

    const node = el('div', { class: 'sheet-row' }, ...cells, el('div', { class: 'cell-del' }, del));

    // Enter ведёт в ту же колонку следующей строки — так вводить пачку однотипных
    // деталей быстрее всего, а Tab по-прежнему идёт по ячейкам.
    node.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const inputs = [...node.querySelectorAll('input, select')];
      const col = inputs.indexOf(e.target);
      const next = node.nextElementSibling;
      if (next) {
        const nextInputs = [...next.querySelectorAll('input, select')];
        (nextInputs[col] || nextInputs[0]).focus();
      } else {
        state.rows.push(EMPTY());
        drawSheet();
        const last = sheet.querySelector('.sheet-row:last-of-type');
        const lastInputs = [...last.querySelectorAll('input, select')];
        (lastInputs[col] || lastInputs[0]).focus();
      }
    });

    return node;
  }

  const cell = (label, control, cls = '') =>
    el('div', { class: 'sheet-cell ' + cls },
      el('span', { class: 'cell-label' }, label),
      control);

  /** Пометить строку, если такая позиция уже есть на складе. */
  function markExisting(row, input) {
    const found = knownNames.get(row.name.trim().toLowerCase());
    row.existing = found || null;
    row.itemId = found ? found.id : null;
    input.classList.toggle('is-existing', !!found);
    input.title = found ? `Пополнение: сейчас ${found.total_qty} ${found.unit || 'шт'}` : '';
  }

  /**
   * Спросить сервер сразу про все названия листа. Нужно после вставки из буфера:
   * там строки появляются пачкой, и без этого лист считал бы все позиции новыми.
   */
  async function markAllExisting() {
    const names = filled().map((r) => r.name.trim());
    if (!names.length) return;
    try {
      const { matches } = await api.post('/api/items/lookup', { names });
      for (const [key, item] of Object.entries(matches)) knownNames.set(key, item);
    } catch { return; }

    const nodes = [...sheet.querySelectorAll('.sheet-row')];
    state.rows.forEach((row, i) => {
      const input = nodes[i] && nodes[i].querySelector('input');
      if (input) markExisting(row, input);
    });
    updateSummary();
  }

  function ensureTrailingRow() {
    const last = state.rows[state.rows.length - 1];
    if (last && last.name.trim()) {
      state.rows.push(EMPTY());
      sheet.append(rowNode(state.rows[state.rows.length - 1], state.rows.length - 1));
    }
  }

  function filled() {
    return state.rows.filter((r) => r.name.trim());
  }

  function updateSummary() {
    const list = filled();
    const qty = list.reduce((s, r) => s + (Number(r.qty) || 0), 0);
    const known = list.filter((r) => r.existing).length;
    mount(summary,
      el('span', {}, `Строк: ${list.length}`),
      el('span', { class: 'muted' }, `Штук: ${fmtQty(qty)}`),
      known ? el('span', { class: 'muted' }, `Пополнение: ${known}`) : null,
      list.length - known ? el('span', { class: 'muted' }, `Новых: ${list.length - known}`) : null);
  }

  function drawSheet() {
    const f = fields();
    const cols = ['minmax(168px, 2.2fr)', ...f.map(() => 'minmax(92px, 1fr)'), '96px'];
    if (state.perRowPlace) cols.push('minmax(150px, 1fr)');
    cols.push('40px');
    sheet.style.setProperty('--sheet-cols', cols.join(' '));

    mount(sheet,
      el('div', { class: 'sheet-head-row' },
        el('div', {}, 'Название'),
        ...f.map((x) => el('div', {}, x.label)),
        el('div', {}, 'Кол-во'),
        state.perRowPlace ? el('div', {}, 'Место') : null,
        el('div', {})),
      ...state.rows.map((r, i) => rowNode(r, i)));
    updateSummary();
  }

  async function save() {
    const list = filled();
    if (!list.length) return toast('Лист пустой', 'err');
    if (!state.locationId && !state.perRowPlace) {
      return toast('Выберите, куда кладём', 'err');
    }

    const r = await guard(api.post('/api/items/batch', {
      category_id: state.categoryId || null,
      location_id: state.locationId || null,
      rows: list.map((row) => ({
        name: row.name.trim(),
        qty: Number(row.qty) || 0,
        attrs: row.attrs,
        item_id: row.itemId,
        location_id: row.locationId || null
      }))
    }));

    toast(`Принято: ${r.created} новых, ${r.topped_up} пополнено · ${fmtQty(r.total_qty)} шт`);
    store.invalidate();
    await store.load(true);
    state.rows = [EMPTY(), EMPTY(), EMPTY()];
    drawSheet();
  }

  document.addEventListener('keydown', function onKey(e) {
    if (!root.isConnected) return document.removeEventListener('keydown', onKey);
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      save();
    }
  });

  drawSheet();

  mount(root,
    el('div', { class: 'section-title', style: { marginTop: 0 } },
      el('div', {},
        el('h1', {}, 'Приёмка'),
        el('p', { class: 'muted small' }, 'Строка — деталь. Колонки берутся из категории листа')),
      el('button', { class: 'btn btn-primary', onclick: save }, 'Сохранить всё')),

    el('div', { class: 'card' },
      el('div', { class: 'field-row' },
        el('div', { class: 'field', style: { marginBottom: 0 } }, el('label', {}, 'Категория листа'), cat),
        el('div', { class: 'field', style: { marginBottom: 0 } }, el('label', {}, 'Куда кладём'), place.node)),
      el('label', { class: 'row', style: { marginTop: '12px', cursor: 'pointer' } },
        perRowToggle, el('span', { class: 'small' }, 'Разные места для строк')),
      el('p', { class: 'hint' },
        'Можно вставить список из буфера прямо в поле названия — хоть построчно, ' +
        'хоть таблицей из Excel: колонки разложатся по параметрам.')),

    suggestList,
    el('div', { class: 'sheet-wrap' }, sheet),

    el('div', { class: 'sheet-bar' },
      summary,
      el('div', { class: 'row' },
        el('button', {
          class: 'btn btn-ghost',
          onclick: () => { state.rows = [EMPTY(), EMPTY(), EMPTY()]; drawSheet(); }
        }, 'Очистить'),
        el('button', { class: 'btn', onclick: () => { state.rows.push(EMPTY()); drawSheet(); } }, '+ Строка'),
        el('button', { class: 'btn btn-primary', onclick: save }, 'Сохранить всё'))));

  return root;
}
