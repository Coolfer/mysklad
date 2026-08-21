// ─── Категории и их поля ────────────────────────────────────────────────────
import { el, mount, openModal, toast, confirmDialog } from '../util.js';
import { api, guard } from '../api.js';
import { store } from '../store.js';
import { emptyState } from '../components.js';
import { icon, categoryIcon, CATEGORY_ICONS } from '../icons.js';

export default async function categoriesView({ go }) {
  const root = el('div', {});
  await draw();
  return root;

  async function draw() {
    const cats = await api.categories();
    store.invalidate();

    mount(root,
      el('div', { class: 'section-title', style: { marginTop: 0 } },
        el('div', {},
          el('h1', {}, 'Категории'),
          el('p', { class: 'muted small' }, 'Задают поля карточки: номинал, корпус, резьба — что угодно')),
        el('button', { class: 'btn btn-primary', onclick: () => openCategoryEditor({ onSaved: draw }) }, '+ Категория')),

      cats.length
        ? el('div', { class: 'grid-cards uniform' },
          ...cats.map((c) =>
            el('div', { class: 'card' },
              el('div', { class: 'card-head' },
                el('span', { class: 'item-ico lg', style: { color: c.color } }, categoryIcon(c.icon, { size: 24 })),
                el('div', { class: 'item-main' },
                  el('div', { class: 'card-title' }, c.name),
                  el('div', { class: 'card-sub' },
                    c.sku_prefix ? el('span', { class: 'code-chip muted' }, c.sku_prefix + '-0001') : null,
                    el('span', {}, `${c.item_count} позиц.`))),
                el('button', {
                  class: 'btn btn-icon btn-ghost btn-hover', title: 'Настроить категорию',
                  onclick: () => openCategoryEditor({ category: c, onSaved: draw })
                }, icon('edit'))),

              c.fields.length
                ? el('div', { class: 'row row-wrap' }, ...c.fields.map((f) => el('span', { class: 'tag' }, f.label)))
                : el('p', { class: 'hint', style: { margin: 0 } }, 'Без дополнительных полей'),

              el('div', { class: 'card-foot' },
                el('button', {
                  class: 'btn btn-sm btn-ghost',
                  style: { paddingLeft: 0 },
                  disabled: !c.item_count,
                  onclick: () => go('/search?category=' + c.id)
                }, c.item_count ? 'Показать позиции' : 'Пока пусто', c.item_count ? icon('chevron', { size: 13 }) : null)))))
        : emptyState('label', 'Категорий нет'));
  }
}

