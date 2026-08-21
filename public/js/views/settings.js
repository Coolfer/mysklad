// ─── Настройки и обслуживание ───────────────────────────────────────────────
import { el, toast, confirmDialog } from '../util.js';
import { api, guard } from '../api.js';
import { store } from '../store.js';

export default async function settingsView({ go }) {
  const stats = await api.stats();

  const themeSelect = el('select', {
    class: 'select', style: { maxWidth: '220px' },
    onchange: (e) => { store.theme = e.target.value; toast('Тема сохранена'); }
  },
    el('option', { value: 'dark' }, 'Тёмная'),
    el('option', { value: 'light' }, 'Светлая'));
  themeSelect.value = store.theme;

  const restoreInput = el('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' } });
  restoreInput.addEventListener('change', async () => {
    const file = restoreInput.files[0];
    if (!file) return;
    if (!(await confirmDialog('Восстановление ЗАМЕНИТ все текущие данные. Продолжить?', { okText: 'Восстановить' }))) return;
    const dump = JSON.parse(await file.text());
    await guard(api.restore(dump));
    toast('Восстановлено из копии');
    store.invalidate();
    location.hash = '#/';
  });

  const card = (title, description, ...controls) =>
    el('div', { class: 'card' },
      el('h2', {}, title),
      el('p', { class: 'small muted', style: { marginBottom: '12px' } }, description),
      el('div', { class: 'row row-wrap' }, ...controls));

  return el('div', {},
    el('h1', {}, 'Настройки'),
    el('p', { class: 'muted small' }, `${stats.items} позиций · ${stats.locations} мест · ${stats.categories} категорий`),

    el('div', { style: { marginTop: '16px' } },
      card('Справочники', 'Категории задают поля карточек и префиксы артикулов.',
        el('button', { class: 'btn', onclick: () => go('/categories') }, 'Категории'),
        el('button', { class: 'btn', onclick: () => go('/places') }, 'Места хранения')),

      card('Вид', 'Оформление интерфейса на этом устройстве.', themeSelect),

      card('Резервная копия',
        'Скачивает всю базу одним JSON-файлом: места, позиции, остатки и историю. Держите копию вне сервера.',
        el('a', { class: 'btn btn-primary', href: '/api/backup' }, 'Скачать копию'),
        el('button', { class: 'btn', onclick: () => restoreInput.click() }, 'Восстановить из файла'),
        restoreInput),

      card('Экспорт', 'Таблица остатков для Excel или Google Таблиц.',
        el('a', { class: 'btn', href: '/api/export.csv' }, 'Скачать CSV')),

      card('Обслуживание', 'Если поиск начал промахиваться — пересоберите индекс.',
        el('button', {
          class: 'btn',
          onclick: async () => { await guard(api.post('/api/reindex')); toast('Индекс пересобран'); }
        }, 'Пересобрать поисковый индекс')),

      el('div', { class: 'card' },
        el('h2', {}, 'Как устроены коды'),
        el('p', { class: 'small muted' },
          'Код места собирается из кодов родителей через дефис. Зоне даётся буква, стеллажу — R1, полке — S1, ' +
          'органайзеру — M1, ящику — B1, пакету — P1. Ячейки внутри органайзера нумеруются как A1, A2… по рядам ' +
          '(или сквозными числами, если так удобнее).'),
        el('p', { class: 'small', style: { marginTop: '10px' } },
          el('span', { class: 'code-chip' }, 'A-M1-C3'),
          el('span', { class: 'muted' }, '  — зона A, органайзер 1, ряд C, третий ящичек')),
        el('p', { class: 'small', style: { marginTop: '6px' } },
          el('span', { class: 'code-chip' }, 'A-R2-S3-B7'),
          el('span', { class: 'muted' }, '  — зона A, стеллаж 2, полка 3, ящик 7')),
        el('p', { class: 'hint', style: { marginTop: '10px' } },
          'Код можно переписать вручную в карточке места — вложенные коды пересчитаются сами.')),

      el('div', { class: 'card' },
        el('h2', {}, 'Телефон'),
        el('p', { class: 'small muted' },
          'Открой этот же адрес на телефоне в домашней сети и добавь на главный экран — получится приложение. ' +
          'Кнопка ⌗ в шапке сканирует QR с этикеток (нужен Chrome на Android).'),
        el('p', { class: 'small mono', style: { marginTop: '8px' } }, location.origin))));
}
