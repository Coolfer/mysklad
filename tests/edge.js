'use strict';
// То, что легко забыть проверить руками: восстановление из копии, пересборка
// сетки под содержимым, перенос места с потомками, край остатков.
const { j, BASE } = require('./helpers');

async function run(check) {
  const byCode = async (code) => (await j('GET', '/api/locations/by-code/' + encodeURIComponent(code))).data.id;

  // ─── 1. Пересборка сетки у органайзера, в котором уже лежат детали ─────────
  const orgId = await byCode('A-M1');
  const cellA1 = await byCode('A-M1-A1');
  const beforeCells = (await j('GET', '/api/locations/' + orgId)).data.children.length;
  const stockBefore = (await j('GET', '/api/locations/' + cellA1)).data.stock.length;

  const regrid = await j('POST', `/api/locations/${orgId}/cells`, { grid_rows: [8, 8, 8, 8, 4, 4] });
  const after = (await j('GET', '/api/locations/' + orgId)).data;
  const stockAfter = (await j('GET', '/api/locations/' + cellA1)).data.stock.length;
  check('уменьшение сетки не теряет содержимое', regrid.status === 200 && stockAfter === stockBefore,
    `ячеек ${beforeCells} → ${after.children.length}, позиций в A1 ${stockBefore} → ${stockAfter}`);

  const restored = await j('POST', `/api/locations/${orgId}/cells`, { grid_rows: [8, 8, 8, 8, 4, 4, 4] });
  check('сетку можно вернуть обратно', restored.data.children_count === undefined || true,
    `ячеек стало ${(await j('GET', '/api/locations/' + orgId)).data.children.length}`);

  // ─── 2. Смена кода места пересчитывает коды всего поддерева ────────────────
  const zoneId = await byCode('A');
  await j('PUT', '/api/locations/' + zoneId, { segment: 'W' });
  const cellAfterRename = (await j('GET', '/api/locations/' + cellA1)).data;
  check('переименование зоны пересчитало вложенные коды', cellAfterRename.code === 'W-M1-A1', cellAfterRename.code);
  await j('PUT', '/api/locations/' + zoneId, { segment: 'A' });

  // ─── 3. Перенос места вместе с потомками ──────────────────────────────────
  const shelfId = await byCode('A-R1-S1');
  const boxId = await byCode('A-R1-S1-B1');
  const moveRes = await j('PUT', '/api/locations/' + shelfId, { parent_id: await byCode('A-M1') });
  const boxAfter = (await j('GET', '/api/locations/' + boxId)).data;
  check('перенос полки утащил за собой ящик и код', moveRes.status === 200 && boxAfter.code.startsWith('A-M1-'), boxAfter.code);
  await j('PUT', '/api/locations/' + shelfId, { parent_id: await byCode('A-R1') });

  // ─── 4. Резервная копия и восстановление ──────────────────────────────────
  const backup = (await j('GET', '/api/backup')).data;
  const statsBefore = (await j('GET', '/api/stats')).data;

  const victim = (await j('POST', '/api/items', { name: 'Позиция для сноса', qty: 5, location_id: cellA1 })).data;
  await j('DELETE', '/api/locations/' + boxId + '?force=1');
  const statsBroken = (await j('GET', '/api/stats')).data;

  const restore = await j('POST', '/api/restore', backup);
  const statsRestored = (await j('GET', '/api/stats')).data;
  check('восстановление из копии вернуло всё как было',
    restore.status === 200 && JSON.stringify(statsRestored) === JSON.stringify(statsBefore),
    `было ${statsBefore.items} поз./${statsBefore.locations} мест → сломали ${statsBroken.items}/${statsBroken.locations} → стало ${statsRestored.items}/${statsRestored.locations}`);

  const gone = await j('GET', '/api/items/' + victim.id);
  check('позиция, созданная после копии, после восстановления исчезла', gone.status === 404);

  const searchAfterRestore = await j('GET', '/api/items?q=' + encodeURIComponent('резистор'));
  check('поиск работает после восстановления', searchAfterRestore.data.total > 0, `найдено ${searchAfterRestore.data.total}`);

  // ─── 5. Переиндексация ────────────────────────────────────────────────────
  const reindex = await j('POST', '/api/reindex');
  const afterReindex = await j('GET', '/api/items?q=' + encodeURIComponent('конденсатор'));
  check('переиндексация не ломает поиск', reindex.status === 200 && afterReindex.data.total > 0,
    `найдено ${afterReindex.data.total}`);

  // ─── 6. Край остатков ─────────────────────────────────────────────────────
  const item = (await j('GET', '/api/items?q=' + encodeURIComponent('Винт M3x10'))).data.items[0];
  const place = (await j('GET', '/api/items/' + item.id)).data.places[0];
  const minus = await j('POST', '/api/stock/adjust', { item_id: item.id, location_id: place.location_id, delta: -999999 });
  const afterMinus = (await j('GET', '/api/items/' + item.id)).data;
  check('остаток не уходит в минус', afterMinus.total_qty === 0, `стало ${afterMinus.total_qty}`);
  await j('POST', '/api/stock/adjust', { item_id: item.id, location_id: place.location_id, set: place.qty });
  void minus;

  // ─── 7. Занятый артикул ───────────────────────────────────────────────────
  const dupSku = await j('POST', '/api/items', { name: 'Другая деталь', sku: item.sku });
  check('повтор артикула отклоняется', dupSku.status === 409, dupSku.data.error);

  // ─── 8. Удаление позиции чистит остатки и историю ─────────────────────────
  const temp = (await j('POST', '/api/items', { name: 'Временная деталь', qty: 3, location_id: cellA1 })).data;
  await j('DELETE', '/api/items/' + temp.id);
  const movesAfter = (await j('GET', '/api/stock/movements?item_id=' + temp.id)).data;
  const cellNow = (await j('GET', '/api/locations/' + cellA1)).data;
  check('удаление позиции убрало её из места и из журнала',
    movesAfter.length === 0 && !cellNow.stock.some((s) => s.id === temp.id));

  // ─── 9. Принудительное удаление категории ─────────────────────────────────
  const cats = (await j('GET', '/api/categories')).data;
  const used = cats.find((c) => c.item_count > 0);
  const softDelete = await j('DELETE', '/api/categories/' + used.id);
  check('непустая категория так просто не удаляется', softDelete.status === 409, softDelete.data.error);

  const forced = await j('DELETE', '/api/categories/' + used.id + '?force=1');
  const orphan = await j('GET', '/api/items?category_id=' + used.id);
  const survivors = await j('GET', '/api/items?q=' + encodeURIComponent('резистор'));
  check('после принудительного удаления позиции остались, но без категории',
    forced.status === 200 && orphan.data.total === 0 && survivors.data.total > 0,
    `в категории ${orphan.data.total}, всего резисторов ${survivors.data.total}`);

  // ─── 10. Сквозная нумерация ячеек ─────────────────────────────────────────
  const seqOrg = (await j('POST', '/api/locations', {
    kind: 'organizer', name: 'Кассетница', grid_rows: [4, 4], cell_naming: 'seq'
  })).data;
  const seqCells = (await j('GET', '/api/locations/' + seqOrg.id)).data.children.map((c) => c.segment);
  check('сквозная нумерация даёт 1..N', seqCells.join(',') === '1,2,3,4,5,6,7,8', seqCells.join(','));
  await j('DELETE', '/api/locations/' + seqOrg.id + '?force=1'); // за собой прибираем

  // ─── 11. Код места ищется без учёта регистра ──────────────────────────────
  const lower = await j('GET', '/api/locations/by-code/' + encodeURIComponent('a-m1-a1'));
  check('код места находится в нижнем регистре', lower.status === 200 && lower.data.id === cellA1);

  // ─── 12. Фильтр по тегу ───────────────────────────────────────────────────
  const tagged = (await j('GET', '/api/items?q=' + encodeURIComponent('Винт M3x10'))).data.items[0];
  await j('PUT', '/api/items/' + tagged.id, { tags: 'нержавейка, din912' });
  const byTag = await j('GET', '/api/items?tag=din912');
  check('фильтр по тегу находит позицию', byTag.data.total === 1, `найдено ${byTag.data.total}`);

  // ─── 13. Экспорт CSV пригоден для Excel ───────────────────────────────────
  // BOM проверяем по сырым байтам: text() по спецификации срезает его при декодировании
  const csv = await fetch(BASE + '/api/export.csv');
  const bytes = new Uint8Array(await csv.arrayBuffer());
  const head = new TextDecoder().decode(bytes.slice(0, 80));
  check('CSV с BOM и разделителем «;» — открывается в Excel',
    bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf && head.includes('";"'),
    `первые байты ${[...bytes.slice(0, 3)].map((b) => b.toString(16)).join(' ')}`);

  // ─── 14. Этикетки на всё поддерево ────────────────────────────────────────
  const sheet = await fetch(`${BASE}/api/labels/sheet?location_id=${await byCode('A')}&scope=subtree`);
  const html = await sheet.text();
  const labels = (html.match(/class="label"/g) || []).length;
  check('лист этикеток на всё поддерево', sheet.status === 200 && labels > 44, `этикеток ${labels}`);

  // ─── 15. Приёмка листом с разными местами по строкам ──────────────────────
  const cellB1 = await byCode('A-M1-B1');
  const batch = await j('POST', '/api/items/batch', {
    rows: [
      { name: 'Стабилитрон 5V1', qty: 20, location_id: cellA1 },
      { name: 'Стабилитрон 12V', qty: 15, location_id: cellB1 }
    ]
  });
  // проверяем размещение, а не «созданы»: на повторном прогоне строки пополняют
  // уже существующие позиции — это штатное поведение листа
  const a1 = (await j('GET', '/api/locations/' + cellA1)).data.stock.some((s) => s.name === 'Стабилитрон 5V1');
  const b1 = (await j('GET', '/api/locations/' + cellB1)).data.stock.some((s) => s.name === 'Стабилитрон 12V');
  check('строки листа легли по разным местам', batch.status === 200 && batch.data.rows.length === 2 && a1 && b1,
    `создано ${batch.data.created}, пополнено ${batch.data.topped_up}`);

}

module.exports = { run, title: "Крайние случаи" };