export function openCategoryEditor({ category = null, onSaved } = {}) {
  const isNew = !category;
  let fields = category ? category.fields.map((f) => ({ ...f })) : [];

  const name = el('input', { class: 'input', value: category ? category.name : '', placeholder: 'Например: Подшипники' });
  const color = el('input', { class: 'input', type: 'color', value: category ? category.color : '#f97316', style: { padding: '4px', height: '42px' } });

  // ─── Выбор значка ──────────────────────────────────────────────────────────
  let iconValue = (category && category.icon) || 'dot';
  const iconPicker = el('div', { class: 'icon-picker' });

  function drawIconPicker() {
    mount(iconPicker,
      ...CATEGORY_ICONS.map((n) =>
        el('button', {
          type: 'button',
          class: 'icon-choice' + (n === iconValue ? ' active' : ''),
          title: n,
          style: { color: n === iconValue ? color.value : 'var(--text-2)' },
          onclick: () => { iconValue = n; drawIconPicker(); }
        }, icon(n, { size: 20 }))));
  }
  drawIconPicker();
  color.addEventListener('input', drawIconPicker);
  const prefix = el('input', { class: 'input mono', value: category ? category.sku_prefix : '', placeholder: 'BRG', maxlength: '6' });

  const fieldsBox = el('div', {});

  function drawFields() {
    mount(fieldsBox,
      ...fields.map((f, i) => {
        const label = el('input', { class: 'input', value: f.label || '', placeholder: 'Название поля' });
        const type = el('select', { class: 'select' },
          el('option', { value: 'text' }, 'текст'),
          el('option', { value: 'number' }, 'число'),
          el('option', { value: 'select' }, 'выбор'));
        type.value = f.type || 'text';
        const options = el('input', {
          class: 'input', value: (f.options || []).join(', '),
          placeholder: 'варианты через запятую',
          style: { display: type.value === 'select' ? '' : 'none' }
        });

        label.addEventListener('input', () => {
          f.label = label.value;
          if (!f.key || f.key.startsWith('f')) f.key = slug(label.value) || 'f' + i;
        });
        type.addEventListener('change', () => {
          f.type = type.value;
          options.style.display = type.value === 'select' ? '' : 'none';
        });
        options.addEventListener('input', () => {
          f.options = options.value.split(',').map((s) => s.trim()).filter(Boolean);
        });

        return el('div', { class: 'card', style: { padding: '10px', marginBottom: '8px' } },
          el('div', { class: 'row' },
            label, type,
            el('button', { class: 'btn btn-sm btn-ghost', title: 'Убрать поле', onclick: () => { fields.splice(i, 1); drawFields(); } }, icon('close', { size: 15 }))),
          el('div', { style: { marginTop: '8px' } }, options));
      }),
      el('button', {
        class: 'btn btn-sm',
        onclick: () => { fields.push({ key: 'f' + fields.length, label: '', type: 'text' }); drawFields(); }
      }, '+ Поле'));
  }
  drawFields();

  openModal({
    title: isNew ? 'Новая категория' : 'Правка категории',
    wide: true,
    body: el('div', {},
      el('div', { class: 'field-row' },
        el('div', { class: 'field' }, el('label', {}, 'Название'), name),
        el('div', { class: 'field' }, el('label', {}, 'Префикс артикула'), prefix)),
      el('div', { class: 'field' }, el('label', {}, 'Цвет'), color),
      el('div', { class: 'field' }, el('label', {}, 'Значок'), iconPicker),
      el('div', { class: 'field' }, el('label', {}, 'Поля карточки'), fieldsBox)),
    actions: (done) => [
      !isNew
        ? el('button', {
          class: 'btn btn-danger',
          onclick: async () => {
            if (!(await confirmDialog(`Удалить категорию «${category.name}»?`))) return;
            try {
              await api.deleteCategory(category.id);
            } catch (e) {
              if (e.status === 409) {
                if (!(await confirmDialog(e.message, { okText: 'Удалить' }))) return;
                await guard(api.deleteCategory(category.id, true));
              } else throw e;
            }
            toast('Удалено');
            store.invalidate();
            done();
            if (onSaved) onSaved();
          }
        }, 'Удалить')
        : null,
      el('button', { class: 'btn btn-ghost', onclick: done }, 'Отмена'),
      el('button', {
        class: 'btn btn-primary',
        onclick: async () => {
          if (!name.value.trim()) return toast('Нужно название', 'err');
          const payload = {
            name: name.value.trim(),
            icon: iconValue,
            color: color.value,
            sku_prefix: prefix.value.trim(),
            fields: fields.filter((f) => f.label).map((f, i) => ({
              key: f.key || slug(f.label) || 'f' + i,
              label: f.label,
              type: f.type || 'text',
              options: f.type === 'select' ? f.options || [] : undefined
            }))
          };
          isNew ? await guard(api.createCategory(payload)) : await guard(api.updateCategory(category.id, payload));
          toast('Сохранено');
          store.invalidate();
          await store.load(true);
          done();
          if (onSaved) onSaved();
        }
      }, 'Сохранить')
    ]
  });
}

const TRANSLIT = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ы: 'y', э: 'e', ю: 'yu', я: 'ya', ь: '', ъ: '' };

function slug(s) {
  return String(s || '')
    .toLowerCase()
    .split('')
    .map((ch) => (TRANSLIT[ch] !== undefined ? TRANSLIT[ch] : ch))
    .join('')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
}
