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

test('MySklad v3 API CRUD, search, settings, and AI recognize', async (t) => {
  const srv = await startTestServer({
    fetchAvailableModels: async () => ['gemini-3.8-flash'],
    recognizeItemFromImage: async (_cfg, input) => {
      assert.ok(input.base64.length > 0);
      return {
        name: 'Резистор 10 кОм',
        category: 'Электроника',
        quantity: 5,
        unit: 'шт',
        tags: '10k, 0.25W',
        notes: 'Углеродный резистор',
      };
    },
  });

  t.after(() => srv.close());

  // 1. Health
  const health = await fetch(`${srv.baseUrl}/api/health`).then((r) => r.json());
  assert.equal(health.ok, true);

  // 2. Create item
  const createdRes = await fetch(`${srv.baseUrl}/api/items`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Винт М3×12',
      location: 'Стеллаж А · Ящик 3',
      category: 'Крепёж',
      quantity: 20,
      unit: 'шт',
      tags: 'М3, потай',
      notes: 'Нержавейка A2',
    }),
  });
  assert.equal(createdRes.status, 201);
  const { item } = await createdRes.json();
  assert.equal(item.name, 'Винт М3×12');

  // 3. Search & facets
  const searchRes = await fetch(`${srv.baseUrl}/api/items?q=${encodeURIComponent('Нержавейка')}`).then((r) => r.json());
  assert.equal(searchRes.items.length, 1);
  assert.equal(searchRes.facets.locations[0].name, 'Стеллаж А · Ящик 3');
  assert.equal(searchRes.facets.categories[0].name, 'Крепёж');

  // 4. Quantity delta
  const qtyRes = await fetch(`${srv.baseUrl}/api/items/${item.id}/quantity`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ delta: -3 }),
  }).then((r) => r.json());
  assert.equal(qtyRes.item.quantity, 17);

  // 5. Update item
  const patchRes = await fetch(`${srv.baseUrl}/api/items/${item.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ location: 'Стеллаж Б · Ящик 1' }),
  }).then((r) => r.json());
  assert.equal(patchRes.item.location, 'Стеллаж Б · Ящик 1');

  // 6. Settings (secret masking)
  const putSettings = await fetch(`${srv.baseUrl}/api/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: 'opencode_go',
      baseUrl: 'https://opencode.ai/zen/go/v1',
      apiKey: 'sk-test-secret-1234',
      model: 'gemini-3.8-flash',
    }),
  }).then((r) => r.json());
  assert.equal(putSettings.hasApiKey, true);
  assert.equal(putSettings.apiKeyMasked, '••••1234');
  assert.equal(putSettings.apiKey, undefined);

  // 7. AI recognize
  const recRes = await fetch(`${srv.baseUrl}/api/ai/recognize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageBase64: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    }),
  }).then((r) => r.json());
  assert.equal(recRes.suggestion.name, 'Резистор 10 кОм');

  // 8. Delete item
  const delRes = await fetch(`${srv.baseUrl}/api/items/${item.id}`, { method: 'DELETE' }).then((r) => r.json());
  assert.equal(delRes.ok, true);

  const afterDel = await fetch(`${srv.baseUrl}/api/items`).then((r) => r.json());
  assert.equal(afterDel.items.length, 0);
});
