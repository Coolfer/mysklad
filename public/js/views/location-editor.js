// ─── Создание и правка места хранения ───────────────────────────────────────
import { el, mount, openModal, toast, KIND_NAME } from '../util.js';
import { icon } from '../icons.js';
import { api, guard } from '../api.js';
import { store } from '../store.js';
import { locationSelect } from '../components.js';

const KIND_ORDER = ['zone', 'rack', 'shelf', 'organizer', 'box', 'bag', 'cell', 'other'];

export function openLocationEditor({ location = null, parentId = null, onSaved } = {}) {
  const isNew = !location;
  let kind = location ? location.kind : parentId ? 'box' : 'organizer';
  let rows = location && location.grid_rows ? [...location.grid_rows] : [8, 8, 8, 8, 4, 4, 4];

  const name = el('input', { class: 'input', placeholder: 'Например: Мелочёвка SMD', value: location ? location.name : '' });
  const segment = el('input', { class: 'input mono', placeholder: 'M1', value: location ? location.segment : '', maxlength: '12' });
  const notes = el('textarea', { class: 'textarea', style: { minHeight: '60px' }, placeholder: 'Заметка (необязательно)' }, location ? location.notes : '');
  const parent = locationSelect(location ? location.parent_id : parentId, { emptyLabel: '— верхний уровень —' });

  const kindSelect = el('select', { class: 'select', onchange: (e) => { kind = e.target.value; drawGrid(); suggest(); } },
    ...KIND_ORDER.map((k) => el('option', { value: k }, KIND_NAME[k])));
  kindSelect.value = kind;

  const namingSelect = el('select', { class: 'select' },
    el('option', { value: 'grid' }, 'Ряд-колонка: A1, A2, B1…'),
    el('option', { value: 'seq' }, 'Сквозной номер: 1, 2, 3…'));
  namingSelect.value = location ? location.cell_naming : 'grid';

  const gridBox = el('div', {});
  const codePreview = el('p', { class: 'hint' });

  async function suggest() {
    if (!isNew && segment.value) return;
    try {
      const parentValue = parent.value ? Number(parent.value) : 0;
      const r = await api.suggestSegment(parentValue, kind);
      segment.value = r.segment;
      drawPreview();
    } catch { /* подсказка не критична */ }
  }

  function drawPreview() {
    const p = parent.value ? store.loc(Number(parent.value)) : null;
    const full = (p ? p.code + '-' : '') + (segment.value || '?');
    const sample = kind === 'organizer' && rows.length
      ? ` · ячейки получат коды ${full}-${namingSelect.value === 'seq' ? '1 … ' + rows.reduce((a, b) => a + b, 0) : 'A1 … ' + String.fromCharCode(65 + rows.length - 1) + rows[rows.length - 1]}`
      : '';
    mount(codePreview, el('span', {}, 'Полный код: '), el('span', { class: 'code-chip' }, full), el('span', {}, sample));
  }

  parent.addEventListener('change', () => { suggest(); drawPreview(); });
  segment.addEventListener('input', drawPreview);
  namingSelect.addEventListener('change', drawPreview);

  function drawGrid() {
    if (kind !== 'organizer') {
      mount(gridBox);
      return;
    }
    mount(gridBox,
      el('div', { class: 'field' },
        el('label', {}, 'Ряды ящичков — сверху вниз'),
        el('div', { class: 'card', style: { padding: '10px' } },
          ...rows.map((count, i) =>
            el('div', { class: 'row', style: { marginBottom: '6px' } },
              el('span', { class: 'muted small mono', style: { width: '26px' } }, String.fromCharCode(65 + i)),
              el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { rows[i] = Math.max(1, count - 1); drawGrid(); } }, icon('minus', { size: 15 })),
              el('span', { class: 'mono', style: { minWidth: '58px', textAlign: 'center' } }, `${count} шт`),
              el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { rows[i] = Math.min(24, count + 1); drawGrid(); } }, '+'),
              el('div', { class: 'row', style: { flex: '1', gap: '3px', justifyContent: 'flex-end' } },
                ...Array.from({ length: count }, () =>
                  el('span', { style: { width: '14px', height: '18px', borderRadius: '3px', background: 'var(--panel-2)', border: '1px solid var(--line)' } }))),
              el('button', { class: 'btn btn-sm btn-ghost', type: 'button', title: 'Убрать ряд', onclick: () => { rows.splice(i, 1); drawGrid(); } }, icon('close', { size: 14 })))),
          el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { rows.push(4); drawGrid(); } }, '+ Ряд'),
          el('span', { class: 'muted small', style: { marginLeft: '10px' } }, `Всего ячеек: ${rows.reduce((a, b) => a + b, 0)}`))),
      el('div', { class: 'field' }, el('label', {}, 'Нумерация ячеек'), namingSelect));
    drawPreview();
  }

  const presetSelect = el('select', {
    class: 'select',
    onchange: async (e) => {
      if (!e.target.value) return;
      const presets = await presetsPromise;
      const p = presets.find((x) => x.id === e.target.value);
      if (p) {
        rows = [...p.grid_rows];
        kind = 'organizer';
        kindSelect.value = 'organizer';
        if (!name.value) name.value = p.name;
        drawGrid();
      }
    }
  }, el('option', { value: '' }, '— выбрать готовую конфигурацию —'));

  const presetsPromise = api.presets().then((list) => {
    for (const p of list) presetSelect.append(el('option', { value: p.id }, p.name));
    return list;
  });

  drawGrid();
  drawPreview();
  if (isNew) suggest();

  openModal({
    title: isNew ? 'Новое место хранения' : 'Правка места',
    wide: true,
    body: el('div', {},
      el('div', { class: 'field-row' },
        el('div', { class: 'field' }, el('label', {}, 'Тип'), kindSelect),
        el('div', { class: 'field' }, el('label', {}, 'Внутри чего'), parent)),
      el('div', { class: 'field-row' },
        el('div', { class: 'field' }, el('label', {}, 'Название'), name),
        el('div', { class: 'field' }, el('label', {}, 'Код'), segment)),
      codePreview,
      isNew ? el('div', { class: 'field', style: { marginTop: '12px' } }, el('label', {}, 'Шаблон'), presetSelect) : null,
      gridBox,
      el('div', { class: 'field' }, el('label', {}, 'Заметка'), notes)),
    actions: (done) => [
      el('button', { class: 'btn btn-ghost', onclick: done }, 'Отмена'),
      el('button', {
        class: 'btn btn-primary',
        onclick: async () => {
          const payload = {
            kind,
            name: name.value.trim(),
            segment: segment.value.trim(),
            parent_id: parent.value ? Number(parent.value) : null,
            notes: notes.value,
            cell_naming: namingSelect.value
          };
          if (kind === 'organizer') payload.grid_rows = rows;

          const saved = isNew
            ? await guard(api.createLocation(payload))
            : await guard(api.updateLocation(location.id, payload));

          store.invalidate();
          await store.load(true);
          toast(isNew ? `Создано место ${saved.code}` : 'Сохранено');
          done();
          if (onSaved) onSaved(saved);
        }
      }, isNew ? 'Создать' : 'Сохранить')
    ]
  });
}
