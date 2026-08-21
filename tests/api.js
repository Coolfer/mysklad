'use strict';
// Базовые сценарии: места, коды, позиции, остатки, поиск, этикетки, копия.
const { j, BASE } = require('./helpers');

async function run(check) {
  // места
  const tree = await j('GET', '/api/locations?tree=1');
  check('дерево мест', tree.status === 200 && tree.data.length >= 1, `корней: ${tree.data.length}`);

  const cellRes = await j('GET', '/api/locations/by-code/A-M1-B2');
  const cellId = cellRes.data.id;
  const cell = await j('GET', '/api/locations/' + cellId);
  check('ячейка по коду', cell.status === 200 && cell.data.code === 'A-M1-B2',
    `${cell.data.code}, крошек: ${cell.data.breadcrumbs.length}`);

  // создание места + автокод
  const box = await j('POST', '/api/locations', { kind: 'box', name: 'Тестовый ящик', parent_id: cellId });
  check('создание вложенного места', box.status === 201, box.data.code);

  // позиция + размещение
  const item = await j('POST', '/api/items', { name: 'Тестовый винт M4x20', category_id: 10, qty: 7, location_id: box.data.id, min_qty: 10 });
  check('создание позиции', item.status === 201, `${item.data.sku}, остаток ${item.data.total_qty}`);

  // остатки
  await j('POST', '/api/stock/adjust', { item_id: item.data.id, location_id: box.data.id, delta: 5 });
  const after = await j('GET', '/api/items/' + item.data.id);
  check('приход +5', after.data.total_qty === 12, `стало ${after.data.total_qty}`);
  check('признак «мало»', after.data.low === false, `min ${after.data.min_qty}`);

  const mv = await j('POST', '/api/stock/move', { item_id: item.data.id, from_location_id: box.data.id, to_location_id: cellId, qty: 4 });
  const moved = await j('GET', '/api/items/' + item.data.id);
  check('перемещение 4 шт', mv.status === 200 && moved.data.places.length === 2,
    moved.data.places.map((p) => `${p.code}:${p.qty}`).join(' '));

  const over = await j('POST', '/api/stock/move', { item_id: item.data.id, from_location_id: box.data.id, to_location_id: cellId, qty: 999 });
  check('перемещение сверх остатка отклонено', over.status === 400, over.data.error);

  const cnt = await j('POST', '/api/stock/count', { location_id: cellId, entries: [{ item_id: item.data.id, qty: 2 }] });
  check('инвентаризация', cnt.status === 200 && cnt.data.changed.length === 1, JSON.stringify(cnt.data.changed[0]));

  // поиск
  const found = await j('GET', '/api/items?q=' + encodeURIComponent('винт'));
  check('поиск «винт»', found.data.total >= 2, `найдено ${found.data.total}`);
  const byAttr = await j('GET', '/api/items?q=' + encodeURIComponent('TO-220'));
  check('поиск по атрибуту TO-220', byAttr.data.total === 1, byAttr.data.items.map((i) => i.name).join(','));
  const bySku = await j('GET', '/api/items?q=R-0001');
  check('поиск по артикулу', bySku.data.total === 1, bySku.data.items[0] && bySku.data.items[0].name);
  const low = await j('GET', '/api/items?low=1');
  check('фильтр «мало осталось»', low.data.total >= 1, low.data.items.map((i) => i.name).join(', '));
  const inLoc = await j('GET', '/api/items?location_id=' + cellId);
  check('фильтр по месту (с поддеревом)', inLoc.data.total >= 1, `позиций ${inLoc.data.total}`);

  // сканер
  const res1 = await j('GET', '/api/resolve?code=' + encodeURIComponent('http://host/#/l/A-M1-C3'));
  check('разбор QR-ссылки', res1.data.type === 'location', res1.data.code);
  const res2 = await j('GET', '/api/resolve?code=R-0001');
  check('разбор артикула', res2.data.type === 'item', res2.data.name);

  // этикетки
  const sheet = await fetch(BASE + '/api/labels/sheet?location_id=' + (await j('GET', '/api/locations/by-code/A-M1')).data.id + '&scope=children&w=50&h=20');
  const html = await sheet.text();
  check('лист этикеток', sheet.status === 200 && (html.match(/class="label"/g) || []).length === 44,
    `этикеток: ${(html.match(/class="label"/g) || []).length}, QR: ${(html.match(/data:image\/png/g) || []).length}`);

  // массовый ввод
  const bulk = await j('POST', '/api/bulk-add', { text: 'Стяжка 100мм x50\nКлемма WAGO 3-контактная; 20', location_id: box.data.id });
  check('массовый ввод', bulk.data.count === 2, JSON.stringify(bulk.data.items));
  // сравниваем с тем, что было до повтора: жёсткое число тут не годится —
  // на повторном прогоне остаток уже накоплен предыдущим
  const tieBefore = (await j('GET', '/api/items?q=' + encodeURIComponent('Стяжка'))).data.items[0].total_qty;
  await j('POST', '/api/bulk-add', { text: 'Стяжка 100мм x25', location_id: box.data.id });
  const tie = await j('GET', '/api/items?q=' + encodeURIComponent('Стяжка'));
  check('повтор не дублирует позицию, а пополняет остаток',
    tie.data.total === 1 && tie.data.items[0].total_qty === tieBefore + 25,
    `позиций ${tie.data.total}, остаток ${tieBefore} → ${tie.data.items[0].total_qty}`);

  // журнал
  const moves = await j('GET', '/api/stock/movements?limit=5');
  check('журнал движений', Array.isArray(moves.data) && moves.data.length === 5, moves.data.map((m) => m.kind).join(','));

  // бэкап
  const backup = await j('GET', '/api/backup');
  check('резервная копия', backup.data.tables && backup.data.tables.items.length > 12,
    Object.entries(backup.data.tables).map(([k, v]) => `${k}:${v.length}`).join(' '));

  // защита от петли в дереве
  const loop = await j('PUT', '/api/locations/' + cellId, { parent_id: box.data.id });
  check('запрет петли в дереве', loop.status === 400, loop.data.error);

  // удаление непустого места
  const del = await j('DELETE', '/api/locations/' + box.data.id);
  check('удаление непустого места требует подтверждения', del.status === 409, del.data.error);

  const csv = await fetch(BASE + '/api/export.csv');
  const csvText = await csv.text();
  check('экспорт CSV', csv.status === 200 && csvText.split('\r\n').length > 12, `строк: ${csvText.split('\r\n').length}`);
}

module.exports = { run, title: "Базовый набор" };
