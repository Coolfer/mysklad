const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createApp } = require('../server/index');

async function startTestServer(aiImpl) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mysklad-test-'));
  const { app, db } = createApp({ dataDir: tmpDir, aiImpl });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    baseUrl,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

test('MySklad v3 API CRUD, storages, batch AI recognize, and settings', async (t) => {
  const srv = await startTestServer({
    fetchAvailableModels: async () => ['gemini-3.8-flash'],
    recognizeItemFromImage: async (_cfg, input) => {
      assert.ok(input.base64.length > 0);
      return [
        {
          name: 'Резистор 10 кОм',
          category: 'Электроника',
          quantity: 5,
          unit: 'шт',
          tags: '10k, 0.25W',
          notes: 'Углеродный резистор',
        },
        {
          name: 'Конденсатор 100 нФ',
          category: 'Электроника',
          quantity: 10,
          unit: 'шт',
          tags: '104, керамика',
          notes: '50В',
        },
      ];
    },
  });

  t.after(() => srv.close());

  // 1. Health
  const health = await fetch(`${srv.baseUrl}/api/health`).then((r) => r.json());
  assert.equal(health.ok, true);

  // 2. Create organizer storage with variable row widths [4, 2]
  const storageRes = await fetch(`${srv.baseUrl}/api/storages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Органайзер SMD', type: 'organizer', grid_rows: [4, 2], cell_naming: 'grid' }),
  });
  assert.equal(storageRes.status, 201);
  const { storage } = await storageRes.json();
  assert.equal(storage.cells.length, 6);
  assert.deepEqual(storage.grid_rows, [4, 2]);
  assert.deepEqual(storage.cells, ['A1', 'A2', 'A3', 'A4', 'B1', 'B2']);

  // 3. Create item linked to storage cell
  const createdRes = await fetch(`${srv.baseUrl}/api/items`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Винт М3×12',
      storage_id: storage.id,
      cell_label: 'A1',
      category: 'Крепёж',
      quantity: 20,
      unit: 'шт',
      tags: 'М3, потай',
      notes: 'Нержавейка A2',
    }),
  });
  assert.equal(createdRes.status, 201);
  const { item } = await createdRes.json();
  assert.equal(item.location, 'Органайзер SMD · A1');

  // 4. Filter by storage_id & cell_label
  const byCell = await fetch(`${srv.baseUrl}/api/items?storage_id=${storage.id}&cell_label=A1`).then((r) => r.json());
  assert.equal(byCell.items.length, 1);

  // 5. Storages list reflects count
  const storagesList = await fetch(`${srv.baseUrl}/api/storages`).then((r) => r.json());
  assert.equal(storagesList.storages[0].cellCounts.A1, 1);

  // 6. Quantity delta
  const qtyRes = await fetch(`${srv.baseUrl}/api/items/${item.id}/quantity`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ delta: -3 }),
  }).then((r) => r.json());
  assert.equal(qtyRes.item.quantity, 17);

  // 7. AI recognize returns multiple items
  const recRes = await fetch(`${srv.baseUrl}/api/ai/recognize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageBase64: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    }),
  }).then((r) => r.json());
  assert.equal(recRes.items.length, 2);
  assert.equal(recRes.suggestion.name, 'Резистор 10 кОм');

  // 8. Batch create items
  const batchRes = await fetch(`${srv.baseUrl}/api/items/batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      items: recRes.items.map((x) => ({ ...x, storage_id: storage.id, cell_label: 'B2' })),
      attach_photo: false,
    }),
  });
  assert.equal(batchRes.status, 201);
  const batchJson = await batchRes.json();
  assert.equal(batchJson.items.length, 2);
  assert.equal(batchJson.items[0].location, 'Органайзер SMD · B2');

  // 9. Delete storage keeps items but unlinks them
  await fetch(`${srv.baseUrl}/api/storages/${storage.id}`, { method: 'DELETE' });
  const afterStDel = await fetch(`${srv.baseUrl}/api/items`).then((r) => r.json());
  assert.equal(afterStDel.items.length, 3);
  assert.equal(afterStDel.items[0].storage_id, null);
});
